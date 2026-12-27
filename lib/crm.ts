import { createHmac } from 'node:crypto'

// União com o CRM: a gestão confere o login e entrega as telas do CRM no mesmo endereço.
// Sem a variável UNIAO_SEGREDO (a mesma nos dois sistemas) a união fica desligada.

const segredo = () => process.env.UNIAO_SEGREDO ?? ''
export const crmLigado = () => segredo().length >= 32
export const crmOrigem = () => process.env.CRM_ORIGEM || 'https://educacrm.desttra.com'

const CONFIG_CRM = 'auditoria|automacoes|campos|exportar|funis|motivos-perda|respostas-rapidas|tags|templates|usuarios|whatsapp'
const TELAS = new RegExp(`^/(?:(?:conversas|funil|leads|contatos|tarefas|relatorios)(?:/.*)?|configuracoes(?:/(?:${CONFIG_CRM})(?:/.*)?)?)$`)
const APIS  = /^\/api\/(?:inbox|media|exportar|relatorios|resumo)(?:\/.*)?$/

export const ehApiCrm = (caminho: string) => APIS.test(caminho)
export const ehCrm    = (caminho: string) => TELAS.test(caminho) || ehApiCrm(caminho)

/** Identificação de quem está logado na gestão, válida por 1 minuto. Só circula entre os dois servidores. */
export function assinarAcesso(email: string, agora = Date.now()): string {
  const dados = Buffer.from(JSON.stringify({ email: email.toLowerCase(), exp: agora + 60_000 })).toString('base64url')
  return `${dados}.${createHmac('sha256', segredo()).update(`gestao-crm:${dados}`).digest('base64url')}`
}
