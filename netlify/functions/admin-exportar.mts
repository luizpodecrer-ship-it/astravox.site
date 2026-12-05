// GET /api/admin/exportar (requer login): todas as propostas e visualizações, completas.
// Usado uma vez pelo Worker do Cloudflare para copiar as propostas do Netlify para o banco D1.
import type { Config, Context } from '@netlify/functions';
import { guard, json } from '../lib/auth.mts';
import { store, viewsStore } from '../lib/propostas.mts';

export default async (req: Request, context: Context) => {
  const denied = guard(req, context);
  if (denied) return denied;
  if (req.method !== 'GET') return json({ error: 'method' }, 405);
  try {
    const db = store();
    const { blobs } = await db.list();
    const propostas = (await Promise.all(blobs.map((b) => db.get(b.key, { type: 'json' })))).filter(Boolean);
    const v = viewsStore();
    const { blobs: vis } = await v.list();
    const visualizacoes = await Promise.all(
      vis.map(async (b) => {
        const [id, em] = b.key.split('/');
        const meta = (await v.getMetadata(b.key))?.metadata as { cidade?: string; pais?: string } | undefined;
        return { id, em: Number(em), cidade: meta?.cidade ?? '', pais: meta?.pais ?? '' };
      }),
    );
    return json({ propostas, visualizacoes: visualizacoes.filter((x) => x.id && Number.isFinite(x.em)) });
  } catch (err) {
    console.error('admin-exportar', err);
    return json({ error: 'server' }, 500);
  }
};

export const config: Config = {
  path: '/api/admin/exportar',
  rateLimit: { action: 'rate_limit', aggregateBy: ['ip', 'domain'], windowSize: 60, windowLimit: 10 },
};
