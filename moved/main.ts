// moved/index.html: the page the old address (GitHub Pages) shows after the move: it carries this device's saved progress
// to the new address in the URL fragment (src/handover.ts) and goes there after a few seconds.

import './moved.css'
import { handoverUrl } from '../src/handover'
import { KEY } from '../src/store'

/** The new address, set at build time (vite.moved.config.ts reads MOVED_TO). */
const NEW_URL: string = import.meta.env.VITE_MOVED_TO
/** Seconds before the page goes on by itself, for a child who cannot read the button yet. */
const WAIT_S = 5

let raw: string | null = null
try {
  raw = localStorage.getItem(KEY)
} catch {
  // Blocked storage: there is no progress to read, so the child goes to the new address with none.
  console.warn('Math Islands: this browser blocks saved progress, so none is carried over')
}
const target = handoverUrl(NEW_URL, raw)
const go = document.getElementById('go') as HTMLAnchorElement
go.href = target
document.getElementById('address')!.textContent = NEW_URL
if (!target.includes('#import=')) document.getElementById('carry')!.hidden = true

const later = document.getElementById('later')!
let left = WAIT_S
const tick = () => {
  later.textContent = `${left} 秒後自動前往 · Going there in ${left} s`
  if (left-- <= 0) location.replace(target)
  else setTimeout(tick, 1000)
}
if (!new URLSearchParams(location.search).has('stay')) tick()
