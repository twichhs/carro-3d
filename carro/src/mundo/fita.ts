/** A rota desenhada no chão: uma fita azul na faixa do carro, que fica âmbar perto do radar. */
import { BufferAttribute, BufferGeometry, Color, DoubleSide, GreaterDepth, Group, LessEqualDepth, Mesh, ShaderMaterial, Vector3 } from 'three';
import type { Rota } from '../rota/montar.ts';
import { comuns, mistura, uMapa, uPonto } from './materiais.ts';
import { ORDEM } from './ordem.ts';

const VERTICE = /* glsl */ `
  attribute vec4 aLado; // para a direita (x, z), qual borda, metros desde a partida
  uniform float uPonto, uLargura, uMinimo;
  varying float vS, vL, vD, vMeia;
  void main() {
    vec4 c = modelViewMatrix * vec4(position, 1.);
    float meia = max(uLargura, uMinimo * uPonto * length(c.xyz));
    vec4 v = modelViewMatrix * vec4(position.x + aLado.x * aLado.z * meia, position.y, position.z + aLado.y * aLado.z * meia, 1.);
    vS = aLado.w; vL = aLado.z; vD = length(v.xyz); vMeia = meia;
    gl_Position = projectionMatrix * v;
    PUXAR
  }`;

/** Na conta de quem está na frente, a fita vale como se estivesse 45 cm acima da pista: pequenas diferenças de altura não a escondem */
const PUXAR_PARA_CIMA = /* glsl */ `
    // no mesmo raio de visão, o ponto 45 cm mais alto está esta fração mais perto da câmera
    vec4 perto = projectionMatrix * vec4(v.xyz * (1. - min(.45 / max(cameraPosition.y - position.y, .3), .6)), 1.);
    gl_Position.z = perto.z / perto.w * gl_Position.w;`;

/** `alta`: em viaduto, com profundidade. `escondida`: só a parte que um prédio tapa, bem apagada */
const naRua = (alta: boolean, escondida = false) =>
  new ShaderMaterial({
    uniforms: { ...comuns, uMapa, uLargura: { value: 1.35 }, uMinimo: { value: 2.8 }, uS: { value: 0 }, uForca: { value: escondida ? 0.3 : 1 }, uRadar: { value: new Vector3(-1, -1, 0) }, uCor: { value: new Color('#2f7dff') } },
    vertexShader: VERTICE.replace('PUXAR', alta ? PUXAR_PARA_CIMA : ''),
    fragmentShader: /* glsl */ `
      uniform float uS, uAlcance, uAltura, uMapa, uForca;
      uniform vec3 uRadar, uCor, uFundo;
      varying float vS, vL, vD, vMeia;
      void main() {
        float adiante = vS - uS;
        if (adiante < 1.) discard;
        float b = fwidth(vL) * 1.2 + .001, a = (1. - smoothstep(1. - b, 1., abs(vL))) * smoothstep(1., 5., adiante);
        vec3 c = uCor;
        // trecho do radar: âmbar dentro do limite, vermelho acima dele
        float no = smoothstep(uRadar.x - 6., uRadar.x + 6., vS) * (1. - smoothstep(uRadar.y - 1., uRadar.y + 1., vS));
        c = mix(c, mix(vec3(.93, .36, .012), vec3(.88, .035, .03), uRadar.z), no);
        float k = sqrt(max(vD * vD - uAltura * uAltura, 0.)) / uAlcance; c = mix(c, uFundo, (1. - exp(-k * k * 3.2)) * .45);
        gl_FragColor = vec4(c, a * uForca * (1. - smoothstep(.3, .7, uMapa)));
        #include <colorspace_fragment>
      }`,
    ...mistura,
    depthTest: alta || escondida,
    depthFunc: escondida ? GreaterDepth : LessEqualDepth,
    depthWrite: false,
    side: DoubleSide,
  });
const matNoChao = naRua(false);
const matNoAlto = naRua(true);
const matEscondida = naRua(false, true);

const doMapa = (cor: string, borda: string, largura: number) =>
  new ShaderMaterial({
    uniforms: { uPonto, uMapa, uLargura: { value: 2 }, uMinimo: { value: largura }, uCor: { value: new Color(cor) }, uBorda: { value: new Color(borda) }, uS: { value: -1 } },
    vertexShader: VERTICE.replace('PUXAR', ''),
    fragmentShader: /* glsl */ `
      uniform vec3 uCor, uBorda;
      uniform float uMapa, uS;
      varying float vS, vL;
      void main() {
        if (vS < uS) discard;
        float b = fwidth(vL), a = 1. - smoothstep(1. - b, 1., abs(vL));
        // entra logo no começo da subida: o caminho nunca fica fraco
        gl_FragColor = vec4(mix(uCor, uBorda, smoothstep(.62, .62 + b, abs(vL))), a * smoothstep(0., .25, uMapa));
        #include <colorspace_fragment>
      }`,
    ...mistura,
    depthTest: false,
    depthWrite: false,
    side: DoubleSide,
  });
const matEscolhida = doMapa('#3b86ff', '#0c2f7a', 4.2);
const matOutra = doMapa('#8c98ab', '#3d4655', 3.2);

/** duas bordas por ponto; `pula` afina a linha, para a vista do alto */
function tira(r: Rota, pula: number, quais?: (i: number) => boolean): BufferGeometry | null {
  const { linha: l, s } = r;
  const idx: number[] = [];
  const usados: number[] = [];
  for (let i = 0; i < s.length; i += pula) usados.push(i);
  if (usados.at(-1) !== s.length - 1) usados.push(s.length - 1);
  const pos = new Float32Array(usados.length * 6);
  const lado = new Float32Array(usados.length * 8);
  usados.forEach((i, k) => {
    const [a, b] = [Math.max(0, i - 1), Math.min(s.length - 1, i + 1)];
    const [dx, dy] = [l[b * 3] - l[a * 3], l[b * 3 + 1] - l[a * 3 + 1]];
    const d = Math.hypot(dx, dy) || 1;
    const [x, y, h] = [l[i * 3], l[i * 3 + 1], l[i * 3 + 2]];
    pos.set([x, h, -y, x, h, -y], k * 6);
    // direita de quem anda para (dx, dy) é (dy, −dx); no mundo 3D o norte é −z
    lado.set([dy / d, dx / d, -1, s[i], dy / d, dx / d, 1, s[i]], k * 8);
    if (k && (!quais || quais(i))) idx.push(k * 2 - 2, k * 2 - 1, k * 2, k * 2, k * 2 - 1, k * 2 + 1);
  });
  if (!idx.length) return null;
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(pos, 3));
  g.setAttribute('aLado', new BufferAttribute(lado, 4));
  g.setIndex(new BufferAttribute(new Uint32Array(idx), 1));
  return g;
}

export class Fitas {
  readonly grupo = new Group();
  private naRua: Mesh[] = [];
  private noMapa: Mesh[] = [];

  /** Mostra as rotas; a escolhida vai também para o chão da cidade */
  mostrar(rotas: Rota[], escolhida: number) {
    this.limpar();
    rotas.forEach((r, i) => {
      const certa = i === escolhida;
      const g = tira(r, r.s.length > 8000 ? 6 : 3)!;
      const m = new Mesh(g, certa ? matEscolhida : matOutra);
      m.renderOrder = ORDEM.mapa + (certa ? 4 : 3);
      m.frustumCulled = false;
      this.noMapa.push(m);
      this.grupo.add(m);
      if (!certa) return;
      for (const [alta, mat, ordem] of [
        [false, matNoChao, ORDEM.rota],
        [true, matNoAlto, ORDEM.rotaAlta],
        [null, matEscondida, ORDEM.rotaEscondida],
      ] as const) {
        // os primeiros metros da rampa entram nas duas: a do chão some embaixo da pista elevada
        const h = (i: number) => r.linha[i * 3 + 2];
        const subiu = (i: number) => {
          for (let k = Math.max(0, i - 6); k <= Math.min(r.s.length - 1, i + 6); k++) if (Math.abs(h(k)) > 0.01) return true;
          return false;
        };
        const t = tira(r, 1, alta === null ? (i) => h(i) > -0.35 : alta ? subiu : (i) => h(i) <= 0.35);
        if (!t) continue;
        const f = new Mesh(t, mat);
        f.renderOrder = ordem;
        f.frustumCulled = false;
        this.naRua.push(f);
        this.grupo.add(f);
      }
    });
  }

  /** `s`: quanto já se andou; `radar`: começo e fim do trecho vigiado, e se está acima do limite */
  atualizar(dt: number, s: number, radar: { de: number; ate: number; acima: boolean } | null) {
    for (const m of [matNoChao, matNoAlto, matEscondida]) {
      m.uniforms.uS.value = s;
      const u = m.uniforms.uRadar.value as Vector3;
      if (radar) u.set(radar.de, radar.ate, u.z + ((radar.acima ? 1 : 0) - u.z) * Math.min(1, dt * 8));
      else u.set(-1, -1, 0);
    }
    matEscolhida.uniforms.uS.value = s - 1;
    for (const f of this.naRua) f.visible = uMapa.value < 0.99;
    for (const f of this.noMapa) f.visible = uMapa.value > 0.01;
  }

  limpar() {
    for (const m of [...this.naRua, ...this.noMapa]) {
      this.grupo.remove(m);
      m.geometry.dispose();
    }
    this.naRua = [];
    this.noMapa = [];
  }
}
