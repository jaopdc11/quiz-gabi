import { useState } from 'react'
import { Botao } from '@/components/ui'
import { entrar, ErroApi } from '@/core/api'

function mensagemDe(e: unknown): string {
  if (e instanceof ErroApi) {
    if (e.status === 0) return 'Sem conexão. Tente novamente.'
    if (e.status === 401) return 'PIN incorreto.'
    return e.message
  }
  return 'Não foi possível entrar. Tente novamente.'
}

export function Entrar({ aoEntrar }: { aoEntrar: () => void }) {
  const [pin, setPin] = useState('')
  const [erro, setErro] = useState<string | null>(null)
  const [enviando, setEnviando] = useState(false)

  async function enviar(e: React.FormEvent) {
    e.preventDefault()
    if (!pin || enviando) return
    setEnviando(true)
    setErro(null)
    try {
      await entrar(pin)
      aoEntrar()
    } catch (x) {
      setErro(mensagemDe(x))
      setPin('')
      setEnviando(false)
    }
  }

  return (
    <div className="cascata flex min-h-[80dvh] flex-col justify-center gap-8">
      <header className="flex flex-col gap-5">
        <span className="inline-flex w-fit items-center gap-2 rounded-full border border-acento/30 bg-acento-fundo/40 px-3 py-1 font-mono text-[11px] tracking-[0.2em] text-acento uppercase">
          <span className="size-1.5 animate-respirar rounded-full bg-acento" />
          acesso restrito
        </span>
        <h1 className="fonte-display text-5xl leading-[0.95] font-bold min-[400px]:text-6xl">
          Quiz<span className="text-acento">Gabi</span>
        </h1>
        <p className="max-w-md text-lg leading-relaxed text-suave">
          Informe o PIN de acesso para carregar seus módulos e sincronizar o seu progresso.
        </p>
      </header>

      <form onSubmit={enviar} className="flex flex-col gap-4 rounded-2xl border border-borda bg-superficie p-5">
        <label htmlFor="pin" className="fonte-display text-xs font-semibold tracking-[0.22em] text-suave uppercase">
          PIN
        </label>
        <input
          id="pin"
          type="password"
          inputMode="numeric"
          autoComplete="current-password"
          autoFocus
          value={pin}
          onChange={(e) => setPin(e.target.value)}
          aria-invalid={erro ? true : undefined}
          aria-describedby={erro ? 'pin-erro' : undefined}
          className={`min-h-13 w-full rounded-xl border bg-fundo px-4 font-mono text-2xl tracking-[0.4em] text-texto outline-none transition-colors focus:border-acento ${erro ? 'border-erro/60' : 'border-borda'}`}
        />
        <p id="pin-erro" role="alert" className="min-h-5 text-sm text-erro">
          {erro}
        </p>
        <Botao type="submit" disabled={!pin || enviando}>
          {enviando ? 'Entrando…' : 'Entrar'}
        </Botao>
      </form>
    </div>
  )
}
