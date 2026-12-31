/**
 * Placas de trânsito e nomes de lugares: desenhos chapados, sempre de frente para a câmera.
 * As placas são só as que valem para quem está na rua do carro; os nomes desviam uns dos outros e dos painéis.
 */
import { DoubleSide, Group, InstancedBufferAttribute, InstancedBufferGeometry, DynamicDrawUsage, Mesh, PlaneGeometry, ShaderMaterial, Vector3, type PerspectiveCamera } from 'three';
import { TIPOS } from '../rota/busca.ts';
import { PLACA } from './bloco.ts';
import type { Cidade } from './cidade.ts';
import type { Tema } from './cores.ts';
import { ALCANCE, CANTO, CORPO, LADO_UV, Molde } from './letras.ts';
import { mistura, uNitidez, uPonto, uTela } from './materiais.ts';
import { ORDEM } from './ordem.ts';

/** Que lugares têm o nome escrito: nenhum, os mais conhecidos ou todos */
export type Nomes = 'nenhum' | 'principais' | 'todos';

const FORMA = { letra: 0, retangulo: 1, circulo: 2, octogono: 3, semaforo: 4, poste: 5 } as const;
type Cor = readonly [number, number, number];
const rgb = (h: string): Cor => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)) as unknown as Cor;
const BRANCO = rgb('#ffffff');

/** Uma leva de desenhos repetidos: tudo vai para a tela de uma vez */
class Lote {
  readonly malha: Mesh<InstancedBufferGeometry>;
  private onde: InstancedBufferAttribute;
  private caixa: InstancedBufferAttribute;
  private feitio: InstancedBufferAttribute;
  private medida: InstancedBufferAttribute;
  private cor: InstancedBufferAttribute;
  private borda: InstancedBufferAttribute;
  private vao: InstancedBufferAttribute;
  private n = 0;

  constructor(
    private molde: Molde,
    private cabe: number,
    ordem: number,
  ) {
    const g = new InstancedBufferGeometry();
    const q = new PlaneGeometry(2, 2);
    g.setAttribute('position', q.attributes.position);
    g.setIndex(q.index);
    const novo = (nome: string, n: number, bytes = false) => {
      const a = new InstancedBufferAttribute(bytes ? new Uint8Array(cabe * n) : new Float32Array(cabe * n), n, bytes);
      a.setUsage(DynamicDrawUsage);
      g.setAttribute(nome, a);
      return a;
    };
    this.onde = novo('aOnde', 4); // x, altura, z e quanto falta até o chão (só no poste)
    this.caixa = novo('aCaixa', 4); // meio e metade do tamanho, em unidades do desenho
    this.feitio = novo('aFeitio', 4); // a forma e, na letra, o lugar dela no molde
    this.medida = novo('aMedida', 3); // metros por unidade, e a menor e a maior unidade na tela, em pontos
    this.cor = novo('aCor', 4, true);
    this.borda = novo('aBorda', 4, true);
    this.vao = novo('aVao', 2); // de onde a onde vai a placa inteira, para ela não sair da tela
    this.malha = new Mesh(g, material(molde));
    this.malha.frustumCulled = false;
    this.malha.renderOrder = ordem;
  }

  limpar() {
    this.n = 0;
  }
  /** onde está, o tamanho da unidade e a força: vale para tudo que vier depois */
  private aqui = { x: 0, y: 0, z: 0, metros: 1, de: 1, ate: 1, forca: 1, x1: 0, x2: 0 };
  em(x: number, y: number, z: number, metros: number, de: number, ate: number, forca: number, x1 = 0, x2 = 0) {
    this.aqui = { x, y, z, metros, de, ate, forca, x1, x2 };
    return this;
  }
  private por(forma: number, x: number, y: number, meiaL: number, meiaA: number, u: number, v: number, cor: Cor, borda: Cor, larguraBorda: number, extra = 0) {
    const { n, aqui: a } = this;
    if (n >= this.cabe) return;
    this.n++;
    this.onde.array.set([a.x, a.y, a.z, extra], n * 4);
    this.caixa.array.set([x, y, meiaL, meiaA], n * 4);
    this.feitio.array.set([forma, u, v, 0], n * 4);
    this.medida.array.set([a.metros, a.de, a.ate], n * 3);
    this.cor.array.set([...cor, Math.round(a.forca * 255)], n * 4);
    this.borda.array.set([...borda, larguraBorda], n * 4);
    this.vao.array.set([a.x1, a.x2], n * 2);
  }
  /** `larguraBorda` em centésimos de unidade */
  forma(f: number, x: number, y: number, meiaL: number, meiaA: number, cor: Cor, borda: Cor, larguraBorda: number, extra = 0) {
    this.por(f, x, y, meiaL, meiaA, 0, 0, cor, borda, larguraBorda, extra);
    return this;
  }
  /** uma linha de texto com o meio em x e o pé das letras em y; `t` é a altura da letra, e `contorno` em décimos de ponto */
  texto(s: string, x: number, y: number, t: number, cor: Cor, borda: Cor, contorno = 0) {
    const { molde } = this;
    x -= (molde.medir(s) * t) / 2;
    const meia = (CANTO.lado * t) / 2;
    for (const ch of s) {
      const l = molde.letra(ch);
      if (ch !== ' ') this.por(FORMA.letra, x - CANTO.x * t + meia, y + CANTO.y * t - meia, meia, meia, l.u, l.v, cor, borda, contorno, t);
      x += l.avanco * t;
    }
    return this;
  }
  fim() {
    const g = this.malha.geometry;
    g.instanceCount = this.n;
    this.malha.visible = this.n > 0;
    for (const a of [this.onde, this.caixa, this.feitio, this.medida, this.cor, this.borda, this.vao]) {
      a.clearUpdateRanges();
      a.addUpdateRange(0, this.n * a.itemSize);
      a.needsUpdate = true;
    }
  }
}

const material = (molde: Molde) =>
  new ShaderMaterial({
    uniforms: { uPonto, uNitidez, uTela, uMolde: { value: molde.textura } },
    vertexShader: /* glsl */ `
      attribute vec4 aOnde, aCaixa, aFeitio, aCor, aBorda;
      attribute vec3 aMedida;
      attribute vec2 aVao;
      uniform float uPonto;
      uniform vec2 uTela;
      varying vec2 vP, vUv;
      flat varying vec2 vMeia;
      flat varying vec4 vCor, vBorda;
      flat varying float vForma, vK;
      void main() {
        vec4 c = modelViewMatrix * vec4(aOnde.xyz, 1.);
        // quantos pontos da tela tem uma unidade do desenho
        float k = clamp(aMedida.x / (uPonto * max(-c.z, .1)), aMedida.y, aMedida.z);
        vForma = aFeitio.x; vCor = aCor; vBorda = aBorda; vMeia = aCaixa.zw * k; vP = position.xy * (vMeia + 1.);
        vec2 p = aCaixa.xy * k + vP;
        if (vForma > ${FORMA.poste - 0.5}) {
          // o poste vai do meio da placa até o chão
          if (position.y < 0.) c = modelViewMatrix * vec4(aOnde.x, aOnde.y - aOnde.w, aOnde.z, 1.);
          p = vec2(position.x * 1.5, 0.); vP = p; vMeia = vec2(.7);
        } else if (vForma < .5) {
          vP = position.xy * vMeia; p = aCaixa.xy * k + vP;
          vUv = aFeitio.yz + vec2(position.x * .5 + .5, .5 - position.y * .5) * ${LADO_UV.toFixed(6)};
        }
        vK = vForma < .5 ? aOnde.w * k / ${CORPO}. : k; // na letra: pontos da tela por ponto do molde
        gl_Position = projectionMatrix * c;
        if (aVao.y > aVao.x) {
          // a placa que passaria da beirada da tela volta para dentro
          float x = (gl_Position.x / gl_Position.w * .5 + .5) * uTela.x;
          p.x += max(0., 6. - x - aVao.x * k) - max(0., x + aVao.y * k - uTela.x + 6.);
        }
        gl_Position.xy += p * 2. / uTela * gl_Position.w;
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMolde;
      uniform float uNitidez;
      varying vec2 vP, vUv;
      flat varying vec2 vMeia;
      flat varying vec4 vCor, vBorda;
      flat varying float vForma, vK;
      float caixa(vec2 p, vec2 m, float r) { vec2 q = abs(p) - m + r; return length(max(q, 0.)) + min(max(q.x, q.y), 0.) - r; }
      float cobre(float d) { return clamp(.5 - d * uNitidez, 0., 1.); }
      void main() {
        vec3 c = vCor.rgb;
        float a;
        if (vForma < .5) {
          float d = (.5 - texture2D(uMolde, vUv).r) * ${(ALCANCE * 2).toFixed(1)} * vK, letra = cobre(d), halo = vBorda.a * 25.5;
          a = halo > 0. ? max(letra, cobre(d - halo) * .9) : letra;
          c = halo > 0. ? mix(vBorda.rgb, c, letra) : c;
        } else if (vForma > ${FORMA.poste - 0.5}) a = cobre(abs(vP.x) - vMeia.x);
        else {
          float d;
          if (vForma < 1.5 || vForma > 3.5) d = caixa(vP, vMeia, min(vMeia.x, vMeia.y) * (vForma > 3.5 ? .45 : .3));
          else if (vForma < 2.5) d = length(vP) - vMeia.x;
          else { vec2 q = abs(vP); d = max(max(q.x, q.y), (q.x + q.y) * .7071) - vMeia.x; }
          a = cobre(d);
          c = mix(c, vBorda.rgb, cobre(-d - vBorda.a * 2.55 * vK));
          if (vForma > 3.5) {
            // as três luzes, todas iguais: o app não sabe qual está acesa
            float r = vMeia.x * .52;
            for (int i = 0; i < 3; i++) {
              vec3 luz = i == 0 ? vec3(.93, .30, .28) : i == 1 ? vec3(.96, .72, .22) : vec3(.27, .78, .45);
              c = mix(c, luz, cobre(length(vP - vec2(0., float(1 - i) * vMeia.y * .58)) - r));
            }
          }
        }
        a *= vCor.a;
        if (a < .01) discard;
        gl_FragColor = vec4(c, a);
      }`,
    ...mistura,
    depthTest: false,
    depthWrite: false,
    side: DoubleSide,
  });

/** até quantos metros à frente cada placa aparece */
/** daqui para cima a vista já é de mapa, e as placas somem */
const ALTO = 270;
const ATE: Record<number, number> = { [PLACA.semaforo]: 170, [PLACA.pare]: 90, [PLACA.limite]: 150, [PLACA.rua]: 120, [PLACA.destino]: 260 };
const AZUL = rgb('#1f4fa3');
const VERDE = rgb('#12704a');
const VERMELHO = rgb('#cf2027');
const PRETO = rgb('#14171c');

/** de que cor é o ponto de cada tipo de lugar */
const PONTO: Partial<Record<(typeof TIPOS)[number], string>> = {
  shopping: '#7a5af5',
  loja: '#7a5af5',
  mercado: '#7a5af5',
  hospital: '#e5484d',
  saude: '#e5484d',
  estacao: '#2f7dff',
  aeroporto: '#2f7dff',
  parque: '#2f9e5f',
  estadio: '#2f9e5f',
  comida: '#ee8420',
  posto: '#ee8420',
};
/** até onde o nome aparece e o tamanho da letra, por importância */
const NOME = [
  { ate: 700, letra: 13.5, teto: 20 },
  { ate: 340, letra: 12, teto: 16 },
  // loja fica no térreo: o nome vai na altura de um letreiro, mesmo que o prédio seja alto
  { ate: 190, letra: 11, teto: 7 },
];

type Retangulo = [x1: number, y1: number, x2: number, y2: number];
const cruzam = (a: Retangulo, b: Retangulo) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1];

interface Placa {
  tipo: number;
  x: number;
  y: number;
  z: number;
  /** altura do chão de onde ela sai */
  chao: number;
  forca: number;
  /** metros por unidade do desenho, e a menor e a maior unidade na tela, em pontos */
  medida: [metros: number, de: number, ate: number];
  /** quanto ela ocupa em volta do poste, em unidades */
  caixa: Retangulo;
  linhas: string[];
  /** a seta das placas de saída: -1 esquerda, 1 direita */
  lado: number;
}
interface Nome {
  chave: string;
  x: number;
  y: number;
  z: number;
  linhas: string[];
  cor: Cor;
  letra: number;
  forca: number;
  quer: boolean;
}

/** quebra o nome em até duas linhas parecidas, para ele não atravessar a tela */
function quebrar(nome: string): string[] {
  if (nome.length <= 17) return [nome];
  const p = nome.split(' ');
  let [melhor, onde] = [Infinity, 0];
  for (let i = 1; i < p.length; i++) {
    const m = Math.max(p.slice(0, i).join(' ').length, p.slice(i).join(' ').length);
    if (m < melhor) [melhor, onde] = [m, i];
  }
  return onde ? [p.slice(0, onde).join(' '), p.slice(onde).join(' ')] : [nome];
}

export class Letreiros {
  readonly grupo = new Group();
  nomes: Nomes = 'principais';
  /** partes da tela cobertas por painéis: x1, y1, x2, y2 */
  tampado: () => Retangulo[] = () => [];
  private molde = new Molde();
  private pronto = false;
  private lotePlacas = new Lote(this.molde, 1600, ORDEM.placas);
  private loteNomes = new Lote(this.molde, 2600, ORDEM.nomes);
  private placas: Placa[] = [];
  /** onde as placas estão na tela: os nomes desviam delas */
  private cobertos: Retangulo[] = [];
  private escritos = new Map<string, Nome>();
  private desde = 9;
  private texto = PRETO;
  private textoFraco = PRETO;
  private halo = BRANCO;
  private poste = PRETO;
  /** origem dos desenhos: perto do carro, as contas da placa de vídeo não perdem precisão */
  private origem = new Vector3();
  private v = new Vector3();
  /** de quanto mais longe se veem os semáforos e as saídas */
  private longe = 1;

  constructor() {
    this.grupo.add(this.lotePlacas.malha, this.loteNomes.malha);
    void Molde.pronta().then(() => (this.pronto = true));
  }

  usarTema(t: Tema) {
    [this.texto, this.textoFraco, this.halo, this.poste] = [rgb(t.texto), rgb(t.textoFraco), rgb(t.fundo), rgb(t.noite ? '#7b8699' : '#6b7686')];
    this.desde = 9;
  }

  /** algum nome ainda está aparecendo ou sumindo? */
  get mexendo() {
    for (const n of this.escritos.values()) if (n.quer ? n.forca < 1 : n.forca > 0) return true;
    return false;
  }

  quadro(dt: number, cam: PerspectiveCamera, vista: number, cidade: Cidade, carro: { x: number; z: number; h: number; rumo: number }, naRua: boolean, longe = 1, caminho: () => [x: number, y: number, h: number][] = () => []) {
    this.longe = longe;
    this.grupo.visible = naRua && this.pronto;
    if (!this.grupo.visible) return;
    this.desde += dt;
    const conferir = this.desde > 0.22;
    if (conferir) {
      this.desde = 0;
      const [x, z] = [Math.round(carro.x / 256) * 256, Math.round(carro.z / 256) * 256];
      this.origem.set(x, 0, z);
      this.grupo.position.copy(this.origem);
      this.verPlacas(cam, vista, cidade, carro);
      this.verNomes(cam, vista, cidade, carro, caminho());
    }
    if (conferir) this.desenharPlacas();
    let mudou = conferir;
    for (const [k, n] of this.escritos) {
      const antes = n.forca;
      n.forca = Math.min(1, Math.max(0, n.forca + (n.quer ? dt / 0.25 : -dt / 0.18)));
      if (n.forca !== antes) mudou = true;
      if (!n.quer && n.forca <= 0) this.escritos.delete(k);
    }
    if (mudou) this.desenharNomes();
  }

  /** As placas que valem para quem está nesta rua: à frente e viradas para o carro */
  private verPlacas(cam: PerspectiveCamera, vista: number, cidade: Cidade, carro: { x: number; z: number; h: number; rumo: number }) {
    const alto = vista - carro.h;
    this.placas = [];
    this.cobertos = [];
    if (alto > ALTO) return;
    const [fx, fz] = [Math.sin(carro.rumo), -Math.cos(carro.rumo)];
    const ate = (tipo: number) => ATE[tipo] * (tipo === PLACA.semaforo || tipo === PLACA.destino ? this.longe : 1);
    const boas: { tipo: number; x: number; z: number; h: number; texto: string; d: number }[] = [];
    for (const { x: bx, z: bz, e } of cidade.escritos(carro.x, carro.z, ate(PLACA.destino) + 10)) {
      const p = e.placas;
      for (let i = 0, n = 0; i < p.length; i += 5, n++) {
        const [tipo, h, g] = [p[i], p[i + 3], p[i + 4]];
        const [x, z] = [bx + p[i + 1], bz + p[i + 2]];
        const [dx, dz] = [x - carro.x, z - carro.z];
        const f = dx * fx + dz * fz;
        if (f < 2 || f > ate(tipo) || Math.abs(dx * -fz + dz * fx) > 16 + f * 0.3 || Math.abs(h - carro.h) > 5) continue;
        if (fx * Math.cos(g) - fz * Math.sin(g) < 0.72) continue; // virada para outra rua
        boas.push({ tipo, x, z, h, texto: e.textos[n], d: f });
      }
    }
    boas.sort((a, b) => a.d - b.d);
    const vistas = new Set<string>();
    const ocupados: Retangulo[] = [];
    for (const { tipo, x, z, h, texto, d } of boas) {
      // a mesma placa dos dois lados da rua, ou repetida no canteiro: basta uma
      const igual = `${tipo}|${texto}|${Math.round(d / (tipo === PLACA.semaforo ? 14 : 40))}`;
      if (vistas.has(igual) || this.placas.length >= 22) continue;
      vistas.add(igual);
      const y = h + (tipo === PLACA.semaforo ? 5 : tipo === PLACA.destino ? 5.4 : tipo === PLACA.rua ? 3.1 : 2.6);
      const forca = Math.min(1, (ate(tipo) - d) / 25, (d - 2) / 6) * Math.min(1, (ALTO - alto) / 60);
      const p: Placa = { tipo, x, y, z, chao: h, forca, lado: 0, linhas: [texto], ...this.feitio(tipo, texto) };
      // a mais perto fica; a que cairia em cima dela espera
      const r = this.naTela(cam, p);
      if (r[1] < 0 || ocupados.some((o) => cruzam(o, r))) continue; // cortada pela beirada de cima, ela não se lê
      ocupados.push(r);
      this.placas.push(p);
    }
    this.cobertos = ocupados;
  }

  /** o tamanho e o texto de cada tipo de placa */
  private feitio(tipo: number, texto: string): Pick<Placa, 'medida' | 'caixa'> & Partial<Placa> {
    if (tipo === PLACA.semaforo) return { medida: [1.5, 21, 34], caixa: [-0.23, -0.5, 0.23, 0.5] };
    if (tipo === PLACA.pare) return { medida: [0.95, 19, 40], caixa: [-0.5, -0.5, 0.5, 0.5] };
    if (tipo === PLACA.limite) return { medida: [0.9, 18, 38], caixa: [-0.5, -0.5, 0.5, 0.5] };
    const largo = (l: string[]) => Math.max(...l.map((t) => this.molde.medir(t)));
    if (tipo === PLACA.rua) {
      // sai do poste para o lado de fora da rua
      const linhas = [curto(texto)];
      return { medida: [0.34, 10.5, 15], caixa: [-0.2, -0.86, largo(linhas) + 0.8, 0.86], linhas };
    }
    const lado = texto[0] === '<' ? -1 : 1;
    const linhas = texto.slice(2).split(', ').map(curto);
    const [l, a] = [largo(linhas) + 2.5, linhas.length * 0.675 + 0.35];
    return { medida: [0.42, 11, 17], caixa: lado > 0 ? [-0.25, -a, l - 0.25, a] : [0.25 - l, -a, 0.25, a], linhas, lado };
  }

  /** onde a placa cai na tela, em pontos */
  private naTela(cam: PerspectiveCamera, { x, y, z, medida: [metros, de, ate], caixa }: Placa): Retangulo {
    const { x: L, y: A } = uTela.value;
    const v = this.v.set(x, y, z).applyMatrix4(cam.matrixWorldInverse);
    const k = Math.min(ate, Math.max(de, metros / (uPonto.value * Math.max(-v.z, 0.1))));
    v.applyMatrix4(cam.projectionMatrix);
    let sx = ((v.x + 1) / 2) * L;
    const sy = ((1 - v.y) / 2) * A;
    sx += Math.max(0, 6 - sx - caixa[0] * k) - Math.max(0, sx + caixa[2] * k - L + 6);
    return [sx + caixa[0] * k - 3, sy - caixa[3] * k - 3, sx + caixa[2] * k + 3, sy - caixa[1] * k + 3];
  }

  private desenharPlacas() {
    const l = this.lotePlacas;
    const o = this.origem;
    l.limpar();
    // de longe para perto, para a mais próxima ficar na frente
    for (let i = this.placas.length - 1; i >= 0; i--) {
      const { tipo, x, y, z, chao, linhas, forca, lado, medida, caixa: c } = this.placas[i];
      l.em(x - o.x, y, z - o.z, 1, 1, 1, forca).forma(FORMA.poste, 0, 0, 1, 1, this.poste, BRANCO, 0, y - chao);
      l.em(x - o.x, y, z - o.z, ...medida, forca, c[0], c[2]);
      const [mx, my, meiaL, meiaA] = [(c[0] + c[2]) / 2, (c[1] + c[3]) / 2, (c[2] - c[0]) / 2, (c[3] - c[1]) / 2];
      if (tipo === PLACA.semaforo) l.forma(FORMA.semaforo, mx, my, meiaL, meiaA, PRETO, PRETO, 0);
      else if (tipo === PLACA.pare) l.forma(FORMA.octogono, mx, my, meiaL, meiaA, VERMELHO, BRANCO, 5).texto('PARE', 0, -0.12, 0.33, BRANCO, BRANCO);
      else if (tipo === PLACA.limite) l.forma(FORMA.circulo, mx, my, meiaL, meiaA, BRANCO, VERMELHO, 10).texto(linhas[0], 0, -0.165, linhas[0].length > 2 ? 0.38 : 0.46, PRETO, PRETO);
      else if (tipo === PLACA.rua) l.forma(FORMA.retangulo, mx, my, meiaL, meiaA, AZUL, BRANCO, 9).texto(linhas[0], mx, -0.36, 1, BRANCO, BRANCO);
      else {
        l.forma(FORMA.retangulo, mx, my, meiaL, meiaA, VERDE, BRANCO, 10);
        linhas.forEach((t, k) => l.texto(t, mx - lado * 0.6, meiaA - 1.37 - k * 1.35, 1, BRANCO, BRANCO));
        l.texto(lado > 0 ? '→' : '←', mx + lado * (meiaL - 0.9), -0.42, 1.25, BRANCO, BRANCO);
      }
    }
    l.fim();
  }

  /** Escolhe os nomes que cabem na tela sem um cobrir o outro: primeiro os mais conhecidos e mais próximos */
  private verNomes(cam: PerspectiveCamera, vista: number, cidade: Cidade, carro: { x: number; z: number; h: number }, caminho: [x: number, y: number, h: number][]) {
    for (const n of this.escritos.values()) n.quer = false;
    const alto = vista - carro.h;
    if (this.nomes === 'nenhum' || alto > 420) return;
    const { x: L, y: A } = uTela.value;
    const ate = this.nomes === 'todos' ? 2 : 1;
    const lista: { chave: string; x: number; y: number; z: number; sx: number; sy: number; nome: string; imp: number; cat: number; nota: number }[] = [];
    for (const { x: bx, z: bz, e } of cidade.escritos(carro.x, carro.z, NOME[0].ate)) {
      const p = e.lugares;
      for (let i = 0, n = 0; i < p.length; i += 5, n++) {
        const imp = p[i + 1];
        if (imp > ate) break; // já vêm em ordem de importância
        const [x, z] = [bx + p[i + 2], bz + p[i + 3]];
        const d = Math.hypot(x - carro.x, z - carro.z);
        if (d > NOME[imp].ate) continue;
        const y = Math.min(p[i + 4] + 2.5, NOME[imp].teto);
        const v = this.v.set(x, y, z).project(cam);
        if (v.z > 1 || Math.abs(v.x) > 0.96 || Math.abs(v.y) > 0.94) continue;
        const chave = `${bx + i}_${bz}_${n}`;
        lista.push({ chave, x, y, z, sx: ((v.x + 1) / 2) * L, sy: ((1 - v.y) / 2) * A, nome: e.nomes[n], imp, cat: p[i], nota: d * (1 + imp * 1.6) * (this.escritos.has(chave) ? 0.6 : 1) });
      }
    }
    lista.sort((a, b) => a.nota - b.nota);
    const c = this.v.set(carro.x, carro.h + 1, carro.z).project(cam);
    const [cx, cy] = [((c.x + 1) / 2) * L, ((1 - c.y) / 2) * A];
    // o carro e a rua logo à frente dele ficam livres
    const ocupados: Retangulo[] = [[cx - 46, cy - 90, cx + 46, cy + 60], ...this.tampado(), ...this.cobertos];
    for (const [x, y, h] of caminho) {
      const p = this.v.set(x, h, -y).project(cam);
      if (p.z > 1) continue;
      const [px, py] = [((p.x + 1) / 2) * L, ((1 - p.y) / 2) * A];
      ocupados.push([px - 9, py - 9, px + 9, py + 9]);
    }
    const maximo = this.nomes === 'todos' ? 30 : 16;
    const ditos = new Set<string>();
    let n = 0;
    for (const a of lista) {
      if (n >= maximo) break;
      if (ditos.has(a.nome)) continue;
      const letra = NOME[a.imp].letra;
      const linhas = quebrar(a.nome);
      const meia = (Math.max(...linhas.map((t) => this.molde.medir(t))) * letra) / 2 + 5;
      const r: Retangulo = [a.sx - meia, a.sy - 9 - linhas.length * letra * 1.15, a.sx + meia, a.sy + 7];
      if (ocupados.some((o) => cruzam(o, r))) continue;
      ocupados.push(r);
      ditos.add(a.nome);
      n++;
      const ja = this.escritos.get(a.chave);
      if (ja) ja.quer = true;
      else this.escritos.set(a.chave, { chave: a.chave, x: a.x, y: a.y, z: a.z, linhas, cor: rgb(PONTO[TIPOS[a.cat]] ?? '#7d8794'), letra, forca: 0, quer: true });
    }
  }

  private desenharNomes() {
    const l = this.loteNomes;
    const o = this.origem;
    l.limpar();
    for (const n of this.escritos.values()) {
      const t = n.letra;
      l.em(n.x - o.x, n.y, n.z - o.z, 0, 1, 1, n.forca);
      l.forma(FORMA.circulo, 0, 0, 4.2, 4.2, this.halo, n.cor, 130);
      const cor = t > 11 ? this.texto : this.textoFraco;
      n.linhas.forEach((s, k) => l.texto(s, 0, 9 + (n.linhas.length - 1 - k) * t * 1.15, t, cor, this.halo, 18));
    }
    l.fim();
  }
}

const ABREVIA: [RegExp, string][] = [
  [/^Avenida /, 'Av. '],
  [/^Rua /, 'R. '],
  [/^Alameda /, 'Al. '],
  [/^Praça /, 'Pça. '],
  [/^Travessa /, 'Tv. '],
  [/^Rodovia /, 'Rod. '],
  [/^Viaduto /, 'Vd. '],
  [/^Marginal /, 'Marg. '],
  [/\bProfessora? /, 'Prof. '],
  [/\bDoutora? /, 'Dr. '],
  [/\bPresidente /, 'Pres. '],
  [/\bBrigadeiro /, 'Brig. '],
  [/\bGovernador /, 'Gov. '],
  [/\bEngenheiro /, 'Eng. '],
  [/\bCoronel /, 'Cel. '],
  [/\bGeneral /, 'Gal. '],
  [/\bMarechal /, 'Mal. '],
  [/\bComendador /, 'Com. '],
];
/** o nome da rua como se escreve na placa */
const curto = (nome: string) => ABREVIA.reduce((t, [de, para]) => t.replace(de, para), nome.replace(/ \/ .*$/, ''));
