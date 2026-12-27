import { glyph } from './glyphs.mjs'
import { boardKeys } from './boundary.mjs'
import { clockValue, mins, text } from './model.mjs'

// A presenter receives a preset only. Nothing from the DOM, selected files, student work or review is copied.
export function boardSession({ a, t, lang, icon, brand, duration, step, leave, notify }) {
  let running = false,
    end = 0,
    writing = false,
    covered = false,
    position = step,
    pending = null
  const total = (i) => mins(duration)[i] * 60
  let remaining = total(step),
    windows = [],
    stopped = false
  const marks = [[], [], []]
  const left = () => (running ? Math.max(0, Math.ceil((end - Date.now()) / 1000)) : remaining)
  const cmd = (action, key, label, style = '') =>
    `<button type="button" class="${style}" data-screen="${action}" aria-label="${text(label)}" title="${text(label)}">${glyph(key, 24)}</button>`
  const root = () => windows.map((x) => x.root)
  function markup() {
    const prompt = [a.ask, a.doIt, a.explain][position][lang]
    const artwork = `<div class="emblem" aria-hidden="true"><i></i><i></i><img src="${icon}" alt=""></div>`
    return `<section class="board ${covered ? 'is-covered' : ''}" aria-label="${t.board}">
   <div class="bt"><img class="bt-logo" alt="DD365" src="${brand}"><div class="board-name">${a.day}　/　${text(a.title[lang])}</div><div class="moving">${[0, 1, 2].map((j) => `<i class="${j <= position ? 'passed' : ''}"></i>`).join('')}</div></div>
   <div class="screen ${writing && !covered ? 'drawing' : ''}">
    ${
      covered
        ? `<div class="blank">${glyph('hide', 60)}<strong>${t.covered}</strong></div>`
        : `<div class="script" aria-live="polite"><span>0${position + 1}　${t['step' + position]}</span><h2 class="${prompt.length > (lang === 'en' ? 90 : 42) ? 'long' : ''}">${text(prompt)}</h2></div>${artwork}<svg class="penLayer" viewBox="0 0 1000 600" preserveAspectRatio="none" aria-hidden="true"></svg>`
    }
   </div>
   <div class="dock">
     <div>${cmd('prev', 'back', t.prev)}<b class="count">${position + 1} / 3</b>${cmd('next', 'go', t.next, 'bn')}</div>
     <div>${cmd('pen', 'pen', t.pen)}${cmd('erase', 'eraser', t.rubber)}${cmd('hide', covered ? 'eye' : 'hide', covered ? t.reveal : t.hide)}</div>
     <div><button type="button" class="time" data-screen="timer"><span class="time-glyph">${glyph(running ? 'pause' : 'play')}</span><b class="stamp">${clockValue(left())}</b></button>${cmd('resetTime', 'again', t.clearTime, 'resetTime')}</div>
     <div>${cmd('stop', 'x', t.end)}</div>
   </div>
  </section>`
  }
  function updateTicks() {
    const s = left()
    if (s === 0 && running) {
      running = false
      remaining = 0
      end = 0
    }
    for (const el of root()) {
      const target = el.querySelector('.stamp')
      if (!target) continue
      const parent = target.parentNode
      const label = t[running ? 'pause' : s ? 'start' : 'clearTime']
      if (target.textContent !== clockValue(s)) target.textContent = clockValue(s)
      if (parent.getAttribute('title') !== label) {
        parent.setAttribute('title', label)
        parent.setAttribute('aria-label', label)
        parent.querySelector('.time-glyph').innerHTML = glyph(running ? 'pause' : 'play')
      }
      parent.classList.toggle('overtime', s === 0)
    }
    notify?.({ position, running, remaining: s, covered })
  }
  function draw() {
    const lines = marks[position]
    for (const el of root()) {
      const stage = el.querySelector('.penLayer')
      if (!stage) continue
      let svg = ''
      for (const path of lines) {
        if (path.length === 0) continue
        if (path.length === 1) svg += `<circle cx="${path[0][0]}" cy="${path[0][1]}" r="5" fill="#ffcc55"/>`
        else
          svg += `<polyline points="${path.map(([x, y]) => x + ',' + y).join(' ')}" stroke="#ffb636" fill="none" stroke-width="5" stroke-linejoin="round" vector-effect="non-scaling-stroke" stroke-linecap="round"/>`
      }
      if (pending) svg += `<circle cx="${pending[0]}" cy="${pending[1]}" r="5" fill="#ffe895"/>`
      stage.innerHTML = svg
      const undo = el.querySelector('[data-screen=erase]')
      undo.disabled = !lines.length && !pending
    }
  }
  function setupPen(root) {
    const stage = root.querySelector('.penLayer')
    if (!stage) return
    const point = (e) => {
      const b = stage.getBoundingClientRect()
      return [
        Math.round(1000 * Math.min(1, Math.max(0, (e.clientX - b.left) / b.width))),
        Math.round(600 * Math.min(1, Math.max(0, (e.clientY - b.top) / b.height))),
      ]
    }
    let id = -1,
      last = null,
      stroke = null
    stage.onpointerdown = (e) => {
      if (!writing || covered || id !== -1 || e.button !== 0) return
      id = e.pointerId
      stage.setPointerCapture(id)
      last = point(e)
      stroke = null
    }
    stage.onpointermove = (e) => {
      if (id !== e.pointerId) return
      const k = point(e)
      if (Math.hypot(last[0] - k[0], last[1] - k[1]) < 3) return
      if (!stroke) {
        pending = null
        stroke = [last]
        marks[position].push(stroke)
        if (marks[position].length > 64) marks[position].shift()
      }
      if (stroke.length < 1250) stroke.push(k)
      last = k
      draw()
    }
    stage.onpointerup = (e) => {
      if (id !== e.pointerId) return
      if (!stroke) {
        if (pending) {
          marks[position].push([pending, point(e)])
          if (marks[position].length > 64) marks[position].shift()
          pending = null
        } else pending = point(e)
      }
      id = -1
      draw()
    }
    stage.onpointercancel = stage.onlostpointercapture = () => {
      id = -1
      stroke = null
    }
  }
  // An authored question may be longer than the current collection. Preserve the size of the
  // controls. Give the question the space occupied by the illustration before reducing type.
  function fitPrompt(el) {
    const box = el.querySelector('.screen'),
      copy = el.querySelector('.script')
    if (stopped || !box || !copy || !box.clientWidth || !box.clientHeight) return
    const text = copy.querySelector('h2'),
      logo = box.querySelector('.emblem')
    const wnd = box.ownerDocument.defaultView
    text.style.removeProperty('font-size')
    box.classList.remove('more-copy', 'read-copy')
    const style = wnd.getComputedStyle(box)
    const room = box.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom)
    const tall = style.flexDirection.startsWith('column')
    const fits = () => copy.scrollHeight <= room + 1 && copy.scrollWidth <= copy.clientWidth + 1
    if (fits() && (!tall || copy.scrollHeight + logo.offsetHeight + parseFloat(style.rowGap) <= room + 1)) return
    box.classList.add('more-copy')
    if (fits()) return
    let lo = 15,
      hi = Math.floor(parseFloat(wnd.getComputedStyle(text).fontSize)),
      best = lo
    while (hi >= lo) {
      const n = Math.floor((lo + hi) / 2)
      text.style.fontSize = n + 'px'
      if (fits()) {
        best = n
        lo = n + 1
      } else hi = n - 1
    }
    text.style.fontSize = best + 'px'
    if (!fits()) box.classList.add('read-copy')
  }
  function paint() {
    for (const el of root()) {
      const focus = el.getRootNode().activeElement?.dataset?.screen
      el.innerHTML = markup()
      const q = (id) => el.querySelector('[data-screen=' + id + ']')
      q('prev').disabled = position === 0 || covered
      q('next').disabled = position === 2 || covered
      q('pen').disabled = q('erase').disabled = covered
      q('pen').setAttribute('aria-pressed', String(writing && !covered))
      q('pen').title = t.penHint
      if (focus && q(focus) && !q(focus).disabled) q(focus).focus({ preventScroll: true })
      setupPen(el)
      fitPrompt(el)
    }
    draw()
    updateTicks()
  }
  const tick = setInterval(updateTicks, 300)
  function stop() {
    if (stopped) return
    stopped = true
    clearInterval(tick)
    detach()
    leave(position)
  }
  function detach() {
    const all = windows.slice()
    windows = []
    for (const { root, wnd, keys, pageHide, resize } of all) {
      resize.disconnect()
      root.onclick = null
      if (wnd === window) boardKeys(null)
      else wnd.removeEventListener('keydown', keys, true)
      wnd.removeEventListener('pagehide', pageHide)
      root.replaceChildren()
      if (wnd !== window && !wnd.closed) wnd.close()
    }
  }
  function act(key) {
    if (stopped) return
    if (key === 'stop') {
      stop()
      return
    }
    if (key === 'hide') {
      covered = !covered
      if (covered) {
        remaining = left()
        running = false
      }
      pending = null
    } else if (key === 'timer') {
      if (running) {
        remaining = left()
        running = false
      } else {
        if (remaining === 0) remaining = total(position)
        end = Date.now() + remaining * 1000
        running = true
      }
      updateTicks()
      return
    } else if (key === 'resetTime') {
      running = false
      remaining = total(position)
      updateTicks()
      return
    } else if (covered) return
    else if (key === 'prev' || key === 'next' || /^[012]$/.test(key)) {
      const next = /^[012]$/.test(key) ? Number(key) : position + (key === 'prev' ? -1 : 1)
      if (next < 0 || next > 2 || next === position) return
      pending = null
      position = next
      running = false
      remaining = total(position)
    } else if (key === 'pen') {
      writing = !writing
      pending = null
    } else if (key === 'erase') {
      marks[position] = []
      pending = null
      draw()
      return
    } else if (key === 'undo') {
      if (pending) pending = null
      else marks[position].pop()
      draw()
      return
    }
    paint()
  }
  function attach(el, wnd = window) {
    const keys = (e) => {
      if (e.isComposing || e.altKey) return
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() !== 'z') return
      const key =
        {
          ' ': 'timer',
          ArrowRight: 'next',
          ArrowLeft: 'prev',
          p: 'pen',
          P: 'pen',
          Escape: 'stop',
          b: 'hide',
          B: 'hide',
        }[e.key] || ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z' ? 'undo' : '')
      if (!key || (e.key === ' ' && e.composedPath()[0]?.closest?.('button'))) return
      e.stopImmediatePropagation()
      e.preventDefault()
      if (!e.repeat) act(key)
    }
    const pageHide = () => stop()
    const resize = new wnd.ResizeObserver(() => fitPrompt(el))
    windows.push({ root: el, wnd, keys, pageHide, resize })
    resize.observe(el)
    wnd.addEventListener('pagehide', pageHide, { once: true })
    if (wnd === window) boardKeys(keys)
    else wnd.addEventListener('keydown', keys, true)
    el.onclick = (e) => {
      const k = e.target.closest('[data-screen]')?.dataset.screen
      if (k) {
        e.stopPropagation()
        act(k)
      }
    }
    paint()
  }
  function moveHere(el) {
    if (stopped) return
    detach()
    attach(el)
  }
  return { attach, act, stop, moveHere }
}
