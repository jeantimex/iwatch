import { readPreference, savePreference } from './preferences'
import { startViewer } from './studio/viewer'

const stage = document.getElementById('stage')!
const canvas = document.getElementById('scene') as HTMLCanvasElement
const startup = document.getElementById('startup')!

function revealViewer() {
  if (startup.classList.contains('ready')) return
  document.querySelector('main')!.inert = false
  startup.classList.add('ready')
  startup.addEventListener('animationend', (event) => {
    if (event.target === startup) startup.remove()
  })
}

const themeSwitch = document.getElementById('theme-switch') as HTMLButtonElement
const systemTheme = window.matchMedia('(prefers-color-scheme: dark)')
let themeMode = readPreference('theme-mode') === 'manual' ? 'manual' : 'system'
let darkTheme = themeMode === 'system' ? systemTheme.matches : readPreference('theme') === 'dark'

function applyTheme() {
  document.documentElement.dataset.theme = darkTheme ? 'dark' : 'light'
  themeSwitch.setAttribute('aria-checked', String(darkTheme))
  themeSwitch.title =
    themeMode === 'system'
      ? `Following system appearance (${darkTheme ? 'dark' : 'light'}). Click to choose manually.`
      : 'Manual appearance selected. Click to follow system appearance.'
  document
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute('content', darkTheme ? '#172744' : '#e3e9ef')
}

applyTheme()

themeSwitch.onclick = () => {
  if (themeMode === 'system') {
    themeMode = 'manual'
    darkTheme = !darkTheme
  } else {
    // A second click returns to the system preference without adding a third theme.
    themeMode = 'system'
    darkTheme = systemTheme.matches
  }
  applyTheme()
  savePreference('theme-mode', themeMode)
  if (themeMode === 'manual') savePreference('theme', darkTheme ? 'dark' : 'light')
}

systemTheme.addEventListener('change', (event) => {
  if (themeMode !== 'system') return
  darkTheme = event.matches
  applyTheme()
})

// Let the browser paint the startup screen before building the scene.
requestAnimationFrame(() =>
  requestAnimationFrame(() => {
    try {
      startViewer(stage, canvas, () => darkTheme, revealViewer)
    } catch (error) {
      stage.textContent = '3D display unavailable · WebGL 2 required'
      revealViewer()
      console.error(error)
    }
  }),
)
