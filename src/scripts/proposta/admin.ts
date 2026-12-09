// Painel de propostas: login, lista e editor com salvamento automático e prévia ao vivo.
import { renderProposta, brl, diasTxt, h, totalValor, totalPrazo, juntar, primeirosNomes, type Proposta, type Entrega } from './render';
import { PRODUTOS, RESUMO, type Produto } from '../../data/produtos';
import { SITE } from '../../data/site';
import { confirmacaoDe, type Confirmacao } from './confirmacao';

type Prop = Proposta & { confirmacao?: Confirmacao | null } & { cliente: Proposta['cliente'] & { whatsapp: string; email: string }; produtos: string[]; notasInternas: string; entregas: Entrega[] };
type Resumo = Pick<Proposta, 'id' | 'titulo' | 'status' | 'atualizadaEm' | 'aceite'> & {
  cliente: Prop['cliente'];
  produtos: string[];
  visualizacoes: { total: number; ultima: string | null };
};

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const views = { login: $('v-login'), list: $('v-list'), editor: $('v-editor') };
const top = $('ad-top');
const toast = $('toast');
const saveState = $('save-state');

function showToast(text: string) {
  toast.textContent = text;
  toast.classList.add('is-on');
  setTimeout(() => toast.classList.remove('is-on'), 2400);
}

async function api<T = any>(path: string, init: RequestInit = {}): Promise<T> {
  const r = await fetch(path, {
    ...init,
    headers: { ...(init.body ? { 'content-type': 'application/json' } : {}), ...(init.headers ?? {}) },
    credentials: 'same-origin',
    cache: 'no-store',
  });
  if (r.status === 401) { show('login'); throw new Error('unauthorized'); }
  if (!r.ok) throw new Error(String(r.status));
  return r.json();
}

/* Bolhas de mercúrio do login, com parallax suave no mouse */
const stage = $('ml-stage');
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const blobs = Array.from({ length: 6 }, (_, i) => {
  const b = h('div', { class: i === 2 ? 'ml-blob ml-blob--lime' : 'ml-blob' });
  const size = Math.random() * 200 + 150;
  Object.assign(b.style, {
    width: `${size}px`, height: `${size}px`, left: `${Math.random() * 80 + 10}%`, top: `${Math.random() * 80 + 10}%`,
    animationDelay: `${Math.random() * -20}s`, animationDuration: `${Math.random() * 15 + 15}s`,
  });
  stage.append(b);
  return b;
});
document.addEventListener('mousemove', (e) => {
  if (views.login.hidden || reduceMotion) return;
  const x = e.clientX / innerWidth, y = e.clientY / innerHeight;
  blobs.forEach((b, i) => { const s = (i + 1) * 20; b.style.marginLeft = `${x * s}px`; b.style.marginTop = `${y * s}px`; });
});

function show(view: keyof typeof views) {
  for (const [k, el] of Object.entries(views)) el.hidden = k !== view;
  top.hidden = view === 'login';
  if (view === 'login') setTimeout(() => $('l-user').focus(), 50);
}

const fmtDate = (iso: string) => new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit' });
const clientUrl = (id: string) => `${location.origin}/p/${id}`;
const STATUS: Record<Proposta['status'], string> = { rascunho: 'Rascunho', enviada: 'Enviada', aceita: 'Aceita', recusada: 'Recusada' };

/* ================= LOGIN ================= */
$('login-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const form = e.target as HTMLFormElement;
  const msg = $('login-msg');
  msg.textContent = '';
  const btn = form.querySelector('button')!;
  btn.disabled = true;
  try {
    const r = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ usuario: (form.elements.namedItem('usuario') as HTMLInputElement).value, senha: (form.elements.namedItem('senha') as HTMLInputElement).value }),
    });
    if (r.status === 503) msg.textContent = 'O login ainda não foi configurado no Netlify (PROPOSTAS_USUARIO e PROPOSTAS_SENHA).';
    else if (r.status === 429) msg.textContent = 'Muitas tentativas. Aguarde um minuto.';
    else if (!r.ok) {
      msg.textContent = 'Usuário ou senha incorretos.';
      views.login.classList.remove('is-shake'); void views.login.offsetWidth; views.login.classList.add('is-shake');
    }
    else { form.reset(); route(); }
  } catch { msg.textContent = 'Sem conexão. Tente de novo.'; }
  btn.disabled = false;
});

$('logout').addEventListener('click', async () => {
  await fetch('/api/auth/logout', { method: 'POST' });
  history.pushState(null, '', '/propostas/');
  show('login');
});

/** Ícone de olho em linha (flat), na cor do texto do botão. */
function iconeOlho() {
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  for (const [k, v] of Object.entries({ class: 'ad-ico', viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.8', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' })) svg.setAttribute(k, v);
  const path = document.createElementNS(NS, 'path');
  path.setAttribute('d', 'M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z');
  const circle = document.createElementNS(NS, 'circle');
  for (const [k, v] of Object.entries({ cx: '12', cy: '12', r: '3' })) circle.setAttribute(k, v);
  svg.append(path, circle);
  return svg;
}

/* ================= LISTA ================= */
async function loadList() {
  show('list');
  saveState.textContent = '';
  const list = $('list');
  list.replaceChildren(h('p', { class: 'ad-empty' }, 'Carregando…'));
  const items = await api<Resumo[]>('/api/admin/propostas');
  if (!items.length) {
    list.replaceChildren(h('div', { class: 'ad-empty' }, 'Nenhuma proposta ainda. Clique em “Nova proposta” para começar.'));
    return;
  }
  list.replaceChildren(
    ...items.map((p) => {
      const v = p.visualizacoes;
      const seen = v.total ? `Aberta ${v.total}× · última em ${fmtDate(v.ultima!)}` : p.status === 'rascunho' ? 'Não enviada' : 'Cliente ainda não abriu';
      const copy = h('button', { class: 'btn btn--ghost btn--sm', type: 'button' }, 'Copiar link');
      copy.addEventListener('click', () => copyLink(p.id, p.status));
      const dup = h('button', { class: 'btn btn--ghost btn--sm', type: 'button' }, 'Duplicar');
      dup.addEventListener('click', () => duplicate(p.id));
      const ver = h('button', { class: 'btn btn--ghost btn--sm', type: 'button', title: 'Ver a proposta como o cliente vê' }, iconeOlho(), 'Visualizar');
      ver.addEventListener('click', () => openViewerFor(p.id).catch(() => showToast('Não foi possível abrir a proposta')));
      const edit = h('a', { class: 'btn btn--sm', href: `/propostas/?id=${p.id}` }, 'Editar');
      edit.addEventListener('click', (e) => { e.preventDefault(); go(p.id); });
      const aval = p.aceite ? h('button', { class: 'btn btn--accent btn--sm', type: 'button', title: 'Abre o WhatsApp do cliente com o link de avaliação no Google' }, '★ Pedir avaliação') : null;
      aval?.addEventListener('click', () => pedirAvaliacao(p as unknown as Prop));
      const del = h('button', { class: 'btn btn--ghost btn--sm ad-del', type: 'button', title: 'Excluir esta proposta' }, 'Excluir');
      del.addEventListener('click', async () => {
        const quem = [p.cliente.nome, p.cliente.empresa].filter(Boolean).join(' · ');
        if (!confirm(`Excluir a proposta "${p.titulo || 'Sem título'}"${quem ? ` (${quem})` : ''}? O link do cliente deixará de funcionar. Isso não pode ser desfeito.`)) return;
        try {
          await api(`/api/admin/propostas/${p.id}`, { method: 'DELETE' });
          try { localStorage.removeItem(`ax-proposta-${p.id}`); } catch {}
          showToast('Proposta excluída');
          loadList();
        } catch { showToast('Não foi possível excluir agora'); }
      });
      const title = h('a', { href: `/propostas/?id=${p.id}` }, p.titulo || 'Sem título');
      title.addEventListener('click', (e) => { e.preventDefault(); go(p.id); });
      return h('article', { class: 'ad-card' },
        h('h2', {}, title),
        h('div', { class: 'ad-card__actions' }, aval, ver, edit, copy, dup, del),
        h('div', { class: 'ad-card__meta' },
          h('span', { class: `ad-pill ad-pill--${p.status}` }, STATUS[p.status]),
          [p.cliente.nome, p.cliente.empresa].filter(Boolean).join(' · ') || 'Sem cliente',
          h('span', {}, seen),
          p.aceite ? h('strong', {}, `Aceita por ${p.aceite.nome} em ${fmtDate(p.aceite.em)}`) : null,
          h('span', {}, `Editada ${fmtDate(p.atualizadaEm)}`),
        ),
      );
    }),
  );
}

$('test-aviso').addEventListener('click', async (e) => {
  const btn = e.currentTarget as HTMLButtonElement;
  btn.disabled = true;
  try {
    const r = await api<{ ok: boolean; status?: number; erro?: string }>('/api/admin/aviso-teste', { method: 'POST', body: '{}' });
    if (r.ok) showToast('Aviso de teste enviado. Confira seu WhatsApp.');
    else if (r.erro === 'nao_configurado') alert('O aviso no WhatsApp ainda não foi configurado no Netlify (WHATSAPP_TOKEN, WHATSAPP_PHONE_NUMBER_ID e AVISO_WHATSAPP_PARA).');
    else alert(`O WhatsApp recusou o envio (código ${r.status ?? '?'}).\n\n${r.erro ?? ''}`);
  } catch { showToast('Não foi possível testar agora'); }
  btn.disabled = false;
});

$('new-proposal').addEventListener('click', async () => {
  const p = await api<Proposta>('/api/admin/propostas', { method: 'POST', body: '{}' });
  go(p.id);
});

async function duplicate(id: string) {
  const p = await api<Proposta>('/api/admin/propostas', { method: 'POST', body: JSON.stringify({ duplicarDe: id }) });
  showToast('Proposta duplicada');
  go(p.id);
}

/* ================= ENVIO ================= */
/** Número no formato do WhatsApp (com 55). */
const waNumber = (digits: string) => {
  const d = digits.replace(/\D/g, '');
  if (!d) return '';
  return d.startsWith('55') && d.length >= 12 ? d : `55${d}`;
};
/** (65) 99811-3738 para exibir no campo. */
const fmtPhone = (digits: string) => {
  let d = digits.replace(/\D/g, '');
  if (d.startsWith('55') && d.length >= 12) d = d.slice(2);
  if (d.length < 10) return d;
  return `(${d.slice(0, 2)}) ${d.slice(2, d.length - 4)}-${d.slice(-4)}`;
};

async function copyLink(id: string, status: Proposta['status']) {
  if (current?.id === id) { if (!(await ensureReady())) return; }
  else if (status === 'rascunho') {
    if (!confirm('Esta proposta ainda é um rascunho e o cliente não consegue abrir. Marcar como “Enviada” e copiar o link?')) return;
    const p = await api<Prop>(`/api/admin/propostas/${id}`);
    await api(`/api/admin/propostas/${id}`, { method: 'PUT', body: JSON.stringify({ ...p, status: 'enviada' }) });
  }
  try { await navigator.clipboard.writeText(clientUrl(id)); showToast('Link copiado'); }
  catch { prompt('Copie o link do cliente:', clientUrl(id)); }
  if (!current) loadList();
}

/** Antes de enviar: salva o que estiver pendente e tira do rascunho. */
async function ensureReady() {
  if (!current) return false;
  if (current.status === 'rascunho') {
    if (!confirm('A proposta está como rascunho. Marcar como “Enviada” para o cliente conseguir abrir?')) return false;
    current.status = 'enviada';
    $<HTMLSelectElement>('f-status').value = 'enviada';
    dirty = true;
  }
  if (dirty) await save();
  return !dirty;
}

/** "o novo site institucional" → "do novo site institucional"; "a landing page" → "da landing page". */
const contrair = (t: string) => t.replace(/^o\s/i, 'do ').replace(/^a\s/i, 'da ').replace(/^os\s/i, 'dos ').replace(/^as\s/i, 'das ');

/** "desenvolvimento do novo site institucional da CBN" (a partir dos produtos e da empresa). */
function projetoTxt(p: Prop) {
  const prods = p.versao === 2
    ? (p.entregas ?? []).map((e) => PRODUTOS.find((x) => x.id === e.produto)?.entrega ?? e.nome.trim().toLowerCase()).filter(Boolean)
    : PRODUTOS.filter((x) => (p.produtos ?? []).includes(x.id)).map((x) => x.entrega);
  const titulo = p.titulo.trim();
  const oque = prods.length ? juntar(prods.map(contrair)) : DEFAULT_TITLES.includes(titulo) ? 'do projeto' : `do projeto “${titulo}”`;
  const empresa = p.cliente.empresa.trim();
  return `desenvolvimento ${oque}${empresa ? ` da ${empresa}` : ''}`;
}

/* ---------- Avaliação no Google ---------- */
function pedirAvaliacao(p: Prop) {
  const nomes = primeirosNomes(p.cliente.nome);
  const msg = `Olá${nomes ? `, ${nomes}` : ''}! Obrigado por confiar na Astravox para o ${projetoTxt(p)}. Se puder, deixe sua avaliação no Google. Leva menos de um minuto e ajuda muito:\n${SITE.reviewUrl}`;
  const n = waNumber(p.cliente.whatsapp ?? '');
  window.open(`https://wa.me/${n}?text=${encodeURIComponent(msg)}`, '_blank', 'noopener');
  if (!n) showToast('Sem WhatsApp do cliente: escolha o contato no WhatsApp');
}
($('open-review') as HTMLAnchorElement).href = SITE.reviewUrl;
$('ask-review').addEventListener('click', () => current && pedirAvaliacao(current));

function mensagem() {
  const p = current!;
  const nomes = primeirosNomes(p.cliente.nome);
  return `Olá${nomes ? `, ${nomes}` : ''}! Segue a proposta para o ${projetoTxt(p)}:\n${clientUrl(p.id)}\n\nPor esse link você vê todos os detalhes e pode aprovar a proposta. Qualquer dúvida, estou à disposição.`;
}

$('send-wa').addEventListener('click', async () => {
  if (!current || !(await ensureReady())) return;
  const n = waNumber(current.cliente.whatsapp);
  window.open(`https://wa.me/${n}?text=${encodeURIComponent(mensagem())}`, '_blank', 'noopener');
  if (!n) showToast('Sem WhatsApp do cliente: escolha o contato no WhatsApp');
});

$('send-mail').addEventListener('click', async () => {
  if (!current) return;
  if (!current.cliente.email) { showToast('Preencha o e-mail do cliente'); $('c-mail').focus(); return; }
  if (!(await ensureReady())) return;
  const assunto = `Proposta para o ${projetoTxt(current)}`;
  location.href = `mailto:${encodeURIComponent(current.cliente.email)}?subject=${encodeURIComponent(assunto)}&body=${encodeURIComponent(mensagem())}`;
});

$('copy-link').addEventListener('click', () => current && copyLink(current.id, current.status));

/* ================= EDITOR ================= */
// Formato novo: Cliente → Produtos (uma caixa por entrega) → Capa → Introdução → Valores e pagamento.
let current: (Prop & { visualizacoes?: Resumo['visualizacoes'] }) | null = null;
let dirty = false;
let saving: Promise<void> | null = null;
let autoSaveTimer: number | undefined;
const form = $<HTMLFormElement>('editor-form');
const preview = $('preview');
const saveBtn = $<HTMLButtonElement>('save');
const backupKey = (id: string) => `ax-proposta-${id}`;

const getPath = (obj: any, path: string) => path.split('.').reduce((o, k) => o?.[k], obj);
function setPath(obj: any, path: string, value: unknown) {
  const keys = path.split('.');
  const last = keys.pop()!;
  keys.reduce((o, k) => o[k], obj)[last] = value;
}

function autoGrow(el: HTMLTextAreaElement) {
  el.style.height = 'auto';
  el.style.height = `${el.scrollHeight + 2}px`;
}

/** Contador de dias: [ − ] 10 dias [ + ] */
function daysStepper(get: () => number, set: (n: number) => void) {
  const out = h('output', { class: 'ad-days__value', 'aria-live': 'polite' });
  const show = () => { out.textContent = diasTxt(get()); minus.disabled = get() <= 0; };
  const minus = h('button', { type: 'button', class: 'ad-days__btn', 'aria-label': 'Menos um dia' }, '−') as HTMLButtonElement;
  const plus = h('button', { type: 'button', class: 'ad-days__btn', 'aria-label': 'Mais um dia' }, '+') as HTMLButtonElement;
  minus.addEventListener('click', () => { set(Math.max(0, get() - 1)); show(); });
  plus.addEventListener('click', () => { set(Math.min(365, get() + 1)); show(); });
  show();
  return h('div', { class: 'ad-days', role: 'group', 'aria-label': 'Prazo em dias' }, minus, out, plus);
}

const DEFAULT_TITLES = ['', 'Proposta', 'Proposta comercial', 'Proposta de projeto'];
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
const empresaDe = (p: Prop) => p.cliente.empresa.trim();
const dinheiro = (n: number) => (n ? n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '');
const lerDinheiro = (t: string) => { const n = parseFloat(t.replace(/[^\d,.-]/g, '').replace(/\./g, '').replace(',', '.')); return Number.isFinite(n) ? Math.round(n * 100) / 100 : 0; };

/* ---------- Textos automáticos (acompanham cliente e produtos até você editar) ---------- */
const textoPadrao = (produto: string, p: Prop) => (RESUMO[produto]?.texto ?? '').replace(/\{empresa\}/g, empresaDe(p) || 'a sua empresa');
/** Texto automático de cada entrega: se o texto ainda é este, ele acompanha mudanças no nome da empresa. */
const textoAuto = new WeakMap<Entrega, string>();

function novaEntrega(prod: Produto | null): Entrega {
  if (!prod) return { produto: '', nome: 'Nova entrega', texto: '', inclui: [], dias: 5, valor: 0 };
  const e: Entrega = {
    produto: prod.id,
    nome: prod.nome,
    texto: textoPadrao(prod.id, current!),
    inclui: [...(RESUMO[prod.id]?.inclui ?? prod.escopo.map((x) => x.titulo).slice(0, 5))],
    dias: prod.cronograma.reduce((s, c) => s + c.dias, 0),
    valor: prod.investimento.reduce((s, v) => s + (v.valor || 0), 0),
  };
  textoAuto.set(e, e.texto);
  return e;
}

/** "Sistema web + Aplicativo · Gato Mia Pizzaria" */
function sugestaoTitulo(p: Prop) {
  const nomes = p.entregas.map((e) => e.nome.trim()).filter(Boolean);
  if (!nomes.length) return 'Proposta comercial';
  return `${nomes.join(' + ')}${empresaDe(p) ? ` · ${empresaDe(p)}` : ''}`;
}
let tituloAuto = '';
function refreshTitulo(force = false) {
  if (!current) return;
  const atual = current.titulo.trim();
  if (!force && !DEFAULT_TITLES.includes(atual) && atual !== tituloAuto.trim()) return; // você editou: não mexe
  tituloAuto = sugestaoTitulo(current);
  current.titulo = tituloAuto;
  $<HTMLInputElement>('f-titulo').value = tituloAuto;
}

function sugestaoIntro(p: Prop) {
  const empresa = empresaDe(p) || 'sua empresa';
  const oque = p.entregas.map((e) => PRODUTOS.find((x) => x.id === e.produto)?.entrega ?? e.nome.trim().toLowerCase()).filter(Boolean);
  const entregas = oque.length ? `: ${juntar(oque)}` : '';
  return `Obrigado pela oportunidade! Preparamos esta proposta para ${empresa}${entregas}. Abaixo estão as entregas, os prazos e o investimento, com acompanhamento próximo da Astravox em todas as etapas.`;
}
let introAuto = '';
function refreshIntro(force = false) {
  if (!current) return;
  const atual = current.introducao.trim();
  if (!force && atual && atual !== introAuto.trim()) return;
  introAuto = sugestaoIntro(current);
  current.introducao = introAuto;
  const el = $<HTMLTextAreaElement>('f-intro');
  el.value = introAuto;
  autoGrow(el);
  updateIntroHint();
}
function updateIntroHint() {
  const editado = !!current && current.introducao.trim() !== introAuto.trim();
  $('intro-reset').hidden = !editado;
  $('intro-auto').hidden = editado;
}
$('intro-reset').addEventListener('click', () => {
  if (current && current.introducao.trim() && !confirm('Substituir a introdução atual pelo texto sugerido?')) return;
  refreshIntro(true);
  changed();
});

/** Atualiza textos automáticos quando cliente ou entregas mudam. */
function refreshAutos() {
  if (!current) return;
  for (const e of current.entregas) {
    const auto = textoAuto.get(e);
    if (e.produto && auto !== undefined && e.texto === auto) { e.texto = textoPadrao(e.produto, current); textoAuto.set(e, e.texto); }
  }
  refreshTitulo();
  refreshIntro();
}

/* ---------- IA (Claude, pela função /api/admin/ia) ---------- */
async function pedirIA(body: Record<string, unknown>, btn: HTMLButtonElement, msg: HTMLElement): Promise<string | null> {
  btn.disabled = true;
  msg.classList.remove('is-err');
  msg.textContent = 'Escrevendo…';
  try {
    const r = await fetch('/api/admin/ia', { method: 'POST', headers: { 'content-type': 'application/json' }, credentials: 'same-origin', body: JSON.stringify(body) });
    const d = await r.json().catch(() => ({}));
    if (r.ok && d.texto) { msg.textContent = '✓ Escrito pela IA. Revise antes de enviar.'; return d.texto as string; }
    msg.classList.add('is-err');
    msg.textContent =
      d.erro === 'nao_configurado' ? 'IA ainda não ligada: cadastre o segredo ANTHROPIC_API_KEY no Cloudflare.'
      : d.erro === 'chave_invalida' ? 'A chave da IA foi recusada. Confira o segredo ANTHROPIC_API_KEY no Cloudflare.'
      : r.status === 429 ? 'Muitos pedidos seguidos. Aguarde um minuto.'
      : r.status === 401 ? 'Sua sessão expirou. Entre de novo.'
      : d.erro === 'recusado' ? 'A IA não escreveu este texto. Ajuste as anotações e tente de novo.'
      : 'Não foi possível escrever agora. Tente de novo.';
    return null;
  } catch {
    msg.classList.add('is-err');
    msg.textContent = 'Sem conexão. Tente de novo.';
    return null;
  } finally {
    btn.disabled = false;
  }
}

$('intro-ia').addEventListener('click', async (ev) => {
  if (!current) return;
  const p = current;
  const texto = await pedirIA(
    { tipo: 'intro', cliente: { nome: p.cliente.nome, empresa: p.cliente.empresa }, produtos: p.entregas.map((e) => e.nome), rascunho: p.introducao },
    ev.currentTarget as HTMLButtonElement, $('intro-ia-msg'),
  );
  if (!texto || current !== p) return;
  p.introducao = texto;
  const el = $<HTMLTextAreaElement>('f-intro');
  el.value = texto;
  autoGrow(el);
  updateIntroHint();
  changed();
});

/* ---------- Produtos e entregas ---------- */
function renderProducts() {
  const p = current!;
  $('products').replaceChildren(
    ...PRODUTOS.map((prod) => {
      const on = p.entregas.some((e) => e.produto === prod.id);
      const b = h('button', { type: 'button', class: 'ad-chip', 'aria-pressed': String(on) }, prod.nome);
      b.addEventListener('click', () => {
        if (on) {
          const e = p.entregas.find((x) => x.produto === prod.id)!;
          const mexeu = e.texto !== textoAuto.get(e) || e.valor > 0;
          if (mexeu && !confirm(`Remover “${e.nome}” da proposta? O texto e o valor desta entrega serão apagados.`)) return;
          p.entregas = p.entregas.filter((x) => x.produto !== prod.id);
        } else {
          p.entregas.push(novaEntrega(prod));
        }
        p.produtos = p.entregas.map((x) => x.produto).filter(Boolean);
        renderProducts();
        renderEntregas(on ? undefined : p.entregas.length - 1);
        refreshAutos();
        changed();
      });
      return b;
    }),
  );
}

$('add-entrega').addEventListener('click', () => {
  if (!current) return;
  current.entregas.push(novaEntrega(null));
  renderEntregas(current.entregas.length - 1, true);
  refreshAutos();
  changed();
});

/** Uma caixa por entrega. `abrir` rola até a caixa nova; `focarNome` põe o cursor no nome. */
function renderEntregas(abrir?: number, focarNome = false) {
  const p = current!;
  const wrap = $('entregas');
  wrap.replaceChildren(
    ...p.entregas.map((e, i) => {
      const nome = h('input', { value: e.nome, 'aria-label': 'Nome da entrega', placeholder: 'Nome da entrega' }) as HTMLInputElement;
      nome.addEventListener('input', () => { e.nome = nome.value; refreshAutos(); changed(); });
      const remover = h('button', { type: 'button', class: 'ad-x', title: 'Remover esta entrega' }, 'Remover ✕');
      remover.addEventListener('click', () => {
        if ((e.texto.trim() && e.texto !== textoAuto.get(e)) || e.valor) { if (!confirm(`Remover “${e.nome || 'esta entrega'}” da proposta?`)) return; }
        p.entregas.splice(i, 1);
        p.produtos = p.entregas.map((x) => x.produto).filter(Boolean);
        renderProducts();
        renderEntregas();
        refreshAutos();
        changed();
      });

      const texto = h('textarea', { rows: '3', placeholder: 'Escreva aqui, ou clique em “Escrever com IA”. Dica: anote pontos soltos e peça para a IA transformar em texto.', 'aria-label': `Sobre ${e.nome}` }) as HTMLTextAreaElement;
      texto.value = e.texto;
      texto.addEventListener('input', () => { e.texto = texto.value; autoGrow(texto); changed(); });
      const msg = h('span', { class: 'ad-ia-msg', role: 'status' });
      const ia = h('button', { type: 'button', class: 'ad-ia' }, 'Escrever com IA') as HTMLButtonElement;
      ia.addEventListener('click', async () => {
        const auto = textoAuto.get(e);
        const r = await pedirIA(
          { tipo: 'produto', cliente: { nome: p.cliente.nome, empresa: p.cliente.empresa }, produto: { nome: e.nome, inclui: e.inclui }, rascunho: e.texto === auto ? '' : e.texto },
          ia, msg,
        );
        if (!r || current !== p) return;
        e.texto = r; textoAuto.delete(e);
        texto.value = r; autoGrow(texto);
        changed();
      });
      const padrao = e.produto && RESUMO[e.produto] ? h('button', { type: 'button', class: 'ad-ia-alt' }, 'Texto padrão') : null;
      padrao?.addEventListener('click', () => {
        if (e.texto.trim() && e.texto !== textoAuto.get(e) && !confirm('Trocar o texto atual pelo texto padrão?')) return;
        e.texto = textoPadrao(e.produto, p); textoAuto.set(e, e.texto);
        texto.value = e.texto; autoGrow(texto); msg.textContent = '';
        changed();
      });

      // Etiquetas do que está incluso
      const tags = h('div', { class: 'ad-tags' });
      const desenharTags = () => {
        const nova = h('input', { class: 'ad-tag-new', placeholder: '+ item (Enter)', 'aria-label': 'Adicionar item incluso', maxlength: '80' }) as HTMLInputElement;
        nova.addEventListener('keydown', (ev) => {
          if (ev.key !== 'Enter') return;
          ev.preventDefault();
          const t = nova.value.trim();
          if (!t || e.inclui.length >= 8) return;
          e.inclui.push(t);
          desenharTags();
          (tags.querySelector('.ad-tag-new') as HTMLInputElement)?.focus();
          changed();
        });
        tags.replaceChildren(
          ...e.inclui.map((t, j) => {
            const x = h('button', { type: 'button', 'aria-label': `Remover ${t}` }, '✕');
            x.addEventListener('click', () => { e.inclui.splice(j, 1); desenharTags(); changed(); });
            return h('span', { class: 'ad-tag' }, t, x);
          }),
          ...(e.inclui.length < 8 ? [nova] : []),
        );
      };
      desenharTags();

      const valor = h('input', { class: 'ad-money', inputmode: 'decimal', placeholder: 'R$ 0,00', 'aria-label': `Valor de ${e.nome}` }) as HTMLInputElement;
      valor.value = dinheiro(e.valor);
      valor.addEventListener('input', () => { e.valor = lerDinheiro(valor.value); changed(); });
      valor.addEventListener('blur', () => { valor.value = dinheiro(e.valor); });

      const box = h('div', { class: 'ad-entrega' },
        h('div', { class: 'ad-entrega__head' }, nome, remover),
        h('div', { class: 'ad-entrega__body' },
          h('div', { class: 'ad-mini-label' }, 'Sobre esta entrega ', h('span', { class: 'ad-opt' }, '2 a 3 linhas, é o que o cliente lê')),
          h('div', { class: 'ad-ia-row' }, ia, padrao, msg),
          texto,
          h('div', { class: 'ad-mini-label' }, 'O que está incluso ', h('span', { class: 'ad-opt' }, 'aparece como etiquetas, até 8')),
          tags,
          h('div', { class: 'ad-entrega__row' },
            h('div', { class: 'field' }, h('span', { class: 'ad-mini-label' }, 'Prazo'), daysStepper(() => e.dias, (n) => { e.dias = n; changed(); })),
            h('div', { class: 'field' }, h('span', { class: 'ad-mini-label' }, 'Valor'), valor),
          ),
        ),
      );
      requestAnimationFrame(() => autoGrow(texto));
      if (abrir === i) requestAnimationFrame(() => { box.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); if (focarNome) { nome.focus(); nome.select(); } });
      return box;
    }),
  );
}

/* ---------- Condições de pagamento: opções de um clique ---------- */
const PAGAMENTOS = [
  '50% na assinatura e 50% na entrega.',
  'À vista, com 5% de desconto.',
  'Em 3 parcelas mensais iguais.',
  '30% na assinatura, 40% na aprovação do layout e 30% na entrega.',
];
function renderPagamentos() {
  const atual = current?.pagamento.trim() ?? '';
  $('pag-chips').replaceChildren(
    ...PAGAMENTOS.map((t) => {
      const b = h('button', { type: 'button', 'aria-pressed': String(same(t, atual)) }, t.replace(/\.$/, ''));
      b.addEventListener('click', () => {
        if (!current) return;
        current.pagamento = t;
        const el = $<HTMLTextAreaElement>('f-pag');
        el.value = t; autoGrow(el);
        renderPagamentos();
        changed();
      });
      return b;
    }),
  );
}

/* ---------- Campos simples ---------- */
form.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('[data-path]').forEach((el) => {
  el.addEventListener('input', () => {
    const path = el.dataset.path!;
    let v: any = el instanceof HTMLInputElement && el.type === 'checkbox' ? el.checked : el.value;
    if (el instanceof HTMLInputElement && el.type === 'number') v = Number(v) || 0;
    if (el.dataset.mask === 'phone') v = waNumber(String(v));
    setPath(current, path, v);
    if (path === 'cliente.nome' || path === 'cliente.empresa') refreshAutos();
    if (path === 'introducao') updateIntroHint();
    if (path === 'pagamento') renderPagamentos();
    if (el instanceof HTMLTextAreaElement) autoGrow(el);
    changed();
  });
  if (el.dataset.mask === 'phone') el.addEventListener('blur', () => { el.value = fmtPhone(getPath(current, el.dataset.path!) ?? ''); });
});

$('f-status').addEventListener('change', (e) => {
  if (!current) return;
  current.status = (e.target as HTMLSelectElement).value as Proposta['status'];
  changed();
});

/* ---------- Confirmação da proposta (A4, depois do aceite) ---------- */
function conf(): Confirmacao {
  // Os padrões (pagamento da proposta, agradecimento) só viram dados quando você edita.
  if (!current!.confirmacao) current!.confirmacao = confirmacaoDe(current!);
  return current!.confirmacao;
}
function renderConfirmacaoForm() {
  if (!current) return;
  const box = $('conf');
  box.hidden = !current.aceite || current.versao !== 2;
  if (box.hidden) return;
  const c = confirmacaoDe(current);
  const entregas = current.entregas.filter((e) => e.nome.trim() || e.texto.trim());
  $('conf-itens').replaceChildren(...entregas.map((e, i) => {
    const cb = h('input', { type: 'checkbox' }) as HTMLInputElement;
    cb.checked = !c.itens.length || c.itens.includes(i);
    cb.addEventListener('change', () => {
      const marcados = [...$('conf-itens').querySelectorAll<HTMLInputElement>('input')].map((x, j) => (x.checked ? j : -1)).filter((j) => j >= 0);
      conf().itens = marcados.length === entregas.length ? [] : marcados;
      changed();
    });
    return h('label', {}, cb, h('b', {}, e.nome || 'Entrega'), h('span', {}, [e.dias ? diasTxt(e.dias) : '', e.valor ? brl(e.valor) : ''].filter(Boolean).join(' · ')));
  }));
  form.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('[data-conf]').forEach((el) => {
    el.value = (c as any)[el.dataset.conf!] ?? '';
    if (el instanceof HTMLTextAreaElement) requestAnimationFrame(() => autoGrow(el));
  });
}
form.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('[data-conf]').forEach((el) => {
  el.addEventListener('input', () => {
    if (!current) return;
    (conf() as any)[el.dataset.conf!] = el.value;
    if (el instanceof HTMLTextAreaElement) autoGrow(el);
    changed();
  });
});
$('conf-gerar').addEventListener('click', async () => {
  if (!current) return;
  const id = current.id;
  // Abre a janela já no clique (o navegador bloqueia pop-up aberto depois de esperar o salvamento).
  const win = window.open('about:blank', '_blank');
  if (dirty) await save(true);
  if (dirty) { win?.close(); showToast('Não foi possível salvar. Tente de novo.'); return; }
  const url = `/propostas/confirmacao/?id=${id}`;
  if (win) win.location.href = url; else location.href = url;
});

/* ---------- Propostas no formato antigo ---------- */
/** Converte: produtos viram entregas; valores do investimento são mantidos. */
function converterV2(p: Prop) {
  const prods = PRODUTOS.filter((x) => (p.produtos ?? []).includes(x.id));
  const entregas = prods.map((prod) => ({ ...novaEntrega(prod), valor: 0 }));
  const itens = p.investimento.itens.filter((i) => i.descricao.trim() || i.valor);
  if (itens.length && itens.length === entregas.length) itens.forEach((it, i) => { entregas[i].valor = it.valor; });
  else itens.forEach((it) => {
    const m = entregas.find((e) => same(e.nome, it.descricao));
    if (m) m.valor += it.valor;
    else entregas.push({ produto: '', nome: it.descricao.trim() || 'Item', texto: '', inclui: [], dias: 0, valor: it.valor });
  });
  p.versao = 2;
  p.entregas = entregas;
  p.produtos = entregas.map((e) => e.produto).filter(Boolean);
  // A introdução antiga citava objetivos, escopo e cronograma: recomeça com o texto novo.
  if (/escopo|cronograma|objetivos/i.test(p.introducao)) p.introducao = '';
  p.objetivos = []; p.escopo = []; p.cronograma = []; p.investimento.itens = [];
}
$('converter').addEventListener('click', () => {
  if (!current) return;
  if (!confirm('Converter esta proposta para o formato novo? Depois de salvar, o cliente passa a ver o formato novo.')) return;
  converterV2(current);
  introAuto = sugestaoIntro(current);
  tituloAuto = sugestaoTitulo(current);
  if (!current.introducao.trim()) refreshIntro(true);
  fillForm();
  changed();
  showToast('Convertida. Revise as entregas e salve.');
});

function fillForm() {
  if (!current) return;
  const legado = current.versao !== 2;
  $('legado').hidden = !legado;
  $('form-v2').hidden = legado;
  form.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('[data-path]').forEach((el) => {
    const v = getPath(current, el.dataset.path!);
    if (el instanceof HTMLInputElement && el.type === 'checkbox') el.checked = !!v;
    else el.value = el.dataset.mask === 'phone' ? fmtPhone(v ?? '') : v ?? '';
    if (el instanceof HTMLTextAreaElement) requestAnimationFrame(() => autoGrow(el));
  });
  const status = $<HTMLSelectElement>('f-status');
  status.value = current.status;
  status.disabled = !!current.aceite;
  if (!legado) { renderProducts(); renderEntregas(); renderPagamentos(); }
  renderConfirmacaoForm();
  const v = current.visualizacoes;
  $('ask-review').hidden = !current.aceite;
  $('views-info').textContent = current.aceite
    ? `✓ Aceita por ${current.aceite.nome} em ${fmtDate(current.aceite.em)}.`
    : v?.total ? `O cliente abriu esta proposta ${v.total}× (última em ${fmtDate(v.ultima!)}).` : current.status === 'rascunho' ? 'Rascunho: salvo automaticamente. Ao enviar, a proposta passa para “Enviada” e o link abre para o cliente.' : 'Enviada. O cliente ainda não abriu o link. Alterações só chegam ao cliente quando você clica em Salvar.';
  ($('open-client') as HTMLAnchorElement).href = `/p/${current.id}`;
}

/* Ao editar uma parte, a prévia vai até ela e a destaca. */
let secAtual = '';
function marcarSecao(key: string, rolar: boolean) {
  secAtual = key;
  form.querySelectorAll('.ad-step').forEach((el) => el.classList.toggle('is-current', (el as HTMLElement).dataset.sec === key && key !== 'capa'));
  preview.querySelectorAll('.pp-section').forEach((el) => el.classList.toggle('is-current', (el as HTMLElement).dataset.sec === key));
  if (!rolar) return;
  const alvo = key === 'capa' ? preview.querySelector<HTMLElement>('.pp-cover') : preview.querySelector<HTMLElement>(`.pp-section[data-sec="${key}"]`);
  if (!alvo) return;
  const top = alvo.getBoundingClientRect().top - preview.getBoundingClientRect().top + preview.scrollTop - 12;
  preview.scrollTo({ top, behavior: 'smooth' });
}
form.addEventListener('focusin', (e) => {
  const sec = (e.target as HTMLElement).closest<HTMLElement>('[data-sec]')?.dataset.sec;
  if (sec && sec !== secAtual) marcarSecao(sec, true);
});

function drawPreview() {
  if (!current) return;
  const scroll = preview.scrollTop;
  preview.replaceChildren(renderProposta(current, { interativo: false }));
  preview.scrollTop = scroll;
  if (secAtual) marcarSecao(secAtual, false);
  const total = totalValor(current), prazo = totalPrazo(current);
  $('total').textContent = `${brl(total)}${prazo ? ` · ${diasTxt(prazo)}` : ''}`;
}

function setSaveState() {
  saveBtn.classList.toggle('is-dirty', dirty);
  saveBtn.classList.toggle('is-saved', !dirty);
  saveBtn.textContent = dirty ? 'Salvar' : 'Salvo ✓';
  if (dirty) { saveState.classList.remove('is-err'); saveState.textContent = current?.status === 'rascunho' ? 'Salvando em instantes…' : 'Alterações não salvas'; }
}

function changed() {
  dirty = true;
  drawPreview();
  setSaveState();
  // Cópia de segurança local (não vai para o cliente até salvar).
  try { localStorage.setItem(backupKey(current!.id), JSON.stringify({ at: Date.now(), data: current })); } catch {}
  // Rascunho salva sozinho; proposta já enviada só muda para o cliente quando você clica em Salvar.
  window.clearTimeout(autoSaveTimer);
  if (current?.status === 'rascunho') autoSaveTimer = window.setTimeout(() => { if (dirty) save(true); }, 1500);
}

async function save(silencioso = false) {
  if (!current) return;
  if (saving) return saving;
  const id = current.id;
  const snapshot = JSON.stringify(current);
  saveBtn.disabled = true;
  saveState.textContent = 'Salvando…';
  saving = (async () => {
    try {
      const saved = await api<Prop>(`/api/admin/propostas/${id}`, { method: 'PUT', body: snapshot });
      if (current?.id !== id) return;
      if (JSON.stringify(current) === snapshot) { dirty = false; try { localStorage.removeItem(backupKey(id)); } catch {} }
      if (saved.aceite && !current.aceite) { current.aceite = saved.aceite; current.status = 'aceita'; fillForm(); drawPreview(); }
      current.atualizadaEm = saved.atualizadaEm;
      saveState.textContent = `Salvo às ${new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}${current.status === 'rascunho' ? '' : ' · o cliente já vê'}`;
      if (!silencioso) showToast(current.status === 'rascunho' ? 'Proposta salva' : 'Salvo: o cliente já vê a nova versão');
    } catch (e) {
      if ((e as Error).message !== 'unauthorized') { saveState.textContent = 'Erro ao salvar. Tente de novo.'; saveState.classList.add('is-err'); }
    } finally {
      saving = null;
      saveBtn.disabled = false;
      setSaveState();
      if (dirty && current?.status === 'rascunho') { window.clearTimeout(autoSaveTimer); autoSaveTimer = window.setTimeout(() => { if (dirty) save(true); }, 1500); }
    }
  })();
  return saving;
}

saveBtn.addEventListener('click', () => save());
document.addEventListener('keydown', (e) => {
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's' && !views.editor.hidden) { e.preventDefault(); save(); }
});

// Menu "Enviar ao cliente": fecha ao escolher uma opção ou clicar fora.
const sendMenu = $<HTMLDetailsElement>('send-menu');
sendMenu.querySelectorAll('button, a').forEach((el) => el.addEventListener('click', () => sendMenu.removeAttribute('open')));
document.addEventListener('click', (e) => { if (sendMenu.open && !sendMenu.contains(e.target as Node)) sendMenu.removeAttribute('open'); });

async function openEditor(id: string) {
  show('editor');
  saveState.textContent = '';
  dirty = false;
  window.clearTimeout(autoSaveTimer);
  preview.replaceChildren(h('p', { class: 'pp-empty' }, 'Carregando…'));
  try { current = await api(`/api/admin/propostas/${id}`); }
  catch (e) { if ((e as Error).message !== 'unauthorized') { showToast('Proposta não encontrada'); go(null, true); } return; }
  // Recupera alterações não salvas deste navegador, se houver.
  try {
    const raw = localStorage.getItem(backupKey(id));
    if (raw) {
      const b = JSON.parse(raw);
      if (b.at > Date.parse(current!.atualizadaEm) && confirm('Encontramos alterações desta proposta que não foram salvas. Recuperar?')) {
        current = { ...b.data, aceite: current!.aceite, visualizacoes: current!.visualizacoes };
        dirty = true;
      } else localStorage.removeItem(backupKey(id));
    }
  } catch {}
  const p = current!;
  p.entregas = p.entregas ?? [];
  // Textos que ainda são os padrões continuam automáticos.
  for (const e of p.entregas) if (e.produto && e.texto === textoPadrao(e.produto, p)) textoAuto.set(e, e.texto);
  introAuto = sugestaoIntro(p);
  tituloAuto = sugestaoTitulo(p);
  if (p.versao === 2 && !p.introducao.trim()) { refreshIntro(true); dirty = true; }
  fillForm();
  updateIntroHint();
  drawPreview();
  setSaveState();
}

$('duplicate').addEventListener('click', async () => {
  if (!current) return;
  if (dirty) await save();
  duplicate(current.id);
});
async function excluirAtual() {
  if (!current || !confirm(`Excluir a proposta "${current.titulo}"? O link do cliente deixará de funcionar. Isso não pode ser desfeito.`)) return;
  window.clearTimeout(autoSaveTimer);
  await api(`/api/admin/propostas/${current.id}`, { method: 'DELETE' });
  try { localStorage.removeItem(backupKey(current.id)); } catch {}
  dirty = false;
  showToast('Proposta excluída');
  go(null);
}
$('delete').addEventListener('click', excluirAtual);
$('delete-top').addEventListener('click', excluirAtual);

/* ---------- Visualizar (tela cheia, antes de salvar) ---------- */
const viewer = $('viewer');
let lastFocus: HTMLElement | null = null;
let viewerId = ''; // proposta aberta pela lista (fora do editor)
function showViewer(p: Prop) {
  lastFocus = document.activeElement as HTMLElement | null;
  $('viewer-page').replaceChildren(renderProposta(p, { interativo: false }));
  viewer.hidden = false;
  document.body.classList.add('has-viewer');
  $('viewer-page').scrollTop = 0;
  $('viewer-close').focus();
}
/** Do editor: mostra o que está na tela, mesmo antes de salvar. */
function openViewer() {
  if (!current) return;
  viewerId = '';
  $('viewer-edit').hidden = true;
  $('viewer-open').hidden = true;
  updateViewerState();
  showViewer(current);
}

/** Da lista: abre a versão salva, como o cliente vê. */
async function openViewerFor(id: string) {
  const p = await api<Prop>(`/api/admin/propostas/${id}`);
  viewerId = id;
  const st = $('viewer-state');
  st.classList.remove('is-dirty');
  st.textContent = p.aceite
    ? `✓ Aceita por ${p.aceite.nome} em ${fmtDate(p.aceite.em)}`
    : p.status === 'rascunho' ? '● Rascunho: o cliente ainda não consegue abrir o link' : '✓ É isso que o cliente vê';
  ($('viewer-save') as HTMLButtonElement).hidden = true;
  $('viewer-edit').hidden = false;
  const open = $<HTMLAnchorElement>('viewer-open');
  open.href = `/p/${id}`;
  open.hidden = false;
  showViewer(p);
}
$('viewer-edit').addEventListener('click', () => { const id = viewerId; closeViewer(); if (id) go(id); });

function closeViewer() {
  viewer.hidden = true;
  document.body.classList.remove('has-viewer');
  lastFocus?.focus();
}
function updateViewerState() {
  const st = $('viewer-state');
  st.textContent = dirty ? '● Alterações ainda não salvas: o cliente ainda vê a versão anterior' : '✓ Salvo: é isso que o cliente vê';
  st.classList.toggle('is-dirty', dirty);
  ($('viewer-save') as HTMLButtonElement).hidden = !dirty;
}
$('view').addEventListener('click', openViewer);
document.querySelectorAll('[data-open-viewer]').forEach((b) => b.addEventListener('click', openViewer));
$('viewer-close').addEventListener('click', closeViewer);
$('viewer-save').addEventListener('click', async () => { await save(); updateViewerState(); });
viewer.addEventListener('click', (e) => { if (e.target === viewer) closeViewer(); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !viewer.hidden) closeViewer(); });

/* ---------- Ocultar / mostrar a prévia lateral ---------- */
const PREVIEW_KEY = 'ax-editor-preview';
function setPreview(on: boolean) {
  views.editor.dataset.preview = on ? 'on' : 'off';
  $('show-preview').hidden = on;
  try { localStorage.setItem(PREVIEW_KEY, on ? 'on' : 'off'); } catch {}
}
$('toggle-preview').addEventListener('click', () => setPreview(false));
$('show-preview').addEventListener('click', () => setPreview(true));
setPreview((() => { try { return localStorage.getItem(PREVIEW_KEY) !== 'off'; } catch { return true; } })());

// Abas Editar/Prévia no celular
const editorEl = views.editor;
editorEl.dataset.tab = 'form';
editorEl.querySelectorAll<HTMLButtonElement>('[data-tab]').forEach((b) =>
  b.addEventListener('click', () => {
    editorEl.dataset.tab = b.dataset.tab!;
    editorEl.querySelectorAll('[data-tab]').forEach((x) => x.setAttribute('aria-selected', String(x === b)));
  }),
);

window.addEventListener('beforeunload', (e) => { if (dirty) e.preventDefault(); });

/* ================= ROTAS ================= */
async function go(id: string | null, force = false) {
  if (current && dirty && !force) {
    if (!confirm('Há alterações não salvas. OK para salvar e sair, ou Cancelar para continuar editando.')) return;
    await save();
    if (dirty) return;
  }
  history.pushState(null, '', id ? `/propostas/?id=${id}` : '/propostas/');
  route();
}
document.querySelectorAll<HTMLElement>('[data-nav="list"]').forEach((el) => el.addEventListener('click', (e) => { e.preventDefault(); go(null); }));
window.addEventListener('popstate', route);

async function route() {
  const me = await fetch('/api/auth/me', { cache: 'no-store' }).then((r) => r.json()).catch(() => ({ authenticated: false, configured: true }));
  if (!me.authenticated) {
    show('login');
    if (!me.configured) $('login-msg').textContent = 'Login ainda não configurado: cadastre PROPOSTAS_USUARIO e PROPOSTAS_SENHA nas variáveis do Netlify.';
    return;
  }
  const id = new URLSearchParams(location.search).get('id');
  if (id) openEditor(id);
  else { current = null; dirty = false; loadList().catch(() => {}); }
}
route();
