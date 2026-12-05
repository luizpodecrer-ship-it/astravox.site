// Cópia única das propostas do Netlify para o D1.
// Roda sozinha na primeira chamada à API depois que os segredos do login são cadastrados no Cloudflare:
// entra no painel do Netlify com o mesmo usuário e senha, baixa /api/admin/exportar e grava tudo
// numa única transação (ou tudo, ou nada). Depois marca "importado_netlify" e nunca mais roda.
import type { Env } from './env';
import { metaLer } from './db';

const MARCA = 'importado_netlify';
let feito = false;
let ultimaTentativa = 0;

export async function garantirImportacao(env: Env) {
  if (feito) return;
  if (await metaLer(env.DB, MARCA)) { feito = true; return; }
  if (Date.now() - ultimaTentativa < 30_000) return; // falhou há pouco: não insiste a cada pedido
  ultimaTentativa = Date.now();
  const origem = (env.NETLIFY_ORIGIN ?? '').replace(/\/$/, '');
  if (!origem) return;
  try {
    const login = await fetch(`${origem}/api/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ usuario: env.PROPOSTAS_USUARIO, senha: env.PROPOSTAS_SENHA }),
    });
    const cookie = (login.headers.get('set-cookie') ?? '').split(';')[0];
    if (!login.ok || !cookie.startsWith('ax_session=')) { console.error('importação: login no Netlify recusado', login.status); return; }
    const r = await fetch(`${origem}/api/admin/exportar`, { headers: { cookie } });
    if (!r.ok) { console.error('importação: exportar respondeu', r.status); return; }
    const dados = (await r.json()) as { propostas: any[]; visualizacoes: { id: string; em: number; cidade: string; pais: string }[] };
    const db = env.DB;
    const comandos = [
      ...dados.propostas
        .filter((p) => p && typeof p.id === 'string')
        .map((p) => db.prepare('INSERT OR IGNORE INTO propostas (id, dados, atualizada, rev) VALUES (?, ?, ?, 0)').bind(p.id, JSON.stringify(p), String(p.atualizadaEm ?? p.criadaEm ?? new Date().toISOString()))),
      ...dados.visualizacoes.map((v) => db.prepare('INSERT INTO visualizacoes (id, em, cidade, pais) VALUES (?, ?, ?, ?)').bind(v.id, v.em, v.cidade ?? '', v.pais ?? '')),
      db.prepare('INSERT INTO meta (chave, valor) VALUES (?, ?)').bind(MARCA, JSON.stringify({ em: new Date().toISOString(), propostas: dados.propostas.length, visualizacoes: dados.visualizacoes.length })),
    ];
    await db.batch(comandos);
    feito = true;
    console.log(`importação: ${dados.propostas.length} propostas e ${dados.visualizacoes.length} visualizações copiadas do Netlify`);
  } catch (err) {
    console.error('importação falhou', err);
  }
}
