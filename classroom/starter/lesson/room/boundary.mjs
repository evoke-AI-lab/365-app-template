// Install before the subject. Native canvas shortcuts must not process the desk's keyboard input,
// including when an existing activity installs capture listeners directly on window.
let presenter = null
export const entryLocale = document.documentElement.lang
export function boardKeys(listener) {
  presenter = listener
}
for (const kind of ['keydown', 'keyup', 'keypress']) {
  window.addEventListener(
    kind,
    (event) => {
      const owned = event.composedPath().some((n) => n?.localName === 'dd365-desk' || n?.localName === 'dd365-bar')
      if (!owned && !presenter) return
      if (kind === 'keydown' && presenter) presenter(event)
      // Leave native tabbing, text editing, button activation and dialog dismissal to the browser.
      event.stopImmediatePropagation()
    },
    true
  )
}
