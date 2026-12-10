// Modelo de dados das propostas: tipos, validação e formato público.
// Usado pelas funções do Netlify e pelo Worker do Cloudflare (sem dependências de plataforma).

export type Item = { titulo: string; descricao: string };
export type Etapa = { titulo: string; dias: number };
export type Valor = { descricao: string; valor: number };
/** Formato novo (versão 2): uma entrega por produto. */
export type Entrega = { produto: string; nome: string; texto: string; inclui: string[]; dias: number; valor: number };
/** Confirmação de proposta (documento A4 depois do aceite). Só vai ao cliente depois de emitida. */
export type Confirmacao = {
  /** Índices das entregas que o cliente escolheu (todas, se a lista estiver vazia). */
  itens: number[];
  /** Meios de pagamento combinados: pix, ted, boleto, cartao, dinheiro. */
  meios: string[];
  /** Número de parcelas (1 = à vista), depois da entrada, se houver. */
  parcelas: number;
  /** Entrada em % do total (0 = sem entrada). */
  entrada: number;
  /** Entrada em R$, digitada à mão (0 = usa a porcentagem). */
  entradaValor: number;
  /** Desconto em % sobre o total (0 = sem desconto). */
  desconto: number;
  /** Detalhe livre do pagamento (ex.: "restante na entrega"). */
  detalhe: string;
  /** Início previsto (AAAA-MM-DD) ou vazio. */
  inicio: string;
  mensagem: string;
  observacoes: string;
  /** Quando foi salva pela primeira vez (a partir daí o link do cliente abre). */
  emitidaEm: string;
};
export const MEIOS = ['pix', 'ted', 'boleto', 'cartao', 'dinheiro'] as const;

export function sanitizeConfirmacao(c: any, antes?: Confirmacao | null): Confirmacao {
  const n = (v: unknown, min: number, max: number) => Math.max(min, Math.min(max, num(v)));
  return {
    itens: [...new Set(list(c?.itens, (x) => Math.round(num(x)), 12))].filter((i) => i >= 0 && i < 12),
    meios: list(c?.meios, (x) => str(x, 20), 5).filter((m) => (MEIOS as readonly string[]).includes(m)),
    parcelas: Math.round(n(c?.parcelas ?? 1, 1, 24)),
    entrada: n(c?.entrada, 0, 100),
    entradaValor: n(c?.entradaValor, 0, 100_000_000),
    desconto: n(c?.desconto, 0, 100),
    detalhe: str(c?.detalhe ?? c?.pagamento, 600),
    inicio: /^\d{4}-\d{2}-\d{2}$/.test(c?.inicio) ? c.inicio : '',
    mensagem: str(c?.mensagem, 2000),
    observacoes: str(c?.observacoes, 2000),
    emitidaEm: antes?.emitidaEm || '',
  };
}

export type Proposta = {
  id: string;
  /** 2 = formato novo (entregas por produto). Sem versão = formato antigo (objetivos, escopo, cronograma). */
  versao?: number;
  status: 'rascunho' | 'enviada' | 'aceita' | 'recusada';
  cliente: { nome: string; empresa: string; whatsapp: string; email: string };
  produtos: string[]; // ids do catálogo (src/data/produtos.ts)
  titulo: string;
  subtitulo: string;
  data: string; // AAAA-MM-DD
  validadeDias: number;
  introducao: string;
  entregas: Entrega[];
  objetivos: string[];
  escopo: Item[];
  cronograma: Etapa[];
  investimento: { itens: Valor[]; observacao: string; mostrarTotal: boolean };
  pagamento: string;
  proximosPassos: string;
  responsavel: { nome: string; whatsapp: string };
  notasInternas: string; // nunca vai para o cliente
  aceite?: { nome: string; em: string } | null;
  confirmacao?: Confirmacao | null;
  criadaEm: string;
  atualizadaEm: string;
};

/** 16 caracteres base64url (~96 bits), com o gerador seguro do runtime (Node 22 e Workers). */
export const newId = () => {
  const b = crypto.getRandomValues(new Uint8Array(12));
  return btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
export const validId = (id: unknown): id is string => typeof id === 'string' && /^[A-Za-z0-9_-]{16}$/.test(id);

const str = (v: unknown, max = 5000) => (typeof v === 'string' ? v.slice(0, max) : '');
const num = (v: unknown) => {
  const n = typeof v === 'number' ? v : parseFloat(String(v ?? '').replace(/\./g, '').replace(',', '.'));
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : 0;
};
/**
 * Prazo da etapa em dias (inteiro, 0–365). Aceita o formato antigo em texto:
 * "2 dias" → 2, "1–2 semanas" → 10 (usa o maior valor; semana = 5 dias úteis), "1 mês" → 20.
 */
export function diasDe(x: any): number {
  const d = typeof x?.dias === 'string' && x.dias.trim() !== '' ? Number(x.dias) : x?.dias;
  if (typeof d === 'number' && Number.isFinite(d)) return Math.max(0, Math.min(365, Math.round(d)));
  const t = String(x?.prazo ?? '').toLowerCase();
  const nums = (t.match(/\d+/g) ?? []).map(Number);
  if (!nums.length) return 0;
  const n = Math.max(...nums);
  const mult = /semana/.test(t) ? 5 : /m[eê]s/.test(t) ? 20 : 1;
  return Math.max(0, Math.min(365, n * mult));
}

const list = <T,>(v: unknown, fn: (x: any) => T, max = 40): T[] => (Array.isArray(v) ? v.slice(0, max).map(fn) : []);

/** Aceita só os campos conhecidos, com tipos e tamanhos limitados. */
export function sanitize(input: any, base: Proposta): Proposta {
  const status = ['rascunho', 'enviada', 'aceita', 'recusada'].includes(input?.status) ? input.status : base.status;
  return {
    ...base,
    status,
    cliente: {
      nome: str(input?.cliente?.nome, 120),
      empresa: str(input?.cliente?.empresa, 120),
      whatsapp: str(input?.cliente?.whatsapp, 20).replace(/\D/g, ''),
      email: str(input?.cliente?.email, 160).trim(),
    },
    produtos: list(input?.produtos, (x) => str(x, 40).replace(/[^a-z0-9-]/g, ''), 12).filter(Boolean),
    titulo: str(input?.titulo, 160),
    subtitulo: str(input?.subtitulo, 300),
    data: /^\d{4}-\d{2}-\d{2}$/.test(input?.data) ? input.data : base.data,
    validadeDias: Math.max(0, Math.min(365, Math.round(num(input?.validadeDias)))),
    introducao: str(input?.introducao),
    versao: input?.versao === 2 ? 2 : base.versao,
    entregas: list(input?.entregas, (x) => ({
      produto: str(x?.produto, 40).toLowerCase().replace(/[^a-z0-9-]/g, ''),
      nome: str(x?.nome, 120),
      texto: str(x?.texto, 1200),
      inclui: list(x?.inclui, (i) => str(i, 80), 8),
      dias: diasDe(x),
      valor: num(x?.valor),
    }), 12),
    objetivos: list(input?.objetivos, (x) => str(x, 300)),
    escopo: list(input?.escopo, (x) => ({ titulo: str(x?.titulo, 160), descricao: str(x?.descricao, 2000) })),
    cronograma: list(input?.cronograma, (x) => ({ titulo: str(x?.titulo, 160), dias: diasDe(x) })),
    investimento: {
      itens: list(input?.investimento?.itens, (x) => ({ descricao: str(x?.descricao, 200), valor: num(x?.valor) })),
      observacao: str(input?.investimento?.observacao, 1000),
      mostrarTotal: input?.investimento?.mostrarTotal !== false,
    },
    pagamento: str(input?.pagamento, 2000),
    proximosPassos: str(input?.proximosPassos, 2000),
    responsavel: { nome: str(input?.responsavel?.nome, 120), whatsapp: str(input?.responsavel?.whatsapp, 20).replace(/\D/g, '') },
    notasInternas: str(input?.notasInternas, 5000),
    // A confirmação tem rota própria (PUT …/confirmacao); o editor da proposta nunca a altera.
    confirmacao: base.confirmacao ?? null,
    atualizadaEm: new Date().toISOString(),
  };
}

export function blank(): Proposta {
  const now = new Date();
  return {
    id: newId(),
    versao: 2,
    status: 'rascunho',
    cliente: { nome: '', empresa: '', whatsapp: '', email: '' },
    produtos: [],
    titulo: 'Proposta comercial',
    subtitulo: '',
    data: now.toISOString().slice(0, 10),
    validadeDias: 15,
    introducao: '',
    entregas: [],
    objetivos: [],
    escopo: [],
    cronograma: [],
    investimento: { itens: [], observacao: '', mostrarTotal: true },
    pagamento: '50% na assinatura e 50% na entrega.',
    proximosPassos: 'Aprovando, a Astravox entra em contato no mesmo dia para agendar o início do projeto.',
    responsavel: { nome: 'Astravox', whatsapp: '5565998113738' },
    notasInternas: '',
    aceite: null,
    criadaEm: now.toISOString(),
    atualizadaEm: now.toISOString(),
  };
}

/** Versão pública: sem notas internas e sem o contato do cliente (caso o link seja repassado). */
export function publicView(p: Proposta) {
  const { notasInternas, confirmacao, ...rest } = p;
  return { ...rest, cliente: { nome: p.cliente.nome, empresa: p.cliente.empresa }, confirmada: !!confirmacao?.emitidaEm };
}

/** Propostas antigas (antes dos campos novos) continuam abrindo. */
export function normalize(p: Proposta): Proposta {
  return {
    ...p,
    cliente: { ...p.cliente, whatsapp: p.cliente?.whatsapp ?? '', email: p.cliente?.email ?? '' },
    produtos: p.produtos ?? [],
    entregas: (p.entregas ?? []).map((e: any) => ({ ...e, inclui: e.inclui ?? [], dias: diasDe(e) })),
    objetivos: p.objetivos ?? [],
    escopo: p.escopo ?? [],
    cronograma: (p.cronograma ?? []).map((e: any) => ({ titulo: e.titulo ?? '', dias: diasDe(e) })),
  };
}
