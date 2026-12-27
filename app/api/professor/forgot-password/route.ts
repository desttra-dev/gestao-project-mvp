export const dynamic = 'force-dynamic'

import { createServiceClient } from '@/lib/supabase/service'
import { sendEmail } from '@/lib/email'
import { emailButton, emailLayout, emailNotice, esc } from '@/lib/email-layout'
import { randomBytes, createHash } from 'crypto'
import { headers } from 'next/headers'

// Rate limit: máx 3 pedidos por IP em 15 min
const attempts = new Map<string, { count: number; windowStart: number }>()

function isRateLimited(ip: string): boolean {
  const now = Date.now()
  const rec = attempts.get(ip)
  if (!rec || now - rec.windowStart > 15 * 60 * 1000) {
    attempts.set(ip, { count: 1, windowStart: now })
    return false
  }
  rec.count++
  return rec.count > 3
}

export async function POST(request: Request) {
  const headersList = await headers()
  const ip = headersList.get('x-forwarded-for')?.split(',')[0]?.trim() ?? 'unknown'
  if (isRateLimited(ip)) {
    return Response.json({ ok: true }) // silencioso — não revelar que limitamos
  }

  const { email } = await request.json()
  if (!email || typeof email !== 'string') {
    return Response.json({ error: 'Email obrigatório' }, { status: 400 })
  }

  const supabase = createServiceClient()
  const { data: professor } = await supabase
    .from('professors')
    .select('id, name, portal_email')
    .eq('portal_email', email.trim().toLowerCase())
    .maybeSingle()

  // Sempre retorna ok para não revelar se o email existe
  if (!professor) return Response.json({ ok: true })

  const rawToken  = randomBytes(32).toString('hex')
  const tokenHash = createHash('sha256').update(rawToken).digest('hex')
  const expiry    = new Date(Date.now() + 60 * 60 * 1000).toISOString() // 1 hora

  await supabase.from('professors').update({
    reset_token_hash: tokenHash,
    reset_token_exp:  expiry,
  }).eq('id', professor.id)

  const baseUrl = process.env.NEXT_PUBLIC_SITE_URL ?? 'https://gestao.desttra.com'
  const resetLink = `${baseUrl}/professor/redefinir-senha?token=${rawToken}`

  await sendEmail({
    to: professor.portal_email!,
    subject: 'Redefinição de senha — Portal Desttra',
    html: emailLayout({
      title: 'Redefinir a senha do portal',
      greeting: `Olá, ${esc(professor.name)}`,
      bodyHtml: `<p style="margin:0 0 20px;">Recebemos um pedido para trocar a senha do seu acesso ao Portal do Professor.</p>
        ${emailButton('Criar nova senha', resetLink)}
        ${emailNotice('O link vale por <strong>1 hora</strong>. Se não foi você quem pediu, ignore este e-mail: a senha continua a mesma.')}`,
    }),
  })

  return Response.json({ ok: true })
}
