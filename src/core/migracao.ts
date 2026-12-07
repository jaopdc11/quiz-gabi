import { chamar } from './api'
import type { Estado } from './estado'
import { CHAVE_SYNC, emSerie, gravarEstadoCache, marcarMigrado } from './sync'

const CHAVES = { progresso: 'quiz-gabi:v1', cards: 'quiz-gabi:cards:v1', lidos: 'quiz-gabi:lidos:v1' } as const

function lerChave(chave: string): unknown {
  try {
    const b = localStorage.getItem(chave)
    return b === null ? null : JSON.parse(b)
  } catch {
    return null
  }
}

let emVoo: Promise<void> | null = null

/** Uma vez só: manda o progresso antigo do localStorage para a conta. Qualquer erro deixa tudo como está. */
export function migrarAntigo(): Promise<void> {
  if (emVoo) return emVoo
  emVoo = migrar().finally(() => {
    emVoo = null
  })
  return emVoo
}

async function migrar(): Promise<void> {
  try {
    if (localStorage.getItem(CHAVE_SYNC) === 'true') return
  } catch {
    return
  }
  const progresso = lerChave(CHAVES.progresso)
  const cards = lerChave(CHAVES.cards)
  const lidos = lerChave(CHAVES.lidos)
  if (progresso === null && cards === null && lidos === null) {
    marcarMigrado()
    return
  }
  try {
    const { estado } = await emSerie(() => chamar<{ estado: Estado }>('POST', '/progresso/importar', { progresso, cards, lidos }))
    // só depois do sucesso: tira o antigo, guarda o estado do servidor, marca como migrado
    gravarEstadoCache(estado)
    Object.values(CHAVES).forEach((c) => localStorage.removeItem(c))
    marcarMigrado()
  } catch {
    /* sem rede ou erro: o antigo continua valendo e a migração tenta de novo no próximo login */
  }
}
