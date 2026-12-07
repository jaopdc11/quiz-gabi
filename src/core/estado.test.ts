import { expect, it } from 'vitest'
import { doAntigo, dobrar, type Estado, type Evento, juntarBase, vazio } from './estado'

let n = 0
// ids crescentes só para ter ids distintos; os testes de empate fixam os seus
function ev(em: string, tipo: string, payload: Record<string, unknown>, id?: string): Evento {
  n += 1
  return { id: id ?? `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`, em, tipo, payload } as Evento
}
const resp = (em: string, q: string, acertou: boolean, mod = 'm', secao = 'extras') =>
  ev(em, 'resposta', { modulo: mod, secao, questao: q, acertou })

it('dominada é pegajosa e erro segue o mais recente', () => {
  const e = dobrar(vazio(), [resp('2026-12-06T10:00:00Z', 'q1', true), resp('2026-12-06T10:01:00Z', 'q1', false)])
  expect(e.secoes.m!.extras).toEqual({ dominadas: ['q1'], erros: ['q1'], recorde: 0 })
})

it('evento atrasado antes do zerar fica ignorado', () => {
  const zerar = ev('2026-12-06T12:00:00Z', 'zerar_secao', { modulo: 'm', secao: 'extras' })
  const velho = resp('2026-12-06T11:00:00Z', 'q1', true)
  expect(dobrar(vazio(), [zerar, velho])).toEqual(vazio())
})

it('evento depois do zerar vale', () => {
  const zerar = ev('2026-12-06T12:00:00Z', 'zerar_secao', { modulo: 'm', secao: 'extras' })
  const novo = resp('2026-12-06T13:00:00Z', 'q1', true)
  expect(dobrar(vazio(), [novo, zerar]).secoes.m!.extras!.dominadas).toEqual(['q1'])
})

it('ordem de chegada não importa', () => {
  const a = [
    resp('2026-12-06T10:00:00Z', 'q1', true),
    resp('2026-12-06T10:01:00Z', 'q1', false),
    ev('2026-12-06T10:02:00Z', 'pontos', { modulo: 'm', secao: 'extras', pontos: 70 }),
  ]
  expect(dobrar(vazio(), a)).toEqual(dobrar(vazio(), [...a].reverse()))
})

it('em compara instante, não texto', () => {
  // 10:30-03:00 = 13:30Z, depois de 12:00Z mesmo sendo "menor" como texto
  const certo = resp('2026-12-06T10:30:00-03:00', 'q1', true)
  const errado = resp('2026-12-06T12:00:00Z', 'q1', false)
  expect(dobrar(vazio(), [certo, errado]).secoes.m!.extras!.erros).toEqual([])
  const zerar = ev('2026-12-06T12:00:00Z', 'zerar_secao', { modulo: 'm', secao: 'extras' })
  expect(dobrar(vazio(), [certo, zerar]).secoes.m!.extras!.dominadas).toEqual(['q1'])
})

it('empate de em desempata por id e o de id maior é o último', () => {
  const a = ev('2026-12-06T10:00:00Z', 'resposta', { modulo: 'm', secao: 'extras', questao: 'q1', acertou: true }, '00000000-0000-0000-0000-000000000001')
  const b = ev('2026-12-06T10:00:00Z', 'resposta', { modulo: 'm', secao: 'extras', questao: 'q1', acertou: false }, '00000000-0000-0000-0000-000000000002')
  expect(dobrar(vazio(), [a, b])).toEqual(dobrar(vazio(), [b, a]))
  // b (id maior) roda depois: dominada vem de a, erro de b
  expect(dobrar(vazio(), [b, a]).secoes.m!.extras).toEqual({ dominadas: ['q1'], erros: ['q1'], recorde: 0 })
  // com zerar no mesmo instante, quem tem id maior ganha: zerar com id maior apaga a resposta
  const resp1 = ev('2026-12-06T10:00:00Z', 'resposta', { modulo: 'm', secao: 'extras', questao: 'q1', acertou: true }, 'aaaaaaaa-0000-0000-0000-000000000000')
  const zerar = ev('2026-12-06T10:00:00Z', 'zerar_secao', { modulo: 'm', secao: 'extras' }, 'bbbbbbbb-0000-0000-0000-000000000000')
  expect(dobrar(vazio(), [zerar, resp1])).toEqual(vazio())
  const zerar2 = { ...zerar, id: '00000000-0000-0000-0000-00000000000a' } as Evento
  expect(dobrar(vazio(), [resp1, zerar2]).secoes.m!.extras!.dominadas).toEqual(['q1'])
})

it('id é comparado em minúsculas', () => {
  const resp1 = ev('2026-12-06T10:00:00Z', 'resposta', { modulo: 'm', secao: 'extras', questao: 'q1', acertou: true }, 'AAAAAAAA-0000-0000-0000-000000000000')
  const zerar = ev('2026-12-06T10:00:00Z', 'zerar_secao', { modulo: 'm', secao: 'extras' }, 'bbbbbbbb-0000-0000-0000-000000000000')
  expect(dobrar(vazio(), [zerar, resp1])).toEqual(vazio())
})

it('pontos guarda o maior e zerar apaga o recorde', () => {
  const e = dobrar(vazio(), [
    ev('2026-12-06T10:00:00Z', 'pontos', { modulo: 'm', secao: 'prova', pontos: 70 }),
    ev('2026-12-06T10:01:00Z', 'pontos', { modulo: 'm', secao: 'prova', pontos: 40 }),
  ])
  expect(e.secoes.m!.prova).toEqual({ dominadas: [], erros: [], recorde: 70 })
  expect(dobrar(e, [ev('2026-12-06T11:00:00Z', 'zerar_secao', { modulo: 'm', secao: 'prova' })])).toEqual(vazio())
})

it('cards e lidos', () => {
  const e = dobrar(vazio(), [
    ev('2026-12-06T10:00:00Z', 'card', { modulo: 'm', card: 'c1', veredito: 'nao' }),
    ev('2026-12-06T10:01:00Z', 'card', { modulo: 'm', card: 'c1', veredito: 'sabia' }),
    ev('2026-12-06T10:02:00Z', 'lido', { modulo: 'm', topico: 't2', lido: true }),
    ev('2026-12-06T10:03:00Z', 'lido', { modulo: 'm', topico: 't1', lido: true }),
    ev('2026-12-06T10:04:00Z', 'lido', { modulo: 'm', topico: 't2', lido: false }),
  ])
  expect(e.cards).toEqual({ m: { c1: 'sabia' } })
  expect(e.lidos).toEqual({ m: ['t1'] })
  const z = dobrar(e, [
    ev('2026-12-06T11:00:00Z', 'zerar_cards', { modulo: 'm' }),
    ev('2026-12-06T10:30:00Z', 'card', { modulo: 'm', card: 'c9', veredito: 'nao' }),
  ])
  expect(z.cards).toEqual({})
  expect(z.lidos).toEqual({ m: ['t1'] })
})

it('dobrar não muda a base', () => {
  const mk = (): Estado => ({ secoes: { m: { extras: { dominadas: ['a'], erros: [], recorde: 0 } } }, cards: {}, lidos: {} })
  const base = mk()
  dobrar(base, [resp('2026-12-06T10:00:00Z', 'b', true)])
  expect(base).toEqual(mk())
})

it('base importada conta como mais antiga', () => {
  const base: Estado = { secoes: { m: { extras: { dominadas: [], erros: ['q1'], recorde: 0 } } }, cards: {}, lidos: {} }
  const e = dobrar(base, [resp('2026-12-06T10:00:00Z', 'q1', true)])
  expect(e.secoes.m!.extras).toEqual({ dominadas: ['q1'], erros: [], recorde: 0 })
})

it('juntarBase é idempotente', () => {
  const b: Estado = { secoes: { m: { extras: { dominadas: ['a'], erros: ['b'], recorde: 50 } } }, cards: { m: { c1: 'sabia' } }, lidos: { m: ['t1'] } }
  const nv: Estado = {
    secoes: { m: { extras: { dominadas: ['c'], erros: ['b', 'd'], recorde: 80 } } },
    cards: { m: { c1: 'nao', c2: 'nao' } },
    lidos: { m: ['t2'] },
  }
  const j = juntarBase(b, nv)
  expect(j.secoes.m!.extras).toEqual({ dominadas: ['a', 'c'], erros: ['b', 'd'], recorde: 80 })
  expect(j.cards).toEqual({ m: { c1: 'sabia', c2: 'nao' } })
  expect(j.lidos).toEqual({ m: ['t1', 't2'] })
  expect(juntarBase(j, nv)).toEqual(j)
})

it('cards do antigo só preenchem o que falta', () => {
  const base: Estado = { secoes: {}, cards: { m: { c1: 'sabia' } }, lidos: {} }
  const novo = doAntigo({ cards: { m: { c1: 'nao', c2: 'nao' }, outro: { x: 'sabia' } } })
  expect(juntarBase(base, novo).cards).toEqual({ m: { c1: 'sabia', c2: 'nao' }, outro: { x: 'sabia' } })
})

it('doAntigo aceita chaves ausentes', () => {
  expect(doAntigo({})).toEqual(vazio())
  expect(doAntigo({ progresso: null, cards: null, lidos: null })).toEqual(vazio())
})

it('doAntigo converte os três formatos', () => {
  const e = doAntigo({
    progresso: {
      m: { prova: { erros: ['b', 'a'], dominadas: ['z'], recorde: 3 }, extras: { erros: null }, lixo: { erros: ['x'] } },
      vazio: {},
    },
    cards: { m: { c1: 'sabia', c2: 'talvez' } },
    lidos: { m: ['t2', 't1'], n: null },
  })
  expect(e).toEqual({
    secoes: { m: { prova: { dominadas: ['z'], erros: ['a', 'b'], recorde: 3 } } },
    cards: { m: { c1: 'sabia' } },
    lidos: { m: ['t1', 't2'] },
  })
})
