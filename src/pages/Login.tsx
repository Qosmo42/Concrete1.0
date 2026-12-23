import { useState } from 'react'
import { LogIn } from 'lucide-react'
import { useAuth } from '../lib/auth'
import { DEMO_MODE, supabase } from '../lib/supabase'
import { PARTNERS } from '../config/partners'
import { Field } from '../components/ui'

type Mode = 'entrar' | 'primeiro' | 'esqueci'

export function Login() {
  const { signIn, signUp, resetPassword } = useAuth()
  const [mode, setMode] = useState<Mode>('entrar')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [err, setErr] = useState('')
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setErr('')
    setMsg('')
    setBusy(true)
    try {
      if (mode === 'entrar') await signIn(email.trim(), password)
      if (mode === 'primeiro') {
        const m = await signUp(email.trim(), password)
        if (m) setMsg(m)
      }
      if (mode === 'esqueci') {
        await resetPassword(email.trim())
        setMsg('Se o e-mail for de um sócio, você vai receber um link para criar uma nova senha.')
      }
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Erro ao entrar')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="login">
      <div className="login-art">
        <div className="lines" />
        <img src="/logo-full-t.png" alt="3Sure — Tecnologia e Inovação" />
        <p className="quote">Tecnologia, inovação e estratégia para transformar ideias em resultados.</p>
      </div>
      <div className="login-panel">
        <div className="login-box">
          <h1 className="gold-text">
            {mode === 'entrar' ? 'Área dos sócios' : mode === 'primeiro' ? 'Primeiro acesso' : 'Recuperar senha'}
          </h1>
          <p className="text-2" style={{ marginTop: 0 }}>
            {mode === 'entrar' && 'Acesso exclusivo para Guilherme, Eduardo e João Pedro.'}
            {mode === 'primeiro' && 'Crie sua senha usando o seu e-mail de sócio.'}
            {mode === 'esqueci' && 'Enviaremos um link para você definir uma nova senha.'}
          </p>

          {DEMO_MODE && mode === 'entrar' && (
            <div className="alert info" style={{ marginBottom: 16 }}>
              <b>Modo demonstração</b> — escolha um sócio para entrar (sem senha).
              <div className="chips" style={{ marginTop: 10 }}>
                {PARTNERS.map((p) => (
                  <button key={p.id} type="button" className="chip" onClick={() => signIn(p.email, '')}>
                    {p.short}
                  </button>
                ))}
              </div>
            </div>
          )}

          <form className="form" onSubmit={submit}>
            <Field label="E-mail">
              <input type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
            </Field>
            {mode !== 'esqueci' && (
              <Field label={mode === 'primeiro' ? 'Crie uma senha (mín. 6 caracteres)' : 'Senha'}>
                <input
                  type="password"
                  autoComplete={mode === 'primeiro' ? 'new-password' : 'current-password'}
                  required={!DEMO_MODE}
                  minLength={DEMO_MODE ? 0 : 6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </Field>
            )}
            {err && <div className="alert bad">{err}</div>}
            {msg && <div className="alert ok">{msg}</div>}
            <button className="btn primary" disabled={busy} style={{ padding: '12px 16px' }}>
              <LogIn size={17} />
              {busy ? 'Aguarde…' : mode === 'entrar' ? 'Entrar' : mode === 'primeiro' ? 'Criar minha conta' : 'Enviar link'}
            </button>
          </form>

          <div className="row wrap" style={{ justifyContent: 'space-between', marginTop: 18 }}>
            {mode !== 'entrar' ? (
              <button className="btn ghost sm" onClick={() => setMode('entrar')}>
                ← Voltar para o login
              </button>
            ) : (
              <>
                <button className="btn ghost sm" onClick={() => setMode('primeiro')}>
                  Primeiro acesso
                </button>
                <button className="btn ghost sm" onClick={() => setMode('esqueci')}>
                  Esqueci a senha
                </button>
              </>
            )}
          </div>
          <div className="tagline" style={{ marginTop: 40 }}>
            Tecnologia e inovação
          </div>
        </div>
      </div>
    </div>
  )
}

/** Tela aberta pelo link de recuperação de senha */
export function NewPassword() {
  const [pw, setPw] = useState('')
  const [msg, setMsg] = useState('')
  const [err, setErr] = useState('')
  return (
    <div className="login">
      <div className="login-art">
        <div className="lines" />
        <img src="/logo-full-t.png" alt="3Sure" />
      </div>
      <div className="login-panel">
        <form
          className="login-box form"
          onSubmit={async (e) => {
            e.preventDefault()
            setErr('')
            const { error } = await supabase!.auth.updateUser({ password: pw })
            if (error) setErr(error.message)
            else {
              setMsg('Senha atualizada! Redirecionando…')
              setTimeout(() => (window.location.href = '/'), 1200)
            }
          }}
        >
          <h1 className="gold-text">Nova senha</h1>
          <Field label="Nova senha (mín. 6 caracteres)">
            <input type="password" minLength={6} required value={pw} onChange={(e) => setPw(e.target.value)} />
          </Field>
          {err && <div className="alert bad">{err}</div>}
          {msg && <div className="alert ok">{msg}</div>}
          <button className="btn primary">Salvar senha</button>
        </form>
      </div>
    </div>
  )
}
