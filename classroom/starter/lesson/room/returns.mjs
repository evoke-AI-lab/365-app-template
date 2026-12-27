import { maxCard } from './model.mjs'

// Only our own leading comments are read. Files never enter an iframe or PDF viewer.
// Validation of the decoded schema, app and activity remains the caller's job.
export async function readSubmission(file) {
  if (!file?.size || file.size > 16 * 1024 * 1024) return ''
  try {
    const input = await file.slice(0, 34000).text()
    // Legacy cards keep the original byte limit, separate from the PDF envelope.
    if (!input.startsWith('%PDF-')) return file.size <= maxCard ? input : ''
    const header = input.match(/^%PDF-1\.4\n%DD365-Response ([1-9]\d{0,4})\n/)
    if (!header || +header[1] > 32000 || !(await file.slice(-24).text()).endsWith('\n%%EOF\n')) return ''
    let encoded = '',
      at = header[0].length
    while (encoded.length < +header[1]) {
      const end = input.indexOf('\n', at)
      if (input[at] !== '%' || end <= at + 1 || end - at > 181) return ''
      encoded += input.slice(at + 1, end)
      at = end + 1
    }
    if (encoded.length !== +header[1] || !input.startsWith('1 0 obj\n', at)) return ''
    const decoded = decodeURIComponent(encoded)
    return decoded.length <= maxCard ? decoded : ''
  } catch {
    return ''
  }
}

// Kept only in the current document. A projection or a change of experiment
// cannot relabel, overwrite, or silently acknowledge a student's earlier work.
export function responseBook() {
  const drafts = new Map()
  const signature = (d) => JSON.stringify(d.answers)
  const modified = (d) => signature(d) !== d.baseline
  function select(lesson, activity) {
    const { code, step, prompt } = activity
    const key = JSON.stringify([lesson.id, lesson.view, code, step, prompt['zh-HK'], prompt.en])
    if (!drafts.has(key)) {
      const d = { lesson, activity, answers: ['', '', ''], revision: 0, receipt: null }
      d.baseline = signature(d)
      drafts.set(key, d)
    }
    return drafts.get(key)
  }
  function restore(d, values) {
    d.answers = [...values]
    d.revision++
    d.receipt = null
    d.baseline = signature(d)
  }
  function edit(d, i, value) {
    if (d.answers[i] === value) return
    d.answers[i] = value
    d.revision++
    d.receipt = null
  }
  function request(d, revision = d.revision) {
    if (d.revision !== revision) return null
    return (d.receipt = { revision })
  }
  function confirm(d, receipt) {
    if (!receipt || d.receipt !== receipt || receipt.revision !== d.revision) return false
    d.baseline = signature(d)
    d.receipt = null
    return true
  }
  const unsaved = () => [...drafts.values()].filter(modified)
  return { select, restore, edit, request, confirm, modified, unsaved, dirty: () => unsaved().length > 0 }
}
