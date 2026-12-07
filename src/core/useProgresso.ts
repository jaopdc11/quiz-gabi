import { useSyncExternalStore } from 'react'
import { assinar, versaoProgresso } from './sync'

/** Faz o componente reler o progresso quando algo muda (resposta, sync, migração). */
export function useProgresso(): number {
  return useSyncExternalStore(assinar, versaoProgresso)
}
