// API das propostas no Cloudflare (mesmas rotas e respostas das funções do Netlify):
//   /api/auth/login (POST) · /api/auth/logout (POST) · /api/auth/me (GET)
//   /api/admin/propostas (GET lista, POST cria) · /api/admin/propostas/:id (GET, PUT, DELETE)
//   /api/admin/ia (POST) · /api/admin/aviso-teste (POST)
//   /api/p/:id (GET, público por link) · /api/p/:id/aceite (POST)
import type { Env } from './env';
import { lerEnv } from './env';
import { autenticado, conferirLogin, credenciais, guarda, json, novaSessao, sairSessao } from './auth';
import * as db from './db';
import { garantirImportacao } from './importar';
import { blank, normalize, publicView, sanitize, sanitizeConfirmacao, validId, type Proposta } from '../shared/propostas';
import { escreverTexto } from '../shared/ia';
import { avisoConfigurado, enviarAvisoWhatsApp } from '../shared/avisos';

/** Limite de pedidos por IP (sem a ligação, por exemplo em teste local, não limita). */
async function dentroDoLimite(limite: RateLimit | undefined, req: Request, rota: string) {
  if (!limite) return true;
  const ip = req.headers.get('cf-connecting-ip') ?? 'sem-ip';
  return (await limite.limit({ key: `${rota}:${ip}` })).success;
}
const muitos = () => json({ error: 'rate_limit' }, 429);

export async function api(req: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
  const url = new URL(req.url);
  const path = url.pathname.replace(/\/$/, '');
  try {
    await db.prepararBanco(env.DB);
    await garantirImportacao(env);

    /* ---------- Login ---------- */
    if (path.startsWith('/api/auth/')) {
      if (!(await dentroDoLimite(env.LIMITE_LOGIN, req, 'auth'))) return muitos();
      const acao = path.split('/').pop();
      if (acao === 'me' && req.method === 'GET') return json({ authenticated: await autenticado(env, req), configured: credenciais(env).configurado });
      if (acao === 'logout' && req.method === 'POST') return json({ ok: true }, 200, { 'set-cookie': sairSessao() });
      if (acao === 'login' && req.method === 'POST') {
        if (!(req.headers.get('content-type') ?? '').includes('application/json')) return json({ error: 'content-type' }, 415);
        let body: any;
        try { body = await req.json(); } catch { return json({ error: 'json' }, 400); }
        const r = await conferirLogin(env, String(body?.usuario ?? ''), String(body?.senha ?? ''));
        if (r.motivo === 'not_configured') return json({ error: 'not_configured' }, 503);
        if (!r.ok) { await new Promise((ok) => setTimeout(ok, 600)); return json({ error: 'invalid' }, 401); }
        return json({ ok: true }, 200, { 'set-cookie': await novaSessao(env, url) });
      }
      return json({ error: 'not_found' }, 404);
    }

    /* ---------- IA ---------- */
    if (path === '/api/admin/ia') {
      if (req.method !== 'POST') return json({ error: 'method' }, 405);
      if (!(await dentroDoLimite(env.LIMITE_IA, req, 'ia'))) return muitos();
      if (!(await autenticado(env, req))) return json({ error: 'unauthorized' }, 401);
      let body: any;
      try { body = await req.json(); } catch { return json({ error: 'json' }, 400); }
      const r = await escreverTexto(body, env.ANTHROPIC_API_KEY?.trim());
      return json(r.dados, r.status);
    }

    /* ---------- Aviso de teste no WhatsApp ---------- */
    if (path === '/api/admin/aviso-teste') {
      const negado = await guarda(env, req);
      if (negado) return negado;
      if (req.method !== 'POST') return json({ error: 'method' }, 405);
      if (!(await dentroDoLimite(env.LIMITE_AVISO, req, 'aviso'))) return muitos();
      if (!avisoConfigurado(lerEnv(env))) return json({ ok: false, erro: 'nao_configurado' });
      return json(await enviarAvisoWhatsApp(lerEnv(env), { id: 'teste', titulo: 'Proposta de teste', cliente: { nome: 'Cliente de teste', empresa: 'Astravox' }, aceite: { nome: 'Cliente de teste', em: new Date().toISOString() } }, env.SITE_URL || url.origin));
    }

    /* ---------- Painel: propostas ---------- */
    const mAdmin = path.match(/^\/api\/admin\/propostas(?:\/([^/]+))?(\/confirmacao)?$/);
    if (mAdmin) {
      const negado = await guarda(env, req);
      if (negado) return negado;
      const id = mAdmin[1];
      if (!id) {
        if (req.method === 'GET') {
          const [todas, vis] = await Promise.all([db.listar(env.DB), db.visitasTodas(env.DB)]);
          return json(todas.map((raw) => {
            const p = normalize(raw);
            return { id: p.id, titulo: p.titulo, cliente: p.cliente, produtos: p.produtos ?? [], status: p.status, atualizadaEm: p.atualizadaEm, criadaEm: p.criadaEm, aceite: p.aceite ?? null, visualizacoes: vis.get(p.id) ?? { total: 0, ultima: null } };
          }));
        }
        if (req.method === 'POST') {
          let body: any = {};
          try { body = await req.json(); } catch {}
          let p = blank();
          if (validId(body?.duplicarDe)) {
            const src = await db.ler(env.DB, body.duplicarDe);
            if (src) p = { ...sanitize(normalize(src.p), p), versao: src.p.versao, id: p.id, status: 'rascunho', aceite: null, confirmacao: null, titulo: `${src.p.titulo} (cópia)`, criadaEm: p.criadaEm };
          }
          await db.criar(env.DB, p);
          return json(p, 201);
        }
        return json({ error: 'method' }, 405);
      }
      if (!validId(id)) return json({ error: 'not_found' }, 404);
      const atual = await db.ler(env.DB, id);
      if (!atual) return json({ error: 'not_found' }, 404);
      const current = normalize(atual.p);
      if (mAdmin[2]) {
        if (req.method !== 'PUT') return json({ error: 'method' }, 405);
        if (!current.aceite) return json({ error: 'sem_aceite' }, 409);
        let body: any;
        try { body = await req.json(); } catch { return json({ error: 'json' }, 400); }
        // Só a confirmação muda: o resto da proposta é relido do banco, para não desfazer outra edição.
        for (let tentativa = 0; tentativa < 3; tentativa++) {
          const base = tentativa ? await db.ler(env.DB, id) : atual;
          if (!base) return json({ error: 'not_found' }, 404);
          const p = normalize(base.p);
          const confirmacao = sanitizeConfirmacao(body, p.confirmacao);
          confirmacao.emitidaEm ||= new Date().toISOString();
          const next = { ...p, confirmacao, atualizadaEm: new Date().toISOString() };
          if (await db.salvarSe(env.DB, next, base.rev)) return json(next);
        }
        return json({ error: 'retry' }, 409);
      }
      if (req.method === 'GET') return json({ ...current, visualizacoes: await db.visitas(env.DB, id) });
      if (req.method === 'PUT') {
        let body: any;
        try { body = await req.json(); } catch { return json({ error: 'json' }, 400); }
        const next = sanitize(body, current);
        // O aceite só é gravado pelo cliente; o editor nunca o sobrescreve.
        next.aceite = current.aceite ?? null;
        if (next.aceite) next.status = 'aceita';
        // Se o cliente aceitou no meio da edição, relê e preserva o aceite.
        if (!(await db.salvarSe(env.DB, next, atual.rev))) {
          const releitura = await db.ler(env.DB, id);
          if (releitura?.p.aceite) { next.aceite = releitura.p.aceite; next.status = 'aceita'; }
          if (releitura) next.confirmacao = releitura.p.confirmacao ?? null;
          await db.salvar(env.DB, next);
        }
        return json(next);
      }
      if (req.method === 'DELETE') { await db.apagar(env.DB, id); return json({ ok: true }); }
      return json({ error: 'method' }, 405);
    }

    /* ---------- Cliente: proposta por link ---------- */
    const mPub = path.match(/^\/api\/p\/([^/]+)(\/aceite|\/confirmacao)?$/);
    if (mPub) {
      if (!(await dentroDoLimite(env.LIMITE_PUBLICO, req, 'p'))) return muitos();
      const id = mPub[1];
      if (!validId(id)) return json({ error: 'not_found' }, 404);
      const atual = await db.ler(env.DB, id);
      if (!atual) return json({ error: 'not_found' }, 404);
      const p = normalize(atual.p);
      const logado = await autenticado(env, req);
      // Rascunhos só abrem para quem está logado (prévia do próprio editor).
      if (p.status === 'rascunho' && !logado) return json({ error: 'not_found' }, 404);

      if (mPub[2] === '/confirmacao') {
        if (req.method !== 'GET') return json({ error: 'method' }, 405);
        if (!p.aceite || !p.confirmacao?.emitidaEm) return json({ error: 'not_found' }, 404);
        return json({ ...publicView(p), confirmacao: p.confirmacao });
      }
      if (!mPub[2] && req.method === 'GET') {
        if (url.searchParams.get('v') === '1' && !logado) {
          const cf = (req as Request & { cf?: { city?: string; country?: string } }).cf;
          ctx.waitUntil(db.registrarVisita(env.DB, id, cf?.city ?? '', cf?.country ?? ''));
        }
        return json(publicView(p));
      }
      if (mPub[2] === '/aceite' && req.method === 'POST') {
        if (!(req.headers.get('content-type') ?? '').includes('application/json')) return json({ error: 'content-type' }, 415);
        if (p.aceite) return json(publicView(p));
        if (p.status === 'recusada') return json({ error: 'closed' }, 409);
        let body: any;
        try { body = await req.json(); } catch { return json({ error: 'json' }, 400); }
        const nome = String(body?.nome ?? '').trim().slice(0, 120);
        if (nome.length < 2) return json({ error: 'nome' }, 400);
        const next: Proposta = { ...p, status: 'aceita', aceite: { nome, em: new Date().toISOString() } };
        if (!(await db.salvarSe(env.DB, next, atual.rev))) return json({ error: 'retry' }, 409);
        // Aviso no WhatsApp em segundo plano: não atrasa nem falha o aceite do cliente.
        ctx.waitUntil(enviarAvisoWhatsApp(lerEnv(env), next, env.SITE_URL || url.origin));
        return json(publicView(next));
      }
      return json({ error: 'method' }, 405);
    }

    return json({ error: 'not_found' }, 404);
  } catch (err) {
    console.error('api', path, err);
    return json({ error: 'server' }, 500);
  }
}
