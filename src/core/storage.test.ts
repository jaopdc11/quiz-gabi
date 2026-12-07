import { beforeEach, expect, it } from 'vitest'
import { gravarLidos, lerLidos, lerProgresso, lerVereditos, registrarCard, registrarPontos, registrarResposta, zerarCards, zerarSecao } from './storage'
import { lerFila } from './sync'

beforeEach(() => localStorage.clear())

it('erro entra na revisão e sai quando acerta', () => {
  registrarResposta('m', 'prova', 'q1', false)
  expect(lerProgresso('m', 'prova').erros).toEqual(['q1'])
  registrarResposta('m', 'prova', 'q1', true)
  expect(lerProgresso('m', 'prova')).toMatchObject({ erros: [], dominadas: ['q1'] })
})

it('seções são separadas', () => {
  registrarResposta('m', 'extras', 'q1', false)
  expect(lerProgresso('m', 'prova').erros).toEqual([])
})

it('recorde só sobe', () => {
  expect(registrarPontos('m', 'prova', 50)).toBe(true)
  expect(registrarPontos('m', 'prova', 30)).toBe(false)
  expect(lerProgresso('m', 'prova').recorde).toBe(50)
})



it('flashcard guarda o último veredito', () => {
  registrarCard('m', 'c1', 'nao')
  registrarCard('m', 'c1', 'sabia')
  expect(lerVereditos('m')).toEqual({ c1: 'sabia' })
})

it('zerar seção e baralho apagam o que veio antes', () => {
  registrarResposta('m', 'prova', 'q1', true)
  zerarSecao('m', 'prova')
  expect(lerProgresso('m', 'prova')).toEqual({ erros: [], dominadas: [], recorde: 0 })
  registrarCard('m', 'c1', 'nao')
  zerarCards('m')
  expect(lerVereditos('m')).toEqual({})
})

it('gravarLidos manda só o que mudou', () => {
  gravarLidos('m', ['t1', 't2'])
  gravarLidos('m', ['t1', 't2'])
  gravarLidos('m', ['t1'])
  expect(lerLidos('m')).toEqual(['t1'])
  expect(lerFila()).toHaveLength(3)
})
