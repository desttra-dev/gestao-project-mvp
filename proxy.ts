import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'
import { PORTAL_PROFESSOR_ATIVO } from '@/lib/portal-professor'
import { assinarAcesso, crmLigado, crmOrigem, ehApiCrm, ehCrm } from '@/lib/crm'

async function verifyProfessorCookie(token: string): Promise<boolean> {
  try {
    const sec = process.env.PROFESSOR_JWT_SECRET
    if (!sec) return false
    const [payload, sig] = token.split('.')
    if (!payload || !sig) return false
    const key = await crypto.subtle.importKey(
      'raw', new TextEncoder().encode(sec),
      { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']
    )
    const toB64 = (s: string) => {
      s = s.replace(/-/g, '+').replace(/_/g, '/')
      while (s.length % 4) s += '='
      return s
    }
    const sigBytes = Uint8Array.from(atob(toB64(sig)), c => c.charCodeAt(0))
    const valid = await crypto.subtle.verify('HMAC', key, sigBytes, new TextEncoder().encode(payload))
    if (!valid) return false
    const { exp } = JSON.parse(atob(toB64(payload)))
    return Date.now() < exp
  } catch {
    return false
  }
}

export async function proxy(request: NextRequest) {
  const pathname = request.nextUrl.pathname

  // ── Rotas do portal do professor ──────────────────────────────────────────
  // Só rotas /professor e /professor/* — NÃO /professores (área admin)
  const isProfessorPortal = /^\/professor(\/|$)/.test(pathname) || /^\/api\/professor(\/|$)/.test(pathname)
  // Rotas públicas do portal (sem cookie)
  const isProfessorPublic = pathname === '/professor/login'
    || pathname === '/professor/esqueci-senha'
    || pathname === '/professor/redefinir-senha'
    || pathname === '/api/professor/login'
    || pathname === '/api/professor/logout'
    || pathname === '/api/professor/forgot-password'
    || pathname === '/api/professor/reset-password'

  if (isProfessorPortal && !PORTAL_PROFESSOR_ATIVO) {
    // Vale também para quem já estava com a sessão aberta
    return pathname.startsWith('/api/')
      ? NextResponse.json({ error: 'Portal dos professores suspenso' }, { status: 403 })
      : NextResponse.rewrite(new URL('/acesso-suspenso', request.url))
  }

  if (isProfessorPortal) {
    if (isProfessorPublic) return NextResponse.next()
    const token = request.cookies.get('professor_token')?.value
    const valid = token ? await verifyProfessorCookie(token) : false
    if (!valid) {
      const url = request.nextUrl.clone()
      url.pathname = '/professor/login'
      return NextResponse.redirect(url)
    }
    return NextResponse.next()
  }

  // ── Rotas do admin (Supabase auth) ────────────────────────────────────────
  let supabaseResponse = NextResponse.next({ request })

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() { return request.cookies.getAll() },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value))
          supabaseResponse = NextResponse.next({ request })
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options)
          )
        },
      },
    }
  )

  const { data: { user } } = await supabase.auth.getUser()

  const isAuthPage  = pathname.startsWith('/login')
    || pathname.startsWith('/esqueci-senha')
    || pathname.startsWith('/redefinir-senha')
  const isPublicApi = pathname.startsWith('/api/zoom/webhook')
    || pathname.startsWith('/api/cron/')
    || pathname === '/api/esqueci-senha'
    || pathname === '/api/sair' // sair funciona mesmo com a sessão já vencida

  const telaCrm = crmLigado() && ehCrm(pathname)
  if (!user && telaCrm && ehApiCrm(pathname)) {
    return NextResponse.json({ error: 'Entre de novo' }, { status: 401 })
  }

  if (!user && !isAuthPage && !isPublicApi) {
    const url = request.nextUrl.clone()
    url.pathname = '/login'
    return NextResponse.redirect(url)
  }

  // Redefinir a senha abre mesmo com a sessão ativa, que é criada no meio da troca
  if (user && isAuthPage && !pathname.startsWith('/redefinir-senha')) {
    const url = request.nextUrl.clone()
    url.pathname = '/'
    return NextResponse.redirect(url)
  }

  // ── Telas do CRM, no mesmo endereço ───────────────────────────────────────
  if (user && telaCrm) {
    const headers = new Headers(request.headers)
    headers.set('x-gestao-acesso', assinarAcesso(user.email ?? ''))
    // O CRM não precisa (nem deve) receber a sessão da gestão
    headers.set('cookie', request.cookies.get('menu')?.value === 'fechado' ? 'menu=fechado' : 'menu=aberto')
    const resposta = NextResponse.rewrite(new URL(pathname + request.nextUrl.search, crmOrigem()), { request: { headers } })
    supabaseResponse.cookies.getAll().forEach(c => resposta.cookies.set(c))
    return resposta
  }

  return supabaseResponse
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|crm-static/|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)'],
}
