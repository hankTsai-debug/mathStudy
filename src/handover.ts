// The one-time move from GitHub Pages (hanktsai-debug.github.io/mathStudy/) to Cloudflare Pages.
//
// Progress lives in localStorage, which belongs to one origin, so the new address cannot read the old
// one. The old address now serves a "Math Islands has moved 數學島搬家了" page (moved/index.html,
// moved/main.ts). It reads the saved progress there and links to the new address with the progress in the
// URL fragment: `#import=<base64url JSON>`. A fragment is never sent to a server, so the progress does
// not reach any log. The new site reads it once on start (takeHandover in src/store.ts), merges it, and
// removes it from the address bar.
//
// Merging never loses a star: each level keeps the higher of the two. Opening the link twice changes
// nothing. A made-up link can only add stars on that device; stars earn no coins (coins come only from a
// level finished while signed in, src/coins.ts), so the worst case is a child seeing stars not earned.

import type { Lang } from './i18n'
import { ISLANDS } from './islands'
import type { Progress } from './store'

export const IMPORT_PARAM = 'import'
/** Format version of the payload, so a later format can be told apart. */
const VERSION = 1
/**
 * The longest payload accepted. 27 levels of stars and four settings encode to about 900 characters;
 * browsers accept fragments far longer (Chrome about 2 MB, Safari about 80 KB), so 8 000 leaves room and
 * still refuses junk.
 */
export const MAX_PAYLOAD = 8000

const LEVEL_IDS = new Set<string>(ISLANDS.flatMap(i => i.levels.map(l => l.id)))
const AGES = new Set([5, 6, 7, 8, 9, 10])

/** The parts of a saved progress that may be handed over, checked field by field. */
export type Handover = Partial<Pick<Progress, 'lang' | 'voice' | 'sfx' | 'age'>> & { stars: Record<string, number> }

/** Keeps known fields with valid values only. Returns null when nothing is worth handing over. */
export function cleanHandover(x: unknown): Handover | null {
  if (!x || typeof x !== 'object' || Array.isArray(x)) return null
  const o = x as Record<string, unknown>
  const out: Handover = { stars: {} }
  if (o.lang === 'zh' || o.lang === 'en') out.lang = o.lang as Lang
  if (typeof o.voice === 'boolean') out.voice = o.voice
  if (typeof o.sfx === 'boolean') out.sfx = o.sfx
  if (typeof o.age === 'number' && AGES.has(o.age)) out.age = o.age
  if (o.stars && typeof o.stars === 'object' && !Array.isArray(o.stars)) {
    for (const [id, n] of Object.entries(o.stars as Record<string, unknown>)) {
      if (LEVEL_IDS.has(id) && typeof n === 'number' && Number.isInteger(n) && n >= 1 && n <= 3) out.stars[id] = n
    }
  }
  return Object.keys(out.stars).length || out.age !== undefined ? out : null
}

const toB64url = (text: string) => {
  const bytes = new TextEncoder().encode(text)
  let bin = ''
  for (const b of bytes) bin += String.fromCharCode(b)
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}
const fromB64url = (s: string) => {
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(s.length / 4) * 4, '='))
  return new TextDecoder().decode(Uint8Array.from(bin, c => c.charCodeAt(0)))
}

/**
 * The link to the new address that carries the progress saved on this device (`raw` is the stored
 * JSON text, or null). Without progress worth carrying, the plain new address.
 */
export function handoverUrl(newUrl: string, raw: string | null): string {
  let saved: unknown = null
  try {
    saved = raw ? JSON.parse(raw) : null
  } catch {
    // Unreadable old progress: there is nothing to carry, and the child still gets to the new address.
    console.warn('Math Islands: the saved progress could not be read, so it is not carried over')
  }
  const h = cleanHandover(saved)
  const url = newUrl.replace(/#.*$/, '')
  if (!h) return url
  const payload = toB64url(JSON.stringify({ v: VERSION, p: h }))
  return payload.length <= MAX_PAYLOAD ? `${url}#${IMPORT_PARAM}=${payload}` : url
}

/** The progress in a `#import=...` fragment, or null when the fragment holds none (or junk). */
export function readHandover(hash: string): Handover | null {
  const m = new RegExp(`^#?${IMPORT_PARAM}=([A-Za-z0-9_-]+)$`).exec(hash)
  if (!m || m[1].length > MAX_PAYLOAD) return null
  try {
    const body = JSON.parse(fromB64url(m[1])) as { v?: unknown; p?: unknown }
    return body.v === VERSION ? cleanHandover(body.p) : null
  } catch {
    return null
  }
}

/**
 * Puts handed-over progress into this device's progress. Every level keeps its higher star count.
 * Settings (language, sound, age) come from the old site only when this device has not saved any yet,
 * so a child who already played here keeps their choices; a missing age is filled in.
 */
export function mergeHandover(local: Progress, incoming: Handover, localIsNew: boolean): Progress {
  const stars = { ...local.stars }
  for (const [id, n] of Object.entries(incoming.stars)) stars[id] = Math.max(stars[id] ?? 0, n)
  const settings = localIsNew
    ? {
        lang: incoming.lang ?? local.lang,
        voice: incoming.voice ?? local.voice,
        sfx: incoming.sfx ?? local.sfx,
        age: incoming.age ?? local.age,
      }
    : { age: local.age ?? incoming.age }
  return { ...local, ...settings, stars }
}

/** How many stars the handover adds to this device. */
export const starsAdded = (before: Progress, after: Progress): number =>
  Object.entries(after.stars).reduce((sum, [id, n]) => sum + n - (before.stars[id] ?? 0), 0)
