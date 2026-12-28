import { detectCountryFromPhone } from '@/lib/countries'
import { dataNoFuso, horaNoFuso } from '@/lib/date-utils'

export interface Fuso { tz: string; nome: string }

export const BRASILIA: Fuso = { tz: 'America/Sao_Paulo', nome: 'horário de Brasília' }

// Estados Unidos e Canadá ficam de fora: têm vários fusos, e o cadastro só guarda o país
const FUSOS: Record<string, Fuso> = {
  PT: { tz: 'Europe/Lisbon',     nome: 'horário de Portugal' },
  DE: { tz: 'Europe/Berlin',     nome: 'horário da Alemanha' },
  FR: { tz: 'Europe/Paris',      nome: 'horário da França' },
  ES: { tz: 'Europe/Madrid',     nome: 'horário da Espanha' },
  IT: { tz: 'Europe/Rome',       nome: 'horário da Itália' },
  NL: { tz: 'Europe/Amsterdam',  nome: 'horário dos Países Baixos' },
  BE: { tz: 'Europe/Brussels',   nome: 'horário da Bélgica' },
  AT: { tz: 'Europe/Vienna',     nome: 'horário da Áustria' },
  IE: { tz: 'Europe/Dublin',     nome: 'horário da Irlanda' },
  FI: { tz: 'Europe/Helsinki',   nome: 'horário da Finlândia' },
  LU: { tz: 'Europe/Luxembourg', nome: 'horário de Luxemburgo' },
  GR: { tz: 'Europe/Athens',     nome: 'horário da Grécia' },
  GB: { tz: 'Europe/London',     nome: 'horário do Reino Unido' },
  CH: { tz: 'Europe/Zurich',     nome: 'horário da Suíça' },
  SE: { tz: 'Europe/Stockholm',  nome: 'horário da Suécia' },
  NO: { tz: 'Europe/Oslo',       nome: 'horário da Noruega' },
  DK: { tz: 'Europe/Copenhagen', nome: 'horário da Dinamarca' },
}

export interface AlunoComPais { country?: string | null; phone?: string | null; responsible_phone?: string | null }

/** País pelo DDI, com ou sem "+". Sem "+", só números longos: 11 dígitos é DDD brasileiro. */
function paisDoTelefone(telefone: string | null | undefined): string | null {
  const d = (telefone ?? '').replace(/\D/g, '')
  if (/^\s*\+/.test(telefone ?? '')) return detectCountryFromPhone(`+${d}`)
  if (d.startsWith('00')) return detectCountryFromPhone(`+${d.slice(2)}`)
  return d.length >= 12 ? detectCountryFromPhone(`+${d}`) : null
}

/**
 * Fuso da família. Vale o país do cadastro; como "Brasil" é o valor inicial do formulário
 * e às vezes fica sem trocar, nesse caso o DDI do telefone decide.
 */
export function fusoDoAluno(aluno: AlunoComPais | null | undefined): Fuso {
  const pais = aluno?.country && aluno.country !== 'BR'
    ? aluno.country
    : paisDoTelefone(aluno?.phone) ?? paisDoTelefone(aluno?.responsible_phone)
  return FUSOS[pais ?? ''] ?? BRASILIA
}

/** "15:00 – 16:00 (horário de Brasília)", com o dia quando ele muda de um fuso para o outro. */
export function horaEmOutroFuso(inicio: string, fim: string | null | undefined, fuso: Fuso, base: Fuso): string {
  const dia = dataNoFuso(inicio, fuso.tz)
  const mudou = dia !== dataNoFuso(inicio, base.tz)
  return `${horaNoFuso(inicio, fim, fuso.tz)} (${fuso.nome}${mudou ? `, ${dia}` : ''})`
}
