/*
 * Dobra do progresso, espelho de app/progresso/dobra.py da API:
 * estado = base + eventos reaplicados em ordem (instante de `em`, id).
 */

export type SecaoId = 'prova' | 'extras'
export type Veredito = 'sabia' | 'nao'

export interface SecaoEstado {
  dominadas: string[]
  erros: string[]
  recorde: number
}

export interface Estado {
  secoes: Record<string, Partial<Record<SecaoId, SecaoEstado>>>
  cards: Record<string, Record<string, Veredito>>
  lidos: Record<string, string[]>
}

export type Evento =
  | { id: string; em: string; tipo: 'resposta'; payload: { modulo: string; secao: SecaoId; questao: string; acertou: boolean } }
  | { id: string; em: string; tipo: 'pontos'; payload: { modulo: string; secao: SecaoId; pontos: number } }
  | { id: string; em: string; tipo: 'zerar_secao'; payload: { modulo: string; secao: SecaoId } }
  | { id: string; em: string; tipo: 'card'; payload: { modulo: string; card: string; veredito: Veredito } }
  | { id: string; em: string; tipo: 'zerar_cards'; payload: { modulo: string } }
  | { id: string; em: string; tipo: 'lido'; payload: { modulo: string; topico: string; lido: boolean } }

export type TipoEvento = Evento['tipo']
export type PayloadDe<T extends TipoEvento> = Extract<Evento, { tipo: T }>['payload']

export function vazio(): Estado {
  return { secoes: {}, cards: {}, lidos: {} }
}

const SECOES: SecaoId[] = ['prova', 'extras']

interface SecaoConj {
  dominadas: Set<string>
  erros: Set<string>
  recorde: number
}
interface Interno {
  secoes: Map<string, Map<string, SecaoConj>>
  cards: Map<string, Map<string, Veredito>>
  lidos: Map<string, Set<string>>
}

function paraInterno(base: Partial<Estado> | null | undefined): Interno {
  const e: Interno = { secoes: new Map(), cards: new Map(), lidos: new Map() }
  for (const [mod, secoes] of Object.entries(base?.secoes ?? {})) {
    for (const [sec, d] of Object.entries(secoes ?? {})) {
      if (!d) continue
      if (!e.secoes.has(mod)) e.secoes.set(mod, new Map())
      e.secoes.get(mod)!.set(sec, {
        dominadas: new Set(d.dominadas ?? []),
        erros: new Set(d.erros ?? []),
        recorde: Math.trunc(d.recorde ?? 0),
      })
    }
  }
  for (const [mod, cards] of Object.entries(base?.cards ?? {})) e.cards.set(mod, new Map(Object.entries(cards ?? {})))
  for (const [mod, t] of Object.entries(base?.lidos ?? {})) e.lidos.set(mod, new Set(t ?? []))
  return e
}

const ord = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0)

function paraEstado(e: Interno): Estado {
  const saida = vazio()
  for (const [mod, secoes] of e.secoes) {
    for (const [sec, d] of secoes) {
      if (d.dominadas.size || d.erros.size || d.recorde) {
        saida.secoes[mod] ??= {}
        saida.secoes[mod][sec as SecaoId] = {
          dominadas: [...d.dominadas].sort(ord),
          erros: [...d.erros].sort(ord),
          recorde: d.recorde,
        }
      }
    }
  }
  for (const mod of [...e.cards.keys()].sort(ord)) {
    const c = e.cards.get(mod)!
    if (c.size) saida.cards[mod] = Object.fromEntries([...c].sort(([a], [b]) => ord(a, b)))
  }
  for (const mod of [...e.lidos.keys()].sort(ord)) {
    const t = e.lidos.get(mod)!
    if (t.size) saida.lidos[mod] = [...t].sort(ord)
  }
  return saida
}

function secaoDe(e: Interno, modulo: string, secao: string): SecaoConj {
  if (!e.secoes.has(modulo)) e.secoes.set(modulo, new Map())
  const m = e.secoes.get(modulo)!
  if (!m.has(secao)) m.set(secao, { dominadas: new Set(), erros: new Set(), recorde: 0 })
  return m.get(secao)!
}

function aplicar(e: Interno, ev: Evento): void {
  switch (ev.tipo) {
    case 'resposta': {
      const p = ev.payload
      const s = secaoDe(e, p.modulo, p.secao)
      if (p.acertou) {
        s.dominadas.add(p.questao)
        s.erros.delete(p.questao)
      } else s.erros.add(p.questao)
      break
    }
    case 'pontos': {
      const p = ev.payload
      const s = secaoDe(e, p.modulo, p.secao)
      s.recorde = Math.max(s.recorde, Math.trunc(p.pontos))
      break
    }
    case 'zerar_secao':
      e.secoes.get(ev.payload.modulo)?.delete(ev.payload.secao)
      break
    case 'card': {
      const p = ev.payload
      if (!e.cards.has(p.modulo)) e.cards.set(p.modulo, new Map())
      e.cards.get(p.modulo)!.set(p.card, p.veredito)
      break
    }
    case 'zerar_cards':
      e.cards.delete(ev.payload.modulo)
      break
    case 'lido': {
      const p = ev.payload
      if (!e.lidos.has(p.modulo)) e.lidos.set(p.modulo, new Set())
      const t = e.lidos.get(p.modulo)!
      if (p.lido) t.add(p.topico)
      else t.delete(p.topico)
      break
    }
  }
}

function instante(em: string): number {
  const t = Date.parse(em)
  return Number.isNaN(t) ? 0 : t
}

/** Ordem de reprodução: instante de `em`, depois id como texto minúsculo. */
function comparar(a: Evento, b: Evento): number {
  return instante(a.em) - instante(b.em) || ord(String(a.id).toLowerCase(), String(b.id).toLowerCase())
}

export function dobrar(base: Estado, eventos: Evento[]): Estado {
  const e = paraInterno(base)
  for (const ev of [...eventos].sort(comparar)) aplicar(e, ev)
  return paraEstado(e)
}

/** Converte os três valores do localStorage antigo em Estado. */
export function doAntigo(snapshot: { progresso?: unknown; cards?: unknown; lidos?: unknown }): Estado {
  const e: Interno = { secoes: new Map(), cards: new Map(), lidos: new Map() }
  const obj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x)
  const strs = (x: unknown): string[] => (Array.isArray(x) ? x.filter((v): v is string => typeof v === 'string') : [])

  if (obj(snapshot.progresso)) {
    for (const [mod, secoes] of Object.entries(snapshot.progresso)) {
      if (!obj(secoes)) continue
      for (const sec of SECOES) {
        const d = secoes[sec]
        if (!obj(d)) continue
        const r = d.recorde
        if (!e.secoes.has(mod)) e.secoes.set(mod, new Map())
        e.secoes.get(mod)!.set(sec, {
          dominadas: new Set(strs(d.dominadas)),
          erros: new Set(strs(d.erros)),
          recorde: typeof r === 'number' && Number.isInteger(r) && r > 0 ? r : 0,
        })
      }
    }
  }
  if (obj(snapshot.cards)) {
    for (const [mod, cards] of Object.entries(snapshot.cards)) {
      if (!obj(cards)) continue
      const m = new Map<string, Veredito>()
      for (const [c, v] of Object.entries(cards)) if (v === 'sabia' || v === 'nao') m.set(c, v)
      e.cards.set(mod, m)
    }
  }
  if (obj(snapshot.lidos)) {
    for (const [mod, t] of Object.entries(snapshot.lidos)) if (Array.isArray(t)) e.lidos.set(mod, new Set(strs(t)))
  }
  return paraEstado(e)
}

export function juntarBase(a: Estado, b: Estado): Estado {
  const j = paraInterno(a)
  const n = paraInterno(b)
  for (const [mod, secoes] of n.secoes) {
    for (const [sec, d] of secoes) {
      const s = secaoDe(j, mod, sec)
      d.dominadas.forEach((x) => s.dominadas.add(x))
      d.erros.forEach((x) => s.erros.add(x))
      s.recorde = Math.max(s.recorde, d.recorde)
    }
  }
  for (const [mod, cards] of n.cards) {
    if (!j.cards.has(mod)) j.cards.set(mod, new Map())
    const alvo = j.cards.get(mod)!
    for (const [c, v] of cards) if (!alvo.has(c)) alvo.set(c, v)
  }
  for (const [mod, t] of n.lidos) {
    if (!j.lidos.has(mod)) j.lidos.set(mod, new Set())
    t.forEach((x) => j.lidos.get(mod)!.add(x))
  }
  return paraEstado(j)
}
