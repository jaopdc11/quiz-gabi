import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { gravarToken } from './api'
import { migrarAntigo } from './migracao'
import { lerProgresso, registrarResposta } from './storage'
import { lerEstadoCache } from './sync'

beforeEach(() => {
  localStorage.clear()
  gravarToken('t')
  localStorage.setItem('quiz-gabi:v1', JSON.stringify({ m: { prova: { erros: ['a'], dominadas: ['b'], recorde: 40 } } }))
  localStorage.setItem('quiz-gabi:cards:v1', JSON.stringify({ m: { c1: 'sabia' } }))
  localStorage.setItem('quiz-gabi:lidos:v1', JSON.stringify({ m: ['t1'] }))
})
afterEach(() => vi.unstubAllGlobals())

const resposta = (status: number, data?: unknown) =>
  new Response(JSON.stringify(status < 400 ? { status: 'success', data } : { status: 'error', detail: 'Erro.' }), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
const servidor = { secoes: { m: { prova: { dominadas: ['b'], erros: ['a'], recorde: 40 } } }, cards: { m: { c1: 'sabia' } }, lidos: { m: ['t1'] } }

it('sucesso apaga as chaves antigas, guarda o estado e marca a flag', async () => {
  const f = vi.fn().mockResolvedValue(resposta(200, { estado: servidor }))
  vi.stubGlobal('fetch', f)
  await migrarAntigo()
  expect(JSON.parse(f.mock.calls[0]![1].body)).toMatchObject({ progresso: { m: { prova: { recorde: 40 } } }, cards: { m: { c1: 'sabia' } }, lidos: { m: ['t1'] } })
  for (const c of ['quiz-gabi:v1', 'quiz-gabi:cards:v1', 'quiz-gabi:lidos:v1']) expect(localStorage.getItem(c)).toBeNull()
  expect(localStorage.getItem('quiz-gabi:sync')).toBe('true')
  expect(lerEstadoCache()).toEqual(servidor)
  expect(lerProgresso('m', 'prova').recorde).toBe(40)
})

it('falha mantém as chaves antigas e não marca a flag', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(resposta(500)))
  await migrarAntigo()
  expect(localStorage.getItem('quiz-gabi:v1')).not.toBeNull()
  expect(localStorage.getItem('quiz-gabi:cards:v1')).not.toBeNull()
  expect(localStorage.getItem('quiz-gabi:lidos:v1')).not.toBeNull()
  expect(localStorage.getItem('quiz-gabi:sync')).toBeNull()
})

it('segunda chamada depois do sucesso não chama a API', async () => {
  const f = vi.fn().mockResolvedValue(resposta(200, { estado: servidor }))
  vi.stubGlobal('fetch', f)
  await migrarAntigo()
  await migrarAntigo()
  expect(f).toHaveBeenCalledTimes(1)
})

it('sem nada antigo só marca a flag, sem chamar a API', async () => {
  localStorage.removeItem('quiz-gabi:v1')
  localStorage.removeItem('quiz-gabi:cards:v1')
  localStorage.removeItem('quiz-gabi:lidos:v1')
  const f = vi.fn()
  vi.stubGlobal('fetch', f)
  await migrarAntigo()
  expect(f).not.toHaveBeenCalled()
  expect(localStorage.getItem('quiz-gabi:sync')).toBe('true')
})

it('antes de migrar, o progresso antigo já aparece', () => {
  expect(lerProgresso('m', 'prova')).toEqual({ erros: ['a'], dominadas: ['b'], recorde: 40 })
  registrarResposta('m', 'prova', 'a', true)
  expect(lerProgresso('m', 'prova')).toEqual({ erros: [], dominadas: ['a', 'b'], recorde: 40 })
})
