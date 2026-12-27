import {
  text,
  mins,
  clockValue,
  readStep,
  prepTime,
  pressUrl,
  card,
  readCard,
  lessonAt,
  classTask,
  previewURL,
  maxGroup,
  mergeCards,
} from './model.mjs'
import { nativeFor } from './native.mjs'
import { entryLocale } from './boundary.mjs'
import { cardFilename, download, pageHTML, printPreview, teacherNotes } from './records.mjs'
import { readSubmission, responseBook } from './returns.mjs'
import { sheetPDF } from './sheet-pdf.mjs'
import { boardSession } from './board.mjs'
import { glyph } from './glyphs.mjs'
import { qrcode } from 'qrcode-generator'
import { dd365Texts, dd365Lessons } from '../../lib/i18n.ts'
import { skin, light, night, icon } from './skin.mjs'

const stepKey = ['ask', 'doIt', 'explain']
const esc = text
const $ = (root, sel) => root.querySelector(sel)
const resolveRoute = (root, id) => [...root.querySelectorAll('[data-kit]')].find((b) => b.dataset.kit === id)
function qrImage(link, label) {
  if (!link) return ''
  const q = qrcode(0, 'M')
  q.addData(link)
  q.make()
  const n = q.getModuleCount(),
    box = n + 8
  let d = ''
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) if (q.isDark(y, x)) d += 'M' + (x + 4) + ' ' + (y + 4) + 'h1v1h-1Z'
  return `<svg xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${esc(label)}" viewBox="0 0 ${box} ${box}" width="180" height="180" shape-rendering="crispEdges"><path fill="#fff" d="M0 0h${box}v${box}H0z"/><path d="${d}" fill="#101e34"/></svg>`
}

export function mount(view, spec) {
  const notebooks = new Map()
  let a = dd365Lessons[view]
  const stage = document.querySelector('[data-dd365-work]')
  if (!stage || !a || document.querySelector('dd365-desk')) return
  const base = process.env.NEXT_PUBLIC_BASE_PATH || ''
  const review = document.documentElement.hasAttribute('data-dd365-review')
  const native = nativeFor(spec)
  const loc = entryLocale === 'en' ? 'en' : 'zh-HK'
  let lang = loc,
    t = dd365Texts[lang]
  spec.language?.(lang)
  let duration = 10,
    step = 0,
    panel = '',
    returnFocus = '',
    last = '',
    currentNav = [],
    toastClock
  const entry = readStep(location.search)
  const firstHash = location.hash.slice(1)
  const rootLesson = dd365Lessons[view]
  const cardOptions = { withActivity: true },
    book = responseBook()
  let responses = [],
    chosen = [0, 1],
    pending = null,
    current = null,
    pinned = null,
    currentSource = null,
    currentCode = ''
  const projects = new Map()
  const unsaved = () => projects.size > 0 || book.dirty()
  const binding = () => pinned || { lesson: a, activity: classTask(a, step) }
  const draft = () => {
    const { lesson, activity } = binding()
    return book.select(lesson, activity)
  }
  // Read only a preset code. A task link never serialises the current work.
  const incomingCase = (source, entry = false) => {
    const code = entry ? firstHash : spec.currentCode()
    return Object.hasOwn(source.choices, code) ? code : source.code
  }
  let cast = null,
    other = null,
    mirror = null,
    printing = null
  const host = document.createElement('dd365-bar')
  const rail = host.attachShadow({ mode: 'open' })
  const overlay = document.createElement('dd365-desk'),
    root = overlay.attachShadow({ mode: 'open' })
  const attr = 'data-dd365-v2'
  const button = (k, label, sym, css = '', more = '') =>
    `<button type="button" data-kit="${esc(k)}" class="${css}" ${more}>${glyph(sym)}<span>${esc(label)}</span></button>`
  const ib = (k, label, sym, css = '', more = '') =>
    `<button type="button" data-kit="${esc(k)}" aria-label="${esc(label)}" title="${esc(label)}" class="ix ${css}" ${more}>${glyph(sym, 21)}</button>`
  const row = (k, title, sym, sub = '', cl = '') =>
    `<button type="button" class="row ${cl}" data-kit="${k}"><i>${glyph(sym, 21)}</i><strong>${esc(title)}${sub ? ' <small>' + esc(sub) + '</small>' : ''}</strong>${glyph('go', 16)}</button>`
  const caption = (x) => esc(x[lang])
  const img = (cls = '') => `<img src="${icon}" alt="" class="icon ${cls}">`
  const mark = (dark = false) => `<img src="${dark ? night : light}" class="logo" alt="DD365">`
  const dots = (x, i) => `<span class="tag ${i ? 'alt' : ''}">${x}</span>`
  const pageURL = () =>
    review || location.protocol === 'file:'
      ? new URL(location.pathname + (a.start.includes('#') ? '#' + a.start.split('#')[1] : ''), location.href).href
      : location.origin + (base || '/') + a.start
  const link = () => (review ? '' : pressUrl(location.href, base, a, step))
  const qr = () => qrImage(link(), t.qr)
  const modeClass = a.dark ? 'dark' : 'light'
  const short = matchMedia('(max-width: 760px) and (max-height: 670px), (max-width: 580px) and (max-height: 740px)')
  const style = `<style>${skin}</style>`
  rail.innerHTML = style + '<div class="strip ' + modeClass + '"></div>'
  root.innerHTML =
    style +
    `<dialog id="desk" class="drawer" aria-labelledby="dd365-dialog-title"></dialog><aside class="workReceipt" hidden role="status"></aside><div class="toast" hidden role="status" aria-live="polite"></div><input type="file" hidden class="reader">`
  const box = $(root, 'dialog'),
    toast = $(root, '.toast'),
    reader = $(root, 'input')
  // Safari may suffix an otherwise valid download. Validate the bounded
  // contents instead of filtering by the extension in the system chooser.
  const receipt = $(root, '.workReceipt')
  function paintReceipt() {
    const active = [...projects.values()].find((item) => item.confirm && !item.later)
    receipt.hidden = !active
    if (!active) {
      receipt.replaceChildren()
      return
    }
    receipt.innerHTML =
      '<div><b>' +
      t.stillWorking +
      '</b><p>' +
      t.checkProject +
      '</p></div><div class="pair">' +
      button('defer.' + active.channel, t.again, '', 'quiet') +
      button('confirmed.' + active.channel, t.confirmed, 'ok', 'primary') +
      '</div>'
  }
  window.addEventListener('dd365:project', (e) => {
    const item = e.detail
    if (!item || item.channel !== 'project') return
    e.preventDefault()
    if (item.dirty) projects.set(item.channel, item)
    else projects.delete(item.channel)
    paintReceipt()
    schedule()
  })
  window.addEventListener('beforeunload', (e) => {
    if (!unsaved()) return
    e.preventDefault()
    e.returnValue = true
  })
  const bar = $(rail, '.strip')
  for (const el of [host, overlay]) {
    el.style.setProperty('--day', a.accent)
    el.lang = lang
  }
  document.body.append(overlay)
  function tell(msg) {
    clearTimeout(toastClock)
    const el = (box.open && $(box, '.feedback')) || toast
    el.hidden = false
    el.textContent = msg
    toastClock = setTimeout(() => {
      el.textContent = ''
      el.hidden = true
    }, 4200)
  }
  function hide() {
    endPrint()
    const which = returnFocus
    if (box.open) box.close()
    overlay.removeAttribute('open')
    panel = ''
    box.replaceChildren()
    if (which) resolveRoute(rail, which)?.focus({ preventScroll: true })
  }
  async function act(route) {
    hide()
    if (!(await native.fire(route))) tell(t.error)
    requestAnimationFrame(sync)
  }
  function options() {
    const key = native.current()
    return (key.files || []).filter((r) => native.has(r.action))
  }
  const resolveLesson = lessonAt
  function sync() {
    const source = rootLesson
    const code = incomingCase(source)
    // Hold the board's case while presenting. A pupil's open response is
    // always bound to its own case, even when another window changes steps.
    if (!cast && (currentSource !== source || code !== currentCode)) {
      const next = resolveLesson(source, code)
      if (a.view !== next.view) {
        notebooks.set(a.view, { responses, chosen, step })
        readToken++
        pending = null
        const prior = notebooks.get(next.view)
        responses = prior?.responses ?? []
        chosen = prior?.chosen ?? [0, 1]
        step = prior?.step ?? 0
      }
      currentSource = source
      currentCode = code
      a = next
      last = ''
    }
    const cfg = native.current()
    const head = [...stage.querySelectorAll(cfg.head)].find((x) => !x.closest('[hidden]'))
    if (!head) return
    if (head !== host.parentElement) {
      if (host.parentElement) host.parentElement.removeAttribute(attr)
      head.append(host)
      head.setAttribute(attr, a.id)
    }
    const nav = native.tabs(cfg)
    const canUndo = native.has(cfg.undo),
      undoEnabled = native.can(cfg.undo),
      redo = native.can(cfg.redo)
    const key = JSON.stringify([
      lang,
      nav,
      canUndo,
      undoEnabled,
      redo,
      !!other,
      short.matches,
      unsaved(),
      !!pinned,
    ])
    if (key === last) return
    last = key
    const focussed = rail.activeElement?.dataset.kit
    currentNav = nav
    const undo = canUndo
      ? ib('undo', t.undo, 'undo', '', undoEnabled ? '' : 'disabled')
      : ib('restart', t.restart, 'again')
    const hasLab = a.type === 'lab' && !pinned
    const quickLabel = hasLab ? t.lab : t.quick
    const quick =
      a.type || pinned
        ? button(
            hasLab ? 'lab' : 'quickReply',
            quickLabel,
            'card',
            'quick',
            'title="' + quickLabel + '" aria-label="' + quickLabel + '"'
          )
        : ''
    const fileLabel = t.files + (unsaved() ? ' · ' + t.stillWorking : '')
    const control = `<div role="group" class="global" aria-label="${t.common}">${undo}${redo ? ib('redo', t.redo, 'redo', 'redo') : ''}${quick}${button('files', t.files, 'file', 'tool' + (unsaved() ? ' needsSave' : ''), 'aria-haspopup="dialog" title="' + fileLabel + '" aria-label="' + fileLabel + '"')}${button('desk', other ? t.status : t.desk, 'teach', 'tool teacher', 'aria-haspopup="dialog" title="' + t.desk + '" aria-label="' + t.desk + '"')}<button type="button" data-kit="language" title="${t.lang}" aria-label="${t.lang}" class="lang">${t.language}</button></div>`
    bar.innerHTML = `<div class="line ${nav.length ? '' : 'noStageNav'}" data-count="${nav.length}">
   <div class="lockup">${review ? `<a class="logolink" href="../../index.html#day-${a.day}" target="_blank" rel="noopener noreferrer" aria-label="${t.back}">${mark(a.dark)}</a>` : `<span class="logolink">${mark(a.dark)}</span>`}
    <button type="button" class="name" data-kit="about" aria-label="${t.about} · ${caption(a.title)}" aria-haspopup="dialog">${img()}<span><small>${a.day} <i></i> ${caption(a.subject)}</small><b>${caption(a.title)}</b></span>${glyph('down', 15)}</button></div>
   ${nav.length ? `<nav aria-label="${t.actions}">${nav.map((n, i) => `<button type="button" data-kit="subject.${i}" ${n.active ? 'aria-pressed="true"' : ''} ${n.disabled ? 'disabled' : ''} title="${esc(n.label)}" aria-label="${esc(n.label)}">${n.sound ? glyph('sound') : esc(n.label)}</button>`).join('')}</nav>` : ''}${control}</div>`
    if (short.matches && nav.length && innerHeight < 500) {
      $(bar, 'nav').hidden = true
      const name = $(bar, '.name')
      name.classList.add('opensMenu')
      name.querySelector('small').textContent = a.day + '　/　' + t.actions
      name.setAttribute('aria-label', t.actions + ' · ' + a.title[lang])
    }
    if (focussed) resolveRoute(rail, focussed)?.focus({ preventScroll: true })
  }
  // Reattach only when the subject replaces its own header. A shadow root prevents the subject's
  // delegated handlers and general button selectors from binding to any common control.
  let frame = 0
  function schedule() {
    if (!frame)
      frame = requestAnimationFrame(() => {
        frame = 0
        sync()
      })
  }
  const watch = new MutationObserver((changes) => {
    if (
      changes.some(
        (m) =>
          (m.type === 'childList' &&
            m.target.nodeType === 1 &&
            (m.target.closest('header') ||
              [...m.addedNodes].some(
                (n) => n.nodeType === 1 && n.matches('header, #app, #root, #studio, #w4, .fs-work, main')
              ))) ||
          (m.type === 'attributes' &&
            (m.attributeName === 'data-exercise' ||
              m.target.nodeName === 'BUTTON' ||
              m.target.matches('body,#app,#root,#w4,header,#studio,#screen')))
      )
    )
      schedule()
  })
  watch.observe(stage, {
    subtree: true,
    childList: true,
    attributes: true,
    attributeFilter: ['disabled', 'aria-pressed', 'aria-current', 'hidden', 'class', 'data-exercise'],
  })
  watch.observe(document.body, { attributes: true, attributeFilter: ['class'] })
  document.addEventListener('click', schedule, true)
  window.addEventListener('hashchange', schedule)
  short.addEventListener('change', schedule)
  function present(title, body, type = '', focus = '', preserve = false) {
    endPrint()
    box.removeAttribute('aria-label')
    const y = preserve ? $(box, '.body')?.scrollTop || 0 : 0
    box.className = 'drawer ' + type
    box.innerHTML = `<div class="inner">
   <div class="head"><div class="hd">${img()}<div><small>${a.day}　/　${caption(a.title)}</small><h2 id="dd365-dialog-title">${esc(title)}</h2></div></div>${ib('close', t.close, 'x', 'close')}</div>
   ${body}<div role="status" aria-live="polite" hidden class="feedback"></div></div>`
    if (!box.open) {
      box.showModal()
      overlay.setAttribute('open', '')
    }
    const el = (focus && resolveRoute(box, focus)) || resolveRoute(box, 'close')
    el?.focus({ preventScroll: true })
    if ($(box, '.body')) $(box, '.body').scrollTop = y
    box.scrollTop = 0
  }
  const main = (x) => `<div class="body">${x}</div>`
  const foot = (x) => `<div class="foot">${x}</div>`
  const hint = (s, ico = 'info') => `<div class="hint">${glyph(ico, 17)}<span>${esc(s)}</span></div>`
  const title = (s) => `<h3>${esc(s)}</h3>`
  const spacer = () => '<div class="space"></div>'
  const tags = () => `<div class="tags">${dots(t['team' + a.team])}${dots(caption(a.subject), true)}</div>`
  function showFiles() {
    panel = 'files'
    const cfg = native.current()
    const tools = options()
    const canSave = cfg.save && native.has(cfg.save)
    const receipts = [...projects.values()]
      .filter((item) => item.confirm)
      .map(
        (item) =>
          hint(t.checkProject) +
          button('confirmed.' + item.channel, t.confirmed, 'ok', 'soft wide')
      )
      .join('')
    const drafts = book.unsaved()
    present(
      t.filesTitle,
      main(
        (canSave
          ? title(t.continue) +
            '<div class="pair">' +
            button('save', t.save, 'save', projects.size ? 'primary' : 'soft') +
            button('open', t.open, 'open', 'soft') +
            '</div>' +
            hint(t.noAuto, 'lock')
          : '') +
          receipts +
          (tools.length
            ? title(t.work) +
              tools
                .map((file) => row('output.' + tools.indexOf(file), file.caption[lang], 'image'))
                .join('')
            : '') +
          title(t.solo) +
          row('card', t.card, 'card', t.cardHint, 'promote') +
          (drafts.length
            ? title(t.drafts) +
              drafts
                .map((d, i) =>
                  row(
                    'draft.' + i,
                    d.activity.code + ' · ' + t['step' + (d.activity.step - 1)],
                    'card',
                    d.activity.prompt[lang]
                  )
                )
                .join('')
            : '') +
          (native.can(cfg.redo) ? row('redo', t.redo, 'redo') : '') +
          hint(canSave ? t.fileHint : t.tip, 'lock')
      ),
      'compact'
    )
  }
  function about() {
    panel = 'about'
    const shortcuts =
      $(bar, 'nav')?.hidden && currentNav.length
        ? title(t.actions) +
          currentNav.map((n, i) => row('subject.' + i, n.label, n.sound ? 'sound' : 'play')).join('') +
          title(t.about)
        : ''
    present(
      t.about,
      main(
        shortcuts +
          `<div class="identity">${tags()}<h3>${caption(a.ask)}</h3><p>${caption(a.expect)}</p></div>` +
          row('desk', t.room, 'teach') +
          row('files', t.filesTitle, 'file') +
          (native.has(native.current().demo) ? row('demo', t.demo, 'expand', t.showWorkHint) : '') +
          row('restart', t.restart, 'again') +
          hint(t.shortcuts)
      ),
      'compact'
    )
  }
  function startOver() {
    panel = 'restart'
    const reset = native.current().reset
    present(
      t.restart,
      main(
        `<p>${t.retryBody}</p><a class="primary wide" href="${esc(pageURL())}" rel="noopener noreferrer" target="_blank">${glyph('second')}${t.fresh}</a>` +
          (reset ? row('reset', t.retry, 'again') : '') +
          row('files', t.filesTitle, 'file')
      ),
      'compact'
    )
  }
  function promptBlock(n, wording = a[stepKey[n]], css = 'prompt') {
    return `<div class="${css}"><span>0${n + 1}　${t['step' + n]}</span><strong>${caption(wording)}</strong></div>`
  }
  function preset(withScope = true, lesson = a) {
    if (!lesson.topic) return ''
    const category = t['type' + lesson.type[0].toUpperCase() + lesson.type.slice(1)]
    return (
      '<div class="preset"><b>' +
      esc(category + '　/　' + lesson.code + '　' + lesson.topic[lang]) +
      '</b>' +
      (withScope ? (lesson.numeric ? t.numberScope : t.presetScope) : '') +
      '</div>'
    )
  }
  function assigned(preview = false) {
    panel = preview ? 'join' : 'task'
    const target = preview ? classTask(a, step) : binding().activity
    present(
      t.question,
      main(
        tags() +
          preset(false, preview ? a : binding().lesson) +
          promptBlock(target.step - 1, target.prompt) +
          hint(t.taskHint, 'card')
      ) +
        foot(
          button(
            preview ? 'tab.send' : 'close',
            preview ? t.manual : t.openTask,
            preview ? 'back' : 'play',
            'primary wide'
          )
        ),
      'task'
    )
  }
  function lab() {
    panel = 'lab'
    present(
      t.labTitle,
      main(
        preset(false) +
          '<div class="steps">' +
          stepKey
            .map(
              (k, i) =>
                '<button class="step" data-kit="inquire.' +
                i +
                '" aria-pressed="' +
                (step === i) +
                '"><span class="number">' +
                (i + 1) +
                '</span><strong><small>' +
                t['step' + i] +
                '</small>' +
                caption(a[k]) +
                '</strong>' +
                glyph(step === i ? 'ok' : 'go', 16) +
                '</button>'
            )
            .join('') +
          '</div>' +
          hint(t.privateReturn, 'lock')
      ) +
        foot(
          '<div class="pair">' +
            button('close', t.startHere, 'play', 'soft') +
            button('card', t.labWrite, 'card', 'primary') +
            '</div>'
        ),
      'teacherPane'
    )
  }
  function prep() {
    const guidance = teacherNotes(a, t, lang, duration)
    return `<div class="chooser"><div><strong>${t.length}</strong><small>${t['team' + a.team]}</small></div><div class="seg">${[5, 10, 20].map((n) => button('time.' + n, n + ' ' + t.minutes, '', '', 'aria-pressed="' + (duration === n) + '"')).join('')}</div></div>
   <div class="steps">${stepKey.map((k, i) => `<button class="step" data-kit="step.${i}" aria-pressed="${step === i}"><span class="number">${i + 1}</span><strong><small>${t['step' + i]} <em>${mins(duration)[i]} ${t.minutes}</em></small>${caption(a[k])}</strong>${glyph(step === i ? 'ok' : 'go', 16)}</button>`).join('')}</div>
   <div class="result">${glyph('star')}<div><b>${t.expected}</b>${caption(a.expect)}</div></div>
   ${a.coach ? '<section class="coaching"><b>' + esc(t.coaching) + ' · ' + t['step' + step] + '</b><p>' + caption(a.coach[step]) + '</p></section>' + row('planPrint', t.planPrint, 'print') : ''}
   ${guidance.length ? '<details class="teacherTips"><summary>' + t.planExtra + glyph('down', 18) + '</summary>' + guidance.map(([head, copy]) => '<p><b>' + esc(head) + '</b><br>' + esc(copy) + '</p>').join('') + '</details>' : ''}
   <details><summary>${t.more}${glyph('down', 18)}</summary><p><b>${t.check}</b>　${caption(a.limit)}</p>${native.has(native.current().guide) ? row('guide', t.nativeGuide, 'book') : ''}${native.has(native.current().demo) ? row('demo', t.demo, 'expand', t.showWorkHint) : ''}${hint(t.shortcuts, 'info')}</details>
   ${hint(t.presentHint, 'board')}`
  }
  function send() {
    const url = link()
    return (
      title(t.choose) +
      `<div class="seg stages">${stepKey.map((_, i) => button('pick.' + i, t['step' + i], '', '', 'aria-pressed="' + (step === i) + '"')).join('')}</div>${promptBlock(step)}
   ${url ? `<div class="qr">${qr()}<p>${t.assignBody}</p><input aria-label="${t.link}" readonly value="${esc(url)}">${button('link', t.link, 'copy', 'soft wide')}</div>${hint(t.noState, 'lock')}` : hint(t.noLink, 'info')}
   ${hint(t.assignmentNote, 'teach')}${row('join', t.join, 'eye')}${review && previewURL(location.href, a, step) ? '<a class="soft wide" data-local-task target="_blank" rel="noopener noreferrer" href="' + esc(previewURL(location.href, a, step)) + '">' + glyph('second') + t.tryLocal + '</a>' : ''}${row('sheet', t.handout, 'save')}${row('printSheet', t.print, 'print')}`
    )
  }
  function reviewedAnswers(entry) {
    const { activity } = entry
    const values = entry.answers ?? entry
    let heading = ''
    if (cardOptions.withActivity) {
      heading = activity
        ? promptBlock(activity.step - 1, activity.prompt, 'responsePrompt').replace(
            '<span>',
            '<span>' + esc(activity.code || '') + '　'
          )
        : `<div class="responsePrompt">${t.unrecordedPrompt}</div>`
    }
    return (
      heading + values.map((item, h) => `<div><b>${t['a' + h]}</b><p>${text(item || t.blank)}</p></div>`).join('')
    )
  }
  function reviewCards() {
    const guidance = hint(t.accepts, 'lock')
    if (!responses.length)
      return `<div class="empty"><div class="stack">${[1, 2, 3].map(() => `<i>${glyph('card', 52)}</i>`).join('')}</div><h3>${cardOptions.withActivity ? t.reviewStudents : t.reviewTitle}</h3><p>${t.how}</p>${button('import', t.collect, 'open', 'primary')}${guidance}</div>`
    return `<div class="summary"><b>${t.loaded} · ${responses.length}</b>${responses.length < maxGroup ? button('import', t.moreCards, 'open', 'soft') : ''}</div>
    ${responses.length > 1 || !cardOptions.withActivity ? '<p>' + t.side + '</p>' : ''}<div class="compare">${chosen
      .slice(0, Math.min(responses.length, 2))
      .map(
        (
          i,
          j
        ) => `<section><select data-side="${j}" aria-label="${t.response} ${j + 1}">${responses.map((_, k) => `<option value="${k}" ${i === k ? 'selected' : ''}>${t.response} ${k + 1}</option>`).join('')}</select>
    ${reviewedAnswers(responses[i])}</section>`
      )
      .join('')}</div>${guidance}${button('clearAsk', t.clearGroup, 'trash', 'quiet danger')}`
  }
  function boardButtons() {
    return other
      ? `<div class="casting"><div><b>${t.status}</b> <span class="now"></span>${ib('focus', t.focus, 'second', 'quiet')}${button('moveHere', t.moveHere, 'board', 'soft', 'title="' + t.moveHint + '"')}</div><div class="boardKeys">${ib('remote.prev', t.prev, 'back')}${ib('remote.next', t.next, 'go')}${ib('remote.timer', t.start, 'play')}${ib('remote.hide', t.hide, 'hide')}${button('remote.stop', t.end, 'x', 'soft')}</div></div>`
      : `<div class="boardButtons">${button('other', t.second, 'second', 'soft')}${button('board', t.board, 'board', 'primary', 'title="' + t.boardNow + '"')}</div>`
  }
  function teacher(tab = 'plan', focus = '', preserve = false) {
    panel = tab
    const nav = `<div class="tabs" role="group" aria-label="${t.room}">${['plan', 'send', 'review'].map((k, i) => button('tab.' + k, t[k], ['book', 'assign', 'compare'][i], '', 'aria-pressed="' + (tab === k) + '"')).join('')}</div>`
    const content = tab === 'plan' ? preset() + prep() : tab === 'send' ? preset() + send() : reviewCards()
    present(
      t.room,
      nav + main(content) + (tab === 'review' && !other ? '' : foot(boardButtons())),
      tab === 'review' && responses.length ? 'has-cards' : 'teacherPane',
      focus,
      preserve
    )
    if (other && mirror) showRemote(mirror)
  }

  function confirmation() {
    const need = !!current.receipt
    return (
      '<section class="confirmResponse" ' +
      (need ? '' : 'hidden') +
      ' role="status"><p>' +
      t.checkResponse +
      '</p>' +
      button('confirmPDF', t.confirmPdf, 'ok', 'soft wide') +
      '</section>'
    )
  }
  function response(focus = '', d = draft()) {
    current = d
    panel = 'card'
    const { activity, answers } = d
    const measured = observed(activity)
    const input = (x, i) => `<label><span><b>${t['a' + i]}</b><small data-count="${i}">${x.length}/240</small></span>
     <textarea rows="${i ? 2 : 3}" maxlength="240" autocomplete="off" spellcheck="false" data-answer="${i}" placeholder="${t['ph' + i]}">${esc(x)}</textarea></label>`
    present(
      t.card,
      main(`<div class="answerStep">${esc(activity.code)}　·　${t['step' + (activity.step - 1)]} <b class="answerDirty" ${book.modified(d) ? '' : 'hidden'}>${t.stillWorking}</b></div>
    <div class="cardIntro">${caption(activity.prompt)}</div>${d !== draft() ? hint(t.typedTask) : ''}
    <div class="form">${input(answers[0], 0)}
    ${measured && !answers[2].includes(measured) ? row('reading', t.useReading, 'go', measured) : ''}
    <details ${answers[1] || answers[2] ? 'open' : ''}><summary>${t.moreEvidence} · ${t.optional}${glyph('down', 16)}</summary>${input(answers[1], 1)}${input(answers[2], 2)}</details></div>
    ${hint(t.safe + ' ' + t.tip, 'lock')}<p class="note">${t.workCard}</p>${button('openCard', t.openCard, 'open', 'quiet')}`) +
        foot(
          confirmation() +
            `<div class="pair">${button('printCard', t.printCard, 'print', 'soft')}${button('saveCard', t.downloadCard, 'save', 'primary')}</div>`
        ),
      'respond',
      focus
    )
  }
  const filename = (lesson = a) => `DD365-${lesson.day === '◇' ? lesson.slug : lesson.day}${lesson.view === 'main' ? '' : '-' + lesson.view}`
  function buildSheet(isCard, plan = false) {
    const lesson = isCard ? current.lesson : a
    return pageHTML({
      a: lesson,
      lang,
      t,
      index: isCard ? current.activity.step - 1 : step,
      icon,
      brand: light,
      answers: isCard ? current.answers : null,
      activity: isCard ? current.activity : null,
      plan: plan ? mins(duration) : null,
      qr: isCard || plan ? '' : qr(),
      link: isCard || plan ? '' : link(),
    })
  }
  function endPrint() {
    printing?.close()
    printing = null
  }
  function printPage(isCard, plan = false) {
    const html = buildSheet(isCard, plan)
    panel = 'printing'
    present(
      t.previewTitle,
      main(
        '<div class="printNote">' +
          hint(isCard ? t.workCard : t.printHint) +
          button('savePrint', t.saveHTML, 'save', 'quiet') +
          '</div><dd365-paper></dd365-paper>'
      ) +
        foot(
          button('printBack', t.printBack, 'back', 'quiet') +
            button('printAgain', t.systemPrint, 'print', 'soft') +
            button('savePDF', t.savePDF, 'save', 'primary')
        ),
      'printPane',
      'printBack'
    )
    const print = printPreview($(box, 'dd365-paper'), html, () => tell(t.noPrint))
    printing = { ...print, isCard, plan, html }
  }
  async function savePDF(b) {
    const shot = printing
    if (!shot || b.disabled) return
    if (shot.isCard) return saveCard(b, shot)
    b.disabled = true
    try {
      const pdf = await sheetPDF(shot.paper, a.accent)
      if (printing !== shot) return
      download(
        filename() + '-' + (a.code || a.view) + (shot.plan ? '-teacher-' + duration + 'min' : '-lesson') + '.pdf',
        pdf,
        'application/pdf'
      )
      tell(t.ready)
    } catch {
      if (printing === shot) tell(t.pdfError)
    } finally {
      b.disabled = false
    }
  }
  async function saveCard(b, shot = null) {
    if (b.disabled) return
    const d = current,
      revision = d.revision
    if (!d.answers.some((x) => x.trim())) return tell(t.nothing)
    const data = card(d.lesson, d.answers, d.activity)
    try {
      readCard(d.lesson, data)
    } catch {
      return tell(t.wrong)
    }
    b.disabled = true
    try {
      let paper = shot?.paper
      if (!paper) {
        // Detached, app-authored markup only. The actual submission and preview share one renderer.
        const doc = new DOMParser().parseFromString(buildSheet(true), 'text/html')
        paper = document.createElement('article')
        paper.append(...Array.from(doc.body.children, (child) => document.importNode(child, true)))
      }
      const pdf = await sheetPDF(paper, d.lesson.accent, data)
      if (current !== d || !b.isConnected || !box.open || (shot && printing !== shot)) return
      if (revision !== d.revision) return tell(t.checkEdit)
      const name = cardFilename(filename(d.lesson) + '-' + d.activity.code + '-' + d.activity.step, true).replace(
        /\.dd365card$/,
        '.pdf'
      )
      download(name, pdf, 'application/pdf')
      book.request(d, revision)
      if (shot) response('confirmPDF', d)
      else {
        $(box, '.confirmResponse').hidden = false
        resolveRoute(box, 'confirmPDF').focus({ preventScroll: true })
      }
    } catch {
      tell(t.pdfError)
    } finally {
      b.disabled = false
    }
  }
  function openPending() {
    const { target, answers } = pending
    book.restore(target, answers)
    if (!pinned && !other && a.code === target.activity.code) step = target.activity.step - 1
    pending = null
    response('', target)
    schedule()
    tell(t.opened)
  }
  const choose = (multi) => {
    reader.multiple = multi
    reader.value = ''
    reader.click()
  }
  let readToken = 0
  function observed(activity) {
    return spec.currentCode() === activity.code ? spec.reading?.(lang) || '' : ''
  }
  function addObservation(target, text) {
    if (typeof text !== 'string' || text.length > 240 || !text.trim()) return
    // The pupil initiated this transfer. Never overwrite their own wording.
    const existing = target.answers[2]
    if (!existing.includes(text)) {
      const joined = [existing, text].filter(Boolean).join('\n')
      if (joined.length > 240) return tell(t.evidenceFull)
      book.edit(target, 2, joined)
    }
    response('', target)
    schedule()
  }
  window.addEventListener('dd365:add-evidence', (e) => {
    const { code, text } = e.detail || {}
    if (box.open || typeof code !== 'string') return
    sync()
    const target = draft()
    if (target.activity.code !== code)
      return tell(t.outOfStep)
    addObservation(target, text)
  })
  reader.addEventListener('change', async () => {
    const token = ++readToken
    const multiple = reader.multiple
    const files = Array.from(reader.files || [])
    if (!files.length) return
    const original = multiple ? a : current.lesson
    const supplied = await Promise.all(files.slice(0, multiple ? maxGroup : 1).map(readSubmission))
    reader.value = ''
    if (token !== readToken || !box.open) return
    if (multiple) {
      if (panel !== 'review') return
      const { list, skipped } = mergeCards(original, responses, supplied, cardOptions)
      const bad = skipped + files.length - supplied.length
      responses = list
      teacher('review')
      if (bad) tell(t.omit + ' ' + bad + '　' + t.badGroup)
    } else if (panel === 'card' && current.lesson === original) {
      try {
        const incoming = readCard(original, supplied[0], cardOptions)
        const activity = { code: original.code || original.view, ...(incoming.activity || current.activity) }
        const lesson = resolveLesson(rootLesson, activity.code)
        const target = book.select(lesson, activity)
        pending = { target, answers: incoming.answers }
        if (target.answers.some((x) => x.trim()) || target !== current || !incoming.activity) {
          panel = 'confirm'
          const message =
            `<p>${!incoming.activity ? t.legacyPrompt : target !== current ? t.restoreStepHint : t.replaceHint}</p>` +
            promptBlock(activity.step - 1, activity.prompt)
          present(
            t.replace,
            main(message) +
              foot(
                `<div class="pair">${button('resumeResponse', t.cancel, '', 'soft')}${button('replace', t.confirm, 'ok', 'primary')}</div>`
              ),
            'compact'
          )
        } else openPending()
      } catch {
        tell(t.wrong)
      }
    }
  })

  function showRemote(state) {
    mirror = state
    if (step !== state.position) {
      step = state.position
      // The board follows the teacher. Never change the label of an answer in progress.
    }
    const label = $(box, '.now')
    if (!label) return
    if (panel === 'send') {
      const active = resolveRoute(box, 'pick.' + step)
      if (active?.getAttribute('aria-pressed') !== 'true') {
        teacher('send', '', true)
        return
      }
    }
    const coaching = $(box, '.coaching')
    if (coaching && a.coach) {
      $(coaching, 'b').textContent = t.coaching + ' · ' + t['step' + step]
      $(coaching, 'p').textContent = a.coach[step][lang]
    }
    const time = t['step' + step] + ' · ' + clockValue(state.remaining)
    if (label.textContent !== time) label.textContent = time
    function set(key, tip, icon, disabled = false) {
      const btn = resolveRoute(box, 'remote.' + key)
      if (!btn) return
      if (btn.getAttribute('aria-label') !== tip) {
        btn.setAttribute('aria-label', tip)
        btn.title = tip
        btn.innerHTML = glyph(icon)
      }
      btn.disabled = disabled
    }
    set('prev', t.prev, 'back', step === 0 || state.covered)
    set('next', t.next, 'go', step === 2 || state.covered)
    set('hide', state.covered ? t.reveal : t.hide, state.covered ? 'eye' : 'hide')
    set('timer', state.running ? t.pause : t.start, state.running ? 'pause' : 'play')
    for (const [i, btn] of [...box.querySelectorAll('.step')].entries()) {
      const active = i === step
      if (btn.getAttribute('aria-pressed') !== String(active)) {
        btn.setAttribute('aria-pressed', String(active))
        btn.querySelector('svg').outerHTML = glyph(active ? 'ok' : 'go', 16)
      }
    }
    for (const b of box.querySelectorAll('.chooser button')) b.disabled = true
  }
  function beginBoard(separate) {
    const old = panel === 'send' ? 'send' : 'plan'
    if (other && !other.closed) {
      other.focus()
      return
    }
    if (separate) {
      try {
        other = window.open('about:blank', '_blank', 'popup,width=1152,height=720')
        if (!other || other.closed) throw Error()
        other.opener = null
        if (!other.document.body) throw Error()
      } catch {
        other?.close()
        other = null
        return tell(t.blocked)
      }
    }
    const leave = (position) => {
      step = position
      cast = null
      mirror = null
      const wasSeparate = !!other
      other = null
      sync()
      if (!wasSeparate) teacher(old, (old === 'send' ? 'pick.' : 'step.') + step)
      else if (['plan', 'send', 'review'].includes(panel)) teacher(panel, '', true)
    }
    cast = boardSession({
      a,
      t,
      lang,
      icon,
      brand: night,
      duration,
      step,
      leave,
      notify: (state) => {
        if (other) showRemote(state)
      },
    })
    if (separate) {
      const doc = other.document
      doc.title = 'DD365 · ' + a.title[lang]
      doc.documentElement.lang = lang
      doc.body.style.cssText = 'background:#0e2443;margin:0'
      const el = doc.createElement('dd365-board')
      doc.body.append(el)
      const receiver = el.attachShadow({ mode: 'open' })
      receiver.innerHTML = style + '<div class="receiver"></div>'
      teacher(old)
      cast.attach($(receiver, '.receiver'), other)
      tell(t.otherWindow)
      sync()
    } else showBoard(false)
  }
  function showBoard(move) {
    if (!cast) return
    panel = 'screen'
    box.className = 'project'
    box.setAttribute('aria-label', t.board)
    box.innerHTML = '<div class="receiver"></div>'
    if (move) {
      other = null
      mirror = null
      cast.moveHere($(box, '.receiver'))
      sync()
    } else cast.attach($(box, '.receiver'))
    box.focus({ preventScroll: true })
  }
  function switchLanguage() {
    const op = native.current().lang
    if (cast) cast.stop()
    lang = lang === 'en' ? 'zh-HK' : 'en'
    host.lang = lang
    overlay.lang = lang
    t = dd365Texts[lang]
  spec.language?.(lang)
    if (op && stage.lang !== lang && native.has(op)) native.fire(op)
    paintReceipt()
    sync()
    if (!op && !stage.querySelector('[data-dd365-follow-language]')) tell(t.frameOnly)
  }
  function handle(e) {
    const b = e.target.closest('[data-kit]')
    if (!b || b.disabled) return
    e.stopPropagation()
    const k = b.dataset.kit
    if (rail.contains(b)) {
      returnFocus = k
      sync()
    }
    const [key, arg] = k.split('.')
    const cfg = native.current()
    switch (key) {
      case 'about':
        about()
        break
      case 'files':
        showFiles()
        break
      case 'lab':
        lab()
        break
      case 'reading':
        if (current) addObservation(current, observed(current.activity))
        break
      case 'inquire':
        step = Number(arg)
        lab()
        resolveRoute(box, k)?.focus()
        break
      case 'draft': {
        const d = book.unsaved()[Number(arg)]
        if (d) response('', d)
        break
      }
      case 'defer': {
        const item = projects.get(arg)
        if (item) item.later = true
        paintReceipt()
        break
      }
      case 'confirmed': {
        const item = projects.get(arg)
        if (item?.confirm?.()) {
          if (panel === 'files') showFiles()
          tell(t.checked)
        }
        break
      }
      case 'undo':
      case 'redo':
      case 'reset':
      case 'demo':
      case 'save':
      case 'open':
      case 'guide':
        act(cfg[key])
        break
      case 'restart':
        startOver()
        break
      case 'subject':
        act(currentNav[Number(arg)]?.route)
        break
      case 'output':
        act(options()[Number(arg)]?.action)
        break
      case 'desk':
        teacher()
        break
      case 'tab':
        teacher(arg, k)
        break
      case 'close':
        hide()
        break
      case 'language':
        switchLanguage()
        break
      case 'time':
        duration = Number(arg)
        teacher('plan', k, true)
        break
      case 'step':
        if (other) cast.act(arg)
        else {
          step = Number(arg)
          teacher('plan', k, true)
        }
        break
      case 'pick':
        if (other) cast.act(arg)
        else step = Number(arg)
        teacher('send', k, true)
        break
      case 'join':
        assigned(true)
        break
      case 'link': {
        const input = $(box, '.qr input')
        if (!input) return
        const fallback = () => {
          input.focus()
          input.select()
          tell(t.selectLink)
        }
        if (navigator.clipboard?.writeText)
          navigator.clipboard
            .writeText(input.value)
            .then(() => tell(t.copied))
            .catch(fallback)
        else fallback()
        break
      }
      case 'board':
        beginBoard(false)
        break
      case 'other':
        beginBoard(true)
        break
      case 'moveHere':
        showBoard(true)
        break
      case 'remote':
        cast?.act(arg)
        break
      case 'focus':
        other?.focus()
        break
      case 'sheet':
        download(filename() + '-lesson.html', buildSheet(false), 'text/html;charset=utf-8')
        tell(t.ready)
        break
      case 'planPrint':
        printPage(false, true)
        break
      case 'printSheet':
      case 'printCard':
        printPage(key === 'printCard')
        break
      case 'printAgain':
        printing?.request()
        break
      case 'savePDF':
        savePDF(b)
        break
      case 'savePrint':
        if (printing)
          download(
            filename() + (printing.isCard ? '-response' : '-lesson') + '.html',
            printing.html,
            'text/html;charset=utf-8'
          )
        break
      case 'printBack':
        if (printing?.isCard) response('printCard', current)
        else if (printing?.plan) teacher('plan', 'planPrint')
        else teacher('send', 'printSheet')
        break
      case 'quickReply':
      case 'card':
        pending = null
        response()
        break
      case 'openCard':
        choose(false)
        break
      case 'replace':
        if (pending) openPending()
        break
      case 'saveCard':
        saveCard(b)
        break
      case 'confirmPDF': {
        if (current && book.confirm(current, current.receipt)) {
          response('', current)
          tell(t.returnNotice)
          schedule()
        }
        break
      }
      case 'resumeResponse':
        response('', current)
        break
      case 'import':
        choose(true)
        break
      case 'clearAsk':
        panel = 'clearAsk'
        present(
          t.areYouSure,
          main(`<p>${t.stillThere}</p>`) +
            foot(
              `<div class="pair">${button('tab.review', t.cancel, '', 'soft')}${button('clear', t.clear, 'trash', 'warn')}</div>`
            ),
          'compact'
        )
        break
      case 'clear':
        readToken++
        chosen = [0, 1]
        responses = []
        teacher('review')
        break
    }
  }
  box.addEventListener('input', (e) => {
    const i = e.target.dataset.answer
    if (!['0', '1', '2'].includes(i)) return
    if (panel !== 'card' || !current) return
    book.edit(current, Number(i), e.target.value.slice(0, 240))
    $(box, 'small[data-count="' + i + '"]').textContent = current.answers[i].length + '/240'
    $(box, '.answerDirty').hidden = !book.modified(current)
    $(box, '.confirmResponse').hidden = !current.receipt
    schedule()
  })
  box.addEventListener('change', (e) => {
    const i = e.target.dataset.side
    if (!['0', '1'].includes(i)) return
    const n = Number(e.target.value)
    if (chosen[1 - Number(i)] === n) chosen[1 - Number(i)] = chosen[Number(i)]
    chosen[Number(i)] = n
    teacher('review', '', true)
    $(box, '[data-side="' + i + '"]').focus()
  })
  for (const owner of [rail, root]) {
    owner.addEventListener('click', handle)
    // Subject-specific keyboard and pencil handlers apply to the stage only.
    for (const type of [
      'keydown',
      'keyup',
      'keypress',
      'pointerdown',
      'pointermove',
      'pointerup',
      'input',
      'change',
      'wheel',
    ])
      owner.addEventListener(type, (e) => e.stopPropagation())
  }
  box.addEventListener('cancel', (e) => {
    e.preventDefault()
    if (panel === 'screen') cast?.stop()
    else hide()
  })
  box.addEventListener('click', (e) => {
    if (e.target !== box || panel === 'screen') return
    const r = box.getBoundingClientRect()
    if (e.clientX < r.left || e.clientY < r.top || e.clientX > r.right || e.clientY > r.bottom) hide()
  })
  window.addEventListener('pagehide', () => {
    cast?.stop()
  })
  document.addEventListener('keydown', (e) => {
    if (
      e.isComposing ||
      e.repeat ||
      box.open ||
      e.defaultPrevented ||
      e.target.closest?.('dialog,input,textarea,select,[contenteditable=true]') ||
      document.querySelector('dialog[open]')
    )
      return
    if (e.altKey && !e.ctrlKey && !e.metaKey && e.key.toLowerCase() === 'p') {
      e.preventDefault()
      returnFocus = 'desk'
      teacher()
      beginBoard(false)
    }
  })
  sync()
  if (entry >= 0) {
    step = entry
    const source = currentSource || rootLesson
    a = resolveLesson(source, incomingCase(source, true))
    pinned = { lesson: a, activity: classTask(a, step) }
    assigned()
    // A task can open in a background Safari tab. Its first action must
    // already be Answer even when animation frames have been suspended.
    sync()
  } else if (prepTime(location.search)) {
    duration = prepTime(location.search)
    returnFocus = 'desk'
    teacher()
  }
}
