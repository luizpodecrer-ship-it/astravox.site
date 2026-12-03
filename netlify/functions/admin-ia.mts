// POST /api/admin/ia — escreve um texto curto para a proposta com o Claude (Anthropic).
// Só para quem está logado no painel. Precisa da variável ANTHROPIC_API_KEY no Netlify;
// sem ela responde 503 { erro: 'nao_configurado' } e o painel usa o texto padrão.
//
// Corpo: { tipo: 'produto' | 'intro', cliente: { nome, empresa }, produto?: { nome, inclui[] },
//          produtos?: string[], rascunho?: string }
import type { Config, Context } from '@netlify/functions';
import Anthropic from '@anthropic-ai/sdk';
import { isAuthenticated, json } from '../lib/auth.mts';

const MODELO = 'claude-opus-5-5';

const SISTEMA = `Você escreve trechos de propostas comerciais da Astravox, agência digital de Cuiabá (MT) que cria sites, sistemas, aplicativos e soluções com IA.
Regras:
- Português do Brasil, tom profissional, próximo e direto. Fale com o cliente ("você", "sua empresa").
- Seja curto: no máximo 2 frases e 260 caracteres.
- Foque no benefício para o negócio do cliente, não em detalhes técnicos.
- Não invente números, prazos, preços, resultados garantidos, clientes ou funcionalidades que não foram informados.
- Responda só com o texto final: sem título, sem aspas, sem markdown, sem emojis.`;

const limpa = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');

export default async (req: Request, context: Context) => {
  if (req.method !== 'POST') return json({ error: 'method' }, 405);
  if (!isAuthenticated(context)) return json({ error: 'unauthorized' }, 401);
  if (!Netlify.env.get('ANTHROPIC_API_KEY')) return json({ erro: 'nao_configurado' }, 503);

  let body: any;
  try { body = await req.json(); } catch { return json({ error: 'json' }, 400); }
  const empresa = limpa(body?.cliente?.empresa, 120) || 'a empresa do cliente';
  const nome = limpa(body?.cliente?.nome, 120);
  const rascunho = limpa(body?.rascunho, 1200);

  let pedido: string;
  if (body?.tipo === 'intro') {
    const produtos = (Array.isArray(body?.produtos) ? body.produtos : []).map((p: unknown) => limpa(p, 80)).filter(Boolean).slice(0, 10);
    pedido = `Escreva a introdução da proposta para ${empresa}${nome ? ` (contato: ${nome})` : ''}.
Entregas da proposta: ${produtos.join(', ') || 'projeto digital'}.
Não comece com saudação (o título da seção já cumprimenta o cliente). Diga em poucas palavras o que a proposta resolve para o negócio.${rascunho ? `\nTexto atual, para melhorar: ${rascunho}` : ''}`;
  } else {
    const produto = limpa(body?.produto?.nome, 120);
    if (!produto) return json({ error: 'produto' }, 400);
    const inclui = (Array.isArray(body?.produto?.inclui) ? body.produto.inclui : []).map((i: unknown) => limpa(i, 80)).filter(Boolean).slice(0, 8);
    pedido = `Escreva o parágrafo que apresenta a entrega "${produto}" para ${empresa}.
${inclui.length ? `Itens incluídos (não liste todos, eles já aparecem como etiquetas): ${inclui.join(', ')}.` : ''}${rascunho ? `\nAnotações ou texto atual da Astravox, use como base: ${rascunho}` : ''}`;
  }

  try {
    const client = new Anthropic({ apiKey: Netlify.env.get('ANTHROPIC_API_KEY') });
    const resposta = await client.beta.messages.create({
      model: MODELO,
      max_tokens: 2000,
      // Texto curto e simples: esforço baixo responde rápido e custa menos.
      output_config: { effort: 'low' },
      // Se o modelo recusar, a própria API tenta de novo com outro modelo.
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      system: SISTEMA,
      messages: [{ role: 'user', content: pedido }],
    });
    if (resposta.stop_reason === 'refusal') return json({ erro: 'recusado' }, 422);
    const texto = resposta.content
      .flatMap((b) => (b.type === 'text' ? [b.text] : []))
      .join(' ')
      .replace(/^["“]|["”]$/g, '')
      .trim();
    if (!texto) return json({ erro: 'vazio' }, 502);
    return json({ texto: texto.slice(0, 600) });
  } catch (err) {
    if (err instanceof Anthropic.AuthenticationError) { console.error('IA: chave recusada'); return json({ erro: 'chave_invalida' }, 503); }
    if (err instanceof Anthropic.RateLimitError) return json({ erro: 'limite' }, 429);
    if (err instanceof Anthropic.APIError) { console.error('IA: erro da API', err.status, err.message); return json({ erro: 'api', status: err.status }, 502); }
    console.error('IA: falha', err);
    return json({ erro: 'falha' }, 502);
  }
};

export const config: Config = {
  path: '/api/admin/ia',
  rateLimit: { action: 'rate_limit', aggregateBy: ['ip', 'domain'], windowSize: 60, windowLimit: 20 },
};
