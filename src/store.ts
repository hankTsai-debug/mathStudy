import { mergeHandover, readHandover, starsAdded } from './handover'
import type { Lang } from './i18n'

export interface Progress {
  lang: Lang
  voice: boolean
  /** Sound effects (counting notes, chimes); on even when the voice is off, for wordless play. */
  sfx: boolean
  /** The child's age, picked by a parent on first launch; islands for older children wait. */
  age?: number
  /** Best stars per level id. */
  stars: Record<string, number>
}

/** The localStorage key. The moved page on the old address (src/moved.ts) reads the same key. */
export const KEY = 'math-study:v1'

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

export function saveProgress(p: Progress) {
  try {
    localStorage.setItem(KEY, JSON.stringify(p))
  } catch {
    // Same as above.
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
