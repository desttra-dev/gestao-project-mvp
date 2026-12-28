'use client'

import { useEffect, useState } from 'react'
import { AlunoForm, type Conversa } from '@/components/forms/aluno-form'
import { COUNTRIES, detectCountryFromPhone } from '@/lib/countries'
import { telefoneLegivel } from '@/lib/telefone'

/** Cadastro aberto pela tela de Conversas. O endereço leva só o número da conversa, nunca nome ou telefone. */
export function AlunoDaConversa({ id }: { id: number }) {
  const [conversa, setConversa] = useState<Conversa | 'erro' | null>(null)

  useEffect(() => {
    let vivo = true
    buscar(id).catch(() => 'erro' as const).then(c => { if (vivo) setConversa(c) })
    return () => { vivo = false }
  }, [id])

  if (!conversa) return <p className="text-sm text-gray-500">Buscando os dados da conversa…</p>
  if (conversa === 'erro') return (
    <div className="space-y-4">
      <p className="text-sm text-amber-700 bg-amber-50 px-3 py-2 rounded-md max-w-2xl">
        Não deu para buscar os dados da conversa. Preencha o cadastro à mão, com o telefone do WhatsApp.
      </p>
      <AlunoForm />
    </div>
  )
  return <AlunoForm conversa={conversa} />
}

// Resposta do CRM: ConversationDetail, em src/lib/inbox-queries.ts de lá
async function buscar(id: number): Promise<Conversa> {
  const res = await fetch(`/api/inbox/conversations/${id}`, { cache: 'no-store' })
  if (!res.ok) throw new Error(String(res.status))
  const c = (await res.json()).conversation as {
    title: string; phone: string | null; kind: string; lead: { stage: string; kind: string } | null
  }
  const mais = c.phone ? `+${c.phone}` : ''
  return {
    id,
    // Contato sem nome aparece no CRM como "WhatsApp 5511..."
    nome: /^WhatsApp \d+$/.test(c.title) ? '' : c.title,
    telefone: c.phone ? telefoneLegivel(c.phone) : '',
    pais: detectCountryFromPhone(mais) ?? COUNTRIES.find(p => mais.startsWith(p.dialCode))?.code ?? 'BR',
    deQuem: c.kind === 'aluno' ? 'aluno' : 'responsavel',
    vendaAberta: c.lead && c.lead.kind !== 'won' ? c.lead.stage : null,
  }
}
