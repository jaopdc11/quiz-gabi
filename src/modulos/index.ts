import type { Modulo } from '@/core/types'
import { extras as leM2Extras } from './linguagem-escrita-m2-extras'
import { flashcards as leM2Flashcards } from './linguagem-escrita-m2-flashcards'
import { prova as leM2Prova } from './linguagem-escrita-m2-prova'
import { extrasResumo } from './linguagem-escrita-m2-extras-resumo'
import { resumo } from './linguagem-escrita-m2-resumo'
import * as tsf1 from './tsf-parte1'
import * as tsf2 from './tsf-parte2'
import * as tsf3 from './tsf-parte3'
import * as tsf4 from './tsf-parte4'
import * as ac3Pac from './ac3-pac-fundamentos'

/* Transtornos dos Sons da Fala: só aulas, sem prova real. Cada parte cobre duas aulas. */
const tsf = [tsf1, tsf2, tsf3, tsf4]
// ids numerados aqui, na ordem das aulas: as partes foram escritas em paralelo
const n3 = (i: number) => String(i + 1).padStart(3, '0')
const tsfQuestoes = tsf.flatMap((p) => p.questoes).map((q, i) => ({ ...q, id: `tsf-q${n3(i)}` }))
const tsfFlashcards = tsf.flatMap((p) => p.flashcards).map((f, i) => ({ ...f, id: `tsf-f${n3(i)}` }))

/* Audiologia Clínica III: capítulos do Tratado de PAC. Ids já vêm prefixados por arquivo. */
const ac3 = [ac3Pac]

/*
 * Registro de módulos. Prova nova:
 *   1. src/modulos/<id>-prova.ts  (questões reais, gabarito da professora)
 *   2. src/modulos/<id>-extras.ts (questões de treino, opcional)
 *   3. uma entrada aqui embaixo.
 * `npm test` valida ids, gabaritos e explicações.
 */
export const modulos: Modulo[] = [
  {
    id: 'linguagem-escrita-m2',
    titulo: 'Linguagem Escrita · M2',
    origem: 'UNIVALI · Fonoaudiologia 6º período · 2023',
    prova: leM2Prova,
    extras: [...leM2Extras, ...extrasResumo],
    resumo,
    flashcards: leM2Flashcards,
  },
  {
    id: 'tsf',
    titulo: 'Transtornos dos Sons da Fala',
    origem: 'UNIVALI · Fonoaudiologia · Linguagem Oral I · Prof. Evandro Gomes',
    prova: [],
    extras: tsfQuestoes,
    resumo: {
      titulo: 'Resumo das aulas',
      subtitulo: 'Introdução e caracterização dos TSF · Transtornos fonológicos · Avaliação · Intervenção · Ciclos · Pares mínimos',
      blocos: tsf.flatMap((p) => p.blocos),
    },
    flashcards: tsfFlashcards,
  },
  {
    // Audiologia Clínica III: um arquivo por capítulo/aula; somar novos em `ac3`
    id: 'audiologia-clinica-3',
    titulo: 'Audiologia Clínica III',
    origem: 'UNIVALI · Fonoaudiologia · Audiologia Clínica III',
    prova: [],
    extras: ac3.flatMap((p) => p.questoes),
    resumo: {
      titulo: 'Resumo do material',
      subtitulo: 'Tratado de Processamento Auditivo Central · Cap. 5: Fundamentos do PAC',
      blocos: ac3.flatMap((p) => p.blocos),
    },
    flashcards: ac3.flatMap((p) => p.flashcards),
  },
]

export function buscarModulo(id: string): Modulo | undefined {
  return modulos.find((m) => m.id === id)
}
