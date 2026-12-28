import { beforeEach, describe, expect, it } from 'vitest'
import { forgetStars, KEY, loadProgress, loadStars, saveProgress, starsKey } from './store'
import { installStorage, type MemoryStorage } from './testStorage'

let ls: MemoryStorage
const shared = (stars: Record<string, number>) => ls.setItem(KEY, JSON.stringify({ lang: 'zh', voice: true, sfx: true, age: 7, stars }))

beforeEach(() => { ls = installStorage() })

describe('stars per child (Q-MI2)', () => {
  it('signed out plays with the device shared stars', () => {
    shared({ 'forest-count': 2 })
    expect(loadStars(null)).toEqual({ 'forest-count': 2 })
  })

  it('a child new on this device starts with a copy of the shared stars, kept apart from then on', () => {
    shared({ 'forest-count': 2 })
    expect(loadStars('ann')).toEqual({ 'forest-count': 2 })
    // Ann plays: her stars change, the shared stars do not
    saveProgress({ ...loadProgress(), stars: { 'forest-count': 3, 'bay-make10': 1 } }, 'ann')
    expect(loadStars('ann')).toEqual({ 'forest-count': 3, 'bay-make10': 1 })
    expect(loadStars(null)).toEqual({ 'forest-count': 2 })
    // later signed-out play does not reach Ann, who already has her own copy
    saveProgress({ ...loadProgress(), stars: { 'forest-count': 2, 'shape-names': 3 } }, null)
    expect(loadStars('ann')).toEqual({ 'forest-count': 3, 'bay-make10': 1 })
    // Leo, new here, gets a copy of the shared stars as they are now
    expect(loadStars('leo')).toEqual({ 'forest-count': 2, 'shape-names': 3 })
  })

  it('siblings keep their own stars', () => {
    saveProgress({ ...loadProgress(), stars: { 'forest-count': 1 } }, 'ann')
    saveProgress({ ...loadProgress(), stars: { 'forest-line': 3 } }, 'leo')
    expect(loadStars('ann')).toEqual({ 'forest-count': 1 })
    expect(loadStars('leo')).toEqual({ 'forest-line': 3 })
  })

  it('a child saves the settings for the device, but not the shared stars', () => {
    shared({ 'forest-count': 2 })
    saveProgress({ lang: 'en', voice: false, sfx: true, age: 9, stars: { 'forest-count': 3 } }, 'ann')
    expect(loadProgress()).toEqual({ lang: 'en', voice: false, sfx: true, age: 9, stars: { 'forest-count': 2 } })
  })

  it('a child with no stars at all (a new device, no old stars) starts empty and stays saved', () => {
    expect(loadStars('ann')).toEqual({})
    expect(ls.getItem(starsKey('ann'))).toBe('{}')
  })

  it('forgets the stars of children no longer in the family, or of one child', () => {
    for (const id of ['ann', 'leo', 'mei']) saveProgress({ ...loadProgress(), stars: { 'forest-count': 1 } }, id)
    forgetStars({ except: ['ann', 'leo'] })
    expect([ls.getItem(starsKey('ann')), ls.getItem(starsKey('leo')), ls.getItem(starsKey('mei'))].map(Boolean)).toEqual([true, true, false])
    forgetStars({ only: 'leo' })
    expect(ls.getItem(starsKey('leo'))).toBeNull()
    expect(ls.getItem(KEY)).not.toBeNull()
  })
})
