// The browser side of the wallet (src/accountClient.ts) against a stubbed /api: a deleted child (410, S2) and
// entries a failed save left on the device (N8).
import { emptyWallet, type Wallet } from '@kidsplayground/rewards'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { loadWallet, saveWallet } from './accountClient'
import { earnLevel } from './coins'
import { saveProgress, loadProgress, starsKey } from './store'
import { installStorage, type MemoryStorage } from './testStorage'

let ls: MemoryStorage
let calls: { method: string; url: string; body?: Wallet }[]
let answer: (method: string) => Response
const assign = vi.fn()

beforeEach(() => {
  ls = installStorage()
  calls = []
  assign.mockReset()
  vi.stubGlobal('location', { assign })
  vi.stubGlobal('navigator', { onLine: true })
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET'
    calls.push({ method, url, body: init?.body ? JSON.parse(String(init.body)) : undefined })
    return answer(method)
  })
})
afterEach(() => vi.unstubAllGlobals())

const onDevice = (id: string) => JSON.parse(ls.getItem(`mi:wallet:${id}`) ?? 'null') as Wallet | null

describe('a child deleted on the account page (410)', () => {
  beforeEach(() => {
    const w = emptyWallet()
    earnLevel(w, 'forest-count', 3)
    ls.setItem('mi:wallet:ann', JSON.stringify(w))
    saveProgress({ ...loadProgress(), stars: { 'forest-count': 3 } }, 'ann')
    answer = () => Response.json({ error: 'gone' }, { status: 410 })
  })

  it('on load: drops the device copies (wallet, stars) and gets a new child list', async () => {
    const { sync } = await loadWallet('ann')
    expect(sync.ok).toBe(false)
    expect(onDevice('ann')).toBeNull()
    expect(ls.getItem(starsKey('ann'))).toBeNull()
    expect(assign).toHaveBeenCalledWith('/api/auth/sign-in?refresh=1')
  })

  it('on save: the same, so the next save cannot bring the deleted wallet back', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const w = emptyWallet()
    earnLevel(w, 'forest-line', 2)
    expect((await saveWallet('ann', w)).ok).toBe(false)
    expect(onDevice('ann')).toBeNull()
    expect(ls.getItem(starsKey('ann'))).toBeNull()
    expect(assign).toHaveBeenCalledTimes(1)
  })
})

describe('entries left on the device by a failed save (N8)', () => {
  it('are sent on load, not only with the next level', async () => {
    const w = emptyWallet()
    earnLevel(w, 'forest-count', 3)
    ls.setItem('mi:wallet:ann', JSON.stringify(w))
    const server: Wallet = { ledger: { fc1: { at: 1, coins: 10, app: 'flash-cards' } }, room: {}, seeds: {} }
    answer = method => Response.json(method === 'PUT' ? { ...server, ledger: { ...server.ledger, ...w.ledger } } : server)
    const { wallet, sync } = await loadWallet('ann')
    expect(sync.ok).toBe(true)
    expect(calls.map(c => c.method)).toEqual(['GET', 'PUT'])
    expect(Object.keys(calls[1].body!.ledger).sort()).toEqual(['fc1', ...Object.keys(w.ledger)].sort())
    expect(Object.keys(wallet.ledger)).toHaveLength(2)
  })

  it('nothing unsent: only a GET', async () => {
    const server: Wallet = { ledger: { fc1: { at: 1, coins: 10, app: 'flash-cards' } }, room: {}, seeds: {} }
    ls.setItem('mi:wallet:ann', JSON.stringify(server))
    answer = () => Response.json(server)
    expect((await loadWallet('ann')).sync.ok).toBe(true)
    expect(calls.map(c => c.method)).toEqual(['GET'])
  })
})
