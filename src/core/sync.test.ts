import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { gravarToken } from './api'
import type { Estado } from './estado'
import { lerProgresso, registrarResposta } from './storage'
import { enfileirar, estadoLocal, lerFila, puxar, sincronizar } from './sync'

beforeEach(() => {
  localStorage.clear()
  vi.useFakeTimers()
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

function resposta(status: number, data?: unknown) {
  const corpo = status < 400 ? { status: 'success', data } : { status: 'error', detail: 'Sessão inválida.' }
  return new Response(JSON.stringify(corpo), { status, headers: { 'Content-Type': 'application/json' } })
}
const stubFetch = (status: number, data?: unknown) => vi.stubGlobal('fetch', vi.fn().mockResolvedValue(resposta(status, data)))
const estadoCom = (q: string): Estado => ({ secoes: { m: { extras: { dominadas: [q], erros: [], recorde: 0 } } }, cards: {}, lidos: {} })
const nova = (q: string) => enfileirar('resposta', { modulo: 'm', secao: 'extras', questao: q, acertou: true })

it('fila sobrevive a 401 e sai depois do login', async () => {
  gravarToken('velho')
  nova('q1')
  stubFetch(401)
  await sincronizar()
  expect(lerFila()).toHaveLength(1)
  gravarToken('novo')
  stubFetch(200, { aceitos: 1, estado: estadoCom('q1') })
  await sincronizar()
  expect(lerFila()).toHaveLength(0)
})

it('evento criado durante o envio não some da fila', async () => {
  gravarToken('t')
  nova('q1')
  let liberar!: (r: Response) => void
  vi.stubGlobal('fetch', vi.fn().mockReturnValue(new Promise<Response>((r) => (liberar = r))))
  const envio = sincronizar()
  nova('q2')
  liberar(resposta(200, { aceitos: 1, estado: estadoCom('q1') }))
  await envio
  expect(lerFila().map((e) => (e.payload as { questao: string }).questao)).toEqual(['q2'])
  expect(lerProgresso('m', 'extras').dominadas).toEqual(['q1', 'q2'])
})

it('progresso aparece na hora, antes de sincronizar', () => {
  registrarResposta('m', 'extras', 'q1', false)
  expect(lerProgresso('m', 'extras').erros).toEqual(['q1'])
})

it('sem token ou sem fila não chama a API', async () => {
  const f = vi.fn()
  vi.stubGlobal('fetch', f)
  nova('q1')
  await sincronizar()
  gravarToken('t')
  localStorage.removeItem('quiz-gabi:fila:v1')
  await sincronizar()
  expect(f).not.toHaveBeenCalled()
})

it('manda até 500 eventos e mantém o resto', async () => {
  gravarToken('t')
  for (let i = 0; i < 502; i++) nova(`q${i}`)
  const f = vi.fn().mockResolvedValue(resposta(200, { aceitos: 500, estado: estadoCom('x') }))
  vi.stubGlobal('fetch', f)
  await sincronizar()
  expect(JSON.parse(f.mock.calls[0]![1].body).eventos).toHaveLength(500)
  expect(lerFila()).toHaveLength(2)
})

it('erro de rede mantém a fila; o envio sai sozinho depois do debounce', async () => {
  gravarToken('t')
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')))
  nova('q1')
  await sincronizar()
  expect(lerFila()).toHaveLength(1)
  const f = vi.fn().mockResolvedValue(resposta(200, { aceitos: 1, estado: estadoCom('q1') }))
  vi.stubGlobal('fetch', f)
  nova('q2')
  await vi.advanceTimersByTimeAsync(1500)
  expect(f).toHaveBeenCalledTimes(1)
  expect(lerFila()).toHaveLength(0)
})

it('puxar troca o cache e a fila continua por cima', async () => {
  gravarToken('t')
  enfileirar('resposta', { modulo: 'm', secao: 'extras', questao: 'q9', acertou: false })
  stubFetch(200, estadoCom('q1'))
  await puxar()
  expect(estadoLocal().secoes.m!.extras).toEqual({ dominadas: ['q1'], erros: ['q9'], recorde: 0 })
})

it('lote com um evento recusado: os bons sincronizam e o ruim vai para rejeitados', async () => {
  gravarToken('t')
  nova('q1')
  nova('ruim')
  nova('q3')
  const f = vi.fn(async (_url: string, init: RequestInit) => {
    const eventos = JSON.parse(init.body as string).eventos as { payload: { questao: string } }[]
    if (eventos.some((e) => e.payload.questao === 'ruim')) return resposta(400)
    return resposta(200, { aceitos: eventos.length, estado: estadoCom(eventos.at(-1)!.payload.questao) })
  })
  vi.stubGlobal('fetch', f)
  await sincronizar()
  expect(lerFila()).toHaveLength(0)
  const rejeitados = JSON.parse(localStorage.getItem('quiz-gabi:rejeitados:v1')!) as { payload: { questao: string } }[]
  expect(rejeitados.map((e) => e.payload.questao)).toEqual(['ruim'])
})

it('401 mantém a fila inteira e não vai para rejeitados', async () => {
  gravarToken('t')
  nova('q1')
  nova('q2')
  stubFetch(401)
  await sincronizar()
  expect(lerFila()).toHaveLength(2)
  expect(localStorage.getItem('quiz-gabi:rejeitados:v1')).toBeNull()
})

it('leitura iniciada antes do envio não sobrescreve o estado mais novo', async () => {
  gravarToken('t')
  nova('q1')
  const ordem: string[] = []
  let liberarGet!: (r: Response) => void
  vi.stubGlobal(
    'fetch',
    vi.fn((_url: string, init: RequestInit) => {
      ordem.push(init.method!)
      if (init.method === 'GET') return new Promise<Response>((r) => (liberarGet = r))
      return Promise.resolve(resposta(200, { aceitos: 1, estado: estadoCom('novo') }))
    }),
  )
  const leitura = puxar()
  const envio = sincronizar()
  await vi.advanceTimersByTimeAsync(0)
  expect(ordem).toEqual(['GET']) // o POST espera a leitura terminar
  liberarGet(resposta(200, estadoCom('velho')))
  await leitura
  await envio
  expect(ordem).toEqual(['GET', 'POST'])
  expect(lerProgresso('m', 'extras').dominadas).toEqual(['novo'])
})
