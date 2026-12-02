// Topo de página com a constelação: usado em Serviços e nas páginas de cada serviço.
import { Constelacao } from './motor';
import { FORMAS } from './formas';

type Opcoes = {
  /** Formas exibidas; com mais de uma, elas se alternam sozinhas. */
  formas: string[];
  /** Elemento que mostra o nome da forma atual (opcional). */
  rotulo?: HTMLElement | null;
  nomes?: Record<string, string>;
  intervalo?: number;
};

export function montarHeroConstelacao(cv: HTMLCanvasElement, { formas, rotulo, nomes = {}, intervalo = 3600 }: Opcoes) {
  const movel = window.matchMedia('(max-width: 760px)').matches;
  const larga = (f: string) => f === 'sites' || f === 'sistemas';
  const c = new Constelacao(cv, {
    quantidade: movel ? 2800 : 7000,
    formas: FORMAS,
    inicial: formas[0],
    interativo: true,
    entrada: true,
    poeira: 0.16,
    layout: (w, h) => (w < 900
      ? { cx: w * 0.5, cy: h * 0.22, escala: Math.min(w * 0.3, h * 0.13) }
      : { cx: w * 0.74, cy: h * 0.52, escala: Math.min(h * (formas[0] === 'ia' ? 0.26 : 0.3), w * (larga(formas[0]) || formas.length > 1 ? 0.14 : formas[0] === 'ia' ? 0.125 : 0.18)) }),
  });
  let i = 0;
  const mostrar = () => { if (rotulo) rotulo.textContent = nomes[formas[i]] ?? ''; };
  mostrar();
  if (formas.length > 1 && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    window.setInterval(() => {
      if (document.hidden) return;
      const r = cv.getBoundingClientRect();
      if (r.bottom < 0 || r.top > innerHeight) return; // só troca quando está à vista
      i = (i + 1) % formas.length;
      c.morph(formas[i], { explosao: 0.02 });
      mostrar();
    }, intervalo);
  }
  cv.parentElement?.addEventListener('click', (e) => {
    if ((e.target as HTMLElement).closest('a,button')) return;
    c.explodir();
  });
  return c;
}
