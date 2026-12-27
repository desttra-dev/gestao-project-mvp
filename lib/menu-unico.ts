// Menu único da gestão e do CRM.
// ATENÇÃO: este arquivo existe igual nos dois projetos (gestão: lib/, CRM: src/lib/). Mudou aqui, copie para lá.
import {
  BookCheck, CalendarDays, ChartNoAxesColumn, Clapperboard, Contact, Funnel, GraduationCap,
  LayoutDashboard, ListTodo, MessageCircle, Percent, Settings, Users, type LucideIcon,
} from 'lucide-react'

export type Sistema = 'gestao' | 'crm'
export type Avisos = { conversas: number; tarefas: number }

export interface ItemMenu {
  label: string
  href: string
  icon: LucideIcon
  sistema: Sistema
  /** Outros começos de endereço que também acendem este item. */
  tambem?: string[]
  /** Só acende no endereço exato. */
  exato?: boolean
  aviso?: keyof Avisos
}

export const MENU: { titulo: string | null; itens: ItemMenu[] }[] = [
  { titulo: null, itens: [
    { label: 'Início', href: '/', icon: LayoutDashboard, sistema: 'gestao', exato: true },
  ] },
  { titulo: 'Atendimento', itens: [
    { label: 'Conversas',  href: '/conversas',  icon: MessageCircle, sistema: 'crm', aviso: 'conversas' },
    { label: 'Vendas',     href: '/funil',      icon: Funnel,        sistema: 'crm', tambem: ['/leads'] },
    { label: 'Contatos',   href: '/contatos',   icon: Contact,       sistema: 'crm' },
    { label: 'Tarefas',    href: '/tarefas',    icon: ListTodo,      sistema: 'crm', aviso: 'tarefas' },
    { label: 'Relatórios', href: '/relatorios', icon: ChartNoAxesColumn, sistema: 'crm' },
  ] },
  { titulo: 'Aulas', itens: [
    { label: 'Agenda',    href: '/aulas',     icon: CalendarDays, sistema: 'gestao' },
    { label: 'Gravações', href: '/gravacoes', icon: Clapperboard, sistema: 'gestao' },
  ] },
  { titulo: 'Pessoas', itens: [
    { label: 'Alunos',      href: '/alunos',      icon: Users,         sistema: 'gestao' },
    { label: 'Professores', href: '/professores', icon: GraduationCap, sistema: 'gestao' },
  ] },
  { titulo: 'Configurações', itens: [
    { label: 'Planos',           href: '/configuracoes/planos', icon: BookCheck, sistema: 'gestao' },
    { label: 'Taxas de repasse', href: '/configuracoes/taxas',  icon: Percent,   sistema: 'gestao' },
    { label: 'Atendimento',      href: '/configuracoes',        icon: Settings,  sistema: 'crm' },
  ] },
]

const comeca = (caminho: string, base: string) => caminho === base || caminho.startsWith(`${base}/`)

/** Item do menu da tela atual: vale o endereço mais específico. */
export function itemAtivo(caminho: string): ItemMenu | undefined {
  return MENU.flatMap(g => g.itens)
    .filter(i => i.exato ? caminho === i.href : [i.href, ...(i.tambem ?? [])].some(b => comeca(caminho, b)))
    .sort((a, b) => b.href.length - a.href.length)[0]
}
