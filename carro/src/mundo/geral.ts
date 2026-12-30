/** A cidade vista do alto: as ruas principais, em linhas que não afinam com a distância. */
import { Color, DoubleSide, Group, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, PlaneGeometry, ShaderMaterial } from 'three';
import type { Tracado } from '../rota/perguntas.ts';
import type { Tema } from './cores.ts';
import { comuns, mistura, uMapa, uPonto } from './materiais.ts';
import { ORDEM } from './ordem.ts';

const noPapel = { depthTest: false, depthWrite: false, side: DoubleSide } as const;

/** cada pedaço de rua é um retângulo esticado entre dois pontos */
const linha = (largura: number, some: number) =>
  new ShaderMaterial({
    uniforms: { uMapa, uPonto, uCor: { value: new Color() }, uBorda: comuns.uFundo, uLargura: { value: largura }, uSome: { value: some } },
    vertexShader: /* glsl */ `
      attribute vec4 aTrecho; // x1, y1, x2, y2
      uniform float uPonto, uLargura, uSome;
      varying float vL, vA;
      void main() {
        vec2 a = aTrecho.xy, b = aTrecho.zw, d = b - a;
        float l = max(length(d), .01); d /= l;
        vec2 c = position.x > 0. ? b : a;
        float m = uPonto * length((modelViewMatrix * vec4(c.x, 0., -c.y, 1.)).xyz); // metros por ponto da tela
        float meia = max(4., uLargura * m);
        c += d * sign(position.x) * meia * .5 + vec2(d.y, -d.x) * position.z * meia;
        vL = position.z; vA = 1. - smoothstep(uSome * .6, uSome, m);
        gl_Position = vA < .01 ? vec4(2., 2., 2., 1.) : projectionMatrix * modelViewMatrix * vec4(c.x, 0., -c.y, 1.);
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uCor, uBorda;
      uniform float uMapa;
      varying float vL, vA;
      void main() {
        float b = fwidth(vL);
        // some misturando com o fundo, e não ficando transparente: senão cada emenda da rua aparece mais forte
        gl_FragColor = vec4(mix(uBorda, uCor, vA * (1. - smoothstep(.62, .62 + b, abs(vL)))), smoothstep(0., .3, uMapa));
        #include <colorspace_fragment>
      }`,
    ...mistura,
    ...noPapel,
  });

export class Geral {
  readonly grupo = new Group();
  // largura em pontos da tela, e a partir de quantos metros por ponto a rua deixa de aparecer
  private ruas = [linha(1.9, 1e9), linha(1.35, 70), linha(1.05, 34), linha(0.8, 17)];

  constructor() {
    // o papel só cobre o 3D quase no fim da subida; as ruas e o caminho entram antes
    const fundo = new ShaderMaterial({
      uniforms: { uMapa, uCor: comuns.uFundo },
      vertexShader: 'void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: 'uniform vec3 uCor; uniform float uMapa; void main() { gl_FragColor = vec4(uCor, uMapa * uMapa * uMapa); \n#include <colorspace_fragment>\n }',
      ...mistura,
      ...noPapel,
    });
    this.por(new Mesh(new PlaneGeometry(900000, 900000).rotateX(-Math.PI / 2), fundo), 0);
    this.grupo.visible = false;
  }
  private por(m: Mesh, ordem: number) {
    m.renderOrder = ORDEM.mapa + ordem;
    m.frustumCulled = false;
    this.grupo.add(m);
  }

  porRuas(t: Tracado) {
    const forma = new PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
    // as menores primeiro, para as grandes ficarem por cima
    [3, 2, 1, 0].forEach((c) => {
      const g = new InstancedBufferGeometry();
      g.setAttribute('position', forma.attributes.position);
      g.setIndex(forma.index);
      g.setAttribute('aTrecho', new InstancedBufferAttribute(t[c], 4));
      g.instanceCount = t[c].length / 4;
      this.por(new Mesh(g, this.ruas[c]), 2 + (3 - c) * 0.1);
    });
  }

  usarTema(t: Tema) {
    this.ruas.forEach((r, i) => r.uniforms.uCor.value.set(t.doAlto[i]));
  }
}
