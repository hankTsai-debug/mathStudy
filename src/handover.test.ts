import { describe, expect, it } from 'vitest'
import { cleanHandover, handoverUrl, MAX_PAYLOAD, mergeHandover, readHandover, starsAdded } from './handover'
import { ISLANDS } from './islands'
import type { Progress } from './store'

const NEW = 'https://math-islands.pages.dev/'
const ALL = ISLANDS.flatMap(i => i.levels.map(l => l.id))
const fresh = (): Progress => ({ lang: 'zh', voice: true, sfx: true, stars: {} })
const hashOf = (url: string) => url.slice(url.indexOf('#'))

describe('the hand-over from the old address', () => {
  it('carries stars and settings to the new address and back out of the fragment', () => {
    const old = { lang: 'en', voice: false, sfx: true, age: 7, stars: { 'forest-count': 3, 'forest-line': 1 } }
    const url = handoverUrl(NEW, JSON.stringify(old))
    expect(url.startsWith(`${NEW}#import=`)).toBe(true)
    expect(readHandover(hashOf(url))).toEqual(old)
  })

  it('fits every level with 3 stars well under the limit', () => {
    const url = handoverUrl(NEW, JSON.stringify({ lang: 'zh', voice: true, sfx: true, age: 10, stars: Object.fromEntries(ALL.map(id => [id, 3])) }))
    const payload = hashOf(url).slice('#import='.length)
    expect(payload.length).toBeGreaterThan(100)
    expect(payload.length).toBeLessThan(MAX_PAYLOAD / 4)
    expect(Object.keys(readHandover(hashOf(url))!.stars)).toHaveLength(ALL.length)
  })

  it('links to the plain new address when there is nothing to carry', () => {
    expect(handoverUrl(NEW, null)).toBe(NEW)
    expect(handoverUrl(NEW, '{broken')).toBe(NEW)
    expect(handoverUrl(NEW, JSON.stringify({ lang: 'zh', stars: {} }))).toBe(NEW)
  })

  it('keeps known levels and valid values only', () => {
    expect(cleanHandover({ stars: { 'forest-count': 2, nope: 3, 'forest-line': 9, 'bay-ten': 1.5 }, age: 99, lang: 'fr', voice: 'yes' })).toEqual({ stars: { 'forest-count': 2 } })
    expect(cleanHandover([1, 2])).toBeNull()
    expect(readHandover('#import=%%%')).toBeNull()
    expect(readHandover('#import=' + 'A'.repeat(MAX_PAYLOAD + 1))).toBeNull()
    expect(readHandover('#import=' + btoa(JSON.stringify({ v: 2, p: { stars: { 'forest-count': 1 } } })))).toBeNull()
    expect(readHandover('#/who')).toBeNull()
  })

  it('merges without losing a star, and twice is the same as once', () => {
    const local: Progress = { lang: 'zh', voice: true, sfx: true, age: 6, stars: { 'forest-count': 1, 'forest-line': 3 } }
    const incoming = { lang: 'en' as const, age: 8, stars: { 'forest-count': 3, 'forest-line': 2, 'forest-flash': 2 } }
    const once = mergeHandover(local, incoming, false)
    expect(once.stars).toEqual({ 'forest-count': 3, 'forest-line': 3, 'forest-flash': 2 })
    // this device was already used: its settings stay
    expect(once).toMatchObject({ lang: 'zh', age: 6 })
    expect(starsAdded(local, once)).toBe(4)
    expect(mergeHandover(once, incoming, false)).toEqual(once)
  })

  it('takes the old settings on a device that has saved nothing yet', () => {
    expect(mergeHandover(fresh(), { lang: 'en', voice: false, age: 9, stars: { 'forest-count': 2 } }, true)).toEqual({ lang: 'en', voice: false, sfx: true, age: 9, stars: { 'forest-count': 2 } })
  })
})
