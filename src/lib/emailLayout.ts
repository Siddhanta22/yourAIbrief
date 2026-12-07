// Shared building blocks for every email we send. Everything is inline-styled
// and table-based because many mail apps strip <style> blocks.

export function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export const BRAND_NAME = 'YourAIbrief';

export const C = {
  brand: '#2563eb',
  brandDeep: '#1d4ed8',
  sky: '#0284c7',
  ink: '#0f172a',
  body: '#334155',
  muted: '#64748b',
  faint: '#94a3b8',
  line: '#e2e8f0',
  tint: '#eff6ff',
  page: '#f1f5f9',
};

export const FONT = "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";

// Text shown next to the subject in the inbox list. The trailing filler stops
// mail apps from pulling body text in after it.
function preheaderHtml(text: string): string {
  const filler = '&#847;&zwnj;&nbsp;'.repeat(60);
  return `<div style="display:none;max-height:0;overflow:hidden;mso-hide:all;font-size:1px;line-height:1px;color:${C.page};opacity:0;">${escapeHtml(text)}${filler}</div>`;
}

export function button(href: string, label: string): string {
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:28px auto;">
  <tr><td align="center" bgcolor="${C.brand}" style="border-radius:10px;">
    <a href="${escapeHtml(href)}" style="display:inline-block;padding:15px 30px;font-family:${FONT};font-size:16px;font-weight:700;color:#ffffff;text-decoration:none;border-radius:10px;">${escapeHtml(label)}</a>
  </td></tr>
</table>`;
}

export function p(html: string, style = ''): string {
  return `<p style="margin:0 0 16px;font-family:${FONT};font-size:16px;line-height:1.6;color:${C.body};${style}">${html}</p>`;
}

export function h1(html: string): string {
  return `<h1 style="margin:0 0 16px;font-family:${FONT};font-size:26px;line-height:1.25;font-weight:800;color:${C.ink};letter-spacing:-0.4px;">${html}</h1>`;
}

export function small(html: string, style = ''): string {
  return `<p style="margin:0 0 10px;font-family:${FONT};font-size:13px;line-height:1.55;color:${C.muted};${style}">${html}</p>`;
}

export function link(href: string, label: string, color: string = C.brand): string {
  return `<a href="${escapeHtml(href)}" style="color:${color};text-decoration:underline;">${escapeHtml(label)}</a>`;
}

export function chip(label: string): string {
  return `<span style="display:inline-block;margin:0 6px 6px 0;padding:4px 11px;border-radius:999px;background:${C.tint};color:${C.brandDeep};font-family:${FONT};font-size:13px;font-weight:600;">${escapeHtml(label)}</span>`;
}

// A light card, e.g. for a summary of what someone signed up for.
export function card(inner: string): string {
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:8px 0 24px;">
  <tr><td style="padding:20px 22px;background:#f8fafc;border:1px solid ${C.line};border-radius:12px;">${inner}</td></tr>
</table>`;
}

export function emailShell(opts: { title: string; preheader: string; header?: string; content: string; footer?: string }): string {
  const header =
    opts.header ??
    `<span style="font-family:${FONT};font-size:20px;font-weight:800;letter-spacing:-0.5px;color:${C.sky};">${BRAND_NAME}</span>`;
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta name="color-scheme" content="light">
  <meta name="supported-color-schemes" content="light">
  <title>${escapeHtml(opts.title)}</title>
  <style>
    @media (max-width: 620px) {
      .px { padding-left: 20px !important; padding-right: 20px !important; }
    }
  </style>
</head>
<body style="margin:0;padding:0;background:${C.page};">
  ${preheaderHtml(opts.preheader)}
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${C.page};">
    <tr><td align="center" style="padding:24px 12px;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;">
        <tr><td class="px" style="padding:4px 32px 18px;">${header}</td></tr>
        <tr><td class="px" style="padding:36px 32px 28px;background:#ffffff;border-radius:16px;border:1px solid ${C.line};">
          ${opts.content}
        </td></tr>
        ${
          opts.footer
            ? `<tr><td class="px" align="center" style="padding:22px 32px 8px;font-family:${FONT};font-size:12px;line-height:1.6;color:${C.faint};">${opts.footer}</td></tr>`
            : ''
        }
      </table>
    </td></tr>
  </table>
</body>
</html>`;
}
