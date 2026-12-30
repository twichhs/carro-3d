/**
 * Os túneis da rota, por dentro: a rampa aberta na entrada, paredes, teto com luzes e a rampa da saída.
 * De fora eles aparecem por um "buraco" no chão: primeiro se marca a abertura, e o fundo só é pintado dentro dela.
 */
import { AlwaysStencilFunc, BufferAttribute, BufferGeometry, DoubleSide, EqualStencilFunc, Group, KeepStencilOp, Mesh, MeshBasicMaterial, ReplaceStencilOp, ShaderMaterial } from 'three';
import type { Rota } from '../rota/montar.ts';
import { BASE, comuns } from './materiais.ts';
import { ORDEM } from './ordem.ts';

/** do meio da faixa do carro até a parede, e do piso ao teto */
const MEIA = 5.4;
const PE = 5.6;
const BURACO = 0x80;
const PARTE = { piso: 0, parede: 1, teto: 2, concreto: 3 } as const;

/** O túnel é a pista entre duas paredes lisas; as linhas do teto mostram que o carro anda */
const pintura = () =>
  new ShaderMaterial({
    uniforms: comuns,
    vertexShader: /* glsl */ `
      attribute vec3 aFeitio; // qual parte, metros ao longo, metros de través (ou de altura)
      varying vec3 vF;
      varying float vD;
      void main() {
        vec4 v = modelViewMatrix * vec4(position, 1.);
        vF = aFeitio; vD = length(v.xyz);
        gl_Position = projectionMatrix * v;
      }`,
    fragmentShader: /* glsl */ `
      ${BASE}
      varying vec3 vF;
      varying float vD;
      float linha(float x, float meia) { float b = fwidth(x); return 1. - smoothstep(max(meia, b * .6), max(meia, b * .6) + b, abs(x)); }
      void main() {
        float s = vF.y, v = vF.z, w = fwidth(s) / 9.;
        vec3 c;
        if (vF.x < .5) {
          float traco = smoothstep(.62 - w, .64 + w, abs(fract(s / 9. + .25) - .5) * 2.) * linha(abs(v) - 1.75, .07);
          c = mix(mix(uAvenida, uBranca, max(traco, linha(abs(v) - 4.9, .08)) * (1. - smoothstep(60., 160., vD))), uContorno, linha(abs(v) - 5.35, .1));
        } else if (vF.x < 1.5) c = mix(mix(uParedeA, uParedeB, .5), uQuina, max(linha(v - ${PE.toFixed(1)}, .05), linha(v, .05)));
        else if (vF.x < 2.5) c = mix(uParedeA, uQuina, linha(v, .12) * mix(smoothstep(.55 - w, .55 + w, abs(fract(s / 9.) - .5) * 2.), .45, smoothstep(.3, .8, w)));
        else c = mix(mix(uParedeA, uParedeB, .7), uContorno, linha(v, .05));
        gl_FragColor = vec4(mix(c, uFundo, longe(vD)), 1.);
        #include <colorspace_fragment>
      }`,
    side: DoubleSide,
  });

const matAbaixo = pintura();
Object.assign(matAbaixo, { stencilWrite: true, stencilWriteMask: 0, stencilRef: BURACO, stencilFuncMask: BURACO, stencilFunc: EqualStencilFunc });
const matAcima = pintura();
const matBuraco = new MeshBasicMaterial({ colorWrite: false, depthTest: false, depthWrite: false, side: DoubleSide });
Object.assign(matBuraco, { stencilWrite: true, stencilWriteMask: BURACO, stencilRef: BURACO, stencilFunc: AlwaysStencilFunc, stencilFail: KeepStencilOp, stencilZFail: ReplaceStencilOp, stencilZPass: ReplaceStencilOp });

type Tres = [number, number, number];

/** Junta retângulos num desenho só */
class Peca {
  pos: number[] = [];
  feitio: number[] = [];
  idx: number[] = [];
  /** quatro cantos em volta: [x, altura, z] e [parte, ao longo, de través] */
  por(q: Tres[], f: Tres[]) {
    const n = this.pos.length / 3;
    for (const p of q) this.pos.push(...p);
    for (const p of f) this.feitio.push(...p);
    this.idx.push(n, n + 1, n + 2, n, n + 2, n + 3);
  }
  malha(mat: ShaderMaterial | MeshBasicMaterial, ordem: number): Mesh | null {
    if (!this.idx.length) return null;
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(this.pos), 3));
    g.setAttribute('aFeitio', new BufferAttribute(new Float32Array(this.feitio), 3));
    g.setIndex(this.idx);
    const m = new Mesh(g, mat);
    m.renderOrder = ordem;
    return m;
  }
}

interface Tunel {
  /** a rampa começa, o teto começa, o teto acaba, a rampa acaba */
  de: number;
  entra: number;
  sai: number;
  ate: number;
}

export class Tuneis {
  readonly grupo = new Group();
  private lista: Tunel[] = [];

  mostrar(r: Rota | null) {
    for (const m of this.grupo.children) (m as Mesh).geometry.dispose();
    this.grupo.clear();
    this.lista = [];
    if (!r) return;
    const { linha: l, s, ruas } = r;
    const n = s.length;
    const h = (i: number) => l[i * 3 + 2];
    const cobertos: [number, number][] = [];
    for (let q = 0; q < ruas.length; q++) {
      if (!ruas[q].tunel) continue;
      const entra = ruas[q].s;
      while (q + 1 < ruas.length && ruas[q + 1].tunel) q++;
      cobertos.push([entra, ruas[q + 1]?.s ?? r.total]);
    }
    let feito = 0;
    cobertos.forEach(([entra, sai], k) => {
      let a = Math.max(0, s.findIndex((x) => x >= entra));
      let z = a;
      let fundo = 0;
      while (z < n - 1 && s[z] < sai) fundo = Math.min(fundo, h(z++));
      if (fundo > -3) return; // passagem curta, no nível da rua
      // a rampa vai até a rua, ou até o próximo túnel: o vão entre dois é desenhado uma vez só
      const outro = cobertos[k + 1]?.[0] ?? Infinity;
      while (a > feito && h(a) < -0.02) a--;
      while (z < n - 1 && h(z) < -0.02 && s[z] < outro) z++;
      feito = z - 1;
      const t = { de: Math.min(s[a], entra - 45), entra, sai, ate: Math.max(s[z], sai + 12) };
      this.lista.push(t);
      this.construir(r, a, z, t);
    });
  }

  private construir(r: Rota, a: number, z: number, t: Tunel) {
    const { linha: l, s } = r;
    const [abaixo, acima, buraco] = [new Peca(), new Peca(), new Peca()];
    const corte = (i: number) => {
      const [p, q] = [Math.max(0, i - 1), Math.min(s.length - 1, i + 1)];
      const [dx, dy] = [l[q * 3] - l[p * 3], l[q * 3 + 1] - l[p * 3 + 1]];
      const d = Math.hypot(dx, dy) || 1;
      const [x, y, h] = [l[i * 3], l[i * 3 + 1], l[i * 3 + 2]];
      const [rx, ry] = [(dy / d) * MEIA, (-dx / d) * MEIA];
      const coberto = s[i] >= t.entra && s[i] <= t.sai;
      return { e: [x - rx, y - ry], d: [x + rx, y + ry], h, coberto, s: s[i] };
    };
    let p = corte(a);
    for (let i = a + 1; i <= z; i++) {
      const q = corte(i);
      const coberto = p.coberto && q.coberto;
      const [t1, t2] = coberto ? [p.h + PE, q.h + PE] : [Math.max(p.h, 0), Math.max(q.h, 0)];
      const peca = coberto && Math.max(p.h, q.h) > 0.3 - PE ? acima : abaixo;
      const em = (c: typeof p, lado: 'e' | 'd', alto: number): Tres => [c[lado][0], alto, -c[lado][1]];
      peca.por([em(p, 'e', p.h), em(p, 'd', p.h), em(q, 'd', q.h), em(q, 'e', q.h)], [[PARTE.piso, p.s, -MEIA], [PARTE.piso, p.s, MEIA], [PARTE.piso, q.s, MEIA], [PARTE.piso, q.s, -MEIA]]);
      const parede = coberto ? PARTE.parede : PARTE.concreto;
      for (const lado of ['e', 'd'] as const) {
        peca.por([em(p, lado, p.h), em(p, lado, t1), em(q, lado, t2), em(q, lado, q.h)], [[parede, p.s, 0], [parede, p.s, t1 - p.h], [parede, q.s, t2 - q.h], [parede, q.s, 0]]);
        // mureta em volta da rampa, para ninguém cair
        const [m1, m2] = [Math.min(0.8, -p.h), Math.min(0.8, -q.h)];
        if (!coberto && m1 + m2 > 0) acima.por([em(p, lado, 0), em(p, lado, m1), em(q, lado, m2), em(q, lado, 0)], [[PARTE.concreto, p.s, 0], [PARTE.concreto, p.s, m1], [PARTE.concreto, q.s, m2], [PARTE.concreto, q.s, 0]]);
      }
      if (coberto) peca.por([em(p, 'e', t1), em(p, 'd', t1), em(q, 'd', t2), em(q, 'e', t2)], [[PARTE.teto, p.s, -MEIA], [PARTE.teto, p.s, MEIA], [PARTE.teto, q.s, MEIA], [PARTE.teto, q.s, -MEIA]]);
      if (!coberto) buraco.por([em(p, 'e', 0), em(p, 'd', 0), em(q, 'd', 0), em(q, 'e', 0)], [[0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0]]);
      // a testeira de concreto em cima da boca
      if (p.coberto !== q.coberto) {
        const c = p.coberto ? p : q;
        const [b0, b1] = [c.h + PE, Math.max(c.h + PE + 1.2, 1)];
        const f = (x: number, y: number): Tres => [PARTE.concreto, x, y];
        for (const x of b0 < 0 ? [abaixo, acima] : [acima]) {
          const [y0, y1] = b0 >= 0 ? [b0, b1] : x === abaixo ? [b0, 0] : [0, b1];
          x.por([em(c, 'e', y0), em(c, 'd', y0), em(c, 'd', y1), em(c, 'e', y1)], [f(0, y0), f(MEIA * 2, y0), f(MEIA * 2, y1), f(0, y1)]);
        }
      }
      p = q;
    }
    for (const m of [buraco.malha(matBuraco, ORDEM.buraco), abaixo.malha(matAbaixo, ORDEM.tunel), acima.malha(matAcima, ORDEM.tunel)]) if (m) this.grupo.add(m);
  }

  /** Onde o carro está: na rua, numa rampa ou embaixo do teto; e quanto falta para a boca de cada lado */
  em(s: number): { onde: 'fora' | 'rampa' | 'dentro'; entrou: number; falta: number } {
    const t = this.lista.find((x) => s >= x.entra && s <= x.sai) ?? this.lista.find((x) => s > x.de && s < x.ate);
    if (!t) return { onde: 'fora', entrou: 0, falta: 0 };
    return { onde: s >= t.entra && s <= t.sai ? 'dentro' : 'rampa', entrou: s - t.entra, falta: t.sai - s };
  }

  /** Com a câmera abaixo do chão não há mais buraco: tudo em volta é túnel */
  porBaixo(sim: boolean) {
    matAbaixo.stencilFunc = sim ? AlwaysStencilFunc : EqualStencilFunc;
  }
}
