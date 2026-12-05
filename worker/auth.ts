// Login do painel no Cloudflare (mesma regra do Netlify, com Web Crypto).
// Usuário e senha ficam só nos segredos do Worker: PROPOSTAS_USUARIO e PROPOSTAS_SENHA.
// A sessão é um cookie HttpOnly assinado com HMAC; a chave deriva da senha,
// então trocar a senha encerra todas as sessões abertas.
import type { Env } from './env';

const COOKIE = 'ax_session';
const MAX_AGE = 60 * 60 * 24 * 7; // 7 dias
const enc = new TextEncoder();

const b64url = (bytes: ArrayBuffer | Uint8Array) =>
  btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const deB64url = (s: string) => atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4));

export function credenciais(env: Env) {
  const user = env.PROPOSTAS_USUARIO ?? '';
  const pass = env.PROPOSTAS_SENHA ?? '';
  return { user, pass, configurado: user.length > 0 && pass.length >= 8 };
}

async function assinar(payload: string, pass: string) {
  const raw = await crypto.subtle.digest('SHA-256', enc.encode(`astravox-propostas-session:${pass}`));
  const key = await crypto.subtle.importKey('raw', raw, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return b64url(await crypto.subtle.sign('HMAC', key, enc.encode(payload)));
}

/** Compara em tempo constante (hash antes, para tamanhos iguais). */
async function iguais(a: string, b: string) {
  const [ha, hb] = await Promise.all([crypto.subtle.digest('SHA-256', enc.encode(a)), crypto.subtle.digest('SHA-256', enc.encode(b))]);
  const x = new Uint8Array(ha), y = new Uint8Array(hb);
  let d = 0;
  for (let i = 0; i < x.length; i++) d |= x[i] ^ y[i];
  return d === 0;
}

export async function conferirLogin(env: Env, user: string, pass: string) {
  const c = credenciais(env);
  if (!c.configurado) return { ok: false, motivo: 'not_configured' as const };
  // Avalia as duas comparações sempre, para não revelar qual campo errou.
  const [u, p] = await Promise.all([iguais(user.trim().toLowerCase(), c.user.trim().toLowerCase()), iguais(pass, c.pass)]);
  return { ok: u && p, motivo: u && p ? undefined : ('invalid' as const) };
}

/** Cabeçalho Set-Cookie de uma sessão nova. */
export async function novaSessao(env: Env, url: URL) {
  const n = b64url(crypto.getRandomValues(new Uint8Array(8)));
  const payload = b64url(enc.encode(JSON.stringify({ exp: Date.now() + MAX_AGE * 1000, n })));
  const valor = `${payload}.${await assinar(payload, credenciais(env).pass)}`;
  return `${COOKIE}=${valor}; Path=/; Max-Age=${MAX_AGE}; HttpOnly; SameSite=Strict${url.protocol === 'https:' ? '; Secure' : ''}`;
}

export const sairSessao = () => `${COOKIE}=; Path=/; Max-Age=0; HttpOnly; SameSite=Strict`;

function lerCookie(req: Request, nome: string) {
  for (const parte of (req.headers.get('cookie') ?? '').split(';')) {
    const [k, ...v] = parte.trim().split('=');
    if (k === nome) return v.join('=');
  }
  return '';
}

export async function autenticado(env: Env, req: Request) {
  const c = credenciais(env);
  if (!c.configurado) return false;
  const raw = lerCookie(req, COOKIE);
  if (!raw) return false;
  const [payload, sig] = raw.split('.');
  if (!payload || !sig || !(await iguais(sig, await assinar(payload, c.pass)))) return false;
  try {
    const { exp } = JSON.parse(deB64url(payload));
    return typeof exp === 'number' && exp > Date.now();
  } catch {
    return false;
  }
}

export const json = (data: unknown, status = 200, extra: Record<string, string> = {}) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-robots-tag': 'noindex', ...extra },
  });

/** Exige sessão válida e, em escritas, um corpo JSON (barra envios de formulários de outros sites). */
export async function guarda(env: Env, req: Request): Promise<Response | null> {
  if (!(await autenticado(env, req))) return json({ error: 'unauthorized' }, 401);
  if (req.method !== 'GET' && req.method !== 'DELETE' && !(req.headers.get('content-type') ?? '').includes('application/json')) {
    return json({ error: 'content-type' }, 415);
  }
  return null;
}
