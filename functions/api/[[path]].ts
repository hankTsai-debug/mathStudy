// Math Islands' server: every /api/* request (Cloudflare Pages Function). The optional parent sign-in and
// each child's shared rewards wallet; see src/server/session.ts.

import { finishSignIn, HttpError, me, readWallet, saveWallet, signOut, startSignIn, type Env } from '../../src/server/session';

interface Ctx {
  request: Request;
  env: Env;
}

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });

export async function onRequest({ request, env }: Ctx): Promise<Response> {
  try {
    const url = new URL(request.url);
    const path = url.pathname.replace(/^\/api\/?/, '');
    const wallet = /^wallet\/([^/]+)$/.exec(path);
    if (wallet) {
      const child = decodeURIComponent(wallet[1]);
      if (request.method === 'GET') return json(await readWallet(request, env, child));
      if (request.method === 'PUT') return json(await saveWallet(request, env, child));
    }
    switch (`${request.method} ${path}`) {
      case 'GET me':
        return json(await me(request, env));
      case 'GET auth/sign-in':
        return await startSignIn(request, url, env);
      case 'GET auth/signed-in':
        return await finishSignIn(request, url, env);
      case 'POST auth/sign-out':
        return signOut(request);
    }
    return json({ error: 'Not found' }, 404);
  } catch (err) {
    const status = err instanceof HttpError ? err.status : 500;
    if (status >= 500) console.error(err);
    return json({ error: err instanceof Error ? err.message : String(err) }, status);
  }
}
