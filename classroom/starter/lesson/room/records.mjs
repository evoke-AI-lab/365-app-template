import { text } from './model.mjs'
// A repeated download in Safari can become ".dd365card-2". Put the
// distinguishing part in the stem, without including any student answers.
export function cardFilename(stem, distinct = false) {
  if (!distinct) return stem + '.dd365card'
  const d = new Date()
  const two = (n) => String(n).padStart(2, '0')
  const day = String(d.getFullYear()) + two(d.getMonth() + 1) + two(d.getDate())
  const time = two(d.getHours()) + two(d.getMinutes()) + two(d.getSeconds())
  const tag = crypto.getRandomValues(new Uint32Array(1))[0].toString(16).padStart(8, '0')
  return `${stem}-${day}-${time}-${tag}.dd365card`
}
export function download(name, data, type) {
  const href = URL.createObjectURL(new Blob([data], { type })),
    link = document.createElement('a')
  link.href = href
  link.download = name
  link.hidden = true
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(href), 45000)
}
export function teacherNotes(a, t, lang, duration) {
  const tips = a.facilitation
  if (!tips || !a.code) return []
  const item = tips.library[tips.byCode[a.code.split('-')[0]]]
  if (!item?.[duration]) return []
  return [
    [t.leadIn + ' · ' + duration + ' ' + t.minutes, item[duration][lang]],
    [t.clarify, item.probe[lang]],
    [t.exitCheck, item.exit[lang]],
  ]
}
export function pageHTML({
  a,
  lang,
  t,
  icon,
  brand,
  index = 0,
  answers = null,
  activity = null,
  plan = null,
  qr = '',
  link = '',
}) {
  const type = plan ? 'lessonPlan' : answers ? 'card' : 'challenge'
  const title = t[type] + ' · ' + a.title[lang]
  const paragraphs = answers
    ? [activity?.prompt || a.ask, { [lang]: t.a1 }, { [lang]: t.a2 }]
    : [a.ask, a.doIt, a.explain]
  const code = activity?.code || a.code
  const notes = plan
    ? teacherNotes(
        a,
        t,
        lang,
        plan.reduce((n, m) => n + m, 0)
      )
    : []
  const sub = code ? [code, ...(answers ? [t['step' + index]] : [a.topic?.[lang]])].filter(Boolean).join('  ·  ') : ''
  const entry = (i) =>
    answers
      ? i
        ? t.optional
        : t.a0
      : t['step' + i] + (plan ? '　' + plan[i] + ' ' + t.minutes : index === i ? '　•　' + t.choose : '')
  return `<!DOCTYPE html><html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>DD365 ${a.day} · ${text(title)}</title><style>
 @page{size:A4;margin:15mm}*{box-sizing:border-box}body{margin:0 auto;max-width:760px;padding:30px;color:#132940;font:15px/1.55 system-ui,"PingFang HK",sans-serif;background:white;overflow-wrap:anywhere}header,footer,.name{display:flex;align-items:center;justify-content:space-between;gap:14px}header{border-bottom:1px solid #aac4d7;padding-bottom:18px}header b{color:${a.accent}}.name{justify-content:flex-start;margin:28px 0 18px}h1{font-size:26px;line-height:1.2;margin:3px 0}span{font-variant-numeric:tabular-nums;letter-spacing:.04em;font-size:14px;color:#365974}main{margin-bottom:18px}article{break-inside:avoid;border-top:1px solid #90a5ba;padding:18px 0 13px;display:flex;gap:18px;align-items:flex-start}article>b{min-width:32px;color:${a.accent};font-size:23px;line-height:1.2}article>div{flex:1;min-width:0}strong{font-size:18px;text-wrap:pretty}p{margin:6px 0 12px;white-space:pre-wrap}i{display:block;height:27px;border-bottom:1px dotted #8096ac}footer{align-items:start;font-size:13px;border-top:2px solid #14263d;padding-top:12px}footer svg{width:112px;height:112px;flex:none}a{color:${a.accent}}@media print{body{padding:0;max-width:none;font-size:11pt}strong{font-size:13pt}footer svg{width:27mm;height:27mm}}@media(max-width:500px){body{padding:19px}article{gap:8px}footer{flex-wrap:wrap}}</style>
 ${notes.length ? '<style>aside{border-radius:12px;padding:14px 18px;background:#f3f7fb;margin:12px 0 20px;break-inside:avoid;font-size:14px}aside section{display:grid;grid-template-columns:134px 1fr;gap:12px}aside section+section{margin-top:9px}aside section b{color:#235177}aside section p{margin:0}@media(max-width:550px){aside section{display:block}}@media print{.name{padding-block:12px}article{padding-block:10px}article p{margin-bottom:4px}aside{border:1px solid #c7d6e3;font-size:10.5pt}}</style>' : ''}</head><body>
 <header><img width="111" alt="DD365" src="${brand}"><b>${text(t[type])}</b></header>
 <div class="name"><img width="63" alt="" src="${icon}"><div><span>${a.day}　/　${text(a.subject[lang])}</span><h1>${text(a.title[lang])}</h1>${sub ? '<span>' + text(sub) + '</span>' : ''}</div></div>
 <main>${paragraphs.map((p, i) => `<article><b>0${i + 1}</b><div><span>${text(entry(i))}</span><br><strong>${text(p[lang])}</strong>${answers || plan ? `<p>${text(plan ? a.coach[i][lang] : answers[i] || t.blank)}</p>` : '<i></i><i></i><i></i>'}</div></article>`).join('')}</main>
 ${notes.length ? '<aside>' + notes.map(([head, copy]) => '<section><b>' + text(head) + '</b><p>' + text(copy) + '</p></section>').join('') + '</aside>' : ''}
 <footer><div><b>${text(answers ? t.card : t.expected)}　</b>${text(answers ? t.returnFile : a.expect[lang])}<p>${text(plan ? t['team' + a.team] + ' · ' + a.limit[lang] : t.safe)}</p>${link ? ' <a rel="noreferrer" href="' + text(link) + '">' + text(t.openTask) + '</a>' : ''}</div>${qr}</footer>
 </body></html>`
}
// Use the exact escaped, self-contained download for both the preview and the
// printed page. The latter lives outside the scrolling dialog so it paginates.
export function printPreview(preview, html, failed) {
  const doc = new DOMParser().parseFromString(html, 'text/html')
  const print = document.createElement('dd365-print')
  print.id = 'dd365-print'
  const css = document.createElement('style')
  // Some lessons print only #paper or #kinPrint. While this preview is open,
  // give the shared sheet priority over those dedicated print rules.
  css.textContent = `#dd365-print {display:none!important}
 @page {size:A4;margin:15mm}
 @media print {
   html:root, html body:has(>#dd365-print) {display:block!important;overflow:visible!important;height:auto!important;min-height:0!important;max-height:none!important;width:auto!important;max-width:none!important;background:white!important;padding:0!important;margin:0!important;position:static!important}
   html body > :not(#dd365-print){display:none!important}
   html body > #dd365-print {display:block!important}
 }`
  const layout = Array.from(doc.querySelectorAll('style'), (style) => style.textContent)
    .join('\n')
    .replaceAll('body', '.paper')
  for (const target of [preview, print]) {
    const shadow = target.attachShadow({ mode: 'open' })
    const sheet = document.createElement('style')
    sheet.textContent = layout
    const page = document.createElement('div')
    page.className = 'paper'
    page.append(
      ...Array.from(doc.body.children)
        .filter((el) => el.localName !== 'style')
        .map((x) => document.importNode(x, true))
    )
    target.lang = doc.documentElement.lang
    shadow.append(sheet, page)
  }
  document.head.append(css)
  document.body.append(print)
  function request() {
    if (!print.isConnected || !preview.isConnected) return
    try {
      window.print()
    } catch {
      failed()
    }
  }
  // Embedded browsers may suspend the whole tab during window.print().
  // Do not invoke that API until the explicit system print action.
  return {
    request,
    paper: preview.shadowRoot.querySelector('.paper'),
    close() {
      css.remove()
      print.remove()
    },
  }
}
