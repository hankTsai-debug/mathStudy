// Math Islands' server: sign-in with Kids Playground (stubbed), the session cookie, and the shared wallet in D1
// (faked with SQLite). Same pattern as Story Time's tests.
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { coins, emptyWallet, type Wallet } from '@kidsplayground/rewards';
import { putWallet, type D1 } from '@kidsplayground/rewards/server';
import { onRequest } from '../../functions/api/[[path]]';
import { LIST_SECONDS, MIN_KEY_BYTES, resetKeysForTests, type Env } from './session';
import { earnLevel } from '../coins';
import { FakeD1 } from './fakeD1';

// The real address (Q-MI1): the accounts client math-islands has this redirect URI.
const ORIGIN = 'https://math.kidsplayground.tw';
const ACCOUNTS = 'https://id.test';
let key: CryptoKeyPair;
let jwk: JsonWebKey & { kid: string };
let nextPass = '';
let tokenCalls: URLSearchParams[] = [];
let env: Env;

const b64url = (b: Uint8Array | string) => {
  const bytes = typeof b === 'string' ? new TextEncoder().encode(b) : b;
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};

beforeAll(async () => {
  key = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])) as CryptoKeyPair;
  jwk = { ...(await crypto.subtle.exportKey('jwk', key.publicKey)), kid: 'k1' };
});

async function pass(household: string, children: unknown, claims: Record<string, unknown> = {}) {
  const now = Math.floor(Date.now() / 1000);
  const h = b64url(JSON.stringify({ alg: 'ES256', kid: 'k1' }));
  const p = b64url(JSON.stringify({ iss: ACCOUNTS, aud: 'math-islands', sub: `parent-${household}`, household, entitlements: {}, children, iat: now, exp: now + 600, ...claims }));
  const sig = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key.privateKey, new TextEncoder().encode(`${h}.${p}`)));
  return `${h}.${p}.${b64url(sig)}`;
}

beforeEach(() => {
  tokenCalls = [];
  resetKeysForTests();
  env = { SESSION_KEY: 'test-session-key-that-is-32-bytes-long', REWARDS_DB: new FakeD1() as unknown as D1, ACCOUNTS_ORIGIN: ACCOUNTS };
  vi.stubGlobal('fetch', async (input: string | Request, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input.url;
    if (url === `${ACCOUNTS}/token`) {
      tokenCalls.push(new URLSearchParams(String(init!.body)));
      return Response.json({ pass: nextPass });
    }
    if (url === `${ACCOUNTS}/.well-known/jwks.json`) return Response.json({ keys: [jwk] });
    return new Response('not stubbed', { status: 500 });
  });
});

async function call(method: string, path: string, opts: { cookie?: string; body?: unknown; origin?: string } = {}) {
  const headers: Record<string, string> = {};
  if (opts.cookie) headers.Cookie = opts.cookie;
  if (opts.body !== undefined) headers['Content-Type'] = 'application/json';
  if (opts.origin) headers.Origin = opts.origin;
  const request = new Request(`${ORIGIN}/api/${path}`, { method, headers, body: opts.body === undefined ? undefined : JSON.stringify(opts.body), redirect: 'manual' });
  return onRequest({ request, env });
}

const cookieOf = (res: Response, name: string) => {
  for (const c of res.headers.getSetCookie()) if (c.startsWith(`${name}=`)) return `${name}=${c.split(';')[0].slice(name.length + 1)}`;
  return '';
};

async function signIn(household: string, children: unknown): Promise<string> {
  const start = await call('GET', 'auth/sign-in');
  expect(start.status).toBe(302);
  const to = new URL(start.headers.get('Location')!);
  expect(to.origin + to.pathname).toBe(`${ACCOUNTS}/authorize`);
  expect(to.searchParams.get('client_id')).toBe('math-islands');
  expect(to.searchParams.get('redirect_uri')).toBe(`${ORIGIN}/api/auth/signed-in`);
  expect(to.searchParams.get('code_challenge_method')).toBe('S256');
  nextPass = await pass(household, children);
  const back = await call('GET', `auth/signed-in?code=c1&state=${to.searchParams.get('state')}`, { cookie: cookieOf(start, '__Host-mi_login') });
  expect(back.headers.get('Location')).toBe('/#/who');
  expect(tokenCalls.at(-1)!.get('code_verifier')).toBeTruthy();
  return cookieOf(back, '__Host-mi_session');
}

const KIDS = [{ id: 'ann', nickname: '小安' }, { id: 'leo', nickname: '小樂' }];

describe('sign-in', () => {
  it('signs in with a server-side code swap and lists the children from the pass', async () => {
    const cookie = await signIn('h1', KIDS);
    expect(cookie).toMatch(/^__Host-mi_session=/);
    expect(await (await call('GET', 'me', { cookie })).json()).toEqual({ signIn: true, signedIn: true, stale: false, children: KIDS });
  });

  it('is signed out with no cookie, a forged cookie, or no session key', async () => {
    expect(await (await call('GET', 'me')).json()).toMatchObject({ signedIn: false, children: [] });
    expect(await (await call('GET', 'me', { cookie: '__Host-mi_session=eyJ4Ijox.bad' })).json()).toMatchObject({ signedIn: false });
    env.SESSION_KEY = undefined;
    expect(await (await call('GET', 'me')).json()).toMatchObject({ signIn: false });
    expect((await call('GET', 'auth/sign-in')).status).toBe(503);
  });

  it('refuses a SESSION_KEY under 32 bytes: sign-in is off, and an old cookie no longer counts', async () => {
    const cookie = await signIn('h1', KIDS);
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      env.SESSION_KEY = 'x'.repeat(MIN_KEY_BYTES - 1);
      expect(await (await call('GET', 'me', { cookie })).json()).toMatchObject({ signIn: false, signedIn: false });
      expect((await call('GET', 'auth/sign-in')).status).toBe(503);
      expect((await call('GET', 'wallet/ann', { cookie })).status).toBe(401);
      expect(error).toHaveBeenCalledWith(expect.stringContaining('SESSION_KEY is shorter than 32 bytes'));
      env.SESSION_KEY = 'x'.repeat(MIN_KEY_BYTES);
      expect(await (await call('GET', 'me')).json()).toMatchObject({ signIn: true });
    } finally {
      error.mockRestore();
    }
  });

  it('refuses a wrong state or a pass for another app', async () => {
    const start = await call('GET', 'auth/sign-in');
    const login = cookieOf(start, '__Host-mi_login');
    nextPass = await pass('h1', KIDS);
    expect((await call('GET', 'auth/signed-in?code=c1&state=wrong', { cookie: login })).headers.get('Location')).toBe('/#/signed-in-failed');
    const state = new URL(start.headers.get('Location')!).searchParams.get('state');
    nextPass = await pass('h1', KIDS, { aud: 'story-time' });
    const back = await call('GET', `auth/signed-in?code=c1&state=${state}`, { cookie: login });
    expect(back.headers.get('Location')).toBe('/#/signed-in-failed');
    expect(cookieOf(back, '__Host-mi_session')).toBe('');
  });

  it('trusts the child list for one day, then asks the page to sign in again', async () => {
    const cookie = await signIn('h1', KIDS);
    // fresh: sign-in goes straight to "Who is playing?", unless the page asks for a new list
    expect((await call('GET', 'auth/sign-in', { cookie })).headers.get('Location')).toBe('/#/who');
    expect(new URL((await call('GET', 'auth/sign-in?refresh=1', { cookie })).headers.get('Location')!).pathname).toBe('/authorize');
    expect((await call('GET', 'wallet/ann', { cookie })).status).toBe(200);
    vi.useFakeTimers({ now: Date.now() + (LIST_SECONDS + 60) * 1000, toFake: ['Date'] });
    try {
      // a day later: still signed in, but the list is stale, so the wallet waits for a new list
      expect(await (await call('GET', 'me', { cookie })).json()).toMatchObject({ signedIn: true, stale: true });
      expect((await call('GET', 'wallet/ann', { cookie })).status).toBe(401);
      expect((await call('PUT', 'wallet/ann', { cookie, origin: ORIGIN, body: {} })).status).toBe(401);
      expect(new URL((await call('GET', 'auth/sign-in', { cookie })).headers.get('Location')!).pathname).toBe('/authorize');
      // the new pass no longer has Leo (the parent deleted him): his wallet is refused
      const fresh = await signIn('h1', [KIDS[0]]);
      expect((await call('GET', 'wallet/ann', { cookie: fresh })).status).toBe(200);
      expect((await call('GET', 'wallet/leo', { cookie: fresh })).status).toBe(403);
    } finally {
      vi.useRealTimers();
    }
  });

  it('signing out clears the cookie, only from the app itself', async () => {
    const cookie = await signIn('h1', KIDS);
    expect((await call('POST', 'auth/sign-out', { cookie, origin: 'https://evil.test' })).status).toBe(403);
    const out = await call('POST', 'auth/sign-out', { cookie, origin: ORIGIN });
    expect(out.headers.get('Set-Cookie')).toMatch(/Max-Age=0/);
  });
});

describe('the wallet', () => {
  it('keeps coins earned elsewhere at the same time (merge on save)', async () => {
    const cookie = await signIn('h1', KIDS);
    const db = env.REWARDS_DB!;
    // Flash Cards saved 30 coins (under its cap of 40) through its own server
    const earned: Wallet = { ledger: { fc1: { at: Date.now(), coins: 30, app: 'flash-cards' } }, room: {}, seeds: {} };
    await putWallet(db, 'h1', 'ann', earned, { app: 'flash-cards' });
    // this app read it and finishes a level with 3 stars ...
    const mine = (await (await call('GET', 'wallet/ann', { cookie })).json()) as Wallet;
    expect(coins(mine)).toBe(30);
    expect(earnLevel(mine, 'count', 3).coins).toBe(6);
    // ... while Story Time adds 7 more coins through its own server
    await putWallet(db, 'h1', 'ann', { ledger: { st1: { at: Date.now(), coins: 7, app: 'story-time' } }, room: {} }, { app: 'story-time' });
    const saved = (await (await call('PUT', 'wallet/ann', { cookie, origin: ORIGIN, body: mine })).json()) as Wallet;
    expect(coins(saved)).toBe(30 + 6 + 7);
  });

  it('caps Math Islands at 30 coins a Taiwan day and counts a level once a day, also when a device asks for more', async () => {
    const cookie = await signIn('h1', KIDS);
    // a device that skips the cap on its side: 8 levels with 3 stars (8 × 6 = 48) and the same level twice
    const w = emptyWallet();
    const now = Date.now();
    for (let i = 0; i < 8; i++) w.ledger[`t:math-islands:level:l${i}:x`] = { at: now, coins: 6, app: 'math-islands', task: `math-islands:level:l${i}:x` };
    const saved = (await (await call('PUT', 'wallet/ann', { cookie, origin: ORIGIN, body: w })).json()) as Wallet;
    expect(coins(saved)).toBe(30);
    // the same task sent again (a second device) adds nothing
    const copy = { ledger: { 'other-id': { at: now, coins: 6, app: 'math-islands', task: 'math-islands:level:l0:x' } }, room: {} };
    expect(coins((await (await call('PUT', 'wallet/ann', { cookie, origin: ORIGIN, body: copy })).json()) as Wallet)).toBe(30);
  });

  it("gives 0 coins to a new entry of another app sent through this server (rewards v0.3.2)", async () => {
    const cookie = await signIn('h1', KIDS);
    const now = Date.now();
    const w = emptyWallet();
    w.ledger['t:flash-cards:round:r1'] = { at: now, coins: 10, app: 'flash-cards', task: 'flash-cards:round:r1' };
    w.ledger['t:story-time:story:s1:x'] = { at: now, coins: 7, app: 'story-time', task: 'story-time:story:s1:x' };
    w.ledger.plain = { at: now, coins: 5 };
    earnLevel(w, 'count', 3, now);
    const saved = (await (await call('PUT', 'wallet/ann', { cookie, origin: ORIGIN, body: w })).json()) as Wallet;
    // only this app's own level counts
    expect(coins(saved)).toBe(6);
    expect(coins((await (await call('GET', 'wallet/ann', { cookie })).json()) as Wallet)).toBe(6);
  });

  it('only for a child of the signed-in family, and only from the app itself', async () => {
    const cookie = await signIn('h1', KIDS);
    expect((await call('GET', 'wallet/ann')).status).toBe(401);
    expect((await call('GET', 'wallet/someone-else', { cookie })).status).toBe(403);
    expect((await call('PUT', 'wallet/ann', { cookie, origin: 'https://evil.test', body: {} })).status).toBe(403);
    const other = await signIn('h2', [{ id: 'ann', nickname: 'Ann' }]);
    await call('PUT', 'wallet/leo', { cookie, origin: ORIGIN, body: { ledger: {}, room: {} } });
    // a child id in another family's row is refused
    await call('PUT', 'wallet/ann', { cookie, origin: ORIGIN, body: { ledger: {}, room: {} } });
    expect((await call('GET', 'wallet/ann', { cookie: other })).status).toBe(403);
  });

  it('refuses bad data', async () => {
    const cookie = await signIn('h1', KIDS);
    const request = new Request(`${ORIGIN}/api/wallet/ann`, { method: 'PUT', headers: { Cookie: cookie, Origin: ORIGIN, 'Content-Type': 'application/json' }, body: '{not json' });
    expect((await onRequest({ request, env })).status).toBe(400);
    expect((await call('PUT', 'wallet/ann', { cookie, origin: ORIGIN, body: [1, 2] })).status).toBe(400);
  });
});
