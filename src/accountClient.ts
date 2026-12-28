// The browser side of the optional sign-in: who is signed in, which child is playing on this device, and
// that child's wallet (coins). Copied from My Little Places (../myLittlePlaces/src/client.ts); keep them in
// step. Stars stay in src/store.ts, on the device, per child.
//
// The wallet is saved on the device first, then sent to /api/wallet/:child. The server merges it with
// the shared copy (the other coin apps save there too) and sends the merged wallet back, which is
// merged into the same wallet object here. A failed save is kept on the device and sent again later.

import { cleanWallet, emptyWallet, mergeWallet, type Wallet } from '@kidsplayground/rewards';
import { forgetStars } from './store';

export interface Child {
  id: string;
  nickname: string;
}

export interface Me {
  /** The server offers sign-in (false while SESSION_KEY or the database is missing). */
  signIn: boolean;
  signedIn: boolean;
  /** The server's child list is over a day old: sign in again (no questions) to get a new one. */
  stale?: boolean;
  children: Child[];
}

const KEY = {
  me: 'mi:me',
  child: 'mi:child',
  wallet: (id: string) => `mi:wallet:${id}`,
  renewed: 'mi:renewed-at',
};

function storage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}
const read = (key: string): string | null => storage()?.getItem(key) ?? null;
function write(key: string, value: string): void {
  try {
    storage()?.setItem(key, value);
  } catch (err) {
    // Private mode or full storage: the wallet still syncs, it just isn't kept on this device.
    console.warn('Math Islands: could not save on this device', err);
  }
}

const SIGNED_OUT: Me = { signIn: false, signedIn: false, children: [] };

/** Asks the server who is signed in. Offline, the last answer on this device stands. */
export async function fetchMe(): Promise<Me> {
  const res = await fetch('/api/me', { cache: 'no-store' }).catch(() => null);
  if (res?.ok) {
    const fresh = (await res.json().catch(() => null)) as Me | null;
    if (fresh && typeof fresh.signedIn === 'boolean' && Array.isArray(fresh.children)) {
      write(KEY.me, JSON.stringify(fresh));
      if (fresh.signedIn && !fresh.stale) forgetOthers(fresh.children);
      return fresh;
    }
  }
  try {
    return { ...SIGNED_OUT, ...(JSON.parse(read(KEY.me) ?? 'null') as Me | null) };
  } catch {
    return SIGNED_OUT;
  }
}

/** Removes this device's copies (wallet, stars) of children who are no longer in the family (a parent deleted them). */
function forgetOthers(children: Child[]): void {
  forgetStars({ except: children.map((c) => c.id) });
  const s = storage();
  if (!s) return;
  const keep = new Set(children.map((c) => KEY.wallet(c.id)));
  for (let i = s.length - 1; i >= 0; i--) {
    const k = s.key(i);
    if (k && k.startsWith('mi:wallet:') && !keep.has(k)) s.removeItem(k);
  }
}

/**
 * Gets a new child list from Kids Playground: a full-page trip that comes straight back while the parent
 * is still signed in there. At most once in 10 minutes, so a failed trip cannot loop. Returns false when
 * it did not go.
 */
export function renewSignIn(): boolean {
  const at = Number(read(KEY.renewed)) || 0;
  if (!navigator.onLine || Date.now() - at < 10 * 60_000) return false;
  write(KEY.renewed, String(Date.now()));
  location.assign('/api/auth/sign-in?refresh=1');
  return true;
}

/** The child chosen on this device, if they are still in the family. */
export function chosenChild(me: Me): Child | null {
  const id = read(KEY.child);
  return me.children.find((c) => c.id === id) ?? null;
}

export function chooseChild(id: string | null): void {
  if (id === null) storage()?.removeItem(KEY.child);
  else write(KEY.child, id);
}

function stored(id: string): Wallet {
  try {
    return cleanWallet(JSON.parse(read(KEY.wallet(id)) ?? 'null'));
  } catch {
    return emptyWallet();
  }
}

/** Puts `from` into `into` (the same object stays in use). */
function mergeInto(into: Wallet, from: Wallet): void {
  const m = mergeWallet(into, from);
  into.ledger = m.ledger;
  into.room = m.room;
  into.seeds = m.seeds;
}

export interface Sync {
  /** The last save reached the server. */
  ok: boolean;
}

/**
 * The child's wallet: this device's copy now, and the server's merged in when it answers. When the device
 * holds entries the server does not have yet (a save that failed earlier), they are sent now (review N8),
 * not only with the next level.
 */
export async function loadWallet(id: string): Promise<{ wallet: Wallet; sync: Sync }> {
  const wallet = stored(id);
  const res = await fetch(`/api/wallet/${encodeURIComponent(id)}`, { cache: 'no-store' }).catch(() => null);
  if (!res?.ok) {
    if (res) refused(id, res.status);
    return { wallet, sync: { ok: false } };
  }
  const server = cleanWallet(await res.json().catch(() => ({})));
  const unsent = Object.keys(wallet.ledger).some((k) => !(k in server.ledger));
  mergeInto(wallet, server);
  if (unsent) return { wallet, sync: await saveWallet(id, wallet) };
  write(KEY.wallet(id), JSON.stringify(wallet));
  return { wallet, sync: { ok: true } };
}

/** The server's answer to the newest copy: merges it into `w`. */
export async function refreshWallet(id: string, w: Wallet): Promise<Sync> {
  const res = await fetch(`/api/wallet/${encodeURIComponent(id)}`, { cache: 'no-store' }).catch(() => null);
  if (!res?.ok) {
    if (res) refused(id, res.status);
    return { ok: false };
  }
  mergeInto(w, cleanWallet(await res.json().catch(() => ({}))));
  write(KEY.wallet(id), JSON.stringify(w));
  return { ok: true };
}

/**
 * 401: the child list is stale (or the cookie ended), so get a new one. 403: the child is not in the family
 * any more, so drop this device's copies (wallet, stars); otherwise the next save would bring the deleted
 * wallet back. 410: accounts deleted the child (or the family): drop the copies and get a new list (review
 * S2, as My Little Places does).
 */
function refused(id: string, status: number): void {
  if (status === 401 || status === 410) renewSignIn();
  if (status === 403 || status === 410) {
    storage()?.removeItem(KEY.wallet(id));
    forgetStars({ only: id });
  }
}

/** Saves on the device, then on the server; merges the server's answer into `w`. */
export async function saveWallet(id: string, w: Wallet): Promise<Sync> {
  write(KEY.wallet(id), JSON.stringify(w));
  const res = await fetch(`/api/wallet/${encodeURIComponent(id)}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(w) }).catch(() => null);
  if (!res?.ok) {
    if (res) {
      console.warn(`Math Islands: saving the wallet failed (${res.status})`);
      refused(id, res.status);
    }
    return { ok: false };
  }
  mergeInto(w, cleanWallet(await res.json().catch(() => ({}))));
  write(KEY.wallet(id), JSON.stringify(w));
  return { ok: true };
}

export async function signOut(): Promise<void> {
  await fetch('/api/auth/sign-out', { method: 'POST' }).catch(() => null);
  write(KEY.me, JSON.stringify(SIGNED_OUT));
  chooseChild(null);
}
