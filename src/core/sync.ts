import { chamar, ErroApi, lerToken } from './api'
import { doAntigo, dobrar, type Estado, type Evento, juntarBase, type PayloadDe, type TipoEvento, vazio } from './estado'

/*
 * Progresso local-first: o estado do servidor fica em cache, os eventos ainda
 * não enviados ficam numa fila, e o que a tela mostra é a dobra dos dois.
 */

export const CHAVE_ESTADO = 'quiz-gabi:estado:v1'
export const CHAVE_FILA = 'quiz-gabi:fila:v1'
export const CHAVE_SYNC = 'quiz-gabi:sync'
/** Eventos que o servidor recusou (400/422): guardados, nunca reenviados sozinhos. */
export const CHAVE_REJEITADOS = 'quiz-gabi:rejeitados:v1'
const CHAVES_ANTIGAS = ['quiz-gabi:v1', 'quiz-gabi:cards:v1', 'quiz-gabi:lidos:v1'] as const

const LOTE = 500
const ESPERA_MS = 1500

function ler(chave: string): string | null {
  try {
    return localStorage.getItem(chave)
  } catch {
    return null
  }
}

function gravar(chave: string, valor: string | null): void {
  try {
    if (valor === null) localStorage.removeItem(chave)
    else localStorage.setItem(chave, valor)
  } catch {
    /* sem armazenamento: o progresso vale só até recarregar */
  }
}

function json<T>(bruto: string | null): T | null {
  if (bruto === null) return null
  try {
    return JSON.parse(bruto) as T
  } catch {
    return null
  }
}

/* ── Ouvintes ─────────────────────────────────────────────────────────── */

const ouvintes = new Set<() => void>()
let versao = 0

export function assinar(fn: () => void): () => void {
  ouvintes.add(fn)
  return () => {
    ouvintes.delete(fn)
  }
}

export function versaoProgresso(): number {
  return versao
}

export function notificar(): void {
  versao += 1
  ouvintes.forEach((fn) => fn())
}

/* ── Fila e cache ─────────────────────────────────────────────────────── */

export function lerFila(): Evento[] {
  const f = json<Evento[]>(ler(CHAVE_FILA))
  return Array.isArray(f) ? f : []
}

function gravarFila(f: Evento[]): void {
  gravar(CHAVE_FILA, f.length ? JSON.stringify(f) : null)
}

export function lerEstadoCache(): Estado {
  return json<Estado>(ler(CHAVE_ESTADO)) ?? vazio()
}

/** Troca o estado em cache (resposta do servidor) e avisa a tela. */
export function gravarEstadoCache(e: Estado): void {
  gravar(CHAVE_ESTADO, JSON.stringify(e))
  notificar()
}

export function marcarMigrado(): void {
  gravar(CHAVE_SYNC, 'true')
  notificar()
}

function baseLocal(): Estado {
  const cache = lerEstadoCache()
  if (ler(CHAVE_SYNC) === 'true') return cache
  const antigo = doAntigo({
    progresso: json(ler(CHAVES_ANTIGAS[0])),
    cards: json(ler(CHAVES_ANTIGAS[1])),
    lidos: json(ler(CHAVES_ANTIGAS[2])),
  })
  return juntarBase(cache, antigo)
}

let memo: { chave: string; estado: Estado } | null = null

/** Estado mostrado: cache do servidor (+ localStorage antigo, se ainda não migrou) + fila. */
export function estadoLocal(): Estado {
  // a UI lê isto uma vez por linha: só refaz a dobra quando algo de fato mudou
  const chave = JSON.stringify([ler(CHAVE_ESTADO), ler(CHAVE_FILA), ler(CHAVE_SYNC), ...CHAVES_ANTIGAS.map(ler)])
  if (memo?.chave === chave) return memo.estado
  const estado = dobrar(baseLocal(), lerFila())
  memo = { chave, estado }
  return estado
}

let ultimoEm = 0

export function enfileirar<T extends TipoEvento>(tipo: T, payload: PayloadDe<T>): void {
  const fila = lerFila()
  // dois eventos no mesmo milissegundo desempatariam por id aleatório e a ordem
  // em que ela agiu se perderia: cada evento sai pelo menos 1 ms depois do anterior
  const ultimo = Math.max(ultimoEm, ...fila.map((e) => Date.parse(e.em) || 0))
  ultimoEm = Math.max(Date.now(), ultimo + 1)
  const ev = { id: crypto.randomUUID(), em: new Date(ultimoEm).toISOString(), tipo, payload } as Evento
  gravarFila([...fila, ev])
  agendar()
  notificar()
}

/* ── Envio ────────────────────────────────────────────────────────────── */

let temporizador: ReturnType<typeof setTimeout> | null = null

function agendar(): void {
  if (temporizador !== null) clearTimeout(temporizador)
  temporizador = setTimeout(() => {
    temporizador = null
    void sincronizar()
  }, ESPERA_MS)
}

/** Uma chamada de rede por vez: uma leitura que começou antes de um envio não sobrescreve o estado mais novo. */
let cadeia: Promise<unknown> | null = null

export function emSerie<T>(fn: () => Promise<T>): Promise<T> {
  // ocioso: começa já (o envio lê a fila neste instante, não um tick depois)
  const p = cadeia ? cadeia.then(fn, fn) : fn()
  const marca: Promise<unknown> = p.then(
    () => undefined,
    () => undefined,
  )
  cadeia = marca
  void marca.then(() => {
    if (cadeia === marca) cadeia = null
  })
  return p
}

let emVoo: Promise<void> | null = null

export function sincronizar(): Promise<void> {
  if (emVoo) return emVoo
  emVoo = emSerie(enviar).finally(() => {
    emVoo = null
  })
  return emVoo
}

function rejeitar(e: Evento): void {
  const atuais = json<Evento[]>(ler(CHAVE_REJEITADOS))
  gravar(CHAVE_REJEITADOS, JSON.stringify([...(Array.isArray(atuais) ? atuais : []), e]))
  gravarFila(lerFila().filter((x) => x.id !== e.id))
  notificar()
}

/** Manda o lote; se o servidor o recusar (400/422), divide ao meio até isolar os eventos ruins. */
async function enviarLote(lote: Evento[]): Promise<void> {
  try {
    const { estado } = await chamar<{ aceitos: number; estado: Estado }>('POST', '/progresso/eventos', { eventos: lote })
    // tira só os ids enviados: o que entrou na fila durante o envio fica
    const enviados = new Set(lote.map((e) => e.id))
    gravarFila(lerFila().filter((e) => !enviados.has(e.id)))
    gravar(CHAVE_ESTADO, JSON.stringify(estado))
    notificar()
  } catch (e) {
    if (!(e instanceof ErroApi) || (e.status !== 400 && e.status !== 422)) throw e
    if (lote.length === 1) {
      rejeitar(lote[0]!)
      return
    }
    const meio = Math.ceil(lote.length / 2)
    await enviarLote(lote.slice(0, meio))
    await enviarLote(lote.slice(meio))
  }
}

async function enviar(): Promise<void> {
  if (!lerToken()) return
  const lote = lerFila().slice(0, LOTE)
  if (lote.length === 0) return
  try {
    await enviarLote(lote)
    if (lerFila().length) agendar()
  } catch {
    /* sem rede, sessão vencida ou erro do servidor: a fila fica para a próxima */
  }
}

export function puxar(): Promise<void> {
  return emSerie(async () => {
    gravarEstadoCache(await chamar<Estado>('GET', '/progresso'))
  })
}

export function iniciarSync(): () => void {
  const aoVoltar = () => void sincronizar()
  const aoVer = () => {
    if (document.visibilityState === 'visible') void sincronizar()
  }
  window.addEventListener('online', aoVoltar)
  document.addEventListener('visibilitychange', aoVer)
  return () => {
    window.removeEventListener('online', aoVoltar)
    document.removeEventListener('visibilitychange', aoVer)
  }
}
