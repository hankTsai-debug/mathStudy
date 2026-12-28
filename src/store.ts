import { mergeHandover, readHandover, starsAdded } from './handover'
import type { Lang } from './i18n'

export interface Progress {
  lang: Lang
  voice: boolean
  /** Sound effects (counting notes, chimes); on even when the voice is off, for wordless play. */
  sfx: boolean
  /** The child's age, picked by a parent on first launch; islands for older children wait. */
  age?: number
  /** Best stars per level id, of whoever is playing (see starsKey). */
  stars: Record<string, number>
}

/**
 * The localStorage key: the settings, and the device's shared stars, which a child who is not signed in
 * plays with. The moved page on the old address (moved/main.ts) reads the same key, and the hand-over
 * (takeHandover) writes into it.
 */
export const KEY = 'math-study:v1'

/**
 * Stars per child (Q-MI2): a signed-in child's stars are kept on the device under their account child id.
 * The first time a child plays on a device, they start with a copy of the device's shared stars, so a
 * child who played here before sign-in existed loses nothing.
 */
export const STARS_PREFIX = 'math-study:stars:'
export const starsKey = (childId: string) => `${STARS_PREFIX}${childId}`

const cleanStars = (x: unknown): Record<string, number> | null => {
  if (!x || typeof x !== 'object' || Array.isArray(x)) return null
  const out: Record<string, number> = {}
  for (const [id, n] of Object.entries(x as Record<string, unknown>)) if (typeof n === 'number' && n > 0) out[id] = n
  return out
}

export function loadProgress(): Progress {
  const fallback: Progress = { lang: 'zh', voice: true, sfx: true, stars: {} }
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<Progress> | null
    if (saved) return { ...fallback, ...saved, stars: saved.stars ?? {} }
  } catch {
    // Private mode or blocked storage: play without saving.
  }
  return fallback
}

/**
 * The stars of `childId` on this device, or the shared stars for null (not signed in). A child seen here for
 * the first time gets a copy of the shared stars, saved at once, so later signed-out play stays apart.
 */
export function loadStars(childId: string | null): Record<string, number> {
  const shared = loadProgress().stars
  if (childId === null) return shared
  try {
    const own = cleanStars(JSON.parse(localStorage.getItem(starsKey(childId)) ?? 'null'))
    if (own) return own
    localStorage.setItem(starsKey(childId), JSON.stringify(shared))
  } catch {
    // Blocked storage or an unreadable entry: start from the shared stars, as on a new device.
  }
  return { ...shared }
}

/**
 * Saves the settings, and `p.stars` as the stars of `childId` (null: the device's shared stars). With a child,
 * the shared stars stay as they were.
 */
export function saveProgress(p: Progress, childId: string | null = null) {
  try {
    if (childId === null) {
      localStorage.setItem(KEY, JSON.stringify(p))
      return
    }
    localStorage.setItem(KEY, JSON.stringify({ ...p, stars: loadProgress().stars }))
    localStorage.setItem(starsKey(childId), JSON.stringify(p.stars))
  } catch {
    // Same as above.
  }
}

/** Removes the stars of children no longer in the family (`keep`: the ids still there), or of one child. */
export function forgetStars(keep: { except: string[] } | { only: string }) {
  try {
    if ('only' in keep) return localStorage.removeItem(starsKey(keep.only))
    const stay = new Set(keep.except.map(starsKey))
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const k = localStorage.key(i)
      if (k && k.startsWith(STARS_PREFIX) && !stay.has(k)) localStorage.removeItem(k)
    }
  } catch {
    // Blocked storage: nothing is kept, so nothing is left behind.
  }
}

function hasSavedProgress(): boolean {
  try {
    return localStorage.getItem(KEY) !== null
  } catch {
    return false
  }
}

/**
 * Once, on start: progress handed over from the old address in `#import=...` (src/handover.ts) is merged
 * into this device's progress and saved, and the fragment is removed from the address bar (also from the
 * history entry, so Back does not bring it again). Returns the stars it added, or null without a handover.
 */
export function takeHandover(): number | null {
  const incoming = readHandover(location.hash)
  if (!location.hash.startsWith('#import=')) return null
  history.replaceState(null, '', location.pathname + location.search)
  if (!incoming) {
    console.warn('Math Islands: the progress in the link could not be read')
    return null
  }
  const before = loadProgress()
  const after = mergeHandover(before, incoming, !hasSavedProgress())
  saveProgress(after)
  return starsAdded(before, after)
}
