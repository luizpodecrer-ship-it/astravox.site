// Confirmação de proposta: documento de uma página A4, gerado depois do aceite.
// Usado pelo editor da confirmação (/propostas/confirmacao/) e pela página do cliente (/p/<código>/confirmacao).
// Todo texto entra via textContent (função h), nunca innerHTML.
import { SYMBOL_PATH, WORD_PATH, LIME } from '../../data/logo';
import { brl, dataBR, diasTxt, entregasValidas, h, juntar, primeirosNomes, type Entrega, type Proposta } from './render';

export type Confirmacao = {
  itens: number[];
  meios: string[];
  parcelas: number;
  entrada: number;
  desconto: number;
  detalhe: string;
  inicio: string;
  mensagem: string;
  observacoes: string;
  emitidaEm: string;
};
export type PropostaConf = Proposta & { cliente: Proposta['cliente'] & { whatsapp?: string }; confirmacao?: (Partial<Confirmacao> & { pagamento?: string }) | null };

export const MEIOS: { id: string; nome: string }[] = [
  { id: 'pix', nome: 'Pix' },
  { id: 'ted', nome: 'TED / transferência' },
  { id: 'boleto', nome: 'Boleto' },
  { id: 'cartao', nome: 'Cartão de crédito' },
  { id: 'dinheiro', nome: 'Dinheiro' },
];

/** Código curto e legível da proposta, para citar no documento e no WhatsApp. */
export const codigo = (id: string) => `AX-${id.replace(/[^A-Za-z0-9]/g, '').slice(0, 6).toUpperCase()}`;

export function mensagemPadrao(p: Proposta) {
  const empresa = p.cliente.empresa.trim();
  return `Obrigado por aceitar a proposta da Astravox${empresa ? ` para a ${empresa}` : ''}. `
    + 'Este documento confirma o que combinamos: o que vamos entregar, o valor e a forma de pagamento. '
    + 'A partir de agora, seguimos juntos e você acompanha cada etapa com a gente.';
}

/** Confirmação com os padrões preenchidos (nada é salvo até você clicar em Salvar). */
export function confirmacaoDe(p: PropostaConf): Confirmacao {
  const c = p.confirmacao ?? {};
  return {
    itens: c.itens ?? [],
    meios: c.meios ?? ['pix'],
    parcelas: c.parcelas || 1,
    entrada: c.entrada ?? 0,
    desconto: c.desconto ?? 0,
    // Sem confirmação salva, começa com a condição escrita na proposta.
    detalhe: c.detalhe ?? c.pagamento ?? (p.confirmacao ? '' : p.pagamento),
    inicio: c.inicio ?? '',
    mensagem: c.mensagem?.trim() ? c.mensagem : mensagemPadrao(p),
    observacoes: c.observacoes ?? '',
    emitidaEm: c.emitidaEm ?? '',
  };
}

/** Entregas escolhidas pelo cliente (lista vazia = todas). */
export function entregasEscolhidas(p: PropostaConf, c = confirmacaoDe(p)): Entrega[] {
  const todas = entregasValidas(p);
  const escolhidas = c.itens.length ? todas.filter((_, i) => c.itens.includes(i)) : todas;
  return escolhidas.length ? escolhidas : todas;
}

const cent = (n: number) => Math.round(n * 100) / 100;

/** Valores e a frase do pagamento ("3x de R$ 2.766,67", "Entrada de … + 2x de …"). */
export function calculo(p: PropostaConf, c = confirmacaoDe(p)) {
  const itens = entregasEscolhidas(p, c);
  const bruto = cent(itens.reduce((s, e) => s + (e.valor || 0), 0));
  const desconto = cent(bruto * (c.desconto || 0) / 100);
  const total = cent(bruto - desconto);
  const prazo = itens.reduce((s, e) => s + (e.dias || 0), 0);
  const entrada = cent(total * (c.entrada || 0) / 100);
  const resto = cent(total - entrada);
  const n = Math.max(1, c.parcelas || 1);
  const parcela = (v: number) => (n === 1 ? brl(v) : `${n}x de ${brl(cent(v / n))}`);
  let principal: string;
  if (!total) principal = 'Valor a combinar';
  else if (entrada && resto > 0) principal = `Entrada de ${brl(entrada)} + ${parcela(resto)}`;
  else principal = n === 1 ? `À vista: ${brl(total)}` : `${n}x de ${brl(cent(total / n))}`;
  const meios = juntar(c.meios.map((m) => MEIOS.find((x) => x.id === m)?.nome ?? m)).replace(/ e ([^,]+)$/, ' ou $1');
  return { itens, bruto, desconto, total, prazo, entrada, resto, principal, meios };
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

export const fone = (d: string) => {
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

/** Folha A4 da confirmação. */
export function renderConfirmacao(p: PropostaConf, c = confirmacaoDe(p)) {
  const k = calculo(p, c);
  const emitida = c.emitidaEm ? new Date(c.emitidaEm) : new Date();
  const aceiteEm = p.aceite ? new Date(p.aceite.em) : null;
  const nomes = primeirosNomes(p.aceite?.nome || p.cliente.nome);

  const lado = h('aside', { class: 'cf-side', 'aria-hidden': 'true' }, logo(false, '#fff'), h('span', { class: 'cf-side__url' }, 'astravox.com.br'));

  const topo = h('header', { class: 'cf-head' },
    h('div', { class: 'cf-brand' }, logo(true, '#0b0b10')),
    h('dl', { class: 'cf-meta' },
      h('div', {}, h('dt', {}, 'Documento'), h('dd', {}, codigo(p.id))),
      h('div', {}, h('dt', {}, 'Emitido em'), h('dd', {}, emitida.toLocaleDateString('pt-BR'))),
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
      h('strong', {}, p.aceite ? p.aceite.nome : 'Aguardando aceite'),
      aceiteEm ? h('span', {}, `${aceiteEm.toLocaleDateString('pt-BR')} às ${aceiteEm.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}, pelo link da proposta`) : null),
  );

  const tfoot: Node[] = [];
  if (k.desconto) {
    tfoot.push(h('tr', { class: 'cf-sub' }, h('td', {}, 'Subtotal'), h('td', {}), h('td', {}, brl(k.bruto))));
    tfoot.push(h('tr', { class: 'cf-sub' }, h('td', {}, `Desconto (${String(c.desconto).replace('.', ',')}%)`), h('td', {}), h('td', {}, `− ${brl(k.desconto)}`)));
  }
  if (k.total) tfoot.push(h('tr', {}, h('td', {}, 'Total'), h('td', {}, k.prazo ? `${diasTxt(k.prazo)} úteis` : ''), h('td', {}, h('span', { class: 'cf-total' }, brl(k.total)))));

  const tabela = h('table', { class: 'cf-table' },
    h('thead', {}, h('tr', {}, h('th', {}, 'O que vamos entregar'), h('th', {}, 'Prazo'), h('th', {}, 'Valor'))),
    h('tbody', {}, k.itens.map((e) => {
      const tags = e.inclui.filter((t) => t.trim()).slice(0, 5);
      return h('tr', {},
        h('td', {}, h('strong', {}, e.nome || 'Entrega'), tags.length ? h('span', { class: 'cf-inclui' }, tags.join(' · ')) : null),
        h('td', {}, e.dias ? `${diasTxt(e.dias)} úteis` : '—'),
        h('td', {}, e.valor ? brl(e.valor) : '—'),
      );
    })),
    tfoot.length ? h('tfoot', {}, tfoot) : null,
  );

  const condicoes = h('div', { class: 'cf-grid' },
    h('div', { class: 'cf-box cf-box--pag' }, h('span', { class: 'cf-label' }, 'Forma de pagamento'),
      h('strong', {}, k.principal),
      k.meios ? h('span', {}, `Via ${k.meios}`) : null,
      c.detalhe.trim() ? h('div', { class: 'cf-txt' }, ...texto(c.detalhe)) : null),
    h('div', { class: 'cf-box' }, h('span', { class: 'cf-label' }, 'Início previsto'),
      h('strong', {}, c.inicio ? dataBR(c.inicio) : 'A combinar'),
      k.prazo ? h('span', {}, `Prazo estimado: ${diasTxt(k.prazo)} úteis a partir do início.`) : null),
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

/**
 * Garante uma folha só: se o conteúdo passar da altura do A4, reduz o miolo
 * proporcionalmente. Chame depois de a folha estar na página (e após carregar as fontes).
 */
export function caberNaFolha(folha: HTMLElement) {
  const main = folha.querySelector<HTMLElement>('.cf-main');
  if (!main) return;
  main.style.transform = ''; main.style.width = ''; main.style.height = '';
  main.style.height = 'auto';
  const natural = main.scrollHeight, disponivel = folha.clientHeight;
  main.style.height = '';
  if (!disponivel || natural <= disponivel) return;
  const k = Math.max(0.6, (disponivel * 0.985) / natural);
  main.style.width = `${100 / k}%`;
  main.style.height = `${100 / k}%`;
  main.style.transform = `scale(${k})`;
}
