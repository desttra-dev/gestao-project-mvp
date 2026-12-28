export const dynamic = 'force-dynamic'

import { AlunoForm } from '@/components/forms/aluno-form'
import { AlunoDaConversa } from '@/components/forms/aluno-da-conversa'
import { Button } from '@/components/ui/button'
import Link from 'next/link'
import { ArrowLeft } from 'lucide-react'

export default async function NovoAlunoPage({ searchParams }: { searchParams: Promise<{ conversa?: string }> }) {
  const conversa = Number((await searchParams).conversa) || null
  const voltar = (
    <Button variant="ghost" size="sm">
      <ArrowLeft className="h-4 w-4 mr-1" />
      Voltar
    </Button>
  )
  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        {conversa ? (
          // Conversas é tela do CRM: link comum, com carregamento completo
          <a href={`/conversas?c=${conversa}`}>{voltar}</a>
        ) : (
          <Link href="/alunos">{voltar}</Link>
        )}
        <h1 className="text-h1">Novo Aluno</h1>
      </div>
      {conversa ? <AlunoDaConversa id={conversa} /> : <AlunoForm />}
    </div>
  )
}
