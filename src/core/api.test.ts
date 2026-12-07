import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { aoSair, chamar, entrar, ErroApi, gravarToken, lerToken } from './api'

beforeEach(() => localStorage.clear())
afterEach(() => vi.unstubAllGlobals())

function resposta(status: number, corpo: unknown) {
  return new Response(JSON.stringify(corpo), { status, headers: { 'Content-Type': 'application/json' } })
}

it('desembrulha data e manda o Bearer quando há token', async () => {
  gravarToken('abc')
  const f = vi.fn().mockResolvedValue(resposta(200, { status: 'success', data: { x: 1 } }))
  vi.stubGlobal('fetch', f)
  expect(await chamar('GET', '/modulos')).toEqual({ x: 1 })
  expect(f.mock.calls[0]![1].headers.Authorization).toBe('Bearer abc')
})

it('401 limpa o token e avisa quem escuta aoSair', async () => {
  gravarToken('abc')
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(resposta(401, { status: 'error', detail: 'Sessão inválida.' })))
  const ouvinte = vi.fn()
  const parar = aoSair(ouvinte)
  await expect(chamar('GET', '/modulos')).rejects.toMatchObject({ status: 401, message: 'Sessão inválida.' })
  expect(lerToken()).toBeNull()
  expect(ouvinte).toHaveBeenCalledTimes(1)
  parar()
})

it('falha de rede vira ErroApi com status 0', async () => {
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')))
  const e = (await chamar("GET", "/modulos").catch((x) => x)) as ErroApi
  expect(e).toBeInstanceOf(ErroApi)
  expect(e.status).toBe(0)
})

it('entrar guarda o token', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(resposta(200, { status: 'success', data: { token: 't1', nome: 'x' } })))
  await entrar('0000')
  expect(lerToken()).toBe('t1')
})
