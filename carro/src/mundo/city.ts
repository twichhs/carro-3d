/**
 * O Honda City em cores chapadas e traços. O arquivo vem de modelo/montar.py: as faces com a tinta de cada uma, os traços
 * e uma casca simples. O carro inteiro são três desenhos: a casca, um pouco mais gorda, que vira a silhueta; as faces; os traços.
 */
import { BackSide, BufferAttribute, BufferGeometry, Color, DoubleSide, Group, Mesh, ShaderMaterial, Vector3, type IUniform } from 'three';
import { mistura, uNitidez, uPonto, uTela } from './materiais.ts';
import { ORDEM } from './ordem.ts';
import type { Pintura } from './pinturas.ts';

/** Medidas do carro, em metros */
export const ENTRE_EIXOS = 2.6;
const BITOLA = 0.752; // do meio do carro ao meio do pneu
const RAIO_RODA = 0.298;
/** unidades por metro no arquivo */
const ESCALA = 8000;

/** na ordem do arquivo; as da direita só existem aqui, no espelho das da esquerda */
const TINTAS = ['lataria', 'vidro', 'preto', 'cromo', 'farol', 'celula', 'drl', 'lanterna', 'clara', 'led', 'refletor', 'pisca', 'piscaDireita', 'piscaTras', 'piscaTrasDireita', 'espelho', 'pneu', 'aro', 'raio', 'placa', 'azul', 'emblema'] as const;
type Tinta = (typeof TINTAS)[number];
const NO_ESPELHO: Partial<Record<number, number>> = { [TINTAS.indexOf('pisca')]: TINTAS.indexOf('piscaDireita'), [TINTAS.indexOf('piscaTras')]: TINTAS.indexOf('piscaTrasDireita') };

const CORES: Record<Exclude<Tinta, 'lataria'>, string> = {
  vidro: '#35404d',
  preto: '#1e2228',
  cromo: '#d5dae0',
  farol: '#eaf0f6',
  celula: '#b3bfcc',
  drl: '#ffffff',
  lanterna: '#b01a22',
  clara: '#48252b',
  led: '#e0352c',
  refletor: '#cc2028',
  pisca: '#dfe6ee',
  piscaDireita: '#dfe6ee',
  piscaTras: '#48252b',
  piscaTrasDireita: '#48252b',
  espelho: '#a9b6c4',
  pneu: '#1b1e23',
  aro: '#2c323b',
  raio: '#ccd2d9',
  placa: '#f4f5f3',
  azul: '#1c3f94',
  emblema: '#eef1f4',
};
/** o que brilha ou é plano não ganha sombra */
const LISAS = new Set<Tinta>(['drl', 'led', 'placa', 'azul', 'emblema', 'farol', 'celula', 'raio', 'aro']);

export interface Luzes {
  farol: boolean;
  freio: boolean;
  /** -1 seta para a esquerda, 1 para a direita, 0 apagada (já piscando) */
  seta: number;
}

/** As rodas vão no mesmo desenho do carro: 1 e 2 na frente, 3 e 4 atrás, as ímpares do lado esquerdo */
const RODAS = /* glsl */ `
  attribute vec4 aPonto, aDirecao;
  uniform float uGiro, uVolante;
  vec2 virar(vec2 p, float a) { float c = cos(a), s = sin(a); return vec2(c * p.x - s * p.y, s * p.x + c * p.y); }
  vec3 girar(vec3 p, float roda) {
    if (roda > .5) p.yz = virar(p.yz, uGiro);
    if (roda > .5 && roda < 2.5) p.zx = virar(p.zx, uVolante);
    return p;
  }
  vec3 noCarro(vec3 p, float roda) {
    p = girar(p / ${ESCALA}., roda);
    return roda > .5 ? p + vec3(mod(roda, 2.) > .5 ? ${BITOLA} : -${BITOLA}, ${RAIO_RODA}, roda < 2.5 ? ${ENTRE_EIXOS / 2} : -${ENTRE_EIXOS / 2}) : p;
  }`;
const FIM = '\n#include <colorspace_fragment>\n';

export class City {
  readonly grupo = new Group();
  private rodas = { uGiro: { value: 0 }, uVolante: { value: 0 } };
  private tintas: IUniform<Color[]> = { value: TINTAS.map((t) => new Color(t === 'lataria' ? '#fff' : CORES[t])) };
  private silhueta = { value: new Color() };
  /** a cor do traço, conforme o que está embaixo dele: a lataria, uma parte escura ou uma clara */
  private traco: IUniform<Color[]> = { value: [new Color(), new Color('#8e9aa9'), new Color('#5a6573')] };
  private pintura: Pintura | null = null;
  private noite = false;

  static async carregar(arquivo: string): Promise<City> {
    const r = await fetch(arquivo);
    if (!r.ok) throw new Error(`${arquivo}: ${r.status}`);
    const c = new City();
    c.montar(await r.arrayBuffer());
    return c;
  }

  private montar(b: ArrayBuffer) {
    const [meia, meio, roda, casca] = lerPartes(b);
    const faces = new Faces();
    const tracos = new Tracos();
    const silhueta = new Faces();
    for (const espelhar of [false, true]) {
      faces.por(meia, espelhar);
      tracos.por(meia, espelhar);
      silhueta.por(casca, espelhar);
    }
    faces.por(meio);
    tracos.por(meio);
    for (let k = 1; k <= 4; k++) {
      faces.por(roda, false, k);
      tracos.por(roda, false, k);
      silhueta.por(roda, false, k, TINTAS.indexOf('pneu'));
    }
    const malha = (g: BufferGeometry, m: ShaderMaterial, ordem: number) => {
      const o = new Mesh(g, m);
      o.frustumCulled = false;
      o.renderOrder = ORDEM.carro + ordem;
      this.grupo.add(o);
    };
    malha(silhueta.fim(), this.matSilhueta(), 0);
    malha(faces.fim(), this.matFaces(), 0.1);
    malha(tracos.fim(), this.matTracos(), 0.2);
    this.luzes({ farol: false, freio: false, seta: 0 });
  }

  /** cada face tem uma cor chapada, com três tons conforme o lado para onde ela olha */
  private matFaces() {
    return new ShaderMaterial({
      uniforms: { ...this.rodas, uTintas: this.tintas },
      vertexShader: /* glsl */ `
        ${RODAS}
        uniform vec3 uTintas[${TINTAS.length}];
        varying vec3 vN;
        flat varying vec3 vCor;
        flat varying float vVolume;
        void main() {
          float roda = floor(aPonto.w / 32.);
          int t = int(aPonto.w - roda * 32. + .5);
          vCor = uTintas[t];
          vVolume = ${[...LISAS].map((t) => `t == ${TINTAS.indexOf(t)}`).join(' || ')} ? 0. : 1.;
          vN = girar(aDirecao.xyz, roda);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(noCarro(aPonto.xyz, roda), 1.);
        }`,
      fragmentShader: /* glsl */ `
        varying vec3 vN;
        flat varying vec3 vCor;
        flat varying float vVolume;
        void main() {
          float l = normalize(vN).y, w = fwidth(l) * .7 + .004;
          float tom = .62 + .2 * smoothstep(-.15 - w, -.15 + w, l) + .18 * smoothstep(.62 - w, .62 + w, l);
          gl_FragColor = vec4(vCor * mix(1., tom, vVolume), 1.);
          ${FIM}
        }`,
    });
  }

  private matSilhueta() {
    return new ShaderMaterial({
      uniforms: { ...this.rodas, uTela, uPonto, uCor: this.silhueta },
      side: BackSide,
      vertexShader: /* glsl */ `
        ${RODAS}
        uniform vec2 uTela;
        uniform float uPonto;
        void main() {
          float roda = floor(aPonto.w / 32.);
          vec4 v = modelViewMatrix * vec4(noCarro(aPonto.xyz, roda), 1.);
          // quantos pontos da tela cada metro do carro ocupa
          float e = length(modelMatrix[0].xyz) / (uPonto * length(v.xyz));
          gl_Position = projectionMatrix * v;
          vec2 n = (projectionMatrix * vec4(mat3(modelViewMatrix) * girar(aDirecao.xyz, roda), 0.)).xy * uTela;
          gl_Position.xy += n / max(length(n), 1e-4) * mix(1.1, 2.1, smoothstep(15., 130., e)) * 2. / uTela * gl_Position.w;
        }`,
      fragmentShader: `uniform vec3 uCor; void main() { gl_FragColor = vec4(uCor, 1.); ${FIM} }`,
    });
  }

  /** os traços têm espessura em pontos da tela; com o carro pequeno, os mais finos somem para não virar borrão */
  private matTracos() {
    return new ShaderMaterial({
      uniforms: { ...this.rodas, uTela, uPonto, uNitidez, uTraco: this.traco },
      ...mistura,
      depthTest: true,
      side: DoubleSide,
      vertexShader: /* glsl */ `
        ${RODAS}
        uniform vec2 uTela;
        uniform float uPonto, uNitidez;
        uniform vec3 uTraco[3];
        varying float vL, vA;
        flat varying float vMeia;
        flat varying vec3 vCor;
        void main() {
          float roda = floor(aPonto.w / 32.), tipo = aPonto.w - roda * 32., forca = floor(tipo / 4.);
          vCor = uTraco[int(tipo - forca * 4. + .5)];
          vec4 v = modelViewMatrix * vec4(noCarro(aPonto.xyz, roda), 1.);
          float d = length(v.xyz), k = length(modelMatrix[0].xyz), e = k / (uPonto * d);
          v.xyz *= 1. - .014 * k / d; // um pouco na frente da lataria
          vec4 c = projectionMatrix * v, c2 = projectionMatrix * vec4(v.xyz + mat3(modelViewMatrix) * girar(aDirecao.xyz, roda) * .02, 1.);
          vec2 t = (c2.xy / c2.w - c.xy / c.w) * uTela;
          t /= max(length(t), 1e-6);
          float perto = smoothstep(40., 170., e), meia;
          if (forca < .5) { meia = mix(.5, .95, perto); vA = smoothstep(6., 16., e); }
          else if (forca < 1.5) { meia = mix(.4, .7, perto); vA = smoothstep(20., 42., e) * .92; }
          else if (forca < 2.5) { meia = mix(.35, .5, perto); vA = smoothstep(46., 90., e) * .85; }
          else { meia = mix(.45, .75, perto); vA = smoothstep(20., 60., e) * .42; }
          vMeia = meia * uNitidez;
          vL = sign(aDirecao.w) * (vMeia + .8);
          c.xy += vec2(-t.y, t.x) * vL / uNitidez * 2. / uTela * c.w;
          gl_Position = vA < .01 ? vec4(2., 2., 2., 1.) : c;
        }`,
      fragmentShader: /* glsl */ `
        varying float vL, vA;
        flat varying float vMeia;
        flat varying vec3 vCor;
        void main() {
          gl_FragColor = vec4(vCor, vA * clamp(vMeia + .5 - abs(vL), 0., 1.));
          ${FIM}
        }`,
    });
  }

  private tinta(t: Tinta) {
    return this.tintas.value[TINTAS.indexOf(t)];
  }

  pintar(p: Pintura) {
    this.pintura = p;
    this.colorir();
  }
  usarCores(noite: boolean) {
    this.noite = noite;
    this.colorir();
  }
  private colorir() {
    if (!this.pintura) return;
    const c = this.tinta('lataria').set(this.pintura.cor);
    const clara = 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b > 0.12;
    // traço escuro em carro claro, e claro em carro escuro
    this.traco.value[0].copy(clara ? new Color('#262d38') : c.clone().lerp(new Color('#ffffff'), 0.36));
    this.silhueta.value.set(this.noite ? '#c6ceda' : '#1a2029');
  }

  luzes(l: Luzes) {
    this.tinta('led').set(l.freio ? '#ff5a45' : l.farol ? '#ff4436' : CORES.led);
    this.tinta('lanterna').set(l.freio ? '#ee1c22' : CORES.lanterna);
    this.tinta('farol').set(l.farol ? '#ffffff' : CORES.farol);
    this.tinta('celula').set(l.farol ? '#fff3cf' : CORES.celula);
    const ambar = '#ffa21f';
    this.tinta('pisca').set(l.seta < 0 ? ambar : CORES.pisca);
    this.tinta('piscaTras').set(l.seta < 0 ? ambar : CORES.piscaTras);
    this.tinta('piscaDireita').set(l.seta > 0 ? ambar : CORES.piscaDireita);
    this.tinta('piscaTrasDireita').set(l.seta > 0 ? ambar : CORES.piscaTrasDireita);
  }

  /** `distancia` andada em metros e `volante` em radianos na roda (positivo para a esquerda) */
  rodar(distancia: number, volante: number) {
    this.rodas.uGiro.value = (this.rodas.uGiro.value + distancia / RAIO_RODA) % (Math.PI * 2);
    this.rodas.uVolante.value = volante;
  }
}

/* ---------- o arquivo ---------- */

interface Parte {
  pos: Int16Array;
  nor: Int8Array;
  idx: Uint16Array;
  pontos: Int16Array;
  tracos: Uint16Array;
}

function lerPartes(b: ArrayBuffer): Parte[] {
  let p = 0;
  const pular = (bytes: number) => {
    const aqui = p;
    p += Math.ceil(bytes / 4) * 4;
    return aqui;
  };
  const par = () => new Uint32Array(b, pular(8), 2);
  return Array.from({ length: 4 }, () => {
    const [v, i] = par();
    const pos = new Int16Array(b, pular(v * 8), v * 4);
    const nor = new Int8Array(b, pular(v * 4), v * 4);
    const idx = new Uint16Array(b, pular(i * 2), i);
    const [n, t] = par();
    return { pos, nor, idx, pontos: new Int16Array(b, pular(n * 8), n * 4), tracos: new Uint16Array(b, pular(t * 2), t) };
  });
}

/** A roda da direita é a da esquerda virada de costas; o lado direito do carro é o esquerdo no espelho */
const virada = (roda: number) => (roda && roda % 2 === 0 ? -1 : 1);

class Faces {
  private pos: number[] = [];
  private nor: number[] = [];
  private idx: number[] = [];
  por({ pos, nor, idx }: Parte, espelhar = false, roda = 0, so = -1) {
    const v0 = this.pos.length / 4;
    const g = virada(roda);
    const e = espelhar ? -1 : 1;
    for (let i = 0; i < pos.length; i += 4) {
      const t = espelhar ? (NO_ESPELHO[pos[i + 3]] ?? pos[i + 3]) : pos[i + 3];
      this.pos.push(pos[i] * g * e, pos[i + 1], pos[i + 2] * g, t + roda * 32);
      this.nor.push(nor[i] * g * e, nor[i + 1], nor[i + 2] * g, 0);
    }
    for (let i = 0; i < idx.length; i += 3) {
      if (so >= 0 && pos[idx[i] * 4 + 3] !== so) continue;
      this.idx.push(v0 + idx[i], v0 + idx[i + (espelhar ? 2 : 1)], v0 + idx[i + (espelhar ? 1 : 2)]);
    }
  }
  fim() {
    return geometria(this.pos, this.nor, this.idx);
  }
}

class Tracos {
  private pos: number[] = [];
  private dir: number[] = [];
  private idx: number[] = [];
  private a = new Vector3();
  private b = new Vector3();
  por({ pontos, tracos }: Parte, espelhar = false, roda = 0) {
    const g = virada(roda);
    const e = espelhar ? -1 : 1;
    let ini = 0;
    const em = (i: number, v: Vector3) => v.set(pontos[i * 4] * g * e, pontos[i * 4 + 1], pontos[i * 4 + 2] * g);
    const [p, q] = [new Vector3(), new Vector3()];
    for (const n of tracos) {
      const par = (i: number, d: Vector3) => {
        em(i, p);
        for (const lado of [-127, 127]) {
          this.pos.push(p.x, p.y, p.z, pontos[i * 4 + 3] + roda * 32);
          this.dir.push(d.x * 127, d.y * 127, d.z * 127, lado);
        }
        return this.pos.length / 4 - 2;
      };
      let antes = -1;
      for (let i = ini; i < ini + n; i++) {
        const [tem, vem] = [i > ini, i < ini + n - 1];
        if (tem) this.a.copy(em(i, p)).sub(em(i - 1, q)).normalize();
        if (vem) this.b.copy(em(i + 1, q)).sub(em(i, p)).normalize();
        // na quina viva, um lado termina e o outro começa
        const quina = tem && vem && this.a.dot(this.b) < 0.75;
        const meio = tem && vem ? this.a.clone().add(this.b).normalize() : (tem ? this.a : this.b).clone();
        const chega = tem ? par(i, quina ? this.a.clone() : meio) : -1;
        if (tem) this.idx.push(antes, antes + 1, chega, chega, antes + 1, chega + 1);
        antes = !vem ? -1 : quina || !tem ? par(i, quina ? this.b.clone() : meio) : chega;
      }
      ini += n;
    }
  }
  fim() {
    return geometria(this.pos, this.dir, this.idx);
  }
}

function geometria(pos: number[], dir: number[], idx: number[]) {
  const g = new BufferGeometry();
  g.setAttribute('aPonto', new BufferAttribute(new Int16Array(pos), 4));
  g.setAttribute('aDirecao', new BufferAttribute(new Int8Array(dir), 4, true));
  g.setIndex(new BufferAttribute(pos.length / 4 > 65535 ? new Uint32Array(idx) : new Uint16Array(idx), 1));
  return g;
}
