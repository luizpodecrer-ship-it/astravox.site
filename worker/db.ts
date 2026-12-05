// Banco D1 das propostas. As tabelas são criadas sozinhas no primeiro uso.
//   propostas(id, dados JSON, atualizada, rev)   rev sobe a cada gravação (evita aceite duplicado)
//   visualizacoes(id, em, cidade, pais)          uma linha por abertura do link pelo cliente
//   meta(chave, valor)                           marcações internas (ex.: cópia do Netlify feita)
import type { Proposta } from '../shared/propostas';

let pronto: Promise<unknown> | null = null;
export function prepararBanco(db: D1Database) {
  pronto ??= db.batch([
    db.prepare('CREATE TABLE IF NOT EXISTS propostas (id TEXT PRIMARY KEY, dados TEXT NOT NULL, atualizada TEXT NOT NULL, rev INTEGER NOT NULL DEFAULT 0)'),
    db.prepare('CREATE TABLE IF NOT EXISTS visualizacoes (id TEXT NOT NULL, em INTEGER NOT NULL, cidade TEXT, pais TEXT)'),
    db.prepare('CREATE INDEX IF NOT EXISTS visualizacoes_id ON visualizacoes (id)'),
    db.prepare('CREATE TABLE IF NOT EXISTS meta (chave TEXT PRIMARY KEY, valor TEXT)'),
  ]).catch((e) => { pronto = null; throw e; });
  return pronto;
}

export async function ler(db: D1Database, id: string) {
  const r = await db.prepare('SELECT dados, rev FROM propostas WHERE id = ?').bind(id).first<{ dados: string; rev: number }>();
  return r ? { p: JSON.parse(r.dados) as Proposta, rev: r.rev } : null;
}

export async function listar(db: D1Database) {
  const { results } = await db.prepare('SELECT dados FROM propostas ORDER BY atualizada DESC').all<{ dados: string }>();
  return results.map((r) => JSON.parse(r.dados) as Proposta);
}

/** Cria (falha se o id já existir). */
export async function criar(db: D1Database, p: Proposta) {
  await db.prepare('INSERT INTO propostas (id, dados, atualizada, rev) VALUES (?, ?, ?, 0)').bind(p.id, JSON.stringify(p), p.atualizadaEm).run();
}

/** Grava por cima. */
export async function salvar(db: D1Database, p: Proposta) {
  await db.prepare('UPDATE propostas SET dados = ?, atualizada = ?, rev = rev + 1 WHERE id = ?').bind(JSON.stringify(p), p.atualizadaEm, p.id).run();
}

/** Grava só se ninguém gravou desde a leitura (rev igual). */
export async function salvarSe(db: D1Database, p: Proposta, rev: number) {
  const r = await db.prepare('UPDATE propostas SET dados = ?, atualizada = ?, rev = rev + 1 WHERE id = ? AND rev = ?').bind(JSON.stringify(p), p.atualizadaEm, p.id, rev).run();
  return (r.meta.changes ?? 0) === 1;
}

export async function apagar(db: D1Database, id: string) {
  await db.batch([db.prepare('DELETE FROM propostas WHERE id = ?').bind(id), db.prepare('DELETE FROM visualizacoes WHERE id = ?').bind(id)]);
}

const resumoVisitas = (n: number, ultima: number | null) => ({ total: n, ultima: ultima ? new Date(ultima).toISOString() : null });

export async function visitas(db: D1Database, id: string) {
  const r = await db.prepare('SELECT COUNT(*) AS n, MAX(em) AS ultima FROM visualizacoes WHERE id = ?').bind(id).first<{ n: number; ultima: number | null }>();
  return resumoVisitas(r?.n ?? 0, r?.ultima ?? null);
}

export async function visitasTodas(db: D1Database) {
  const { results } = await db.prepare('SELECT id, COUNT(*) AS n, MAX(em) AS ultima FROM visualizacoes GROUP BY id').all<{ id: string; n: number; ultima: number }>();
  return new Map(results.map((r) => [r.id, resumoVisitas(r.n, r.ultima)]));
}

export async function registrarVisita(db: D1Database, id: string, cidade: string, pais: string) {
  await db.prepare('INSERT INTO visualizacoes (id, em, cidade, pais) VALUES (?, ?, ?, ?)').bind(id, Date.now(), cidade, pais).run();
}

export async function metaLer(db: D1Database, chave: string) {
  return (await db.prepare('SELECT valor FROM meta WHERE chave = ?').bind(chave).first<{ valor: string }>())?.valor ?? null;
}
