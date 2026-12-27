export const dynamic = 'force-dynamic'

import { createServiceClient } from '@/lib/supabase/service'
import { sendEmail } from '@/lib/email'
import { emailButton, emailLayout, emailNotice } from '@/lib/email-layout'

// O link é nosso, e não o do Supabase: aquele só abre no navegador que fez o pedido,
// e o envio dele tem um limite baixo por hora.

// O endereço do link nunca vem livre do pedido, senão um pedido falso levaria o código a outro site
const ENDERECOS = ['https://gestao.desttraeducacao.com', 'https://gestao.desttra.com']
const JANELA = 15 * 60_000
const MAXIMO = 5
const pedidos = new Map<string, number[]>()

function passouDoLimite(chave: string): boolean {
  const agora = Date.now()
  if (pedidos.size > 1000) pedidos.clear()
  const recentes = (pedidos.get(chave) ?? []).filter(t => agora - t < JANELA)
  recentes.push(agora)
  pedidos.set(chave, recentes)
  return recentes.length > MAXIMO
}

export async function POST(request: Request) {
  const corpo = await request.json().catch(() => null) as { email?: unknown } | null
  const email = typeof corpo?.email === 'string' ? corpo.email.trim().toLowerCase() : ''
  if (!/^\S+@\S+\.\S+$/.test(email)) return Response.json({ error: 'Informe um e-mail válido.' }, { status: 400 })

  const ip = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? 'desconhecido'
  const [porIp, porEmail] = [passouDoLimite(`ip:${ip}`), passouDoLimite(`email:${email}`)]
  if (porIp || porEmail) {
    return Response.json({ error: 'Muitos pedidos seguidos. Aguarde 15 minutos.' }, { status: 429 })
  }

  const { data, error } = await createServiceClient().auth.admin.generateLink({ type: 'recovery', email })
  if (error) {
    // Não revela a quem pediu se o e-mail tem conta
    if (error.code === 'user_not_found') return Response.json({ ok: true })
    console.error('[esqueci-senha]', error.code, error.message)
    return Response.json({ error: 'Não foi possível enviar agora. Tente de novo.' }, { status: 500 })
  }

  const origem = request.headers.get('origin') ?? ''
  const base = process.env.NEXT_PUBLIC_SITE_URL ?? (ENDERECOS.includes(origem) ? origem : ENDERECOS[0])
  const link = `${base}/redefinir-senha?codigo=${encodeURIComponent(data.properties.hashed_token)}`

  const enviado = await sendEmail({
    to: email,
    subject: 'Redefinir a senha da gestão',
    html: emailLayout({
      title: 'Redefinir a senha',
      greeting: 'Olá',
      bodyHtml: `<p style="margin:0 0 20px;">Recebemos um pedido para trocar a senha da gestão da Desttra Educação.</p>
        ${emailButton('Criar nova senha', link)}
        ${emailNotice('O link vale por <strong>1 hora</strong> e só pode ser usado uma vez. Se você pediu mais de um, use o do último e-mail. Se não foi você quem pediu, ignore: a senha continua a mesma.')}`,
    }),
  })
  if (!enviado) return Response.json({ error: 'Não foi possível enviar agora. Tente de novo.' }, { status: 500 })
  return Response.json({ ok: true })
}
