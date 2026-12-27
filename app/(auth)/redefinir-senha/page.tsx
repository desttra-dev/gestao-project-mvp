'use client'

import { useState, Suspense } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'
import { GraduationCap, Eye, EyeOff } from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'

function ResetForm() {
  const supabase = createClient()
  const router   = useRouter()
  const codigo   = useSearchParams().get('codigo')

  const [password, setPassword]   = useState('')
  const [confirm, setConfirm]     = useState('')
  const [showPw, setShowPw]       = useState(false)
  const [loading, setLoading]     = useState(false)
  const [error, setError]         = useState('')
  const [success, setSuccess]     = useState(false)
  const [validado, setValidado]   = useState(false) // o código só vale uma vez
  const [invalido, setInvalido]   = useState(!codigo)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    if (password !== confirm) { setError('As senhas não conferem'); return }
    if (password.length < 6)  { setError('Senha deve ter pelo menos 6 caracteres'); return }
    setLoading(true)
    // O código é gasto só aqui, ao salvar: programas que abrem links de e-mail sozinhos não o estragam
    if (!validado) {
      const { error: erroCodigo } = await supabase.auth.verifyOtp({ type: 'recovery', token_hash: codigo! })
      if (erroCodigo) {
        // Sem status 4xx é falha de rede: o código continua valendo
        if (erroCodigo.status && erroCodigo.status >= 400 && erroCodigo.status < 500 && erroCodigo.status !== 429) setInvalido(true)
        else setError('Não foi possível salvar agora. Tente de novo.')
        setLoading(false)
        return
      }
      setValidado(true)
    }
    const { error: erroSenha } = await supabase.auth.updateUser({ password })
    if (erroSenha) {
      setError(
        erroSenha.code === 'same_password' ? 'A nova senha precisa ser diferente da atual.'
        : erroSenha.code === 'weak_password' ? 'Senha fraca. Use uma mais longa, com letras e números.'
        : 'Não foi possível salvar agora. Tente de novo.')
      setLoading(false)
      return
    }
    setSuccess(true)
    setTimeout(() => router.push('/'), 2000)
  }

  return (
    <CardContent>
      {success ? (
        <div className="space-y-4 text-center">
          <p className="text-4xl">✅</p>
          <p className="text-gray-700 font-semibold">Senha redefinida com sucesso!</p>
          <p className="text-sm text-gray-500">Redirecionando para o painel...</p>
        </div>
      ) : invalido ? (
        <div className="space-y-4 text-center">
          <p className="text-sm text-gray-500 leading-relaxed">
            Este link não vale mais. Ele dura 1 hora e só pode ser usado uma vez. Peça um novo e use o do último e-mail.
          </p>
          <Link href="/esqueci-senha">
            <Button variant="outline" className="w-full">Solicitar novo link</Button>
          </Link>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="password">Nova senha</Label>
            <div className="relative">
              <Input
                id="password" type={showPw ? 'text' : 'password'}
                placeholder="••••••••" value={password}
                onChange={e => setPassword(e.target.value)} required className="pr-10"
              />
              <button type="button" onClick={() => setShowPw(v => !v)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600">
                {showPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="confirm">Confirmar nova senha</Label>
            <Input
              id="confirm" type="password" placeholder="••••••••"
              value={confirm} onChange={e => setConfirm(e.target.value)} required
            />
          </div>
          {error && (
            <p className="text-sm text-red-600 bg-red-50 px-3 py-2 rounded-md">{error}</p>
          )}
          <Button type="submit" className="w-full" disabled={loading}>
            {loading ? 'Salvando...' : 'Salvar nova senha'}
          </Button>
        </form>
      )}
    </CardContent>
  )
}

export default function RedefinirSenhaAdminPage() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-white p-4">
      <div className="w-full max-w-sm">
        <div className="flex flex-col items-center mb-8">
          <div className="bg-gray-900 text-white p-3 rounded-xl mb-4">
            <GraduationCap className="h-7 w-7" />
          </div>
          <h1 className="text-2xl font-bold text-gray-900">Desttra Educação</h1>
          <p className="text-sm text-gray-500 mt-1">Sistema de Gestão</p>
        </div>
        <Card>
          <CardHeader>
            <CardTitle className="text-lg">Redefinir senha</CardTitle>
            <CardDescription>Escolha uma nova senha para sua conta</CardDescription>
          </CardHeader>
          <Suspense fallback={<CardContent><p className="text-sm text-gray-400 text-center">Carregando...</p></CardContent>}>
            <ResetForm />
          </Suspense>
        </Card>
      </div>
    </div>
  )
}
