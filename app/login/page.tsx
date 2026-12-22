import type { Metadata } from 'next'
import Image from 'next/image'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card'
import { isAuthConfigured } from '@/lib/auth/config'
import { getSession } from '@/lib/auth/session'
import { LoginForm } from '@/app/login/login-form'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Entrar — Blepi Inbox',
  robots: { index: false, follow: false },
}

export default async function LoginPage() {
  const authConfigured = isAuthConfigured()
  if (authConfigured && await getSession()) redirect('/')

  return (
    <main className="flex min-h-screen items-center justify-center bg-background px-5 py-10 text-foreground">
      <div className="w-full max-w-md">
        <Link href="/login" className="mx-auto mb-8 block w-fit rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <Image src="/logo-inbox-blepi.webp" alt="Blepi Inbox" width={640} height={306} priority className="h-auto w-56 sm:w-64" />
        </Link>

        <Card className="shadow-sm">
          <CardHeader>
            <CardTitle className="text-xl">Entre no seu espaço</CardTitle>
            <CardDescription>Use seu email e senha de administrador para acessar o Blepi Inbox.</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            {!authConfigured && <p role="status" className="rounded-lg border border-border bg-muted/50 p-3 text-sm leading-relaxed text-muted-foreground">
              O login ainda não está configurado. Defina os emails, os hashes de senha dos administradores e o segredo de sessão no ambiente do servidor.
            </p>}
            <LoginForm disabled={!authConfigured} />
          </CardContent>
          <CardFooter className="justify-center border-t border-border text-center text-xs leading-relaxed text-muted-foreground">
            O acesso é restrito aos administradores do Blepi Inbox.
          </CardFooter>
        </Card>
      </div>
    </main>
  )
}
