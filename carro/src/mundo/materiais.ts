/** Os materiais da cidade: cor chapada e traço, sem luz, sem textura e sem céu. */
import { Color, CustomBlending, DoubleSide, OneMinusSrcAlphaFactor, ShaderMaterial, SrcAlphaFactor, Vector2, Vector3, Vector4, type IUniform } from 'three';
import { ESCALA, FACE, FOLGA_LADO } from './bloco.ts';
import type { Tema } from './cores.ts';
import { LINHA, MARCA } from './pintura.ts';

const cor = () => ({ value: new Color() });

/** quantos metros vale um ponto da tela, a um metro da câmera; o mundo atualiza a cada quadro */
export const uPonto = { value: 0.001 };
/** 0 na rua, 1 na vista do alto */
export const uMapa = { value: 0 };
/** pontos da tela para cada ponto de CSS: o traço tem a mesma espessura em qualquer aparelho */
export const uNitidez = { value: 1 };
/** largura e altura da tela, em pontos de CSS */
export const uTela = { value: new Vector2(1, 1) };

/** quantos prédios podem virar só contorno ao mesmo tempo */
export const ABERTOS = 10;
const TIPOS = Object.keys(LINHA).length;

/** Valores que todos os materiais compartilham: mudar aqui muda a cidade inteira */
export const comuns = {
  uPonto,
  uNitidez,
  /** até onde a cidade está montada, em metros */
  uAlcance: { value: 900 },
  /** altura da câmera: a névoa conta só a distância pelo chão, senão de cima a cidade inteira some */
  uAltura: { value: 0 },
  /** por quanto multiplicar a altura dos prédios: mais baixos, eles não tapam a rua */
  uPredios: { value: 1 },
  /** no modo leve, os prédios vão baixando até sumir a esta distância, em metros, deste ponto */
  uPerto: { value: 1e6 },
  uPertoDe: { value: new Vector2() },
  /** a grossura dos traços; 1 é a normal */
  uTracoPredios: { value: 1 },
  uTracoRuas: { value: 1 },
  uFundo: cor(),
  uRua: cor(),
  uAvenida: cor(),
  uContorno: cor(),
  uParedeA: cor(),
  uParedeB: cor(),
  uTeto: cor(),
  uQuina: cor(),
  uBranca: cor(),
  uAmarela: cor(),
  /** a cor de cada tipo de linha */
  uTintas: { value: Array.from({ length: TIPOS }, () => new Color()) },
  /** prédios que tapam o carro e viram só contorno: bloco (x, z), número e quanto já abriu */
  uAbertos: { value: Array.from({ length: ABERTOS }, () => new Vector4(0, 0, -1, 0)) },
  /** onde o carro está, com a altura */
  uCarro: { value: new Vector3() },
} satisfies Record<string, IUniform>;

export function usarTema(t: Tema) {
  comuns.uTracoPredios.value = t.traco.predios;
  comuns.uTracoRuas.value = t.traco.ruas;
  comuns.uFundo.value.set(t.fundo);
  comuns.uRua.value.set(t.rua);
  comuns.uAvenida.value.set(t.avenida);
  comuns.uContorno.value.set(t.contorno);
  comuns.uParedeA.value.set(t.parede[0]);
  comuns.uParedeB.value.set(t.parede[1]);
  comuns.uTeto.value.set(t.teto);
  comuns.uQuina.value.set(t.quina);
  comuns.uBranca.value.set(t.branca);
  comuns.uAmarela.value.set(t.amarela);
  const L = LINHA;
  comuns.uTintas.value.forEach((c) => c.set(t.branca));
  for (const k of [L.amarela, L.amarelaTracejada, L.amarelaDupla]) comuns.uTintas.value[k].set(t.amarela);
  for (const k of [L.ciclofaixa, L.ciclovia]) comuns.uTintas.value[k].set(t.bicicleta);
  comuns.uTintas.value[L.trilho].set(t.trilho);
  comuns.uTintas.value[L.contorno].set(t.contorno);
}

export const BASE = /* glsl */ `
  uniform vec3 uFundo, uRua, uAvenida, uContorno, uParedeA, uParedeB, uTeto, uQuina, uBranca, uAmarela, uCarro;
  uniform float uAlcance, uAltura, uNitidez, uPonto;
  /** tudo se dissolve no fundo antes de o mapa montado acabar */
  float longe(float d) { return smoothstep(.45, 1., sqrt(max(d * d - uAltura * uAltura, 0.)) / uAlcance); }
  /** viaduto acima do carro: 1 quando ele deve ficar transparente, para a rua de baixo aparecer */
  float acima(vec3 p) { return smoothstep(2., 4.5, p.y - uCarro.y) * (1. - smoothstep(110., 190., distance(p.xz, uCarro.xz))); }
`;

/**
 * O traço mora dentro da face: `b` diz quanto falta para cada beirada, e a conta por ponto da tela
 * deixa a linha com a mesma espessura de perto e de longe. Face pequena demais fica sem traço, para não virar borrão.
 */
const QUINA = /* glsl */ `
  float quina(vec4 b, float espessura) {
    vec4 dx = dFdx(b), dy = dFdy(b), g = sqrt(dx * dx + dy * dy), p = b / max(g, vec4(1e-6));
    float e = espessura * uNitidez;
    vec4 k = (1. - smoothstep(e - .5, e + .5, p)) * (1. - smoothstep(.05, .28, g * uNitidez));
    return max(max(k.x, k.y), max(k.z, k.w));
  }
`;
/** um tracejado que se repete a cada 1; de longe, quando já não dá para ver os traços, vira a média deles */
const LISTRA = /* glsl */ `
  float listra(float x, float parte) {
    float w = fwidth(x), f = abs(fract(x) - .5) * 2.;
    return mix(smoothstep(1. - parte - w, 1. - parte + w, f), parte, smoothstep(.3, .8, w));
  }
`;
const FIM = '\n#include <colorspace_fragment>\n';

/**
 * O chão é pintado em camadas, uma por cima da outra, antes dos prédios. O three deixaria tudo que é
 * transparente para o fim; com esta mistura "à mão" cada camada respeita a ordem que eu dei (renderOrder).
 */
export const mistura = { blending: CustomBlending, blendSrc: SrcAlphaFactor, blendDst: OneMinusSrcAlphaFactor } as const;

const material = (o: { vertice: string; fragmento: string; chao?: boolean; transparente?: boolean; doisLados?: boolean }) =>
  new ShaderMaterial({
    uniforms: comuns,
    vertexShader: BASE + o.vertice,
    fragmentShader: BASE + QUINA + LISTRA + o.fragmento,
    depthTest: !o.chao,
    depthWrite: !o.chao && !o.transparente,
    ...(o.doisLados ? { side: DoubleSide } : {}),
    ...(o.transparente ? mistura : {}),
  });

export const matPredios = material({
  vertice: /* glsl */ `
    attribute vec4 aPonto, aBorda;
    uniform vec4 uAbertos[${ABERTOS}];
    uniform float uPredios, uPerto;
    uniform vec2 uPertoDe;
    varying vec4 vBorda;
    varying float vD, vSome;
    flat varying vec3 vCor;
    flat varying float vAberto;
    void main() {
      vSome = smoothstep(uPerto * .7, uPerto, distance((modelMatrix * vec4(aPonto.x, 0., aPonto.z, 1.)).xz, uPertoDe));
      vec4 v = modelViewMatrix * vec4(aPonto.x, aPonto.y * uPredios * (1. - vSome), aPonto.z, 1.);
      vBorda = mod(aBorda, 2.); vD = length(v.xyz);
      vCor = aPonto.w > ${FACE.teto - 0.5} ? uTeto : mix(uParedeA, uParedeB, aPonto.w / 250.);
      vec3 eu = vec3(modelMatrix[3].xz, floor(aBorda.x / 2.) + floor(aBorda.y / 2.) * 128.);
      vAberto = 0.;
      for (int i = 0; i < ${ABERTOS}; i++) if (distance(uAbertos[i].xyz, eu) < .5) vAberto = uAbertos[i].w;
      gl_Position = projectionMatrix * v;
    }`,
  fragmento: /* glsl */ `
    uniform float uTracoPredios;
    varying vec4 vBorda;
    varying float vD, vSome;
    flat varying vec3 vCor;
    flat varying float vAberto;
    void main() {
      if (vSome > .995) discard;
      float k = quina(vBorda, uTracoPredios);
      if (vAberto > 0. && k < .5) {
        // o miolo some num pontilhado de um quarto de segundo; depois ficam só os traços
        vec2 p = mod(gl_FragCoord.xy, 4.);
        if (vAberto > mod(p.x * 5. + p.y * 10. + floor(p.y / 2.) * 3. + floor(p.x / 2.) * 7., 16.) / 16.) discard;
      }
      gl_FragColor = vec4(mix(mix(vCor, uQuina, k), uFundo, max(longe(vD), vSome)), 1.);
      ${FIM}
    }`,
});

/** Viadutos: a pista e a lateral dela. `fantasma` desenha a parte que está acima do carro, transparente. */
const viaduto = (fantasma: boolean) =>
  material({
    doisLados: true,
    transparente: fantasma,
    vertice: /* glsl */ `
      attribute vec4 aPonto, aBorda;
      varying vec4 vBorda;
      varying vec3 vMundo;
      varying float vD;
      flat varying float vFace;
      void main() {
        vec4 v = modelViewMatrix * vec4(aPonto.xyz, 1.);
        vBorda = aBorda; vD = length(v.xyz); vFace = aPonto.w; vMundo = (modelMatrix * vec4(aPonto.xyz, 1.)).xyz;
        gl_Position = projectionMatrix * v;
      }`,
    fragmento: /* glsl */ `
      varying vec4 vBorda;
      varying vec3 vMundo;
      varying float vD;
      flat varying float vFace;
      void main() {
        float f = acima(vMundo);
        if (f ${fantasma ? '<=' : '>'} .004) discard;
        float k = quina(vBorda, 1.3);
        vec3 lado = mix(uParedeA, uParedeB, .35);
        vec3 c = vFace < ${FACE.lateral - 0.5} && gl_FrontFacing ? (vFace < ${FACE.avenida + 0.5} ? uAvenida : uRua) : lado;
        gl_FragColor = vec4(mix(mix(c, uContorno, k), uFundo, longe(vD)), mix(1., mix(.2, .75, k), f));
        ${FIM}
      }`,
  });
export const matViadutos = viaduto(false);
export const matViadutosAcima = viaduto(true);

const rua = (qual: 'uRua' | 'uAvenida') =>
  material({
    chao: true,
    doisLados: true,
    vertice: /* glsl */ `
      attribute vec2 aXZ;
      varying float vD;
      void main() {
        vec4 v = modelViewMatrix * vec4(aXZ.x, 0., aXZ.y, 1.);
        vD = length(v.xyz);
        gl_Position = projectionMatrix * v;
      }`,
    fragmento: /* glsl */ `
      varying float vD;
      void main() { gl_FragColor = vec4(mix(${qual}, uFundo, longe(vD)), 1.); ${FIM} }`,
  });
export const matRuas = rua('uRua');
export const matAvenidas = rua('uAvenida');

/**
 * Como é cada linha: metade da largura em metros; metade da menor largura na tela, em pontos; de quantos em quantos
 * metros o traço se repete e que parte dele é pintada (0 é cheia); e a partir de quantos metros por ponto da tela ela some.
 */
const FEITIO: Record<keyof typeof LINHA, [meia: number, minima: number, passo: number, parte: number, some: number]> = {
  faixa: [0.075, 0.55, 9, 1 / 3, 0.7],
  faixaRapida: [0.09, 0.6, 12, 1 / 3, 0.8],
  cheia: [0.08, 0.55, 0, 1, 0.8],
  continuidade: [0.12, 0.6, 2, 0.5, 0.7],
  amarela: [0.07, 0.55, 0, 1, 0.8],
  amarelaTracejada: [0.075, 0.55, 9, 1 / 3, 0.7],
  amarelaDupla: [0.07, 0.55, 0, 1, 0.8],
  onibus: [0.15, 0.7, 0, 1, 0.9],
  ciclo: [0.08, 0.4, 0, 1, 0.5],
  ciclofaixa: [0.75, 0.3, 0, 1, 1.6],
  ciclovia: [1.1, 0.7, 0, 1, 2.4],
  trilho: [1.25, 0.9, 1.5, 0.22, 3],
  contorno: [0.12, 1.25, 0, 1, 1e6],
  letra: [0.13, 0, 0, 1, 0.2],
  letraFina: [0.075, 0, 0, 1, 0.14],
};
const vetor = (i: number) => {
  const v = (Object.keys(LINHA) as (keyof typeof LINHA)[]).map((k) => FEITIO[k][i].toFixed(4));
  return `float[${v.length}](${v.join(', ')})`;
};

/** Contorno das ruas, trilhos e a pintura: linhas com largura em metros, mas nunca finas demais para a tela */
const traco = (alto: boolean) =>
  material({
    chao: !alto,
    transparente: true,
    doisLados: true,
    vertice: /* glsl */ `
      attribute vec4 aPonto, aLado;
      attribute float aS;
      uniform float uTracoRuas;
      uniform vec3 uTintas[${TIPOS}];
      const float MEIA[${TIPOS}] = ${vetor(0)};
      const float MINIMA[${TIPOS}] = ${vetor(1)};
      const float PASSO[${TIPOS}] = ${vetor(2)};
      const float PARTE[${TIPOS}] = ${vetor(3)};
      const float SOME[${TIPOS}] = ${vetor(4)};
      varying float vD, vS, vA, vL;
      flat varying vec3 vCor;
      flat varying vec2 vPasso;
      void main() {
        int t = int(aPonto.w + .5);
        // metros por ponto da tela
        float m = uPonto * length((modelViewMatrix * vec4(aPonto.xyz, 1.)).xyz);
        // a linha que a tela obriga a engordar fica mais clara na mesma medida
        float meia = max(MEIA[t], MINIMA[t] * m * (t == ${LINHA.contorno} ? uTracoRuas : 1.));
        vA = t == ${LINHA.contorno} ? 1. : min(1., max(.4, MEIA[t] / meia) * uTracoRuas) * (1. - smoothstep(SOME[t] * .45, SOME[t], m));
        vec2 p = aPonto.xz + aLado.xy * ${FOLGA_LADO}. * sign(aLado.z) * meia * ${ESCALA}.;
        vec4 v = modelViewMatrix * vec4(p.x, aPonto.y, p.y, 1.);
        vD = length(v.xyz); vS = aS; vL = sign(aLado.z); vCor = uTintas[t]; vPasso = vec2(PASSO[t], PARTE[t]);
        gl_Position = projectionMatrix * v;
        ${alto ? 'gl_Position.z -= .0004 * gl_Position.w; vA *= 1. - acima((modelMatrix * vec4(aPonto.xyz, 1.)).xyz);' : ''}
        if (vA < .01) gl_Position = vec4(2., 2., 2., 1.);
      }`,
    fragmento: /* glsl */ `
      varying float vD, vS, vA, vL;
      flat varying vec3 vCor;
      flat varying vec2 vPasso;
      void main() {
        float a = vA;
        if (vPasso.x > 0.) {
          float k = listra(vS / vPasso.x, vPasso.y);
          if (vPasso.y < .3) {
            // trilho: os dormentes e, por cima, os dois trilhos
            float w = fwidth(vL), t = 1. - smoothstep(.07, .07 + w, abs(abs(vL) - .6));
            k = max(k * .55, mix(t, .5, smoothstep(.25, .7, w)));
          }
          a *= k;
        }
        if (a < .01) discard;
        gl_FragColor = vec4(mix(vCor, uFundo, longe(vD)), a);
        ${FIM}
      }`,
  });
export const matTracos = traco(false);
export const matTracosAltos = traco(true);

/** Faixas de pedestre, setas, retenções, lombadas e zebrados */
const marca = (alto: boolean) =>
  material({
    chao: !alto,
    transparente: true,
    doisLados: true,
    vertice: /* glsl */ `
      attribute vec4 aPonto;
      attribute vec2 aUv;
      varying float vD, vA;
      varying vec2 vUv;
      flat varying float vTipo;
      void main() {
        vec4 v = modelViewMatrix * vec4(aPonto.xyz, 1.);
        vD = length(v.xyz); vUv = aUv / 256.; vTipo = aPonto.w;
        float some = vTipo == ${MARCA.seta}. ? .38 : .7;
        vA = .95 * (1. - smoothstep(some * .5, some, uPonto * vD));
        gl_Position = projectionMatrix * v;
        ${alto ? 'gl_Position.z -= .0004 * gl_Position.w; vA *= 1. - acima((modelMatrix * vec4(aPonto.xyz, 1.)).xyz);' : ''}
      }`,
    fragmento: /* glsl */ `
      varying float vD, vA;
      varying vec2 vUv;
      flat varying float vTipo;
      void main() {
        float a = vA;
        vec3 c = uBranca;
        if (vTipo < .5) a *= listra(vUv.x / .9, .5);
        else if (vTipo < 1.5) { c = uAmarela; a *= listra((vUv.x + vUv.y) / 1.1, .5); }
        else if (vTipo > 4.5) a *= listra((vUv.x + vUv.y) / 2.4, .3);
        if (a < .01) discard;
        gl_FragColor = vec4(mix(c, uFundo, longe(vD)), a);
        ${FIM}
      }`,
  });
export const matMarcas = marca(false);
export const matMarcasAltas = marca(true);

/** o que fica no nível da rua, e some quando a câmera está dentro de um túnel */
export const doChao = [matRuas, matAvenidas, matTracos, matMarcas];
