// The light and dark toggle puts `.dark` on <html>, keeps the choice, and gives the same class
// to the live demo in its frame (the same origin), so the demo follows the theme of the page.
const SCHEME_KEY = 'dovetail-site-scheme'
const root = document.documentElement
const demo = document.querySelector('[data-site-demo]')

function showDemoScheme(dark) {
  try {
    demo?.contentDocument?.documentElement.classList.toggle('dark', dark)
  } catch {
    // The frame is of another origin: it keeps the scheme of the system.
  }
}

function showScheme(dark) {
  root.classList.toggle('dark', dark)
  for (const toggle of document.querySelectorAll('[data-site-scheme-toggle]')) {
    toggle.setAttribute('aria-pressed', String(dark))
  }
  showDemoScheme(dark)
}

showScheme(root.classList.contains('dark'))
demo?.addEventListener('load', () => showDemoScheme(root.classList.contains('dark')))

for (const toggle of document.querySelectorAll('[data-site-scheme-toggle]')) {
  toggle.addEventListener('click', () => {
    const dark = !root.classList.contains('dark')
    try {
      localStorage.setItem(SCHEME_KEY, dark ? 'dark' : 'light')
    } catch {
      // Storage is off: the choice lasts until the page closes.
    }
    showScheme(dark)
  })
}
