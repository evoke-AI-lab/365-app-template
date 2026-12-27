// Local A4 fallback for web views that cannot open a system print dialog.
// A returned worksheet also carries a bounded copy of the visible answers and
// bilingual prompt as passive ASCII comments. No project or executable PDF objects.
// The HTML download and system print route retain selectable text.
const W = 595,
  H = 842,
  margin = 42,
  scale = 3
const dark = '#132940',
  muted = '#38536d'

export function imagePDF(images, record = '') {
  // Offsets must be byte counts. PDF syntax is ASCII, JPEGs stay binary.
  const offsets = [0],
    chunks = []
  let size = 0
  function add(part) {
    chunks.push(part)
    size += typeof part === 'string' ? part.length : part.size
  }
  function object(id, data, stream) {
    offsets.push(size)
    add(id + ' 0 obj\n<< ' + data + (stream ? ' /Length ' + stream.size : '') + ' >>\n')
    if (stream) {
      add('stream\n')
      add(stream)
      add('\nendstream\n')
    }
    add('endobj\n')
  }
  add('%PDF-1.4\n')
  if (record) {
    const payload = encodeURIComponent(record)
    if (payload.length > 32000) throw Error('Response too large')
    add('%DD365-Response ' + payload.length + '\n')
    for (let i = 0; i < payload.length; i += 180) add('%' + payload.slice(i, i + 180) + '\n')
  }
  object(1, '/Type /Catalog /Pages 2 0 R')
  object(
    2,
    '/Type /Pages /Count ' + images.length + ' /Kids [' + images.map((_, i) => 4 + 2 * i + ' 0 R').join(' ') + ']'
  )
  object(3, '', new Blob(['q ' + W + ' 0 0 ' + H + ' 0 0 cm /Sheet Do Q\n']))
  images.forEach((image, i) => {
    const id = 4 + 2 * i
    object(
      id,
      '/Type /Page /Parent 2 0 R /MediaBox [0 0 ' +
        W +
        ' ' +
        H +
        '] /Contents 3 0 R /Resources << /XObject << /Sheet ' +
        (id + 1) +
        ' 0 R >> >>'
    )
    object(
      id + 1,
      '/Type /XObject /Subtype /Image /Width ' +
        W * scale +
        ' /Height ' +
        H * scale +
        ' /BitsPerComponent 8 /ColorSpace /DeviceRGB /Filter /DCTDecode',
      image
    )
  })
  const xref = size
  add('xref\n0 ' + offsets.length + '\n0000000000 65535 f \n')
  for (const pos of offsets.slice(1)) add(String(pos).padStart(10, '0') + ' 00000 n \n')
  add('trailer\n<< /Size ' + offsets.length + ' /Root 1 0 R >>\nstartxref\n' + xref + '\n%%EOF\n')
  return new Blob(chunks, { type: 'application/pdf' })
}

export function lines(ctx, value, width) {
  const result = []
  // Keep English words together. Break unusually long tokens by grapheme.
  const parts = new Intl.Segmenter(undefined, { granularity: 'grapheme' })
  const words = new Intl.Segmenter(undefined, { granularity: 'word' })
  for (const p of value.split(/\r\n?|\n/)) {
    let line = ''
    const push = (token) => {
      if (line && ctx.measureText(line + token).width > width) {
        result.push(line.trimEnd())
        line = ''
      }
      if (line || token.trim()) line += token
    }
    // Keep Chinese punctuation on the correct side of a line break. Joining
    // before measuring also protects the right margin and keeps a short word
    // with the full stop rather than printing a line consisting only of "。".
    const tokens = []
    for (const { segment } of words.segment(p)) {
      const prior = tokens.at(-1)
      if (prior && (/[「『（《〈【“‘]$/u.test(prior) || /^[，、。！？：；」』）》〉】”’]/u.test(segment))) {
        tokens[tokens.length - 1] += segment
      } else tokens.push(segment)
    }
    for (const token of tokens) {
      if (ctx.measureText(token).width <= width) push(token)
      else for (const { segment } of parts.segment(token)) push(segment)
    }
    result.push(line)
  }
  return result
}

export async function sheetPDF(root, accent, record = '') {
  const logo = root.querySelector('header img'),
    icon = root.querySelector('.name img')
  await Promise.all([logo.decode(), icon.decode()])
  const canvas = document.createElement('canvas')
  canvas.width = W * scale
  canvas.height = H * scale
  const g = canvas.getContext('2d', { alpha: false })
  g.scale(scale, scale)
  const pages = []
  const text = (host, key) => host.querySelector(key).textContent
  const font = (size, bold = false, ink = dark) => {
    g.fillStyle = ink
    g.font = (bold ? '700 ' : '400 ') + size + 'px system-ui,"PingFang HK",sans-serif'
    g.textBaseline = 'top'
  }
  let y
  const line = (from = margin) => {
    g.fillStyle = '#99afc1'
    g.fillRect(from, y, W - margin - from, 0.7)
  }
  const start = () => {
    g.fillStyle = 'white'
    g.fillRect(0, 0, W, H)
    g.drawImage(logo, margin, margin, 87, (87 * logo.naturalHeight) / logo.naturalWidth)
    font(11, true, accent)
    g.textAlign = 'right'
    g.fillText(text(root, 'header b') + '   /   ' + (pages.length + 1), W - margin, margin + 4)
    g.textAlign = 'left'
    y = margin + 32
    line()
    y += 15
    g.drawImage(icon, margin, y, 43, 43)
    const spans = root.querySelectorAll('.name span')
    font(10, false, muted)
    g.fillText(spans[0].textContent, margin + 55, y)
    font(19, true)
    g.fillText(text(root, 'h1'), margin + 55, y + 17, W - 2 * margin - 55)
    if (spans[1]) {
      font(10, false, muted)
      g.fillText(spans[1].textContent, margin + 55, y + 44)
      y += 15
    }
    y += 59
  }
  async function flush() {
    const jpg = await new Promise((ok) => canvas.toBlob(ok, 'image/jpeg', 0.94))
    if (jpg?.type !== 'image/jpeg') throw Error('JPEG unavailable')
    pages.push(jpg)
  }
  const fit = async (height) => {
    if (y + height <= H - margin) return
    await flush()
    start()
  }
  const left = margin + 38,
    width = W - margin - left
  try {
    start()
    const footer = root.querySelector('footer'),
      svg = footer.querySelector('svg')
    const footHeight = svg ? 100 : 68
    const sections = Array.from(root.querySelectorAll('article'), (article) => {
      const response = article.querySelector('p')
      font(13, true)
      const prompt = lines(g, text(article, 'strong'), width)
      font(11)
      const answer = response ? lines(g, response.textContent, width) : null
      return { article, prompt, answer }
    })
    // Allocate the unused space above the footer to the pupils' writing lines.
    const textHeight = sections.reduce((n, s) => n + 45 + 18 * s.prompt.length, 0)
    const gap = Math.min(
      36,
      Math.max(21, Math.floor((H - margin - footHeight - y - textHeight) / (sections.length * 3)))
    )
    for (const { article, prompt, answer } of sections) {
      await fit(45 + 18 * prompt.length + (answer ? 5 + 16 * Math.min(answer.length, 12) : gap * 3))
      line()
      y += 13
      font(17, true, accent)
      g.fillText(text(article, 'b'), margin, y)
      font(10, false, muted)
      g.fillText(text(article, 'span'), left, y)
      y += 16
      font(13, true)
      for (const row of prompt) {
        g.fillText(row, left, y)
        y += 18
      }
      if (answer) {
        y += 5
        for (const row of answer) {
          await fit(16)
          font(11)
          g.fillText(row, left, y)
          y += 16
        }
      } else {
        for (let n = 0; n < 3; n++) {
          y += gap
          line(left)
        }
      }
      y += 16
    }
    // The same three teaching cues are visible in the desk and in print.
    // Wrap the text using the export font, independent of device or zoom.
    const notes = Array.from(root.querySelectorAll('aside section'), (section) => {
      font(11)
      return { title: text(section, 'b'), rows: lines(g, text(section, 'p'), W - 2 * margin - 30) }
    })
    if (notes.length) {
      const blockHeight = notes.reduce((n, m) => n + 27 + 16 * m.rows.length, 18)
      await fit(blockHeight + footHeight + 14)
      const top = y
      g.fillStyle = '#f1f6fa'
      g.fillRect(margin, y, W - 2 * margin, blockHeight)
      g.fillStyle = accent
      g.fillRect(margin, y, 3, blockHeight)
      y += 13
      for (const item of notes) {
        font(11, true, accent)
        g.fillText(item.title, margin + 15, y)
        y += 17
        font(11)
        for (const line of item.rows) {
          g.fillText(line, margin + 15, y)
          y += 16
        }
        y += 10
      }
      y = top + blockHeight + 14
    }
    await fit(footHeight)
    line()
    y += 12
    font(10, true)
    const qrTop = y
    for (const row of lines(
      g,
      text(footer, 'b') + footer.querySelector('b').nextSibling.textContent,
      W - 2 * margin - (svg ? 95 : 0)
    )) {
      g.fillText(row, margin, y)
      y += 14
    }
    font(10, false, muted)
    const link = footer.querySelector('a')
    for (const row of lines(
      g,
      text(footer, 'p') + (link ? '   ' + link.textContent + ' →' : ''),
      W - 2 * margin - (svg ? 95 : 0)
    )) {
      g.fillText(row, margin, y + 4)
      y += 14
    }
    if (svg) {
      // Preserve the QR quiet zone and integer pixel size across both engines.
      const cells = svg.viewBox.baseVal.width,
        unit = Math.floor((82 * scale) / cells)
      g.setTransform(unit, 0, 0, unit, (W - margin) * scale - unit * cells, qrTop * scale)
      g.fillStyle = dark
      g.fill(new Path2D(svg.querySelector('path:last-child').getAttribute('d')))
    }
    await flush()
    return imagePDF(pages, record)
  } finally {
    canvas.width = canvas.height = 0
  }
}
