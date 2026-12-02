// Formas da constelação. Coordenadas: y para baixo, altura útil de -1 a 1.
import type { Forma } from './motor';
import { SYMBOL_PATH } from '../../data/logo';

type P = number[];
const r = (i: number) => { const x = Math.sin(i * 91.345 + 17.17) * 43758.5453; return x - Math.floor(x); };
let ri = 1;
const rnd = () => r(ri++);

function ponto(o: P, x: number, y: number, z = 0, a = 1, c = 0) { o.push(x, y, z, a, c); }

/** Retângulo preenchido em grade regular. */
function cheio(o: P, x: number, y: number, w: number, h: number, s: number, a = 1, c = 0, z = 0) {
  for (let yy = y; yy <= y + h + 1e-6; yy += s) for (let xx = x; xx <= x + w + 1e-6; xx += s) ponto(o, xx, yy, z, a, c);
}
/** Contorno de retângulo (cantos arredondados opcionais). */
function contorno(o: P, x: number, y: number, w: number, h: number, s: number, a = 1, c = 0, z = 0, raio = 0) {
  const rr = Math.min(raio, w / 2, h / 2);
  const reta = (x0: number, y0: number, x1: number, y1: number) => {
    const len = Math.hypot(x1 - x0, y1 - y0), k = Math.max(1, Math.round(len / s));
    for (let i = 0; i < k; i++) ponto(o, x0 + ((x1 - x0) * i) / k, y0 + ((y1 - y0) * i) / k, z, a, c);
  };
  reta(x + rr, y, x + w - rr, y); reta(x + w, y + rr, x + w, y + h - rr);
  reta(x + w - rr, y + h, x + rr, y + h); reta(x, y + h - rr, x, y + rr);
  if (rr > 0) {
    const k = Math.max(2, Math.round((Math.PI * rr) / 2 / s));
    ([[x + w - rr, y + rr, -Math.PI / 2], [x + w - rr, y + h - rr, 0], [x + rr, y + h - rr, Math.PI / 2], [x + rr, y + rr, Math.PI]] as const).forEach(([cx, cy, a0]) => {
      for (let i = 0; i < k; i++) { const t = a0 + (i / k) * (Math.PI / 2); ponto(o, cx + Math.cos(t) * rr, cy + Math.sin(t) * rr, z, a, c); }
    });
  }
}
function linha(o: P, x0: number, y0: number, x1: number, y1: number, s: number, a = 1, c = 0, z = 0) {
  const len = Math.hypot(x1 - x0, y1 - y0), k = Math.max(1, Math.round(len / s));
  for (let i = 0; i <= k; i++) ponto(o, x0 + ((x1 - x0) * i) / k, y0 + ((y1 - y0) * i) / k, z, a, c);
}
function disco(o: P, cx: number, cy: number, raio: number, s: number, a = 1, c = 0, z = 0) {
  for (let y = -raio; y <= raio; y += s) for (let x = -raio; x <= raio; x += s) if (x * x + y * y <= raio * raio) ponto(o, cx + x, cy + y, z, a, c);
}
const fim = (o: P) => new Float32Array(o);

/* ---------- Símbolo da Astravox (amostrado do vetor oficial) ---------- */
function simbolo(n: number) {
  ri = 1;
  const k = 3, W = 166 * k, H = 200 * k;
  const cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const ctx = cv.getContext('2d')!;
  ctx.scale(k, k);
  ctx.fill(new Path2D(SYMBOL_PATH), 'evenodd');
  const img = ctx.getImageData(0, 0, W, H).data;
  let area = 0;
  for (let i = 3; i < img.length; i += 4) if (img[i] > 128) area++;
  // passo de grade que dá ~70% das partículas no símbolo
  const passo = Math.max(1, Math.sqrt(area / (n * 0.7)));
  const o: P = [];
  for (let y = passo / 2; y < H; y += passo) {
    for (let x = passo / 2; x < W; x += passo) {
      if (img[(Math.floor(y) * W + Math.floor(x)) * 4 + 3] <= 128) continue;
      const nx = (x / k - 83) / 100, ny = (y / k - 100) / 100;
      ponto(o, nx * 1.02, ny * 1.02, (rnd() - 0.5) * 0.06, 0.95, 1);
    }
  }
  return fim(o);
}

/* ---------- Sites: janela de navegador ---------- */
function sites() {
  ri = 100;
  const o: P = [], s = 0.032;
  const X = -1.35, Y = -0.88, W = 2.7, H = 1.76;
  contorno(o, X, Y, W, H, s, 0.9, 0, 0, 0.08);
  linha(o, X, Y + 0.16, X + W, Y + 0.16, s, 0.55);
  [0, 1, 2].forEach((i) => disco(o, X + 0.1 + i * 0.075, Y + 0.08, 0.022, 0.016, 1, i === 0 ? 1 : 0));
  contorno(o, X + 0.5, Y + 0.05, 1.2, 0.07, 0.03, 0.4, 0, 0, 0.035); // barra de endereço
  // menu
  [0, 1, 2, 3].forEach((i) => cheio(o, X + 1.5 + i * 0.22, Y + 0.28, 0.14, 0.02, 0.022, 0.6));
  cheio(o, X + 0.15, Y + 0.27, 0.22, 0.04, 0.022, 1, 1); // logo
  // título e botão
  cheio(o, X + 0.15, Y + 0.52, 1.15, 0.07, 0.025, 1);
  cheio(o, X + 0.15, Y + 0.66, 0.85, 0.07, 0.025, 1);
  cheio(o, X + 0.15, Y + 0.84, 0.75, 0.02, 0.025, 0.45);
  cheio(o, X + 0.15, Y + 0.9, 0.6, 0.02, 0.025, 0.45);
  cheio(o, X + 0.15, Y + 1.02, 0.34, 0.08, 0.024, 1, 1);
  // imagem
  cheio(o, X + 1.48, Y + 0.48, 1.07, 0.66, 0.045, 0.35, 0, 0.05);
  contorno(o, X + 1.48, Y + 0.48, 1.07, 0.66, s, 0.8, 0, 0.05, 0.04);
  // cartões
  [0, 1, 2].forEach((i) => {
    const cx = X + 0.15 + i * 0.83;
    contorno(o, cx, Y + 1.28, 0.74, 0.4, s, 0.7, 0, 0, 0.04);
    cheio(o, cx + 0.07, Y + 1.38, 0.3, 0.03, 0.025, 0.9, i === 1 ? 1 : 0);
    cheio(o, cx + 0.07, Y + 1.48, 0.55, 0.015, 0.025, 0.4);
  });
  return fim(o);
}

/* ---------- Sistemas: painel com gráficos ---------- */
function sistemas() {
  ri = 200;
  const o: P = [], s = 0.032;
  const X = -1.35, Y = -0.88, W = 2.7, H = 1.76;
  contorno(o, X, Y, W, H, s, 0.85, 0, 0, 0.08);
  cheio(o, X + 0.04, Y + 0.04, 0.4, H - 0.08, 0.06, 0.22); // menu lateral
  cheio(o, X + 0.1, Y + 0.12, 0.14, 0.05, 0.024, 1, 1);
  [0, 1, 2, 3, 4].forEach((i) => cheio(o, X + 0.1, Y + 0.34 + i * 0.13, 0.26, 0.02, 0.024, i === 1 ? 1 : 0.65, i === 1 ? 1 : 0));
  // indicadores
  [0, 1, 2].forEach((i) => {
    const kx = X + 0.6 + i * 0.7;
    contorno(o, kx, Y + 0.12, 0.6, 0.34, s, 0.7, 0, 0, 0.04);
    cheio(o, kx + 0.07, Y + 0.2, 0.18, 0.015, 0.022, 0.45);
    cheio(o, kx + 0.07, Y + 0.28, 0.3 + i * 0.05, 0.07, 0.024, 1, i === 0 ? 1 : 0);
  });
  // barras
  const base = Y + 1.62;
  contorno(o, X + 0.6, Y + 0.6, 1.3, 1.1, s, 0.6, 0, 0, 0.04);
  const alt = [0.35, 0.5, 0.42, 0.62, 0.55, 0.72, 0.6, 0.8, 0.7, 0.88];
  alt.forEach((h, i) => cheio(o, X + 0.7 + i * 0.12, base - h, 0.06, h - 0.02, 0.026, 1, i >= 7 ? 1 : 0));
  // linha de tendência
  contorno(o, X + 2.0, Y + 0.6, 0.6, 1.1, s, 0.6, 0, 0, 0.04);
  for (let i = 0; i <= 40; i++) {
    const t = i / 40;
    ponto(o, X + 2.05 + t * 0.5, Y + 1.5 - t * 0.6 - Math.sin(t * 9) * 0.08, 0, 1, 1);
  }
  [0, 1, 2].forEach((i) => cheio(o, X + 2.07, Y + 0.7 + i * 0.08, 0.4 - i * 0.08, 0.015, 0.022, 0.45));
  return fim(o);
}

/* ---------- Apps: celular em perspectiva ---------- */
function apps() {
  ri = 300;
  const o: P = [], s = 0.028;
  const tela = (dx: number, z: number, frente: boolean) => {
    const W = 0.96, H = 1.86, X = dx - W / 2, Y = -H / 2;
    const a = frente ? 1 : 0.4;
    contorno(o, X, Y, W, H, s, 0.95 * a, 0, z, 0.14);
    cheio(o, dx - 0.12, Y + 0.06, 0.24, 0.03, 0.02, 0.8 * a, 0, z); // entalhe
    if (!frente) { cheio(o, X + 0.1, Y + 0.25, W - 0.2, H - 0.45, 0.07, 0.25, 0, z); return; }
    disco(o, X + 0.17, Y + 0.24, 0.06, 0.022, 1, 1, z);
    cheio(o, X + 0.3, Y + 0.2, 0.35, 0.025, 0.022, 0.9, 0, z);
    cheio(o, X + 0.3, Y + 0.26, 0.22, 0.015, 0.022, 0.45, 0, z);
    // cartão destaque
    cheio(o, X + 0.1, Y + 0.42, W - 0.2, 0.42, 0.04, 0.4, 0, z);
    cheio(o, X + 0.16, Y + 0.68, 0.38, 0.06, 0.022, 1, 1, z);
    // lista
    [0, 1, 2].forEach((i) => {
      contorno(o, X + 0.1, Y + 0.96 + i * 0.23, W - 0.2, 0.18, s, 0.6, 0, z, 0.04);
      disco(o, X + 0.2, Y + 1.05 + i * 0.23, 0.035, 0.02, 0.9, i === 0 ? 1 : 0, z);
      cheio(o, X + 0.3, Y + 1.03 + i * 0.23, 0.4, 0.015, 0.022, 0.7, 0, z);
    });
    [0, 1, 2, 3].forEach((i) => disco(o, X + 0.2 + i * 0.19, Y + H - 0.12, 0.03, 0.02, 1, i === 0 ? 1 : 0, z));
  };
  tela(-0.55, 0.5, false);
  tela(0.35, -0.1, true);
  return fim(o);
}

/* ---------- IA: núcleo com órbitas ---------- */
function ia(n: number) {
  ri = 400;
  const o: P = [];
  const m = Math.floor(n * 0.42), R = 0.82, ouro = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < m; i++) {
    const y = 1 - (i / (m - 1)) * 2, rr = Math.sqrt(1 - y * y), t = ouro * i;
    ponto(o, Math.cos(t) * rr * R, y * R, Math.sin(t) * rr * R, 0.55);
  }
  for (let i = 0; i < n * 0.08; i++) {
    const u = rnd(), v = rnd(), w = Math.cbrt(rnd()) * 0.34;
    const th = u * 6.283, ph = Math.acos(2 * v - 1);
    ponto(o, Math.sin(ph) * Math.cos(th) * w, Math.cos(ph) * w, Math.sin(ph) * Math.sin(th) * w, 1, 1);
  }
  // três órbitas inclinadas
  [[1.25, 0.5, 0.2], [1.12, -0.7, 1.1], [1.38, 1.2, -0.6]].forEach(([raio, incl, rot], j) => {
    const k = Math.floor(n * 0.05);
    for (let i = 0; i < k; i++) {
      const t = (i / k) * 6.283;
      let x = Math.cos(t) * raio, y = 0, z = Math.sin(t) * raio;
      const y1 = y * Math.cos(incl) - z * Math.sin(incl), z1 = y * Math.sin(incl) + z * Math.cos(incl);
      const x2 = x * Math.cos(rot) - y1 * Math.sin(rot), y2 = x * Math.sin(rot) + y1 * Math.cos(rot);
      ponto(o, x2, y2, z1, j === 0 ? 1 : 0.7, t < 1.6 ? 1 : 0);
    }
  });
  return fim(o);
}

/* ---------- Órbita (chamada final) ---------- */
function orbita(n: number) {
  ri = 500;
  const o: P = [];
  const k = Math.floor(n * 0.55);
  for (let i = 0; i < k; i++) {
    const t = rnd() * 6.283, d = (rnd() - 0.5) * 0.16 + (rnd() - 0.5) * 0.08;
    const raio = 1.75 + d;
    ponto(o, Math.cos(t) * raio, (rnd() - 0.5) * 0.05, Math.sin(t) * raio, 0.35 + rnd() * 0.5, t > 0.4 && t < 1.9 ? 1 : 0);
  }
  const k2 = Math.floor(n * 0.12);
  for (let i = 0; i < k2; i++) {
    const t = rnd() * 6.283, raio = 2.25 + (rnd() - 0.5) * 0.05;
    ponto(o, Math.cos(t) * raio, 0, Math.sin(t) * raio, 0.35, 0);
  }
  return fim(o);
}

/* ---------- Arroba (página de contato) ---------- */
function arroba(n: number) {
  ri = 600;
  const S = 600;
  const cv = document.createElement('canvas');
  cv.width = S; cv.height = S;
  const ctx = cv.getContext('2d')!;
  ctx.font = `500 ${S * 0.92}px "Geist Variable", ui-sans-serif, system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('@', S / 2, S * 0.47);
  const img = ctx.getImageData(0, 0, S, S).data;
  // limites reais do desenho, para centralizar
  let x0 = S, y0 = S, x1 = 0, y1 = 0, area = 0;
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) if (img[(y * S + x) * 4 + 3] > 128) {
    area++; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
  }
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, k = 2 / Math.max(x1 - x0, y1 - y0, 1);
  const passo = Math.max(1, Math.sqrt(area / (n * 0.72)));
  const o: P = [];
  for (let y = y0; y <= y1; y += passo) for (let x = x0; x <= x1; x += passo) {
    if (img[(Math.floor(y) * S + Math.floor(x)) * 4 + 3] <= 128) continue;
    const nx = (x - cx) * k, ny = (y - cy) * k, r = Math.hypot(nx, ny);
    // o "a" do meio em lima, o anel em branco com um trecho lima
    const ang = Math.atan2(ny, nx);
    const lima = r < 0.5 || (ang > 0.2 && ang < 1.1) ? 1 : 0;
    ponto(o, nx, ny, (rnd() - 0.5) * 0.06, lima ? 0.95 : 0.8, lima);
  }
  return fim(o);
}

/* ---------- Cérebro neural (menu): nós, conexões e sinais que viajam entre eles ---------- */
const NEURAL = (() => {
  let seed = 9001;
  const rr = () => { const x = Math.sin(seed++ * 78.233 + 12.9898) * 43758.5453; return x - Math.floor(x); };
  const nos: [number, number, number, number][] = []; // x, y, z, raio
  for (const lado of [-1, 1]) {
    for (let i = 0; i < 38; i++) {
      // ponto dentro de um elipsoide (um hemisfério), mais denso perto da casca
      const u = rr() * 2 - 1, th = rr() * Math.PI * 2, k = 0.55 + 0.45 * Math.cbrt(rr());
      const sx = Math.sqrt(1 - u * u);
      nos.push([lado * 0.5 + sx * Math.cos(th) * 0.55 * k, u * 0.62 * k - 0.04, sx * Math.sin(th) * 0.8 * k, rr() > 0.82 ? 0.06 : 0.032]);
    }
  }
  // ponte entre os hemisférios
  for (let i = 0; i < 5; i++) nos.push([(rr() - 0.5) * 0.18, -0.1 + i * 0.07, (rr() - 0.5) * 0.3, 0.03]);
  const d2 = (a: number[], b: number[]) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;
  const viz: number[][] = nos.map(() => []);
  const arestas: [number, number][] = [];
  nos.forEach((a, i) => {
    nos.map((b, j) => [j, d2(a, b)] as const).filter(([j]) => j !== i).sort((x, y) => x[1] - y[1]).slice(0, 3).forEach(([j]) => {
      if (!viz[i].includes(j)) { viz[i].push(j); viz[j].push(i); arestas.push([i, j]); }
    });
  });
  // cada sinal faz um passeio fixo pela rede (64 saltos, depois repete)
  const SINAIS = 90, SALTOS = 64;
  const passeios = Array.from({ length: SINAIS }, () => {
    let atual = Math.floor(rr() * nos.length), anterior = -1;
    const p = [atual];
    for (let h = 0; h < SALTOS; h++) {
      const op = viz[atual].filter((v) => v !== anterior);
      const prox = (op.length ? op : viz[atual])[Math.floor(rr() * (op.length || viz[atual].length))];
      anterior = atual; atual = prox; p.push(atual);
    }
    return { p, vel: 0.9 + rr() * 1.3, fase: rr() * SALTOS };
  });
  return { nos, arestas, passeios, SINAIS, SALTOS };
})();

function neural(n: number) {
  ri = 700;
  const o: P = [];
  const { nos, arestas, passeios } = NEURAL;
  const porNo = Math.max(6, Math.floor((n * 0.2) / nos.length));
  nos.forEach(([x, y, z, raio]) => {
    for (let i = 0; i < porNo * (raio > 0.05 ? 2 : 1); i++) {
      const u = rnd() * 2 - 1, th = rnd() * 6.283, k = Math.cbrt(rnd()) * raio, sx = Math.sqrt(1 - u * u);
      ponto(o, x + sx * Math.cos(th) * k, y + u * k, z + sx * Math.sin(th) * k, 0.95, 0);
    }
  });
  arestas.forEach(([a, b]) => {
    const A = nos[a], B = nos[b], len = Math.sqrt((A[0] - B[0]) ** 2 + (A[1] - B[1]) ** 2 + (A[2] - B[2]) ** 2);
    const k = Math.max(2, Math.round(len / 0.02));
    for (let i = 1; i < k; i++) { const t = i / k; ponto(o, A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t, A[2] + (B[2] - A[2]) * t, 0.55, 0); }
  });
  // casca do cérebro: dois hemisférios com sulcos (dobras) desenhados por pontos finos
  const casca = Math.floor(n * 0.26), ouro = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < casca; i++) {
    const lado = i % 2 ? 1 : -1, j = i >> 1, m = casca >> 1;
    const y = 1 - (j / (m - 1)) * 2, rr0 = Math.sqrt(Math.max(0, 1 - y * y)), th = ouro * j;
    let x = Math.cos(th) * rr0, z = Math.sin(th) * rr0;
    if (lado * x < -0.55) continue; // abre a face interna entre os hemisférios
    const sulco = 1 + 0.06 * Math.sin(th * 7 + y * 9) * Math.cos(y * 6);
    ponto(o, lado * 0.5 + x * 0.6 * sulco, y * 0.66 * sulco - 0.04 + (y < -0.6 ? 0.08 : 0), z * 0.86 * sulco, 0.6, 0);
  }
  // sinais por último (o motor move estes pontos)
  passeios.forEach(({ p }) => { const [x, y, z] = nos[p[0]]; ponto(o, x, y, z, 1, 1); });
  return fim(o);
}

function moverNeural(t: number, k: number, out: Float32Array) {
  const { nos, passeios, SALTOS } = NEURAL;
  const s = passeios[k];
  const pos = (t * s.vel + s.fase) % SALTOS, h = Math.floor(pos);
  // anda rápido no meio da aresta e "pisca" ao chegar no nó
  const f = pos - h, e = f < 0.5 ? 2 * f * f : 1 - (-2 * f + 2) ** 2 / 2;
  const A = nos[s.p[h]], B = nos[s.p[h + 1]];
  out[0] = A[0] + (B[0] - A[0]) * e; out[1] = A[1] + (B[1] - A[1]) * e; out[2] = A[2] + (B[2] - A[2]) * e;
}

export const FORMAS: Record<string, Forma> = {
  neural: { pontos: neural, sinais: NEURAL.SINAIS, mover: moverNeural, giro: 0.14, rotX: 0.15 },
  arroba: { pontos: arroba, balanco: 0.35 },
  simbolo: { pontos: simbolo, balanco: 0.18 },
  sites: { pontos: sites, rotX: 0.12, rotY: -0.22, balanco: 0.08 },
  sistemas: { pontos: sistemas, rotX: 0.12, rotY: 0.22, balanco: 0.08 },
  apps: { pontos: apps, rotY: 0.35, balanco: 0.12 },
  ia: { pontos: ia, rotX: 0.2, giro: 0.18 },
  orbita: { pontos: orbita, rotX: 0.36, giro: 0.12 },
};

/* ---------- Galeria (página de Projetos): uma janela por projeto, em carrossel 3D ----------
   `segs` traz os segmentos de cada projeto; as janelas do segmento `filtro` acendem em lima.
   Todas as variações têm os mesmos pontos na mesma ordem, então trocar o filtro só muda a cor. */
export function galeria(segs: string[][], filtro = 'todos'): Forma {
  const pontos = () => {
    ri = 800;
    const o: P = [];
    const q = Math.max(segs.length, 1), R = 1.05, W = 0.7, H = 0.48, s = 0.024;
    segs.forEach((sg, j) => {
      const ativo = filtro === 'todos' || sg.includes(filtro);
      const a = ativo ? 1 : 0.3, c = ativo && filtro !== 'todos' ? 1 : 0;
      const loc: P = [];
      // janela no plano local (x para a direita, y para baixo), centrada
      contorno(loc, -W / 2, -H / 2, W, H, s, 0.95 * a, c, 0, 0.04);
      linha(loc, -W / 2, -H / 2 + 0.08, W / 2, -H / 2 + 0.08, s, 0.6 * a, c);
      [0, 1, 2].forEach((i) => disco(loc, -W / 2 + 0.05 + i * 0.04, -H / 2 + 0.04, 0.011, 0.011, a, i === 0 ? 1 : c));
      cheio(loc, -W / 2 + 0.06, -H / 2 + 0.15, 0.34, 0.035, 0.02, a, c);
      cheio(loc, -W / 2 + 0.06, -H / 2 + 0.22, 0.24, 0.02, 0.02, 0.55 * a, 0);
      cheio(loc, -W / 2 + 0.06, -H / 2 + 0.29, 0.13, 0.04, 0.02, a, 1); // botão lima
      cheio(loc, W / 2 - 0.3, -H / 2 + 0.14, 0.24, 0.26, 0.032, 0.45 * a, c);
      // gira a janela para ficar de frente para fora do anel
      const ang = (j / q) * Math.PI * 2, ca = Math.cos(ang), sa = Math.sin(ang);
      for (let i = 0; i < loc.length; i += 5) {
        const x = loc[i], y = loc[i + 1];
        o.push(Math.sin(ang) * R + ca * x, y, Math.cos(ang) * R - sa * x, loc[i + 3], loc[i + 4]);
      }
    });
    // anel de órbita ligando as janelas
    for (let i = 0; i < 260; i++) { const t = (i / 260) * Math.PI * 2; ponto(o, Math.sin(t) * R * 1.02, 0.34, Math.cos(t) * R * 1.02, 0.28, 0); }
    return fim(o);
  };
  return { pontos, rotX: 0.34, giro: 0.16 };
}
