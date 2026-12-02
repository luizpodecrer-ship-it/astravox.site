// Motor de partículas da Astravox ("constelação").
// WebGL quando há, Canvas 2D quando não há. Sem bibliotecas: ~4 KB comprimido.
// Cada forma é uma lista de pontos [x, y, z, alpha, lima]; o que sobra vira poeira ao fundo.

export type Forma = {
  /** Pontos com passo 5: x, y, z, alpha (0..1), lima (0 ou 1). Unidade: metade da altura útil. */
  pontos: (n: number) => Float32Array;
  /** Inclinação fixa (radianos) e giro contínuo (radianos/s). */
  rotX?: number;
  rotY?: number;
  giro?: number;
  /** Balanço suave em Y (radianos), para formas planas ganharem profundidade. */
  balanco?: number;
  /** Sinais: os últimos `sinais` pontos da forma andam sozinhos; `mover` dá a posição do sinal k no tempo t. */
  sinais?: number;
  mover?: (t: number, k: number, out: Float32Array) => void;
};

export type Layout = (w: number, h: number) => { cx: number; cy: number; escala: number };

type Opcoes = {
  quantidade: number;
  formas: Record<string, Forma>;
  inicial: string;
  layout: Layout;
  interativo?: boolean;
  /** Começa espalhado e se monta (entrada). */
  entrada?: boolean;
  /** Brilho máximo da poeira de fundo (0..1). */
  poeira?: number;
  /** 'claro': pontos escuros sobre fundo claro (ex.: menu lima). Padrão: pontos claros sobre o preto. */
  tema?: 'escuro' | 'claro';
};

const reduz = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function semente(i: number) {
  const x = Math.sin(i * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
}

export class Constelacao {
  private cv: HTMLCanvasElement;
  private o: Opcoes & { poeira: number };
  private n: number;
  private pos: Float32Array;
  private vel: Float32Array;
  private alvo: Float32Array; // x, y, z, a, c
  private cor: Float32Array; // alpha e lima atuais (interpolados)
  private inicio: Float32Array; // quando cada partícula começa a ir para o novo alvo
  private sinalDe = new Int32Array(0); // por partícula: índice do sinal que ela segue (-1 = nenhum)
  private sinalCache = new Map<string, Int32Array>();
  private tmp = new Float32Array(3);
  /** Pausa forçada (ex.: menu fechado). */
  pausado = false;
  private ultimoSinalDe = new Int32Array(0);
  private seed: Float32Array;
  private buf: Float32Array; // sx, sy, tamanho, alpha, lima
  private cache = new Map<string, Float32Array>();
  private atual = '';
  private forma!: Forma;
  private rx = 0;
  private ry = 0;
  private giroAcum = 0;
  private mouse = { x: -1e4, y: -1e4, nx: 0, ny: 0, ativo: false };
  private dpr = 1;
  private w = 1;
  private h = 1;
  private lay = { cx: 0, cy: 0, escala: 1 };
  private gl: WebGLRenderingContext | null = null;
  private ctx2d: CanvasRenderingContext2D | null = null;
  private prog: WebGLProgram | null = null;
  private vbo: WebGLBuffer | null = null;
  private uRes: WebGLUniformLocation | null = null;
  private visivel = false;
  private rodando = false;
  private ultimo = 0;
  private t = 0;
  private parado: boolean;

  constructor(canvas: HTMLCanvasElement, opcoes: Opcoes) {
    this.cv = canvas;
    this.o = { poeira: 0.3, ...opcoes };
    this.n = opcoes.quantidade;
    this.parado = reduz();
    const n = this.n;
    this.pos = new Float32Array(n * 3);
    this.vel = new Float32Array(n * 3);
    this.alvo = new Float32Array(n * 5);
    this.cor = new Float32Array(n * 2);
    this.inicio = new Float32Array(n);
    this.seed = new Float32Array(n);
    this.buf = new Float32Array(n * 5);
    for (let i = 0; i < n; i++) {
      this.seed[i] = semente(i + 1);
      // posição inicial: nuvem larga (entrada) ou já no lugar
      const a = semente(i * 3 + 7) * Math.PI * 2, r = 1.4 + semente(i * 5 + 3) * 2.2;
      this.pos[i * 3] = Math.cos(a) * r * 1.6;
      this.pos[i * 3 + 1] = Math.sin(a) * r;
      this.pos[i * 3 + 2] = (semente(i * 11) - 0.5) * 3;
    }
    this.iniciarRender();
    this.redimensionar();
    this.morph(opcoes.inicial, { imediato: !opcoes.entrada || this.parado });

    new ResizeObserver(() => { this.redimensionar(); if (!this.rodando) this.desenhar(); }).observe(canvas);
    new IntersectionObserver(([e]) => { this.visivel = e.isIntersecting; this.ligar(); }, { rootMargin: '80px' }).observe(canvas);
    document.addEventListener('visibilitychange', () => this.ligar());

    if (opcoes.interativo && !this.parado) {
      const alvoEv = canvas.parentElement ?? canvas;
      alvoEv.addEventListener('pointermove', (e) => {
        const r = canvas.getBoundingClientRect();
        this.mouse.x = (e.clientX - r.left) * this.dpr;
        this.mouse.y = (e.clientY - r.top) * this.dpr;
        this.mouse.nx = (e.clientX - r.left) / r.width - 0.5;
        this.mouse.ny = (e.clientY - r.top) / r.height - 0.5;
        this.mouse.ativo = e.pointerType === 'mouse';
      });
      alvoEv.addEventListener('pointerleave', () => { this.mouse.x = this.mouse.y = -1e4; this.mouse.nx = this.mouse.ny = 0; });
    }
  }

  /** Troca a forma. As partículas saem em ondas, não todas de uma vez. */
  morph(nome: string, { imediato = false, explosao = 0 } = {}) {
    const f = this.o.formas[nome];
    if (!f || nome === this.atual) return;
    if (this.parado) imediato = true; // sem animação: troca direto
    this.atual = nome;
    this.forma = f;
    let pts = this.cache.get(nome);
    if (!pts) { pts = this.distribuir(f.pontos(this.n), f.sinais ?? 0); this.cache.set(nome, pts); this.sinalCache.set(nome, this.ultimoSinalDe); }
    this.sinalDe = f.sinais ? this.sinalCache.get(nome)! : new Int32Array(0);
    this.alvo.set(pts);
    const agora = this.t;
    for (let i = 0; i < this.n; i++) {
      this.inicio[i] = agora + this.seed[i] * 0.55;
      if (imediato) {
        this.pos[i * 3] = pts[i * 5]; this.pos[i * 3 + 1] = pts[i * 5 + 1]; this.pos[i * 3 + 2] = pts[i * 5 + 2];
        this.cor[i * 2] = pts[i * 5 + 3]; this.cor[i * 2 + 1] = pts[i * 5 + 4];
        this.inicio[i] = 0;
      } else if (explosao) {
        const a = this.seed[i] * 6.283, b = semente(i * 7 + 1) * 3.14;
        this.vel[i * 3] += Math.cos(a) * Math.sin(b) * explosao;
        this.vel[i * 3 + 1] += Math.sin(a) * Math.sin(b) * explosao;
        this.vel[i * 3 + 2] += Math.cos(b) * explosao;
      }
    }
    if (imediato) { this.rx = f.rotX ?? 0; this.ry = f.rotY ?? 0; }
    if (!this.rodando) this.desenhar();
  }

  /** Espalha as partículas e deixa a forma se remontar. */
  explodir(forca = 0.09) {
    if (this.parado) return;
    for (let i = 0; i < this.n; i++) {
      const a = this.seed[i] * 6.283, b = semente(i * 7 + 1) * 3.14;
      this.vel[i * 3] += Math.cos(a) * Math.sin(b) * forca * (0.5 + this.seed[i]);
      this.vel[i * 3 + 1] += Math.sin(a) * Math.sin(b) * forca * (0.5 + this.seed[i]);
      this.vel[i * 3 + 2] += Math.cos(b) * forca;
      this.inicio[i] = this.t + 0.25 + this.seed[i] * 0.5;
    }
  }

  /** Onda que sai do centro, como uma mensagem chegando. */
  pulso(forca = 0.03) {
    if (this.parado) return;
    for (let i = 0; i < this.n; i++) {
      const x = this.pos[i * 3], y = this.pos[i * 3 + 1], d = Math.hypot(x, y) || 1;
      if (this.alvo[i * 5 + 3] < 0.4) continue; // a poeira não pulsa
      const f = forca * (0.6 + 0.4 * Math.min(1, d));
      this.vel[i * 3] += (x / d) * f; this.vel[i * 3 + 1] += (y / d) * f;
      this.vel[i * 3 + 2] += (this.seed[i] - 0.5) * f;
    }
  }

  /** Embaralha pontos da forma e completa com poeira até n partículas. */
  private distribuir(src: Float32Array, sinais = 0) {
    const n = this.n, m = Math.min(src.length / 5, n);
    const total = src.length / 5, primeiroSinal = total - sinais;
    const sinalDe = new Int32Array(n).fill(-1);
    const idx = Array.from({ length: src.length / 5 }, (_, i) => i);
    for (let i = idx.length - 1; i > 0; i--) { const j = Math.floor(semente(i * 13 + 5) * (i + 1)); [idx[i], idx[j]] = [idx[j], idx[i]]; }
    const out = new Float32Array(n * 5);
    const ordem = Array.from({ length: n }, (_, i) => i);
    for (let i = n - 1; i > 0; i--) { const j = Math.floor(semente(i * 17 + 9) * (i + 1)); [ordem[i], ordem[j]] = [ordem[j], ordem[i]]; }
    for (let k = 0; k < n; k++) {
      const i = ordem[k];
      if (k < m) {
        out.set(src.subarray(idx[k] * 5, idx[k] * 5 + 5), i * 5);
        if (sinais && idx[k] >= primeiroSinal) sinalDe[i] = idx[k] - primeiroSinal;
      } else {
        const s = semente(k * 31 + 3), s2 = semente(k * 37 + 11), s3 = semente(k * 41 + 17);
        out[i * 5] = (s - 0.5) * 5.2;
        out[i * 5 + 1] = (s2 - 0.5) * 2.9;
        out[i * 5 + 2] = (s3 - 0.5) * 2.4;
        out[i * 5 + 3] = this.o.poeira * (0.4 + semente(k * 43) * 0.6);
        out[i * 5 + 4] = semente(k * 47) > 0.97 ? 1 : 0;
      }
    }
    this.ultimoSinalDe = sinalDe;
    return out;
  }

  private iniciarRender() {
    const gl = this.cv.getContext('webgl', { alpha: true, antialias: false, premultipliedAlpha: true }) as WebGLRenderingContext | null;
    if (gl) {
      const vs = `attribute vec2 p;attribute float s;attribute float a;attribute float c;uniform vec2 r;varying float va;varying float vc;
        void main(){vec2 q=p/r*2.-1.;gl_Position=vec4(q.x,-q.y,0.,1.);gl_PointSize=s;va=a;vc=c;}`;
      const fs = `precision mediump float;varying float va;varying float vc;
        void main(){float d=length(gl_PointCoord-.5);float m=smoothstep(.5,.12,d);
        vec3 col=mix(C0,C1,vc*ANEL);float k=m*va;gl_FragColor=vec4(col*k,k);}`;
      const claro = this.o.tema === 'claro';
      const fsFinal = fs.replace('C0', claro ? 'vec3(.043,.043,.063)' : 'vec3(.9,.9,.95)').replace('C1', claro ? 'vec3(1.,1.,1.)' : 'vec3(.82,1.,.17)').replace('ANEL', claro ? 'step(d,.27)' : '1.');
      const sh = (t: number, src: string) => { const s = gl.createShader(t)!; gl.shaderSource(s, src); gl.compileShader(s); return s; };
      const p = gl.createProgram()!;
      gl.attachShader(p, sh(gl.VERTEX_SHADER, vs));
      gl.attachShader(p, sh(gl.FRAGMENT_SHADER, fsFinal));
      gl.linkProgram(p);
      if (gl.getProgramParameter(p, gl.LINK_STATUS)) {
        this.gl = gl; this.prog = p;
        gl.useProgram(p);
        this.vbo = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
        const st = 20;
        ([['p', 2, 0], ['s', 1, 8], ['a', 1, 12], ['c', 1, 16]] as const).forEach(([nome, tam, off]) => {
          const loc = gl.getAttribLocation(p, nome);
          gl.enableVertexAttribArray(loc);
          gl.vertexAttribPointer(loc, tam, gl.FLOAT, false, st, off);
        });
        this.uRes = gl.getUniformLocation(p, 'r');
        gl.enable(gl.BLEND);
        if (claro) gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); else gl.blendFunc(gl.ONE, gl.ONE);
        return;
      }
    }
    this.ctx2d = this.cv.getContext('2d');
  }

  private redimensionar() {
    const movel = window.matchMedia('(max-width: 760px)').matches;
    this.dpr = Math.min(window.devicePixelRatio || 1, movel ? 1.5 : 2);
    this.w = Math.max(1, Math.round(this.cv.clientWidth * this.dpr));
    this.h = Math.max(1, Math.round(this.cv.clientHeight * this.dpr));
    this.cv.width = this.w; this.cv.height = this.h;
    const l = this.o.layout(this.cv.clientWidth, this.cv.clientHeight);
    this.lay = { cx: l.cx * this.dpr, cy: l.cy * this.dpr, escala: l.escala * this.dpr };
    if (this.gl) { this.gl.viewport(0, 0, this.w, this.h); this.gl.uniform2f(this.uRes, this.w, this.h); }
  }

  /** Liga/desliga a animação por fora (ex.: só com o menu aberto). */
  definirPausa(p: boolean) { this.pausado = p; this.ligar(); }

  private ligar() {
    const deve = this.visivel && !document.hidden && !this.parado && !this.pausado;
    if (deve && !this.rodando) { this.rodando = true; this.ultimo = performance.now(); requestAnimationFrame(this.quadro); }
    else if (!deve) this.rodando = false;
    if (!deve && this.visivel) this.desenhar();
  }

  private quadro = (agora: number) => {
    if (!this.rodando) return;
    const dt = Math.min(0.05, (agora - this.ultimo) / 1000);
    this.ultimo = agora;
    this.passo(dt);
    this.desenhar();
    requestAnimationFrame(this.quadro);
  };

  private passo(dt: number) {
    this.t += dt;
    const f = this.forma, n = this.n, k60 = dt * 60;
    const amort = Math.pow(0.86, k60);
    // rotação: forma + giro + paralaxe do mouse
    this.giroAcum += (f.giro ?? 0) * dt;
    const balanco = (f.balanco ?? 0) * Math.sin(this.t * 0.35);
    const ryAlvo = (f.rotY ?? 0) + this.giroAcum + balanco + this.mouse.nx * 0.35;
    const rxAlvo = (f.rotX ?? 0) + this.mouse.ny * 0.22;
    this.ry += (ryAlvo - this.ry) * Math.min(1, dt * 3);
    this.rx += (rxAlvo - this.rx) * Math.min(1, dt * 3);
    const { pos, vel, alvo, cor, inicio, seed } = this;
    if (f.mover && this.sinalDe.length) {
      const sd = this.sinalDe, tmp = this.tmp;
      for (let i = 0; i < n; i++) {
        if (sd[i] < 0) continue;
        f.mover(this.t, sd[i], tmp);
        alvo[i * 5] = tmp[0]; alvo[i * 5 + 1] = tmp[1]; alvo[i * 5 + 2] = tmp[2];
        // sinal acompanha de perto: puxa a posição direto (sem mola)
        if (this.t > inicio[i] + 1) { pos[i * 3] = tmp[0]; pos[i * 3 + 1] = tmp[1]; pos[i * 3 + 2] = tmp[2]; vel[i * 3] = vel[i * 3 + 1] = vel[i * 3 + 2] = 0; }
      }
    }
    for (let i = 0; i < n; i++) {
      const i3 = i * 3, i5 = i * 5;
      const ramp = this.t < inicio[i] ? 0 : Math.min(1, (this.t - inicio[i]) * 1.6);
      const kk = 0.045 * ramp * k60;
      // deriva leve, como respiração
      const ph = this.t * 0.6 + seed[i] * 40;
      const dx = Math.sin(ph) * 0.0009, dy = Math.cos(ph * 1.3) * 0.0009;
      vel[i3] = vel[i3] * amort + (alvo[i5] - pos[i3]) * kk + dx * k60;
      vel[i3 + 1] = vel[i3 + 1] * amort + (alvo[i5 + 1] - pos[i3 + 1]) * kk + dy * k60;
      vel[i3 + 2] = vel[i3 + 2] * amort + (alvo[i5 + 2] - pos[i3 + 2]) * kk;
      pos[i3] += vel[i3] * k60; pos[i3 + 1] += vel[i3 + 1] * k60; pos[i3 + 2] += vel[i3 + 2] * k60;
      const ka = Math.min(1, dt * 2.5 * (ramp > 0 ? 1 : 0.2));
      cor[i * 2] += (alvo[i5 + 3] - cor[i * 2]) * ka;
      cor[i * 2 + 1] += (alvo[i5 + 4] - cor[i * 2 + 1]) * ka;
    }
  }

  private desenhar() {
    const { pos, cor, seed, buf, n } = this;
    const { cx, cy, escala } = this.lay;
    const cyR = Math.cos(this.ry), syR = Math.sin(this.ry), cxR = Math.cos(this.rx), sxR = Math.sin(this.rx);
    const persp = 3.2, base = 2.5 * this.dpr * Math.max(0.75, Math.min(1.25, escala / (260 * this.dpr)));
    const mx = this.mouse.x, my = this.mouse.y, raio = 110 * this.dpr, raio2 = raio * raio;
    const interage = this.o.interativo && !this.parado;
    for (let i = 0; i < n; i++) {
      const i3 = i * 3;
      let x = pos[i3], y = pos[i3 + 1], z = pos[i3 + 2];
      // rotação Y depois X
      const x1 = x * cyR + z * syR, z1 = -x * syR + z * cyR;
      const y2 = y * cxR - z1 * sxR, z2 = y * sxR + z1 * cxR;
      x = x1; y = y2; z = z2;
      const p = persp / (persp + z);
      const sx = cx + x * escala * p, sy = cy + y * escala * p;
      let a = cor[i * 2];
      const c = cor[i * 2 + 1];
      if (a < 0.4) a *= 0.7 + 0.3 * Math.sin(this.t * 1.7 + seed[i] * 50); // poeira cintila
      a *= Math.min(1, Math.max(0.25, p * 0.95));
      if (interage) {
        const ddx = sx - mx, ddy = sy - my, d2 = ddx * ddx + ddy * ddy;
        if (d2 < raio2 && d2 > 1) {
          const d = Math.sqrt(d2), f = (1 - d / raio) ** 2 * 0.012;
          this.vel[i3] += (ddx / d) * f; this.vel[i3 + 1] += (ddy / d) * f;
          a = Math.min(1, a + (1 - d / raio) * 0.5);
        }
      }
      const o = i * 5;
      buf[o] = sx; buf[o + 1] = sy;
      buf[o + 2] = base * p * (c > 0.5 ? (this.o.tema === 'claro' ? 3.4 : 1.15) : 1) * (a < 0.4 ? 0.75 : 1.1);
      buf[o + 3] = a; buf[o + 4] = c;
    }
    if (this.gl) {
      const gl = this.gl;
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
      gl.bufferData(gl.ARRAY_BUFFER, buf, gl.DYNAMIC_DRAW);
      gl.drawArrays(gl.POINTS, 0, n);
    } else if (this.ctx2d) {
      const ctx = this.ctx2d;
      ctx.clearRect(0, 0, this.w, this.h);
      for (const lima of [0, 1]) {
        ctx.fillStyle = this.o.tema === 'claro' ? (lima ? '#ffffff' : '#0b0b10') : lima ? '#d1ff2b' : '#cdcdd8';
        for (let i = 0; i < n; i++) {
          const o = i * 5;
          if ((buf[o + 4] > 0.5 ? 1 : 0) !== lima) continue;
          const s = buf[o + 2] * 0.8;
          ctx.globalAlpha = Math.min(1, buf[o + 3]);
          ctx.fillRect(buf[o] - s / 2, buf[o + 1] - s / 2, s, s);
        }
      }
      ctx.globalAlpha = 1;
    }
  }
}
