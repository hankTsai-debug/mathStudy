// Math Islands' server (functions/api/[[path]].ts): the optional parent sign-in with Kids Playground, and
// each child's wallet (coins) in the shared rewards database. Signed out, the app plays as before and
// earns no coins (rule R3). Stars stay on the device (src/store.ts); only coins go to the server.
//
// Copied from My Little Places (../myLittlePlaces/src/server/session.ts), which follows Story Time. Keep
// them in step. A parent signs in with the OAuth client `math-islands`. This server swaps the code for a pass itself, so the pass never
// reaches the browser. It keeps a signed 30-day cookie with the household and its children (id and
// nickname). There is no table of its own: the cookie is the session.
//
// The child list in the cookie is trusted for 1 day only (LIST_SECONDS). After that the wallet answers 401
// and /api/me says `stale`, and the page signs in again without asking (accounts remembers the parent), so
// a child the parent deleted loses access within a day, and a new child appears within a day.

import type { Wallet } from '@kidsplayground/rewards';
import { getWallet, putWallet, WalletError, type D1 } from '@kidsplayground/rewards/server';
import { verifyPass } from './verify-pass';
import { APP_ID } from '../coins';

export interface Env {
  /** Signs the session cookie, at least 32 bytes (MIN_KEY_BYTES). Without it, or shorter, sign-in is off. */
  SESSION_KEY?: string;
  /** The shared rewards wallet (kids-playground-rewards). */
  REWARDS_DB?: D1;
  /** Kids Playground sign-in (default https://id.kidsplayground.tw). */
  ACCOUNTS_ORIGIN?: string;
}

export interface Child {
  id: string;
  nickname: string;
}

interface Session {
  household: string;
  children: Child[];
  exp: number;
  /** When the child list came from a pass (seconds). Older cookies have none: they count as stale. */
  listed?: number;
}

export class HttpError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export const CLIENT_ID = 'math-islands';
export const SESSION_COOKIE = '__Host-mi_session';
export const LOGIN_COOKIE = '__Host-mi_login';
const SESSION_SECONDS = 30 * 86400;
/** How long the cookie's child list is trusted before the page must sign in again. */
export const LIST_SECONDS = 86400;
const MAX_BODY = 450_000;
const accountsOf = (env: Env) => env.ACCOUNTS_ORIGIN ?? 'https://id.kidsplayground.tw';

/** A shorter SESSION_KEY would make weak cookie signatures (review N11). */
export const MIN_KEY_BYTES = 32;

/** The session key, or null when it is missing or too short. A short key is refused, with an error in the log. */
function keyOf(env: Env): string | null {
  const key = env.SESSION_KEY;
  if (!key) return null;
  if (new TextEncoder().encode(key).length < MIN_KEY_BYTES) {
    console.error(`Math Islands: SESSION_KEY is shorter than ${MIN_KEY_BYTES} bytes, so sign-in is off. Set a longer one.`);
    return null;
  }
  return key;
}

const cookie = (name: string, value: string, maxAge: number) => `${name}=${value}; Path=/; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=Lax`;

function readCookie(request: Request, name: string): string | null {
  for (const part of (request.headers.get('Cookie') ?? '').split(';')) {
    const at = part.indexOf('=');
    if (at !== -1 && part.slice(0, at).trim() === name) return part.slice(at + 1).trim();
  }
  return null;
}

const b64url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const fromB64url = (s: string) => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(s.length / 4) * 4, '=')), (c) => c.charCodeAt(0)));
const randomText = () => b64url(crypto.getRandomValues(new Uint8Array(32)));

async function hmac(env: Env, text: string): Promise<string> {
  const secret = keyOf(env);
  if (!secret) throw new HttpError(503, 'Sign-in is not set up yet.');
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return b64url(new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(text))));
}

/** Compares without stopping at the first difference, so timing reveals nothing. */
function sameText(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export async function readSession(request: Request, env: Env): Promise<Session | null> {
  const raw = readCookie(request, SESSION_COOKIE);
  if (!raw || !keyOf(env)) return null;
  const [body, sig, extra] = raw.split('.');
  if (!body || !sig || extra !== undefined || !sameText(sig, await hmac(env, body))) return null;
  try {
    const s = JSON.parse(fromB64url(body)) as Session;
    return typeof s.household === 'string' && Array.isArray(s.children) && typeof s.exp === 'number' && s.exp > Date.now() / 1000 ? s : null;
  } catch {
    // A cookie that verifies but does not parse was made by an older version: treat it as signed out.
    return null;
  }
}

/** A cookie-signed-in change must come from this app's own page. */
function sameOrigin(request: Request): void {
  if (request.headers.get('Origin') !== new URL(request.url).origin) throw new HttpError(403, 'This request was refused.');
}

// On the real site this is https://math.kidsplayground.tw/api/auth/signed-in (Q-MI1), the one redirect URI the
// accounts client `math-islands` allows; the pages.dev address and previews can't sign in.
const redirectUri = (url: URL) => `${url.origin}/api/auth/signed-in`;

const stale = (s: Session) => !(typeof s.listed === 'number' && Date.now() / 1000 - s.listed < LIST_SECONDS);

/** Sends the parent to Kids Playground to sign in. A device already signed in, with a fresh child list,
 * goes straight to "Who is playing?", unless `?refresh=1` asks for a new list. */
export async function startSignIn(request: Request, url: URL, env: Env): Promise<Response> {
  if (!keyOf(env)) throw new HttpError(503, 'Sign-in is not set up yet.');
  const s = await readSession(request, env);
  if (s && !stale(s) && url.searchParams.get('refresh') !== '1') return new Response(null, { status: 302, headers: { Location: '/#/who', 'Cache-Control': 'no-store' } });
  const state = randomText();
  const verifier = randomText();
  const challenge = b64url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))));
  const query = new URLSearchParams({
    client_id: CLIENT_ID,
    redirect_uri: redirectUri(url),
    response_type: 'code',
    state,
    code_challenge: challenge,
    code_challenge_method: 'S256',
  });
  return new Response(null, {
    status: 302,
    headers: { Location: `${accountsOf(env)}/authorize?${query}`, 'Set-Cookie': cookie(LOGIN_COOKIE, `${state}.${verifier}`, 1800), 'Cache-Control': 'no-store' },
  });
}

let passKeys: { keys: (JsonWebKey & { kid?: string })[]; at: number } | null = null;
/** Only for tests: forget the cached keys. */
export const resetKeysForTests = () => (passKeys = null);

async function playgroundKeys(env: Env, fresh = false) {
  const age = passKeys ? Date.now() - passKeys.at : Infinity;
  if (passKeys && (fresh ? age < 60_000 : age < 3600_000)) return passKeys.keys;
  const res = await fetch(`${accountsOf(env)}/.well-known/jwks.json`).catch(() => null);
  const keys = res?.ok ? ((await res.json().catch(() => null)) as { keys?: unknown } | null)?.keys : undefined;
  if (!Array.isArray(keys) || keys.length === 0) throw new HttpError(503, 'Could not check the sign-in. Please try again.');
  passKeys = { keys, at: Date.now() };
  return keys;
}

const cleanChildren = (list: unknown): Child[] =>
  Array.isArray(list)
    ? list
        .filter((c): c is Child => !!c && typeof c.id === 'string' && typeof c.nickname === 'string')
        .slice(0, 8)
        .map((c) => ({ id: c.id.slice(0, 100), nickname: c.nickname.slice(0, 30) }))
    : [];

/** The way back from Kids Playground: to "Who is playing?", signed in, or home with #/signed-in-failed. */
export async function finishSignIn(request: Request, url: URL, env: Env): Promise<Response> {
  const headers = new Headers({ 'Cache-Control': 'no-store', Location: '/#/signed-in-failed' });
  headers.append('Set-Cookie', cookie(LOGIN_COOKIE, '', 0));
  const [state, verifier] = (readCookie(request, LOGIN_COOKIE) ?? '').split('.');
  const code = url.searchParams.get('code');
  if (!keyOf(env) || !state || !verifier || !code || !sameText(url.searchParams.get('state') ?? '', state)) return new Response(null, { status: 302, headers });
  const res = await fetch(`${accountsOf(env)}/token`, {
    method: 'POST',
    body: new URLSearchParams({ code, client_id: CLIENT_ID, redirect_uri: redirectUri(url), code_verifier: verifier }),
  });
  const token = res.ok ? ((await res.json().catch(() => null)) as { pass?: unknown } | null)?.pass : undefined;
  if (typeof token !== 'string') return new Response(null, { status: 302, headers });
  const options = { issuer: accountsOf(env), audience: CLIENT_ID };
  const pass = (await verifyPass(token, { ...options, keys: await playgroundKeys(env) })) ?? (await verifyPass(token, { ...options, keys: await playgroundKeys(env, true) }));
  if (!pass) return new Response(null, { status: 302, headers });

  const now = Math.floor(Date.now() / 1000);
  const session: Session = { household: pass.household, children: cleanChildren(pass.children), exp: now + SESSION_SECONDS, listed: now };
  const body = b64url(new TextEncoder().encode(JSON.stringify(session)));
  headers.set('Location', '/#/who');
  headers.append('Set-Cookie', cookie(SESSION_COOKIE, `${body}.${await hmac(env, body)}`, SESSION_SECONDS));
  return new Response(null, { status: 302, headers });
}

export async function me(request: Request, env: Env) {
  const s = await readSession(request, env);
  return { signIn: Boolean(keyOf(env) && env.REWARDS_DB), signedIn: Boolean(s), stale: s ? stale(s) : false, children: s?.children ?? [] };
}

export function signOut(request: Request): Response {
  sameOrigin(request);
  return new Response(JSON.stringify({ ok: true }), { headers: { 'Content-Type': 'application/json', 'Set-Cookie': cookie(SESSION_COOKIE, '', 0) } });
}

async function childOf(request: Request, env: Env, child: string): Promise<{ db: D1; household: string }> {
  const s = await readSession(request, env);
  if (!s) throw new HttpError(401, 'Please sign in.');
  if (stale(s)) throw new HttpError(401, 'Please sign in again.');
  if (!s.children.some((c) => c.id === child)) throw new HttpError(403, 'Not your child.');
  if (!env.REWARDS_DB) throw new HttpError(503, 'The wallet is not set up yet.');
  return { db: env.REWARDS_DB, household: s.household };
}

const walletErrors = <T>(p: Promise<T>): Promise<T> =>
  p.catch((err) => {
    throw err instanceof WalletError ? new HttpError(err.status, err.message) : err;
  });

export async function readWallet(request: Request, env: Env, child: string): Promise<Wallet> {
  const { db, household } = await childOf(request, env, child);
  return walletErrors(getWallet(db, household, child));
}

export async function saveWallet(request: Request, env: Env, child: string): Promise<Wallet> {
  sameOrigin(request);
  if (!(request.headers.get('Content-Type') ?? '').startsWith('application/json')) throw new HttpError(415, 'Send JSON.');
  const { db, household } = await childOf(request, env, child);
  const text = await request.text();
  if (text.length > MAX_BODY) throw new HttpError(413, 'Too large.');
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    throw new HttpError(400, 'Bad data.');
  }
  // `app`: new entries of other apps earn 0 coins through this server (rewards v0.3.2), so a changed device
  // can't fill another app's daily cap here.
  return walletErrors(putWallet(db, household, child, body, { app: APP_ID }));
}
