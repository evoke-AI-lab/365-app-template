// Only selectors declared by the author can call the original application. No strings from URLs or files here.
const selector = op => '[data-w="' + op + '"]'
function target(op) {
  if (!op) return null
  return (
    [...document.querySelectorAll(selector(op.split('>')[0]))].find(
      (b) => !b.closest('[hidden]') && b.matches('button,a,[role=button]')
    ) || null
  )
}
export function nativeFor(spec) {
  const current = () => spec
  async function fire(path) {
    if (!path) return false
    for (const part of path.split('>')) {
      const el = target(part)
      if (!el || el.disabled) return false
      el.click()
    }
    return true
  }
  function tabs(c = current()) {
    return c.nav.flatMap((route) => {
      const el = target(route)
      if (!el) return []
      const active =
        (el.hasAttribute('aria-current') && el.getAttribute('aria-current') !== 'false') ||
        el.getAttribute('aria-pressed') === 'true' ||
        el.classList.contains('active')
      const label = el.textContent.trim() || el.title || el.getAttribute('aria-label')
      return label ? [{ label, active, route, disabled: el.disabled, sound: false }] : []
    })
  }
  return {
    current,
    fire,
    tabs,
    has: (route) => !!target(route),
    can: (route) => {
      const b = target(route)
      return !!b && !b.disabled
    },
  }
}
