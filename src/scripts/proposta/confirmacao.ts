// Confirmação de proposta: documento de uma página A4, gerado depois do aceite.
// Todo texto entra via textContent (função h), nunca innerHTML.
import { SYMBOL_PATH, WORD_PATH, LIME } from '../../data/logo';
import { brl, dataBR, diasTxt, entregasValidas, h, primeirosNomes, type Entrega, type Proposta } from './render';

export type Confirmacao = { itens: number[]; pagamento: string; inicio: string; mensagem: string; observacoes: string };
export type PropostaConf = Proposta & { confirmacao?: Confirmacao | null };

/** Código curto e legível da proposta, para citar no documento e no WhatsApp. */
export const codigo = (id: string) => `AX-${id.replace(/[^A-Za-z0-9]/g, '').slice(0, 6).toUpperCase()}`;

export function mensagemPadrao(p: Proposta) {
  const empresa = p.cliente.empresa.trim();
  return `Obrigado por aceitar a proposta da Astravox${empresa ? ` para a ${empresa}` : ''}. `
    + 'Este documento confirma o que combinamos: o que vamos entregar, os valores e a forma de pagamento. '
    + 'A partir de agora, seguimos juntos e você acompanha cada etapa com a gente.';
}

/** Confirmação com os padrões preenchidos (nada é salvo até você editar e salvar). */
export function confirmacaoDe(p: PropostaConf): Confirmacao {
  const c = p.confirmacao;
  return {
    itens: c?.itens ?? [],
    pagamento: c?.pagamento?.trim() ? c.pagamento : p.pagamento,
    inicio: c?.inicio ?? '',
    mensagem: c?.mensagem?.trim() ? c.mensagem : mensagemPadrao(p),
    observacoes: c?.observacoes ?? '',
  };
}

/** Entregas escolhidas pelo cliente (lista vazia = todas). */
export function entregasEscolhidas(p: PropostaConf): Entrega[] {
  const todas = entregasValidas(p);
  const sel = confirmacaoDe(p).itens;
  const escolhidas = sel.length ? todas.filter((_, i) => sel.includes(i)) : todas;
  return escolhidas.length ? escolhidas : todas;
}

function logo(full: boolean, cor: string) {
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', full ? '0 0 900 200' : '0 0 166 200');
  svg.setAttribute('aria-hidden', 'true');
  const sym = document.createElementNS(NS, 'path');
  sym.setAttribute('fill', LIME);
  sym.setAttribute('fill-rule', 'evenodd');
  sym.setAttribute('d', SYMBOL_PATH);
  svg.append(sym);
  if (full) {
    const word = document.createElementNS(NS, 'path');
    word.setAttribute('fill', cor);
    word.setAttribute('fill-rule', 'evenodd');
    word.setAttribute('d', WORD_PATH);
    svg.append(word);
  }
  return svg;
}

const fone = (d: string) => {
  const n = d.replace(/\D/g, '').replace(/^55(?=\d{10,11}$)/, '');
  return n.length === 11 ? `(${n.slice(0, 2)}) ${n.slice(2, 7)}-${n.slice(7)}` : n.length === 10 ? `(${n.slice(0, 2)}) ${n.slice(2, 6)}-${n.slice(6)}` : d;
};

function texto(t: string) {
  return t.split(/\n\s*\n/).map((b) => b.trim()).filter(Boolean).map((b) => {
    const p = h('p');
    b.split('\n').forEach((l, i) => { if (i) p.append(h('br')); p.append(l); });
    return p;
  });
}

/** Folha A4 da confirmação. `hoje` = data de emissão (padrão: agora). */
export function renderConfirmacao(p: PropostaConf, hoje = new Date()) {
  const c = confirmacaoDe(p);
  const itens = entregasEscolhidas(p);
  const total = itens.reduce((s, e) => s + (e.valor || 0), 0);
  const prazo = itens.reduce((s, e) => s + (e.dias || 0), 0);
  const aceiteEm = p.aceite ? new Date(p.aceite.em) : null;
  const nomes = primeirosNomes(p.aceite?.nome || p.cliente.nome);

  const lado = h('aside', { class: 'cf-side', 'aria-hidden': 'true' }, logo(false, '#fff'), h('span', { class: 'cf-side__url' }, 'astravox.com.br'));

  const topo = h('header', { class: 'cf-head' },
    h('div', { class: 'cf-brand' }, logo(true, '#0b0b10')),
    h('dl', { class: 'cf-meta' },
      h('div', {}, h('dt', {}, 'Documento'), h('dd', {}, codigo(p.id))),
      h('div', {}, h('dt', {}, 'Emitido em'), h('dd', {}, hoje.toLocaleDateString('pt-BR'))),
    ),
  );

  const titulo = h('div', { class: 'cf-title' },
    h('span', { class: 'cf-kicker' }, 'Confirmação de proposta'),
    h('h1', {}, p.titulo || 'Proposta comercial'),
  );

  const ola = h('section', { class: 'cf-ola' }, h('h2', {}, nomes ? `Olá, ${nomes}!` : 'Olá!'), ...texto(c.mensagem));

  const partes = h('div', { class: 'cf-grid' },
    h('div', { class: 'cf-box' }, h('span', { class: 'cf-label' }, 'Cliente'),
      h('strong', {}, p.cliente.nome || '—'),
      p.cliente.empresa ? h('span', {}, p.cliente.empresa) : null),
    h('div', { class: 'cf-box' }, h('span', { class: 'cf-label' }, 'Aceite'),
      p.aceite ? h('strong', {}, p.aceite.nome) : h('strong', {}, 'Aguardando aceite'),
      aceiteEm ? h('span', {}, `${aceiteEm.toLocaleDateString('pt-BR')} às ${aceiteEm.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}, pelo link da proposta`) : null),
  );

  const tabela = h('table', { class: 'cf-table' },
    h('thead', {}, h('tr', {}, h('th', {}, 'O que vamos entregar'), h('th', {}, 'Prazo'), h('th', {}, 'Valor'))),
    h('tbody', {}, itens.map((e) => {
      const tags = e.inclui.filter((t) => t.trim());
      return h('tr', {},
        h('td', {}, h('strong', {}, e.nome || 'Entrega'), tags.length ? h('span', { class: 'cf-inclui' }, tags.join(' · ')) : null),
        h('td', {}, e.dias ? `${diasTxt(e.dias)} úteis` : '—'),
        h('td', {}, e.valor ? brl(e.valor) : '—'),
      );
    })),
    total ? h('tfoot', {}, h('tr', {}, h('td', {}, 'Total'), h('td', {}, prazo ? `${diasTxt(prazo)} úteis` : ''), h('td', {}, h('span', { class: 'cf-total' }, brl(total))))) : null,
  );

  const condicoes = h('div', { class: 'cf-grid' },
    h('div', { class: 'cf-box' }, h('span', { class: 'cf-label' }, 'Forma de pagamento'), h('div', { class: 'cf-txt' }, ...texto(c.pagamento.trim() || 'A combinar.'))),
    h('div', { class: 'cf-box' }, h('span', { class: 'cf-label' }, 'Início previsto'),
      h('strong', {}, c.inicio ? dataBR(c.inicio) : 'A combinar'),
      prazo ? h('span', {}, `Prazo estimado: ${diasTxt(prazo)} úteis a partir do início.`) : null),
  );

  const obs = c.observacoes.trim() ? h('section', { class: 'cf-obs' }, h('span', { class: 'cf-label' }, 'Observações'), h('div', { class: 'cf-txt' }, ...texto(c.observacoes))) : null;

  const wa = p.responsavel.whatsapp.replace(/\D/g, '');
  const rodape = h('footer', { class: 'cf-foot' },
    h('div', { class: 'cf-sign' },
      h('strong', {}, p.responsavel.nome || 'Astravox'),
      h('span', {}, ['Astravox', wa ? `WhatsApp ${fone(wa)}` : '', 'astravox.com.br'].filter(Boolean).join(' · ')),
    ),
    h('p', { class: 'cf-legal' }, `Este documento confirma o aceite da proposta ${codigo(p.id)}${aceiteEm ? `, registrado eletronicamente em ${aceiteEm.toLocaleDateString('pt-BR')}` : ''}, e resume o que foi combinado entre as partes.`),
  );

  return h('article', { class: 'cf-page' }, lado, h('div', { class: 'cf-main' }, topo, titulo, ola, partes, tabela, condicoes, obs, rodape));
}
