// Worker do Cloudflare para astravox.com.br.
// - www.astravox.com.br → astravox.com.br (301, mantém caminho e parâmetros)
// - /api/*: API das propostas no próprio Cloudflare (banco D1). Enquanto os segredos do login
//   (PROPOSTAS_USUARIO e PROPOSTAS_SENHA) não estiverem cadastrados no Worker, repassa ao Netlify,
//   como antes; assim a troca acontece sem tirar o painel do ar.
// - /p/<código>: página única da proposta do cliente
// - resto: site estático (pasta dist)
import type { Env } from './env';
import { api } from './api';
import { credenciais } from './auth';

async function repassarNetlify(req: Request, env: Env) {
  const url = new URL(req.url);
  const destino = new URL(url.pathname + url.search, env.NETLIFY_ORIGIN ?? 'https://main--siteastravox.netlify.app');
  const headers = new Headers(req.headers);
  headers.delete('host');
  headers.set('x-forwarded-host', url.host);
  const resp = await fetch(destino, {
    method: req.method,
    headers,
    body: ['GET', 'HEAD'].includes(req.method) ? undefined : req.body,
    redirect: 'manual',
  });
  const out = new Response(resp.body, resp);
  out.headers.set('cache-control', 'no-store');
  return out;
}

export default {
  async fetch(req: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(req.url);

    if (url.hostname.startsWith('www.')) {
      url.hostname = url.hostname.slice(4);
      url.protocol = 'https:';
      return Response.redirect(url.toString(), 301);
    }

    if (url.pathname.startsWith('/api/')) {
      return credenciais(env).configurado ? api(req, env, ctx) : repassarNetlify(req, env);
    }

    if (url.pathname.startsWith('/p/') && url.pathname !== '/p/') {
      // /p/<código>/confirmacao: confirmação em A4; qualquer outro /p/<código>: a proposta.
      const conf = /^\/p\/[^/]+\/confirmacao\/?$/.test(url.pathname);
      const pagina = await env.ASSETS.fetch(new Request(new URL(conf ? '/p/confirmacao/' : '/p/', url), req));
      const out = new Response(pagina.body, pagina);
      out.headers.set('x-robots-tag', 'noindex, nofollow');
      out.headers.set('referrer-policy', 'no-referrer');
      out.headers.set('cache-control', 'no-store');
      return out;
    }

    return env.ASSETS.fetch(req);
  },
} satisfies ExportedHandler<Env>;
