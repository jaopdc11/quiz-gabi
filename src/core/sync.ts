import { chamar, lerToken } from './api'
import { doAntigo, dobrar, type Estado, type Evento, juntarBase, type PayloadDe, type TipoEvento, vazio } from './estado'

/*
 * Progresso local-first: o estado do servidor fica em cache, os eventos ainda
 * não enviados ficam numa fila, e o que a tela mostra é a dobra dos dois.
 */

export const CHAVE_ESTADO = 'quiz-gabi:estado:v1'
export const CHAVE_FILA = 'quiz-gabi:fila:v1'
export const CHAVE_SYNC = 'quiz-gabi:sync'
const CHAVES_ANTIGAS = ['quiz-gabi:v1', 'quiz-gabi:cards:v1', 'quiz-gabi:lidos:v1'] as const

const LOTE = 500
const ESPERA_MS = 1500

function ler(chave: string): string | null {
  try {
    return localStorage.getItem(chave)
  } catch {
    return null
  }
}

function gravar(chave: string, valor: string | null): void {
  try {
    if (valor === null) localStorage.removeItem(chave)
    else localStorage.setItem(chave, valor)
  } catch {
    /* sem armazenamento: o progresso vale só até recarregar */
  }
}

function json<T>(bruto: string | null): T | null {
  if (bruto === null) return null
  try {
    return JSON.parse(bruto) as T
  } catch {
    return null
  }
}

/* ── Ouvintes ─────────────────────────────────────────────────────────── */

const ouvintes = new Set<() => void>()
let versao = 0

export function assinar(fn: () => void): () => void {
  ouvintes.add(fn)
  return () => {
    ouvintes.delete(fn)
  }
}

export function versaoProgresso(): number {
  return versao
}

export function notificar(): void {
  versao += 1
  ouvintes.forEach((fn) => fn())
}

/* ── Fila e cache ─────────────────────────────────────────────────────── */

export function lerFila(): Evento[] {
  const f = json<Evento[]>(ler(CHAVE_FILA))
  return Array.isArray(f) ? f : []
}

function gravarFila(f: Evento[]): void {
  gravar(CHAVE_FILA, f.length ? JSON.stringify(f) : null)
}

export function lerEstadoCache(): Estado {
  return json<Estado>(ler(CHAVE_ESTADO)) ?? vazio()
}

/** Troca o estado em cache (resposta do servidor) e avisa a tela. */
export function gravarEstadoCache(e: Estado): void {
  gravar(CHAVE_ESTADO, JSON.stringify(e))
  notificar()
}

export function marcarMigrado(): void {
  gravar(CHAVE_SYNC, 'true')
  notificar()
}

function baseLocal(): Estado {
  const cache = lerEstadoCache()
  if (ler(CHAVE_SYNC) === 'true') return cache
  const antigo = doAntigo({
    progresso: json(ler(CHAVES_ANTIGAS[0])),
    cards: json(ler(CHAVES_ANTIGAS[1])),
    lidos: json(ler(CHAVES_ANTIGAS[2])),
  })
  return juntarBase(cache, antigo)
}

let memo: { chave: string; estado: Estado } | null = null

/** Estado mostrado: cache do servidor (+ localStorage antigo, se ainda não migrou) + fila. */
export function estadoLocal(): Estado {
  // a UI lê isto uma vez por linha: só refaz a dobra quando algo de fato mudou
  const chave = JSON.stringify([ler(CHAVE_ESTADO), ler(CHAVE_FILA), ler(CHAVE_SYNC), ...CHAVES_ANTIGAS.map(ler)])
  if (memo?.chave === chave) return memo.estado
  const estado = dobrar(baseLocal(), lerFila())
  memo = { chave, estado }
  return estado
}

let ultimoEm = 0

export function enfileirar<T extends TipoEvento>(tipo: T, payload: PayloadDe<T>): void {
  const fila = lerFila()
  // dois eventos no mesmo milissegundo desempatariam por id aleatório e a ordem
  // em que ela agiu se perderia: cada evento sai pelo menos 1 ms depois do anterior
  const ultimo = Math.max(ultimoEm, ...fila.map((e) => Date.parse(e.em) || 0))
  ultimoEm = Math.max(Date.now(), ultimo + 1)
  const ev = { id: crypto.randomUUID(), em: new Date(ultimoEm).toISOString(), tipo, payload } as Evento
  gravarFila([...fila, ev])
  agendar()
  notificar()
}

/* ── Envio ────────────────────────────────────────────────────────────── */

let temporizador: ReturnType<typeof setTimeout> | null = null

function agendar(): void {
  if (temporizador !== null) clearTimeout(temporizador)
  temporizador = setTimeout(() => {
    temporizador = null
    void sincronizar()
  }, ESPERA_MS)
}

/** O servidor devolve o Estado direto ou embrulhado em `estado`. */
export function extrairEstado(data: unknown): Estado | null {
  if (typeof data !== 'object' || data === null) return null
  const d = data as { estado?: unknown }
  const e = (typeof d.estado === 'object' && d.estado !== null ? d.estado : data) as Partial<Estado>
  return { secoes: e.secoes ?? {}, cards: e.cards ?? {}, lidos: e.lidos ?? {} }
}

let emVoo: Promise<void> | null = null

export function sincronizar(): Promise<void> {
  if (emVoo) return emVoo
  emVoo = enviar().finally(() => {
    emVoo = null
  })
  return emVoo
}

async function enviar(): Promise<void> {
  if (!lerToken()) return
  const lote = lerFila().slice(0, LOTE)
  if (lote.length === 0) return
  try {
    const data = await chamar<unknown>('POST', '/progresso/eventos', { eventos: lote })
    const estado = extrairEstado(data)
    // tira só os ids enviados: o que entrou na fila durante o envio fica
    const enviados = new Set(lote.map((e) => e.id))
    const resto = lerFila().filter((e) => !enviados.has(e.id))
    gravarFila(resto)
    if (estado) gravar(CHAVE_ESTADO, JSON.stringify(estado))
    notificar()
    if (resto.length) agendar()
  } catch {
    /* sem rede, sessão vencida ou erro do servidor: a fila fica para a próxima */
  }
}

export async function puxar(): Promise<void> {
  const estado = extrairEstado(await chamar<unknown>('GET', '/progresso'))
  if (estado) gravarEstadoCache(estado)
}

export function iniciarSync(): () => void {
  const aoVoltar = () => void sincronizar()
  const aoVer = () => {
    if (document.visibilityState === 'visible') void sincronizar()
  }
  window.addEventListener('online', aoVoltar)
  document.addEventListener('visibilitychange', aoVer)
  return () => {
    window.removeEventListener('online', aoVoltar)
    document.removeEventListener('visibilitychange', aoVer)
  }
}
