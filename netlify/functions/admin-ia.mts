// POST /api/admin/ia — escreve um texto curto para a proposta com o Claude (lógica em shared/ia.ts).
// Só para quem está logado. Precisa de ANTHROPIC_API_KEY; sem ela responde 503 { erro: 'nao_configurado' }.
import type { Config, Context } from '@netlify/functions';
import { isAuthenticated, json } from '../lib/auth.mts';
import { escreverTexto } from '../../shared/ia.ts';

export default async (req: Request, context: Context) => {
  if (req.method !== 'POST') return json({ error: 'method' }, 405);
  if (!isAuthenticated(context)) return json({ error: 'unauthorized' }, 401);
  let body: any;
  try { body = await req.json(); } catch { return json({ error: 'json' }, 400); }
  const r = await escreverTexto(body, Netlify.env.get('ANTHROPIC_API_KEY'));
  return json(r.dados, r.status);
};

export const config: Config = {
  path: '/api/admin/ia',
  rateLimit: { action: 'rate_limit', aggregateBy: ['ip', 'domain'], windowSize: 60, windowLimit: 20 },
};
