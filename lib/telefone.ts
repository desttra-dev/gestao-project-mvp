import { countryByCode } from '@/lib/countries'

// O WhatsApp informa só dígitos com DDI (5511999998888). No cadastro o telefone é livre:
// "(11) 99999-8888", "+351 912 345 678", "912345678"... Aqui os dois viram chaves comparáveis.

/** No Brasil o nono dígito varia entre WhatsApp e cadastro, então valem DDD + 8 últimos. */
const chave = (digitos: string) =>
  /^55\d{10,11}$/.test(digitos) ? `55${digitos.slice(2, 4)}${digitos.slice(-8)}` : digitos

function chavesDoCadastro(telefone: string | null, pais: string | null): string[] {
  const d = (telefone ?? '').replace(/\D/g, '')
  if (d.length < 8) return []
  if (/^\s*\+/.test(telefone!)) return [chave(d)]
  if (d.startsWith('00')) return [chave(d.slice(2))]

  // Sem "+": pode já trazer o DDI, ou ser número do país do aluno, ou do Brasil
  const local = d.replace(/^0/, '')
  const opcoes = [d]
  const ddi = countryByCode[pais ?? '']?.dialCode.slice(1)
  if (ddi) opcoes.push(ddi + local)
  if (local.length === 10 || local.length === 11) opcoes.push('55' + local)
  return opcoes.map(chave)
}

/** Diz se o telefone do cadastro é o mesmo número da conversa. */
export const mesmoTelefone = (daConversa: string, doCadastro: string | null, pais: string | null) =>
  chavesDoCadastro(doCadastro, pais).includes(chave(daConversa))

/** Filtro do banco: os 8 últimos dígitos na ordem, com qualquer pontuação no meio. */
export const padraoTelefone = (digitos: string) => `*${digitos.slice(-8).split('').join('*')}*`

/** 5511999998888 vira "+55 11 99999-8888"; número de fora fica "+351912345678". */
export const telefoneLegivel = (digitos: string) =>
  digitos.replace(/^55(\d{2})(\d{4,5})(\d{4})$/, '55 $1 $2-$3').replace(/^/, '+')
