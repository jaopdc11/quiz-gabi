import { act, renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { gravarToken } from './api'
import { buscarModulo, carregarModulos, useModulos, zerarCacheParaTeste } from './conteudo'

const doc = (id: string, ordem: number) => ({ id, titulo: id, origem: 'o', prova: [], extras: [], ordem })

function servidor(lista: { id: string; ordem: number; versao: string }[]) {
  return vi.fn(async (url: string) => {
    const caminho = String(url).replace(/^.*\/modulos/, '')
    const corpo =
      caminho === ''
        ? lista
        : { versao: lista.find((m) => `/${m.id}` === caminho)!.versao, modulo: doc(caminho.slice(1), 0) }
    return new Response(JSON.stringify({ status: 'success', data: corpo }), { status: 200 })
  })
}

beforeEach(() => {
  localStorage.clear()
  zerarCacheParaTeste()
  gravarToken('t')
})
afterEach(() => vi.unstubAllGlobals())

it('só busca o módulo cuja versão mudou', async () => {
  let f = servidor([{ id: 'a', ordem: 1, versao: 'v1' }, { id: 'b', ordem: 2, versao: 'v1' }])
  vi.stubGlobal('fetch', f)
  await carregarModulos()
  expect(f).toHaveBeenCalledTimes(3)

  f = servidor([{ id: 'a', ordem: 1, versao: 'v1' }, { id: 'b', ordem: 2, versao: 'v2' }])
  vi.stubGlobal('fetch', f)
  await carregarModulos()
  expect(f).toHaveBeenCalledTimes(2)
  expect(String(f.mock.calls[1]![0])).toContain('/modulos/b')
})

it('módulo que saiu da lista some do cache', async () => {
  vi.stubGlobal('fetch', servidor([{ id: 'a', ordem: 1, versao: 'v1' }, { id: 'b', ordem: 2, versao: 'v1' }]))
  await carregarModulos()
  expect(buscarModulo('b')).toBeDefined()
  vi.stubGlobal('fetch', servidor([{ id: 'a', ordem: 1, versao: 'v1' }]))
  await carregarModulos()
  expect(buscarModulo('b')).toBeUndefined()
  expect(localStorage.getItem('quiz-gabi:modulo:b')).toBeNull()
})

it('sem rede, useModulos segue servindo o cache, ordenado por ordem', async () => {
  vi.stubGlobal('fetch', servidor([{ id: 'b', ordem: 2, versao: 'v1' }, { id: 'a', ordem: 1, versao: 'v1' }]))
  await carregarModulos()
  zerarCacheParaTeste() // simula reabrir o app: memória vazia, localStorage cheio
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')))
  const { result } = renderHook(() => useModulos())
  expect(result.current.modulos.map((m) => m.id)).toEqual(['a', 'b'])
  await act(async () => {
    await carregarModulos().catch(() => {})
  })
  await waitFor(() => expect(result.current.estado).toBe('erro'))
  expect(result.current.modulos.map((m) => m.id)).toEqual(['a', 'b'])
})
