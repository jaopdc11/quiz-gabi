import { useSyncExternalStore } from 'react'
import { chamar } from './api'
import type { Modulo } from './types'

interface ItemLista {
  id: string
  versao: string
  ordem: number
}

type Estado = 'pronto' | 'carregando' | 'erro'

const CHAVE_LISTA = 'quiz-gabi:modulos:v1'
const chaveModulo = (id: string) => `quiz-gabi:modulo:${id}`

// Memória é a fonte de leitura; o localStorage é só persistência. Se uma
// escrita falhar (quota), o app segue servindo a cópia em memória.
let lista: ItemLista[] = []
let docs = new Map<string, { versao: string; modulo: Modulo }>()
let estado: Estado = 'carregando'
let snapshot = montar()
let iniciado = false
const ouvintes = new Set<() => void>()

function montar() {
  const modulos = lista.flatMap((i) => {
    const d = docs.get(i.id)
    return d ? [d.modulo] : []
  })
  return { modulos, estado }
}

function publicar() {
  snapshot = montar()
  ouvintes.forEach((fn) => fn())
}

function ler<T>(chave: string): T | null {
  try {
    const bruto = localStorage.getItem(chave)
    return bruto ? (JSON.parse(bruto) as T) : null
  } catch {
    return null
  }
}

function gravar(chave: string, valor: unknown) {
  try {
    localStorage.setItem(chave, JSON.stringify(valor))
  } catch {
    /* quota: fica só em memória */
  }
}

function apagar(chave: string) {
  try {
    localStorage.removeItem(chave)
  } catch {
    /* sem armazenamento */
  }
}

function iniciar() {
  if (iniciado) return
  iniciado = true
  const salva = ler<ItemLista[]>(CHAVE_LISTA)
  if (!Array.isArray(salva)) return
  for (const item of salva) {
    const d = ler<{ versao: string; modulo: Modulo }>(chaveModulo(item.id))
    if (d?.modulo) docs.set(item.id, d)
  }
  lista = [...salva].sort((a, b) => a.ordem - b.ordem).filter((i) => docs.has(i.id))
  estado = lista.length ? 'pronto' : 'carregando'
  snapshot = montar()
}

let emVoo: Promise<void> | null = null

export function carregarModulos(): Promise<void> {
  iniciar()
  emVoo ??= sincronizar().finally(() => {
    emVoo = null
  })
  return emVoo
}

async function sincronizar(): Promise<void> {
  if (!lista.length) {
    estado = 'carregando'
    publicar()
  }
  try {
    const nova = [...(await chamar<ItemLista[]>('GET', '/modulos'))].sort((a, b) => a.ordem - b.ordem)
    const ids = new Set(nova.map((i) => i.id))
    const proximos = new Map<string, { versao: string; modulo: Modulo }>()
    for (const item of nova) {
      const atual = docs.get(item.id)
      if (atual && atual.versao === item.versao) {
        proximos.set(item.id, atual)
        continue
      }
      const d = await chamar<{ versao: string; modulo: Modulo }>('GET', `/modulos/${encodeURIComponent(item.id)}`)
      proximos.set(item.id, d)
      gravar(chaveModulo(item.id), d)
    }
    for (const id of docs.keys()) if (!ids.has(id)) apagar(chaveModulo(id))
    docs = proximos
    lista = nova
    gravar(CHAVE_LISTA, nova)
    estado = 'pronto'
  } catch {
    estado = 'erro'
  }
  publicar()
}

export function useModulos(): { modulos: Modulo[]; estado: Estado } {
  iniciar()
  return useSyncExternalStore(
    (fn) => {
      ouvintes.add(fn)
      return () => {
        ouvintes.delete(fn)
      }
    },
    () => snapshot,
  )
}

export function buscarModulo(id: string): Modulo | undefined {
  iniciar()
  return docs.get(id)?.modulo
}

/** Só para testes: esquece a memória, mantém o localStorage. */
export function zerarCacheParaTeste() {
  lista = []
  docs = new Map()
  estado = 'carregando'
  iniciado = false
  emVoo = null
  snapshot = montar()
  ouvintes.forEach((fn) => fn())
}
