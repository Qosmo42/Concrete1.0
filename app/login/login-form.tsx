'use client'

import { useActionState, useState } from 'react'
import { Eye, EyeOff, Loader2, LogIn } from 'lucide-react'
import { signInWithPassword, type LoginState } from '@/app/auth-actions'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'

export function LoginForm({ disabled }: { disabled: boolean }) {
  const [state, formAction, pending] = useActionState<LoginState, FormData>(signInWithPassword, {})
  const [showPassword, setShowPassword] = useState(false)
  const inactive = disabled || pending

  return (
    <form action={formAction} className="flex flex-col gap-4">
      {state.error && <p role="alert" className="rounded-lg border border-destructive/20 bg-destructive/5 p-3 text-sm leading-relaxed text-foreground">
        {state.error}
      </p>}

      <div className="flex flex-col gap-2">
        <Label htmlFor="email">Email</Label>
        <Input
          id="email"
          name="email"
          type="email"
          autoComplete="username"
          inputMode="email"
          autoCapitalize="none"
          spellCheck={false}
          required
          maxLength={254}
          defaultValue={state.email}
          key={state.email}
          placeholder="voce@exemplo.com"
          disabled={inactive}
          aria-invalid={state.error ? true : undefined}
          className="h-10"
        />
      </div>

      <div className="flex flex-col gap-2">
        <Label htmlFor="password">Senha</Label>
        <div className="relative">
          <Input
            id="password"
            name="password"
            type={showPassword ? 'text' : 'password'}
            autoComplete="current-password"
            required
            disabled={inactive}
            aria-invalid={state.error ? true : undefined}
            className="h-10 pr-10"
          />
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="absolute top-1/2 right-1 size-8 -translate-y-1/2 text-muted-foreground"
            onClick={() => setShowPassword((value) => !value)}
            aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'}
            aria-pressed={showPassword}
            aria-controls="password"
            disabled={disabled}
          >
            {showPassword ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
          </Button>
        </div>
      </div>

      <Button type="submit" className="h-10 w-full" disabled={inactive}>
        {pending ? <Loader2 data-icon="inline-start" className="animate-spin" aria-hidden="true" /> : <LogIn data-icon="inline-start" aria-hidden="true" />}
        {pending ? 'Entrando…' : 'Entrar'}
      </Button>
    </form>
  )
}
