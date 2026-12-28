'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Separator } from '@/components/ui/separator'
import { toast } from 'sonner'
import { COUNTRIES, countryByCode, detectCountryFromPhone } from '@/lib/countries'
import type { Student } from '@/lib/types'

const followUpOptions = [
  { value: 'none',      label: 'Sem retorno agendado' },
  { value: 'next_week', label: 'Semana que vem' },
  { value: 'jan', label: 'Janeiro' },  { value: 'fev', label: 'Fevereiro' },
  { value: 'mar', label: 'Março' },    { value: 'abr', label: 'Abril' },
  { value: 'mai', label: 'Maio' },     { value: 'jun', label: 'Junho' },
  { value: 'jul', label: 'Julho' },    { value: 'ago', label: 'Agosto' },
  { value: 'set', label: 'Setembro' }, { value: 'out', label: 'Outubro' },
  { value: 'nov', label: 'Novembro' }, { value: 'dez', label: 'Dezembro' },
]

/** Dados da conversa do WhatsApp de onde o cadastro foi aberto. */
export type Conversa = {
  id: number; nome: string; telefone: string; pais: string
  deQuem: 'responsavel' | 'aluno'
  vendaAberta: string | null // etapa atual, quando a venda ainda não está fechada
}

const camposDaConversa = (c: Conversa, deQuem: Conversa['deQuem']) => deQuem === 'aluno'
  ? { name: c.nome, phone: c.telefone }
  : { responsible_name: c.nome, responsible_phone: c.telefone }

export function AlunoForm({ student, conversa }: { student?: Student; conversa?: Conversa }) {
  const router = useRouter()
  const supabase = createClient()
  const [loading, setLoading] = useState(false)
  const [detectedCountry, setDetectedCountry] = useState<string | null>(null)

  const [form, setForm] = useState({
    name:               student?.name ?? '',
    email:              student?.email ?? '',
    phone:              student?.phone ?? '',
    country:            student?.country ?? conversa?.pais ?? 'BR',
    status:             student?.status ?? 'ativo',
    notes:              student?.notes ?? '',
    cep:                student?.cep ?? '',
    address:            student?.address ?? '',
    responsible_name:   student?.responsible_name ?? '',
    responsible_phone:  student?.responsible_phone ?? '',
    responsible_email:  student?.responsible_email ?? '',
    responsible_cpf:    student?.responsible_cpf ?? '',
    follow_up:          student?.follow_up ?? 'none',
    follow_up_notes:    student?.follow_up_notes ?? '',
    ...(conversa && camposDaConversa(conversa, conversa.deQuem)),
  })
  const [deQuem, setDeQuem] = useState(conversa?.deQuem)
  const [fecharVenda, setFecharVenda] = useState(Boolean(conversa?.vendaAberta))
  const [cepLoading, setCepLoading] = useState(false)

  const selectedCountry = countryByCode[form.country]

  // Passa nome e telefone da conversa para o outro lado, sem apagar o que foi digitado à mão
  const trocarDeQuem = (novo: Conversa['deQuem']) => {
    if (!conversa || novo === deQuem) return
    setDeQuem(novo)
    setForm(f => {
      const r: Record<string, string> = { ...f }
      for (const [campo, valor] of Object.entries(camposDaConversa(conversa, deQuem!))) if (r[campo] === valor) r[campo] = ''
      for (const [campo, valor] of Object.entries(camposDaConversa(conversa, novo))) if (!r[campo]) r[campo] = valor
      return r as typeof f
    })
  }

  const handlePhoneChange = (phone: string) => {
    setForm(f => ({ ...f, phone }))
    const detected = detectCountryFromPhone(phone)
    if (detected) {
      setDetectedCountry(detected)
    } else {
      setDetectedCountry(null)
    }
  }

  const handleCepChange = async (cep: string) => {
    const digits = cep.replace(/\D/g, '')
    setForm(f => ({ ...f, cep }))
    if (digits.length === 8) {
      setCepLoading(true)
      try {
        const res = await fetch(`https://viacep.com.br/ws/${digits}/json/`)
        const data = await res.json()
        if (!data.erro) {
          const parts = [data.logradouro, data.bairro, data.localidade, data.uf].filter(Boolean)
          setForm(f => ({ ...f, cep, address: parts.join(', ') }))
        }
      } catch { /* ignora */ } finally {
        setCepLoading(false)
      }
    }
  }

  const applyDetectedCountry = () => {
    if (detectedCountry) {
      setForm(f => ({ ...f, country: detectedCountry as import('@/lib/types').Country }))
      setDetectedCountry(null)
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true)

    const payload = {
      name:               form.name,
      email:              form.email || null,
      phone:              form.phone || null,
      country:            form.country,
      status:             form.status,
      active:             form.status === 'ativo',
      notes:              form.notes || null,
      cep:                form.cep || null,
      address:            form.address || null,
      responsible_name:   form.responsible_name || null,
      responsible_phone:  form.responsible_phone || null,
      responsible_email:  form.responsible_email || null,
      responsible_cpf:    form.responsible_cpf || null,
      follow_up:          form.follow_up,
      follow_up_notes:    form.follow_up_notes || null,
    }

    let error
    if (student) {
      ({ error } = await supabase.from('students').update(payload).eq('id', student.id))
    } else {
      ({ error } = await supabase.from('students').insert(payload))
    }

    if (error) { setLoading(false); toast.error('Erro ao salvar aluno: ' + error.message); return }

    if (conversa) {
      let fechou = true
      if (fecharVenda) {
        fechou = await fetch(`/api/inbox/conversations/${conversa.id}/fechar`, { method: 'POST' }).then(r => r.ok, () => false)
      }
      if (fechou) toast.success('Aluno cadastrado!')
      else toast.warning('Aluno cadastrado, mas a venda não foi marcada como fechada. Mude a etapa em Vendas.')
      // Conversas é tela do CRM: precisa de carregamento completo. A pausa deixa ler o aviso.
      setTimeout(() => window.location.assign(`/conversas?c=${conversa.id}`), fechou ? 800 : 4000)
      return
    }

    setLoading(false)
    toast.success(student ? 'Aluno atualizado!' : 'Aluno cadastrado!')
    router.push('/alunos')
    router.refresh()
  }

  return (
    <form onSubmit={handleSubmit}>
      <Card className="max-w-2xl">
        <CardHeader>
          <CardTitle className="text-h2">{student ? 'Editar Aluno' : 'Novo Aluno'}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-6">

          {conversa && (
            <fieldset className="rounded-lg border border-gray-200 bg-gray-50 p-4 space-y-3">
              <legend className="sr-only">Dados da conversa</legend>
              <p className="text-sm text-gray-700">O WhatsApp desta conversa{conversa.telefone && ` (${conversa.telefone})`} é de quem?</p>
              <div className="flex flex-wrap gap-x-6 gap-y-2">
                {([['responsavel', 'Do responsável'], ['aluno', 'Do próprio aluno']] as const).map(([valor, nome]) => (
                  <label key={valor} className="flex items-center gap-2 text-sm text-gray-900">
                    <input type="radio" name="deQuem" checked={deQuem === valor} onChange={() => trocarDeQuem(valor)} />
                    {nome}
                  </label>
                ))}
              </div>
              {conversa.vendaAberta && (
                <label className="flex items-start gap-2 border-t border-gray-200 pt-3 text-sm text-gray-900">
                  <input type="checkbox" className="mt-1" checked={fecharVenda} onChange={e => setFecharVenda(e.target.checked)} />
                  <span>Marcar a venda como fechada <span className="block text-xs text-gray-500">Hoje ela está em “{conversa.vendaAberta}”.</span></span>
                </label>
              )}
            </fieldset>
          )}

          {/* Dados principais */}
          <div className="space-y-4">
            <p className="text-label uppercase tracking-wider" style={{ color: '#1d4f8f' }}>Dados do Aluno</p>

            <div className="space-y-2">
              <Label htmlFor="name">Nome *</Label>
              <Input id="name" value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} required />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="email">E-mail</Label>
                <Input id="email" type="email" value={form.email} onChange={e => setForm(f => ({ ...f, email: e.target.value }))} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="phone">Telefone / WhatsApp</Label>
                <div className="space-y-1">
                  <Input
                    id="phone"
                    value={form.phone}
                    onChange={e => handlePhoneChange(e.target.value)}
                    placeholder="+55 11 99999-9999"
                  />
                  {detectedCountry && detectedCountry !== form.country && (
                    <button
                      type="button"
                      onClick={applyDetectedCountry}
                      className="text-xs px-2 py-1 rounded-md transition-colors"
                      style={{ backgroundColor: '#eaf2fc', color: '#1d4f8f' }}
                    >
                      {countryByCode[detectedCountry]?.flag} Detectado: {countryByCode[detectedCountry]?.name} — aplicar?
                    </button>
                  )}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>País</Label>
                <Select value={form.country} onValueChange={v => { if (v) setForm(f => ({ ...f, country: v })) }}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {COUNTRIES.map(c => (
                      <SelectItem key={c.code} value={c.code}>
                        {c.flag} {c.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {selectedCountry && (
                  <p className="text-xs" style={{ color: '#6b7280' }}>
                    Moeda: {selectedCountry.currencySymbol} {selectedCountry.currency}
                  </p>
                )}
              </div>
              <div className="space-y-2">
                <Label>Status</Label>
                <Select value={form.status} onValueChange={v => { if (v) setForm(f => ({ ...f, status: v as any })) }}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ativo">✅ Ativo</SelectItem>
                    <SelectItem value="suspenso">⏸️ Suspenso</SelectItem>
                    <SelectItem value="cancelado">❌ Cancelado</SelectItem>
                    <SelectItem value="experimento">🔍 Experimento</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="space-y-2">
                <Label htmlFor="cep">CEP</Label>
                <div className="relative">
                  <Input
                    id="cep"
                    value={form.cep}
                    onChange={e => handleCepChange(e.target.value)}
                    placeholder="00000-000"
                    maxLength={9}
                  />
                  {cepLoading && (
                    <span className="absolute right-2 top-1/2 -translate-y-1/2 text-xs" style={{ color: '#6b7280' }}>
                      buscando...
                    </span>
                  )}
                </div>
              </div>
              <div className="col-span-2 space-y-2">
                <Label htmlFor="address">Endereço</Label>
                <Input
                  id="address"
                  value={form.address}
                  onChange={e => setForm(f => ({ ...f, address: e.target.value }))}
                  placeholder="Rua, número, bairro, cidade"
                />
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="notes">Observações</Label>
              <Textarea id="notes" value={form.notes} onChange={e => setForm(f => ({ ...f, notes: e.target.value }))} rows={2} />
            </div>
          </div>

          <Separator />

          {/* Responsável */}
          <div className="space-y-4">
            <p className="text-label uppercase tracking-wider" style={{ color: '#1d4f8f' }}>Responsável</p>
            <div className="space-y-2">
              <Label htmlFor="responsible_name">Nome do Responsável</Label>
              <Input id="responsible_name" value={form.responsible_name}
                onChange={e => setForm(f => ({ ...f, responsible_name: e.target.value }))}
                placeholder="Deixe em branco se o aluno é o próprio responsável" />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="responsible_phone">WhatsApp do Responsável</Label>
                <Input id="responsible_phone" value={form.responsible_phone}
                  onChange={e => setForm(f => ({ ...f, responsible_phone: e.target.value }))} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="responsible_email">E-mail do Responsável</Label>
                <Input id="responsible_email" type="email" value={form.responsible_email}
                  onChange={e => setForm(f => ({ ...f, responsible_email: e.target.value }))} />
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="responsible_cpf">CPF do Responsável</Label>
              <Input
                id="responsible_cpf"
                value={form.responsible_cpf}
                onChange={e => setForm(f => ({ ...f, responsible_cpf: e.target.value }))}
                placeholder="000.000.000-00"
                maxLength={14}
              />
            </div>
          </div>

          <Separator />

          {/* Retorno */}
          <div className="space-y-4">
            <p className="text-label uppercase tracking-wider" style={{ color: '#1d4f8f' }}>Voltar a Entrar em Contato</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>Quando retornar</Label>
                <Select value={form.follow_up} onValueChange={v => { if (v) setForm(f => ({ ...f, follow_up: v as any })) }}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {followUpOptions.map(o => (
                      <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="follow_up_notes">Motivo / Observação</Label>
                <Input id="follow_up_notes" value={form.follow_up_notes}
                  onChange={e => setForm(f => ({ ...f, follow_up_notes: e.target.value }))}
                  placeholder="Ex: viagem, aguardando retorno..." />
              </div>
            </div>
          </div>

          <div className="flex gap-3 pt-2">
            <Button type="submit" disabled={loading}>
              {loading ? 'Salvando...' : 'Salvar'}
            </Button>
            <Button type="button" variant="outline" onClick={() => router.back()}>Cancelar</Button>
          </div>
        </CardContent>
      </Card>
    </form>
  )
}
