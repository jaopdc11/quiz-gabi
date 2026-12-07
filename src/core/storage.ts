import { enfileirar, estadoLocal } from './sync'
import type { SecaoId } from './types'

/*
 * Progresso por seção. Quem guarda é o log de eventos (sync.ts); aqui ficam só
 * as funções que a tela usa, lendo o estado local e gravando eventos.
 * - erros: questões que ela errou e ainda não acertou na revisão
 * - dominadas: questões que ela já acertou alguma vez
 * - recorde: maior pontuação numa rodada
 */
export interface ProgressoSecao {
  erros: string[]
  dominadas: string[]
  recorde: number
}

type Veredito = 'sabia' | 'nao'

export function lerProgresso(modulo: string, secao: SecaoId): ProgressoSecao {
  const p = estadoLocal().secoes[modulo]?.[secao]
  return { erros: p?.erros ?? [], dominadas: p?.dominadas ?? [], recorde: p?.recorde ?? 0 }
}

/** Registra uma resposta: erro entra na revisão; acerto sai dela e conta como dominada. */
export function registrarResposta(modulo: string, secao: SecaoId, questao: string, acertou: boolean): void {
  enfileirar('resposta', { modulo, secao, questao, acertou })
}

/** Grava o recorde se bateu; devolve true quando é recorde novo. */
export function registrarPontos(modulo: string, secao: SecaoId, pontos: number): boolean {
  if (pontos <= lerProgresso(modulo, secao).recorde) return false
  enfileirar('pontos', { modulo, secao, pontos })
  return true
}

export function zerarSecao(modulo: string, secao: SecaoId): void {
  enfileirar('zerar_secao', { modulo, secao })
}

/* ── Flashcards: o último veredito de cada cartão ─────────────────────── */

export function lerVereditos(modulo: string): Record<string, Veredito> {
  return estadoLocal().cards[modulo] ?? {}
}

export function registrarCard(modulo: string, card: string, veredito: Veredito): void {
  enfileirar('card', { modulo, card, veredito })
}

export function zerarCards(modulo: string): void {
  enfileirar('zerar_cards', { modulo })
}

/* ── Resumo: tópicos marcados como lidos ──────────────────────────────── */

export function lerLidos(modulo: string): string[] {
  return estadoLocal().lidos[modulo] ?? []
}

/** Um evento por tópico que mudou de estado em relação ao que já está gravado. */
export function gravarLidos(modulo: string, lidos: string[]): void {
  const antes = new Set(lerLidos(modulo))
  const depois = new Set(lidos)
  for (const topico of depois) if (!antes.has(topico)) enfileirar('lido', { modulo, topico, lido: true })
  for (const topico of antes) if (!depois.has(topico)) enfileirar('lido', { modulo, topico, lido: false })
}

/* Rodada/baralho em andamento: sobrevive a recarregar a página. */
export function lerAndamento<T>(chave: string): T | null {
  try {
    const bruto = localStorage.getItem(`quiz-gabi:andamento:${chave}`)
    return bruto ? (JSON.parse(bruto) as T) : null
  } catch {
    return null
  }
}

export function gravarAndamento(chave: string, valor: unknown): void {
  try {
    if (valor === null) localStorage.removeItem(`quiz-gabi:andamento:${chave}`)
    else localStorage.setItem(`quiz-gabi:andamento:${chave}`, JSON.stringify(valor))
  } catch {
    // sem storage: só não retoma
  }
}
