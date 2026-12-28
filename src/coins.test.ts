import { coins, emptyWallet } from '@kidsplayground/rewards'
import { describe, expect, it } from 'vitest'
import { earnLevel, levelCoins, levelTask } from './coins'
import { ISLANDS } from './islands'

// 2026-12-28 10:00 in Taiwan (UTC+8)
const DAY = Date.UTC(2026, 11, 28, 2)

describe('coins for a finished level', () => {
  it('gives 3, plus 1 per star', () => {
    expect([1, 2, 3].map(levelCoins)).toEqual([4, 5, 6])
    const w = emptyWallet()
    expect(earnLevel(w, 'count', 2, DAY)).toMatchObject({ counted: true, coins: 5 })
    expect(coins(w)).toBe(5)
  })

  it('counts a level once a Taiwan day, and again the next day', () => {
    const w = emptyWallet()
    earnLevel(w, 'count', 3, DAY)
    expect(earnLevel(w, 'count', 3, DAY + 3600_000)).toMatchObject({ counted: false, coins: 0, reason: 'duplicate' })
    // 00:30 the next day in Taiwan (16:30 UTC the same date)
    expect(earnLevel(w, 'count', 3, Date.UTC(2026, 11, 28, 16, 30))).toMatchObject({ counted: true, coins: 6 })
    expect(coins(w)).toBe(12)
  })

  it('stops at 30 coins a day', () => {
    const w = emptyWallet()
    const ids = ISLANDS.flatMap(i => i.levels.map(l => l.id))
    for (const id of ids.slice(0, 6)) earnLevel(w, id, 3, DAY)
    expect(coins(w)).toBe(30)
    expect(earnLevel(w, ids[6], 3, DAY)).toMatchObject({ counted: false, coins: 0, reason: 'cap' })
  })

  it('makes a valid task id for every level', () => {
    for (const l of ISLANDS.flatMap(i => i.levels)) {
      const id = levelTask(l.id, DAY)
      expect(id.startsWith('math-islands:')).toBe(true)
      expect(id.length).toBeLessThanOrEqual(96)
    }
  })
})
