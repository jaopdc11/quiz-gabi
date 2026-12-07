export const URL_API: string = import.meta.env.VITE_API_URL ?? 'https://quiz-gabi.api.jaopd.dev'

const CHAVE_SESSAO = 'quiz-gabi:sessao'

export function lerToken(): string | null {
  try {
    return localStorage.getItem(CHAVE_SESSAO)
  } catch {
    return null
  }
}

export function gravarToken(t: string | null): void {
  try {
    if (t === null) localStorage.removeItem(CHAVE_SESSAO)
    else localStorage.setItem(CHAVE_SESSAO, t)
  } catch {
    /* armazenamento indisponível: a sessão vale só até recarregar */
  }
}

/** status 0 = sem rede. */
export class ErroApi extends Error {
  status: number
  constructor(status: number, mensagem: string) {
    super(mensagem)
    this.name = 'ErroApi'
    this.status = status
  }
}

const ouvintesSaida = new Set<() => void>()

/** Chamado quando a API responde 401 (sessão expirada ou inválida). */
export function aoSair(fn: () => void): () => void {
  ouvintesSaida.add(fn)
  return () => {
    ouvintesSaida.delete(fn)
  }
}

export async function chamar<T>(metodo: 'GET' | 'POST' | 'PUT', caminho: string, corpo?: unknown): Promise<T> {
  const headers: Record<string, string> = {}
  const token = lerToken()
  if (token) headers.Authorization = `Bearer ${token}`
  if (corpo !== undefined) headers['Content-Type'] = 'application/json'

  let r: Response
  try {
    r = await fetch(`${URL_API}${caminho}`, {
      method: metodo,
      headers,
      body: corpo === undefined ? undefined : JSON.stringify(corpo),
    })
  } catch {
    throw new ErroApi(0, 'Sem conexão.')
  }

  let json: { status?: string; data?: T; detail?: string } | null = null
  try {
    json = await r.json()
  } catch {
    /* corpo vazio ou não-JSON */
  }

  if (r.status === 401) {
    gravarToken(null)
    ouvintesSaida.forEach((fn) => fn())
  }
  if (!r.ok || json?.status === 'error') {
    throw new ErroApi(r.status, typeof json?.detail === 'string' ? json.detail : 'Erro inesperado. Tente novamente.')
  }
  return json?.data as T
}

export async function entrar(pin: string): Promise<void> {
  const { token } = await chamar<{ token: string }>('POST', '/entrar', { pin })
  gravarToken(token)
}
