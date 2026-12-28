// The Kids Playground pieces in Math Islands: the shared corners from @kidsplayground/ui (🏠 at the top
// left, 🪙 at the top right, the grown-up area), the optional sign-in and the coins for a finished level
// (src/coins.ts). The screens are in src/AccountViews.tsx.
//
// Signed out the app plays as before; the badge shows "sign in to keep your coins" and no coin is earned.
// The server is only on Cloudflare Pages: where there is no /api (vite dev, the old GitHub Pages site) the
// app is signed out and offers no sign-in.

import '@kidsplayground/ui/ui.css'
import { coins, type Earned, type Wallet } from '@kidsplayground/rewards'
import { mountKpUi, PLAYGROUND_URL, type CoinState, type GrownUpItem, type KpUi, type Lang } from '@kidsplayground/ui'
import { useCallback, useEffect, useRef, useState, type RefObject } from 'react'
import { chooseChild, chosenChild, fetchMe, loadWallet, renewSignIn, saveWallet, signOut, type Child, type Me } from './accountClient'
import { earnLevel } from './coins'

export const SIGN_IN = '/api/auth/sign-in'

export interface CoinResult {
  earned: Earned
  /** The wallet reached the server (false: kept on the device, sent later). */
  synced: boolean
}

export interface Account {
  me: Me | null
  child: Child | null
  /** The child's coins, once the wallet is loaded. */
  balance: number | null
  /** "Who is playing?" is open (after sign-in, or 換人). */
  choosing: boolean
  /** The way back from a failed sign-in (#/signed-in-failed). */
  failed: boolean
  choose(c: Child | null): void
  startChoosing(): void
  /** Adds the coins of a finished level for the signed-in child and syncs. Null when signed out. */
  earn(levelId: string, stars: number): Promise<CoinResult | null>
}

export type SignInBack = 'who' | 'failed' | null

/**
 * Reads the sign-in's way back (#/who, #/signed-in-failed) once, and clears it from the address bar.
 * Called once before the first render (src/main.tsx), not in a state initializer that StrictMode runs twice.
 */
export function takeAuthHash(): SignInBack {
  const h = location.hash
  const r = h === '#/who' ? 'who' : h === '#/signed-in-failed' ? 'failed' : null
  if (r) history.replaceState(null, '', location.pathname + location.search)
  return r
}

/** `back`: where the sign-in came back to on this start (takeAuthHash). */
export function useAccount(back: SignInBack): Account {
  const [me, setMe] = useState<Me | null>(null)
  const [child, setChild] = useState<Child | null>(null)
  const [choosing, setChoosing] = useState(back === 'who')
  // The child's wallet, as a promise from the start of the load: a level finished before the wallet has
  // loaded waits for it and is then saved (review N9), instead of earning nothing.
  const wallet = useRef<{ childId: string; w: Promise<Wallet> } | null>(null)
  const [held, setHeld] = useState<{ childId: string; balance: number } | null>(null)
  const show = (childId: string, w: Wallet) => setHeld({ childId, balance: coins(w) })

  useEffect(() => {
    let live = true
    void fetchMe().then(m => {
      if (!live) return
      setMe(m)
      if (m.signedIn && m.stale && renewSignIn()) return
      let c = chosenChild(m)
      // One child: no need to ask who is playing.
      if (!c && m.signedIn && m.children.length === 1) {
        c = m.children[0]
        chooseChild(c.id)
        setChoosing(false)
      }
      setChild(c)
    })
    return () => { live = false }
  }, [])

  useEffect(() => {
    if (!child) return
    let live = true
    const w = loadWallet(child.id).then(r => r.wallet)
    wallet.current = { childId: child.id, w }
    void w.then(loaded => { if (live) show(child.id, loaded) })
    return () => { live = false }
  }, [child])

  const choose = useCallback((c: Child | null) => {
    chooseChild(c?.id ?? null)
    setChild(c)
    setChoosing(false)
  }, [])
  const startChoosing = useCallback(() => setChoosing(true), [])

  const earn = useCallback(async (levelId: string, stars: number): Promise<CoinResult | null> => {
    const held = wallet.current
    if (!child || !held || held.childId !== child.id) return null
    const w = await held.w
    const earned = earnLevel(w, levelId, stars)
    show(child.id, w)
    if (!earned.counted) return { earned, synced: true }
    const { ok } = await saveWallet(child.id, w)
    show(child.id, w)
    return { earned, synced: ok }
  }, [child])

  const balance = held && child && held.childId === child.id ? held.balance : null
  return { me, child, balance, choosing: choosing && !!me?.signedIn, failed: back === 'failed', choose, startChoosing, earn }
}

/** The badge's state: the child's coins, the sign-in hint, or nothing (loading, or no sign-in here). */
export function coinState(me: Me | null, child: Child | null, balance: number | null): CoinState {
  if (!me?.signIn) return null
  if (!me.signedIn) return { signedOut: true }
  return child && balance !== null ? { coins: balance, childId: child.id } : null
}

/** The app's own grown-up items: sign in, or sign out. The shared links come from kp-ui. */
export function accountItems(me: Me | null): GrownUpItem[] {
  if (!me?.signIn) return []
  if (!me.signedIn) return [{ id: 'sign-in', label: { zh: '登入孩子遊樂場', en: 'Sign in to Kids Playground' }, href: SIGN_IN, newTab: false }]
  return [{ id: 'sign-out', label: { zh: '登出', en: 'Sign out' }, onSelect: () => void signOut().then(() => location.reload()) }]
}

/**
 * Mounts the shared corners once (outside React's tree, as kp-ui's README says) and keeps them up to date.
 * `playing`: a level is on. 🪙 is then not a link, and 🏠 or the sign-in hint call `leave` with the address
 * instead of going, so the app can ask first and the child does not lose the level by accident.
 */
export function useKpUi(opts: { coins: CoinState; lang: Lang; items: GrownUpItem[]; playing: boolean; leave: (to: string) => void }): RefObject<KpUi | null> {
  const ui = useRef<KpUi | null>(null)
  const playing = useRef(opts.playing)
  const leave = useRef(opts.leave)
  const firstLang = useRef(opts.lang)
  useEffect(() => {
    playing.current = opts.playing
    leave.current = opts.leave
  })

  useEffect(() => {
    const mounted = mountKpUi({
      lang: firstLang.current,
      coins: { signInHint: true, onSignIn: () => (playing.current ? leave.current(SIGN_IN) : location.assign(SIGN_IN)) },
      grownUps: {},
    })
    ui.current = mounted
    // 🏠 is a plain link; during a level, ask before leaving.
    const onHome = (e: MouseEvent) => {
      const home = e.target instanceof Element ? e.target.closest('[data-kpui="home"]') : null
      if (!home || !playing.current) return
      e.preventDefault()
      leave.current(PLAYGROUND_URL)
    }
    document.addEventListener('click', onHome, true)
    return () => {
      document.removeEventListener('click', onHome, true)
      mounted.destroy()
      ui.current = null
    }
  }, [])
  useEffect(() => ui.current?.setCoins(opts.coins), [opts.coins])
  useEffect(() => ui.current?.setLang(opts.lang), [opts.lang])
  useEffect(() => ui.current?.setGrownUpItems(opts.items), [opts.items])
  useEffect(() => ui.current?.setCoinsLink(!opts.playing), [opts.playing])
  return ui
}
