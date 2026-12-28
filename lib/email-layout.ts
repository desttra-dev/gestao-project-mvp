// Modelo único dos e-mails, no mesmo visual do sistema (branco, texto escuro, azul).

/** Recebe as cópias e os avisos internos. */
export const EMAIL_GESTAO = 'aulas@desttraeducacao.com'
/** Remetente e contato que professores, alunos e responsáveis veem. */
export const EMAIL_AULAS = 'aulas@desttraeducacao.com'

export function esc(s: string | null | undefined): string {
  return (s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

/** Tabela "nome: valor". Linhas sem valor não aparecem. */
export function emailDetails(rows: [string, string | null | undefined][]): string {
  const html = rows.filter(([, v]) => v).map(([k, v]) => `
    <tr>
      <td style="padding:5px 0;color:#6b7280;font-size:13px;width:100px;vertical-align:top;">${esc(k)}</td>
      <td style="padding:5px 0;color:#111827;font-size:14px;font-weight:500;">${esc(v)}</td>
    </tr>`).join('')
  return `<table width="100%" cellpadding="0" cellspacing="0"
    style="border:1px solid #eef0f2;border-radius:12px;padding:12px 18px;margin:0 0 22px;">${html}</table>`
}

export function emailButton(label: string, url: string, note?: string): string {
  return `
    <div style="padding:4px 0 8px;">
      <a href="${esc(url)}" target="_blank"
         style="display:inline-block;background:#111827;color:#ffffff;text-decoration:none;
                padding:13px 28px;border-radius:8px;font-size:15px;font-weight:600;">${esc(label)}</a>
      <p style="margin:12px 0 0;font-size:12px;color:#6b7280;word-break:break-all;">
        ou use o link: <a href="${esc(url)}" style="color:#257de0;">${esc(url)}</a>
      </p>
      ${note ? `<p style="margin:6px 0 0;font-size:12px;color:#6b7280;">${esc(note)}</p>` : ''}
    </div>`
}

export function emailNotice(html: string): string {
  return `<div style="background:#eaf2fc;border:1px solid #bfd8f6;border-radius:10px;padding:12px 16px;margin:16px 0 0;
    color:#1d4f8f;font-size:13px;line-height:1.5;">${html}</div>`
}

/** `greeting` e `bodyHtml` são HTML pronto: passe nomes por esc(). */
export function emailLayout({ title, greeting, bodyHtml }: {
  title: string; greeting: string; bodyHtml: string
}): string {
  return `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="UTF-8"/><meta name="viewport" content="width=device-width"/></head>
<body style="margin:0;padding:0;background:#f3f4f6;font-family:Inter,-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;">
<table width="100%" cellpadding="0" cellspacing="0" style="background:#f3f4f6;padding:32px 12px;">
  <tr><td align="center">
    <table width="560" cellpadding="0" cellspacing="0"
           style="width:100%;max-width:560px;background:#ffffff;border:1px solid #e5e7eb;border-radius:14px;">
      <tr><td style="padding:22px 32px;border-bottom:1px solid #eef0f2;">
        <span style="display:inline-block;width:28px;height:28px;line-height:28px;border-radius:8px;background:#111827;
                     color:#ffffff;text-align:center;font-weight:700;font-size:14px;">D</span>
        <span style="margin-left:8px;color:#111827;font-size:15px;font-weight:600;">Desttra Educação</span>
      </td></tr>
      <tr><td style="padding:28px 32px 30px;color:#374151;font-size:15px;line-height:1.6;">
        <p style="margin:0 0 6px;font-size:14px;color:#6b7280;">${greeting}</p>
        <h1 style="margin:0 0 14px;color:#111827;font-size:22px;line-height:1.3;">${esc(title)}</h1>
        ${bodyHtml}
      </td></tr>
      <tr><td style="padding:16px 32px;border-top:1px solid #eef0f2;color:#6b7280;font-size:12px;">
        E-mail automático. Dúvidas: ${EMAIL_AULAS}
      </td></tr>
    </table>
  </td></tr>
</table></body></html>`
}
