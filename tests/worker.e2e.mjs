// Teste ponta a ponta do Worker do Cloudflare (wrangler dev local, banco D1 local)
// com um "Netlify antigo" simulado, para conferir a cópia das propostas.
// Uso: npm run test:worker
import http from 'node:http';
import { spawn } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const PORTA = 8799;
const BASE = `http://127.0.0.1:${PORTA}`;
let fails = 0;
const check = (name, cond, extra = '') => { console.log(`${cond ? 'OK  ' : 'FALHA'} ${name}${extra ? ' — ' + extra : ''}`); if (!cond) fails++; };

/* ---------- Netlify antigo simulado ---------- */
const USER = 'luiz', PASS = 'senha-de-teste-123';
const antiga = { id: 'AntigaAntiga1234', status: 'enviada', cliente: { nome: 'Igor', empresa: 'CBN', whatsapp: '65999990000', email: 'igor@x.com' }, produtos: ['site'], titulo: 'Site CBN', subtitulo: '', data: '2026-11-20', validadeDias: 15, introducao: 'Oi', objetivos: ['x'], escopo: [{ titulo: 'SEO', descricao: '' }], cronograma: [], investimento: { itens: [{ descricao: 'Site', valor: 4500 }], observacao: '', mostrarTotal: true }, pagamento: '', proximosPassos: '', responsavel: { nome: 'Astravox', whatsapp: '5565998113738' }, notasInternas: 'segredo interno', aceite: null, criadaEm: '2026-11-20T10:00:00.000Z', atualizadaEm: '2026-11-20T10:00:00.000Z' };
const nova = { ...antiga, id: 'NovaNovaNova1234', versao: 2, titulo: 'Sistema · Gato Mia', entregas: [{ produto: 'sistema', nome: 'Sistema web', texto: 'Texto', inclui: ['a'], dias: 25, valor: 18000 }], status: 'aceita', aceite: { nome: 'Irã', em: '2026-12-01T12:00:00.000Z' }, atualizadaEm: '2026-12-02T10:00:00.000Z' };
let exportou = 0;
const netlify = http.createServer(async (req, res) => {
  let body = '';
  for await (const c of req) body += c;
  if (req.url === '/api/auth/login' && req.method === 'POST') {
    const b = JSON.parse(body || '{}');
    if (String(b.usuario).toLowerCase() === USER && b.senha === PASS) { res.writeHead(200, { 'set-cookie': 'ax_session=ok.sig; Path=/; HttpOnly', 'content-type': 'application/json' }); return res.end('{"ok":true}'); }
    res.writeHead(401); return res.end('{}');
  }
  if (req.url === '/api/admin/exportar') {
    if (!(req.headers.cookie ?? '').includes('ax_session=ok.sig')) { res.writeHead(401); return res.end('{}'); }
    exportou++;
    res.writeHead(200, { 'content-type': 'application/json' });
    return res.end(JSON.stringify({ propostas: [antiga, nova], visualizacoes: [{ id: antiga.id, em: 1764000000000, cidade: 'Cuiabá', pais: 'BR' }, { id: antiga.id, em: 1764100000000, cidade: '', pais: '' }] }));
  }
  if (req.url === '/api/auth/me') { res.writeHead(200, { 'content-type': 'application/json' }); return res.end('{"authenticated":false,"configured":true,"origem":"netlify"}'); }
  res.writeHead(404); res.end('{}');
});
await new Promise((ok) => netlify.listen(0, '127.0.0.1', ok));
const NETLIFY = `http://127.0.0.1:${netlify.address().port}`;

/* ---------- Worker local ---------- */
const estado = mkdtempSync(join(process.env.TMPDIR ?? tmpdir(), 'wrangler-'));
async function iniciarWorker(segredos) {
  const envFile = join(estado, `env-${Date.now()}`);
  writeFileSync(envFile, Object.entries(segredos).map(([k, v]) => `${k}=${v}`).join('\n') + '\n');
  const proc = spawn('npx', ['wrangler', 'dev', '--local', '--ip', '127.0.0.1', '--port', String(PORTA), '--persist-to', join(estado, 'dados'), '--env-file', envFile, '--var', `NETLIFY_ORIGIN:${NETLIFY}`, '--show-interactive-dev-session=false'], {
    env: { ...process.env, NO_PROXY: '127.0.0.1,localhost', no_proxy: '127.0.0.1,localhost' },
    stdio: ['ignore', 'pipe', 'pipe'],
    detached: true, // grupo próprio: ao parar, encerra também o workerd
  });
  let log = '';
  proc.stdout.on('data', (d) => { log += d; });
  proc.stderr.on('data', (d) => { log += d; });
  for (let i = 0; i < 120; i++) {
    try { const r = await fetch(`${BASE}/robots.txt`); if (r.ok) return proc; } catch {}
    await new Promise((ok) => setTimeout(ok, 500));
  }
  console.log(log.slice(-3000));
  throw new Error('wrangler dev não subiu');
}
async function parar(proc) {
  const matar = (sinal) => { try { process.kill(-proc.pid, sinal); } catch {} };
  await new Promise((ok) => { proc.on('exit', ok); matar('SIGTERM'); setTimeout(() => { matar('SIGKILL'); ok(); }, 5000); });
  // espera a porta liberar
  for (let i = 0; i < 40; i++) { try { await fetch(`${BASE}/robots.txt`); } catch { return; } await new Promise((ok) => setTimeout(ok, 250)); }
}

const jar = {};
async function call(method, path, { body, cookie = true, headers = {} } = {}) {
  const h = { ...headers };
  if (body !== undefined) h['content-type'] = 'application/json';
  if (cookie && jar.ax_session) h.cookie = `ax_session=${jar.ax_session}`;
  const r = await fetch(BASE + path, { method, headers: h, body: body !== undefined ? JSON.stringify(body) : undefined, redirect: 'manual' });
  const sc = r.headers.get('set-cookie');
  if (cookie && sc?.startsWith('ax_session=')) jar.ax_session = sc.split(';')[0].slice('ax_session='.length);
  const text = await r.text();
  let data = null; try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  return { status: r.status, data, headers: r.headers };
}
function hostCall(host, path) {
  return new Promise((ok, err) => http.get({ host: '127.0.0.1', port: PORTA, path, headers: { host } }, (res) => { res.resume(); ok({ status: res.statusCode, location: res.headers.location }); }).on('error', err));
}

let proc;
try {
  // 1) Sem os segredos do login: a API continua no Netlify (repasse).
  proc = await iniciarWorker({});
  let r = await call('GET', '/api/auth/me');
  check('sem segredos, /api vai para o Netlify', r.data?.origem === 'netlify', JSON.stringify(r.data));
  check('nada copiado enquanto não configurado', exportou === 0);
  await parar(proc);

  // 2) Com os segredos: API no Cloudflare, cópia automática das propostas.
  proc = await iniciarWorker({ PROPOSTAS_USUARIO: 'Luiz', PROPOSTAS_SENHA: PASS });
  r = await call('GET', '/api/auth/me');
  check('com segredos, API no Cloudflare', r.data?.authenticated === false && r.data?.configured === true && !r.data?.origem, JSON.stringify(r.data));
  check('propostas copiadas do Netlify uma vez', exportou === 1, String(exportou));
  r = await call('GET', '/api/admin/propostas');
  check('lista sem login bloqueada (401)', r.status === 401);
  r = await call('POST', '/api/auth/login', { body: { usuario: 'luiz', senha: 'errada' } });
  check('senha errada recusada (401)', r.status === 401);
  r = await call('POST', '/api/auth/login', { body: { usuario: 'LUIZ', senha: PASS } });
  check('login correto (usuário sem diferenciar maiúsculas)', r.status === 200 && !!jar.ax_session);
  check('cookie HttpOnly e SameSite', /HttpOnly/.test(r.headers.get('set-cookie')) && /SameSite=Strict/.test(r.headers.get('set-cookie')));
  const bom = jar.ax_session;
  jar.ax_session = bom.slice(0, -2) + 'xx';
  r = await call('GET', '/api/auth/me');
  check('cookie adulterado recusado', r.data.authenticated === false);
  jar.ax_session = bom;

  r = await call('GET', '/api/admin/propostas');
  const lista = r.data;
  check('lista traz as propostas copiadas', r.status === 200 && lista.length === 2 && lista[0].id === nova.id, JSON.stringify(lista?.map((x) => x.id)));
  check('visualizações copiadas', lista.find((x) => x.id === antiga.id)?.visualizacoes.total === 2);
  r = await call('GET', `/api/admin/propostas/${antiga.id}`);
  check('proposta antiga intacta (formato e notas)', r.data.versao === undefined && r.data.escopo.length === 1 && r.data.notasInternas === 'segredo interno');
  r = await call('GET', `/api/p/${nova.id}?v=1`, { cookie: false });
  check('cliente abre proposta copiada (aceita)', r.status === 200 && r.data.aceite?.nome === 'Irã' && r.data.entregas.length === 1);
  check('link público sem notas internas e sem contato', !JSON.stringify(r.data).includes('segredo interno') && !JSON.stringify(r.data).includes('igor@x.com'));

  // Nova proposta, edição, envio, visita e aceite
  r = await call('POST', '/api/admin/propostas', { body: {} });
  const id = r.data.id;
  check('cria proposta no formato novo', r.status === 201 && r.data.versao === 2 && /^[A-Za-z0-9_-]{16}$/.test(id));
  const p = { ...r.data, titulo: 'Site novo', cliente: { nome: 'Maria', empresa: 'Clínica', whatsapp: '(65) 99999-1111', email: 'm@c.com' }, entregas: [{ produto: 'site', nome: 'Site', texto: '<b>x</b>', inclui: [], dias: '10', valor: '4.500,00' }], extra: 1, aceite: { nome: 'hacker', em: 'x' } };
  r = await call('PUT', `/api/admin/propostas/${id}`, { body: p });
  check('salva e limpa os dados', r.status === 200 && r.data.entregas[0].valor === 4500 && r.data.entregas[0].dias === 10 && !('extra' in r.data) && r.data.aceite === null && r.data.cliente.whatsapp === '65999991111');
  r = await call('GET', `/api/p/${id}?v=1`, { cookie: false });
  check('rascunho não abre para o cliente', r.status === 404);
  r = await call('GET', `/api/p/${id}`);
  check('rascunho abre para quem está logado', r.status === 200);
  await call('PUT', `/api/admin/propostas/${id}`, { body: { ...p, status: 'enviada' } });
  r = await call('GET', `/api/p/${id}?v=1`, { cookie: false });
  check('cliente abre proposta enviada', r.status === 200 && r.data.titulo === 'Site novo');
  await call('GET', `/api/p/${id}`, { cookie: false }); // polling não conta
  r = await call('GET', `/api/admin/propostas/${id}`);
  check('conta 1 visualização', r.data.visualizacoes.total === 1, JSON.stringify(r.data.visualizacoes));
  r = await call('POST', `/api/p/${id}/aceite`, { body: { nome: 'M' }, cookie: false });
  check('aceite exige nome', r.status === 400);
  r = await call('POST', `/api/p/${id}/aceite`, { cookie: false, headers: { 'content-type': 'text/plain' } });
  check('aceite exige JSON', r.status === 415);
  r = await call('POST', `/api/p/${id}/aceite`, { body: { nome: 'Maria Souza' }, cookie: false });
  check('cliente aceita', r.status === 200 && r.data.status === 'aceita' && r.data.aceite.nome === 'Maria Souza');
  r = await call('POST', `/api/p/${id}/aceite`, { body: { nome: 'Outra' }, cookie: false });
  check('aceite repetido mantém o primeiro', r.data.aceite.nome === 'Maria Souza');
  r = await call('PUT', `/api/admin/propostas/${id}`, { body: { ...p, status: 'enviada' } });
  check('editor não apaga o aceite', r.data.aceite?.nome === 'Maria Souza' && r.data.status === 'aceita');
  r = await call('GET', `/api/p/${id}/confirmacao`, { cookie: false });
  check('confirmação não emitida não abre para o cliente', r.status === 404);
  r = await call('PUT', `/api/admin/propostas/${id}/confirmacao`, { cookie: false, body: { parcelas: 3 } });
  check('salvar confirmação exige login', r.status === 401);
  r = await call('PUT', `/api/admin/propostas/${id}/confirmacao`, { body: { itens: [0, '1', 99, 0], meios: ['pix', 'ted', 'cripto'], parcelas: '3', entrada: 150, entradaValor: '4.650,50', desconto: '5', detalhe: 'Restante na entrega', inicio: '2026-12-15', mensagem: 'Obrigado', observacoes: '', emitidaEm: '2000-01-01', extra: 1 } });
  const c1 = r.data.confirmacao;
  check('salva a confirmação limpa', r.status === 200 && JSON.stringify(c1.itens) === '[0,1]' && JSON.stringify(c1.meios) === '["pix","ted"]' && c1.parcelas === 3 && c1.entrada === 100 && c1.entradaValor === 4650.5 && c1.desconto === 5 && !('extra' in c1) && c1.emitidaEm > '2026' && r.data.aceite?.nome === 'Maria Souza');
  r = await call('PUT', `/api/admin/propostas/${id}/confirmacao`, { body: { ...c1, parcelas: 4 } });
  check('emissão mantém a data da primeira vez', r.data.confirmacao.parcelas === 4 && r.data.confirmacao.emitidaEm === c1.emitidaEm);
  r = await call('PUT', `/api/admin/propostas/${id}`, { body: { ...p, confirmacao: null, titulo: 'Site novo 2' } });
  check('editor da proposta não apaga a confirmação', r.data.confirmacao?.parcelas === 4 && r.data.titulo === 'Site novo 2');
  r = await call('GET', `/api/p/${id}`, { cookie: false });
  check('link da proposta não expõe a confirmação, só avisa que existe', r.status === 200 && !('confirmacao' in r.data) && r.data.confirmada === true && !('notasInternas' in r.data));
  r = await call('GET', `/api/p/${id}/confirmacao`, { cookie: false });
  check('cliente abre a confirmação', r.status === 200 && r.data.confirmacao.parcelas === 4 && !('notasInternas' in r.data) && !('whatsapp' in r.data.cliente));
  r = await fetch(`${BASE}/p/${id}/confirmacao`);
  check('página da confirmação do cliente', r.status === 200 && (await r.text()).includes('Confirmação de proposta'));

  r = await call('POST', '/api/admin/propostas', { body: { duplicarDe: antiga.id } });
  check('duplicar proposta antiga mantém o formato', r.status === 201 && r.data.versao === undefined && r.data.titulo.endsWith('(cópia)') && r.data.aceite === null);
  r = await call('POST', '/api/admin/propostas', { body: { duplicarDe: id } });
  check('duplicar proposta nova mantém entregas', r.data.versao === 2 && r.data.entregas.length === 1 && r.data.confirmacao === null);

  r = await call('DELETE', `/api/admin/propostas/${id}`);
  r = await call('GET', `/api/p/${id}`, { cookie: false });
  check('apagada some do link do cliente', r.status === 404);
  r = await call('POST', '/api/admin/propostas', { headers: { 'content-type': 'text/plain' } });
  check('escrita sem JSON bloqueada (CSRF)', r.status === 415);
  r = await call('GET', '/api/p/..%2F..%2Fx', { cookie: false });
  check('código malformado = 404', r.status === 404);

  r = await call('POST', '/api/admin/ia', { body: { tipo: 'produto', produto: { nome: 'Site' } }, cookie: false });
  check('IA exige login', r.status === 401);
  r = await call('POST', '/api/admin/ia', { body: { tipo: 'produto', produto: { nome: 'Site' } } });
  check('IA sem chave avisa', r.status === 503 && r.data.erro === 'nao_configurado');
  r = await call('POST', '/api/admin/aviso-teste', { body: {} });
  check('aviso de teste sem configuração não envia', r.data.erro === 'nao_configurado');

  // Site e redirecionamentos
  r = await hostCall('www.astravox.com.br', '/sobre/?x=1');
  check('www redireciona para o domínio principal (301)', r.status === 301 && r.location === 'https://astravox.com.br/sobre/?x=1', `${r.status} ${r.location}`);
  r = await fetch(`${BASE}/p/${nova.id}`);
  check('/p/<código> abre a página da proposta', r.status === 200 && r.headers.get('x-robots-tag')?.includes('noindex') && (await r.text()).includes('<html'));
  r = await fetch(`${BASE}/sobre/`);
  check('páginas do site continuam abrindo', r.status === 200);

  // Reiniciar não copia de novo
  await parar(proc);
  proc = await iniciarWorker({ PROPOSTAS_USUARIO: 'Luiz', PROPOSTAS_SENHA: PASS });
  await call('GET', '/api/auth/me');
  r = await call('GET', '/api/admin/propostas');
  check('cópia acontece uma única vez', exportou === 1 && r.data.length === 4, `${exportou} ${r.data.length}`);

  // Trocar a senha encerra as sessões
  await parar(proc);
  proc = await iniciarWorker({ PROPOSTAS_USUARIO: 'Luiz', PROPOSTAS_SENHA: 'outra-senha-nova' });
  r = await call('GET', '/api/auth/me');
  check('trocar a senha encerra as sessões', r.data.authenticated === false);
} catch (err) {
  console.error(err);
  fails++;
} finally {
  if (proc) await parar(proc);
  netlify.close();
}
console.log(fails ? `\n${fails} FALHA(S)` : '\nTodos os testes passaram');
process.exit(fails ? 1 : 0);
