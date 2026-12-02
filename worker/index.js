// Worker do Cloudflare para astravox.com.br.
// O site é estático (pasta dist). As propostas usam funções que só existem no Netlify:
// por isso /api/* é repassado ao Netlify, e /p/<código> abre a página única da proposta.
const NETLIFY = 'https://main--siteastravox.netlify.app';

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname.startsWith('/api/')) {
      const destino = new URL(url.pathname + url.search, NETLIFY);
      const headers = new Headers(request.headers);
      headers.delete('host');
      headers.set('x-forwarded-host', url.host);
      const resp = await fetch(destino, {
        method: request.method,
        headers,
        body: ['GET', 'HEAD'].includes(request.method) ? undefined : request.body,
        redirect: 'manual',
      });
      const out = new Response(resp.body, resp);
      out.headers.set('cache-control', 'no-store');
      return out;
    }

    if (url.pathname.startsWith('/p/') && url.pathname !== '/p/') {
      const pagina = await env.ASSETS.fetch(new Request(new URL('/p/', url), request));
      const out = new Response(pagina.body, pagina);
      out.headers.set('x-robots-tag', 'noindex, nofollow');
      out.headers.set('referrer-policy', 'no-referrer');
      out.headers.set('cache-control', 'no-store');
      return out;
    }

    return env.ASSETS.fetch(request);
  },
};
