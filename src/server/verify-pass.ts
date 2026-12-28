// Copied from ../accounts/src/verify-pass.ts (no dependencies). Keep it in step with that file.
// It checks a Playground pass. Call it on the server only; a check in the browser protects nothing.

export interface VerifiedPass {
  iss: string;
  aud: string;
  sub: string;
  household: string;
  entitlements: Record<string, { until: number | null; limits: unknown }>;
  /** The family's children, oldest first. Only children's apps get them; a child's id never changes. */
  children?: { id: string; nickname: string }[];
  iat: number;
  exp: number;
}

export interface VerifyOptions {
  issuer: string;
  /** This app's client id. A pass made for another app is refused. */
  audience: string;
  /** The keys from `${issuer}/.well-known/jwks.json`. Cache them for an hour at most, and refetch on an
   * unknown kid no more than once a minute: otherwise a made-up kid forces a fetch on every request. */
  keys: (JsonWebKey & { kid?: string })[];
  now?: number;
}

const CLOCK_SLACK_S = 60;

function decode(part: string): Uint8Array<ArrayBuffer> {
  const binary = atob(part.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(part.length / 4) * 4, '='));
  return Uint8Array.from(binary, (c) => c.charCodeAt(0));
}

const decodeJson = (part: string) => JSON.parse(new TextDecoder().decode(decode(part)));

/** Returns the pass's contents, or null if it is forged, expired, or for another app.
 * A pass can't be revoked, so it stays good until it expires: count paid use on the server by household.
 * Don't use the pass text as a cache or replay key; the same pass can be spelled more than one way. */
export async function verifyPass(token: string, options: VerifyOptions): Promise<VerifiedPass | null> {
  try {
    const [header64, payload64, signature64, extra] = token.split('.');
    if (!header64 || !payload64 || !signature64 || extra !== undefined) return null;
    const header = decodeJson(header64);
    if (header.alg !== 'ES256' || typeof header.kid !== 'string') return null;
    const jwk = options.keys.find((key) => key.kid === header.kid);
    if (!jwk) return null;

    const key = await crypto.subtle.importKey('jwk', jwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
    const signed = new TextEncoder().encode(`${header64}.${payload64}`);
    const valid = await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, decode(signature64), signed);
    if (!valid) return null;

    // Only after the signature is good: issued by us, for this app, and valid now.
    const claims = decodeJson(payload64) as VerifiedPass;
    const now = options.now ?? Date.now() / 1000;
    if (claims.iss !== options.issuer || claims.aud !== options.audience) return null;
    if (typeof claims.exp !== 'number' || claims.exp < now - CLOCK_SLACK_S) return null;
    if (typeof claims.iat !== 'number' || claims.iat > now + CLOCK_SLACK_S) return null;
    if (typeof claims.sub !== 'string' || typeof claims.household !== 'string') return null;
    if (typeof claims.entitlements !== 'object' || claims.entitlements === null) return null;
    if (claims.children !== undefined && !Array.isArray(claims.children)) return null;
    return claims;
  } catch {
    return null;
  }
}

/** Whether the pass holds this entitlement right now. */
export function hasEntitlement(pass: VerifiedPass, key: string, now = Date.now() / 1000): boolean {
  if (!Object.hasOwn(pass.entitlements, key)) return false;
  const until = pass.entitlements[key].until;
  return until === null || until > now;
}
