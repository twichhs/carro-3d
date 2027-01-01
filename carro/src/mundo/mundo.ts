/** Junta tudo: a cidade, o carro e a câmera, e desenha cada quadro. */
import { Color, MathUtils, Mesh, NoToneMapping, PlaneGeometry, Scene, ShaderMaterial, Vector3, WebGLRenderer } from 'three';
import { Camera, JEITOS } from './camera.ts';
import { Cidade } from './cidade.ts';
import { City, type Luzes } from './city.ts';
import { BRANCO, type Tema } from './cores.ts';
import { Fitas } from './fita.ts';
import { Geral } from './geral.ts';
import { Letreiros, type Nomes } from './letreiros.ts';
import { Marcas } from './marcas.ts';
import { comuns, doChao, uMapa, uNitidez, uPonto, usarTema, uTela } from './materiais.ts';
import { ORDEM } from './ordem.ts';
import { Ritmo } from './ritmo.ts';
import { Tuneis } from './tunel.ts';
import type { Lugar } from '../rota/dirigir.ts';
import type { Pintura } from './pinturas.ts';

/** até onde vão os prédios no modo leve, em metros */
const PERTO = 340;

export class Mundo {
  readonly r: WebGLRenderer;
  readonly cena = new Scene();
  readonly camera = new Camera();
  readonly cidade: Cidade;
  readonly fitas = new Fitas();
  readonly geral = new Geral();
  readonly marcas = new Marcas();
  readonly letreiros = new Letreiros();
  readonly tuneis = new Tuneis();
  carro: City | null = null;
  lugar: Lugar = { x: 0, y: 0, h: 0, rumo: 0, v: 0, rampa: 0, volante: 0 };
  tema: Tema = BRANCO;
  private sombra: Mesh;
  private desdeBlocos = 9;
  private tela = { l: 1, a: 1 };
  /** se ajusta sozinho para o movimento ficar fluido */
  readonly ritmo = new Ritmo();
  /** o modo leve entrou ou saiu */
  aoAliviar: (leve: boolean) => void = () => {};
  /** 0 com todos os prédios, 1 só com os de perto; vai mudando aos poucos */
  private leve = 0;
  private aliviado = false;
  /** quantos metros de cidade montar em volta do carro */
  alcance = 820;
  /** quanto da rota já se andou (-1 sem rota) */
  s = -1;
  /** a rota logo à frente do carro: os nomes de lugares não passam por cima dela */
  caminho: () => [x: number, y: number, h: number][] = () => [];
  private frente = new Vector3();
  private olhar = new Vector3();

  constructor(canvas: HTMLCanvasElement, raiz: string) {
    this.r = new WebGLRenderer({ canvas, antialias: true, stencil: true, powerPreference: 'high-performance' });
    this.r.toneMapping = NoToneMapping;
    this.cidade = new Cidade(raiz);
    this.sombra = new Mesh(new PlaneGeometry(2.9, 5.7).rotateX(-Math.PI / 2), sombraDoCarro());
    this.sombra.renderOrder = ORDEM.sombraCarro;
    this.cena.add(this.cidade.grupo, this.sombra, this.fitas.grupo, this.tuneis.grupo, this.geral.grupo, this.letreiros.grupo, this.marcas.grupo);
    this.usarTema(BRANCO);
    // em segundo plano o Android pode tomar a memória de vídeo
    canvas.addEventListener('webglcontextrestored', () => {
      this.aplicarTamanho();
      this.aoVoltar();
    });
  }
  aoVoltar: () => void = () => {};

  async trazerCarro(arquivo: string) {
    const c = await City.carregar(arquivo);
    if (this.carro) this.cena.remove(this.carro.grupo);
    this.carro = c;
    this.cena.add(c.grupo);
    c.usarCores(this.tema.noite);
    return c;
  }

  usarTema(t: Tema) {
    this.tema = t;
    usarTema(t);
    this.cena.background = new Color(t.fundo);
    this.geral.usarTema(t);
    this.marcas.usarTema(t);
    this.letreiros.usarTema(t);
    this.carro?.usarCores(t.noite);
    this.desdeBlocos = 9;
  }

  /** Que lugares têm o nome escrito no mapa */
  usarNomes(n: Nomes) {
    this.letreiros.nomes = n;
  }

  pintar(p: Pintura) {
    this.carro?.pintar(p);
  }
  luzes(l: Luzes) {
    this.carro?.luzes(l);
  }

  medir(l: number, a: number, dpr = window.devicePixelRatio || 1) {
    this.tela = { l, a };
    this.ritmo.usarTeto(Math.min(dpr, 2));
    this.camera.medir(l, a);
    this.aplicarTamanho();
  }
  private aplicarTamanho() {
    this.r.setPixelRatio(this.ritmo.nitidez);
    this.r.setSize(this.tela.l, this.tela.a, false);
    uNitidez.value = this.ritmo.nitidez;
    uTela.value.set(this.tela.l, this.tela.a);
  }

  /** Avança e desenha. `dt` em segundos. */
  quadro(dt: number) {
    const { x, y, h, rumo, v, rampa, volante } = this.lugar;
    const [gx, gz] = [x, -y];
    this.frente.set(Math.sin(rumo), 0, -Math.cos(rumo));
    const giro = Math.atan2(this.frente.x, this.frente.z);
    const tamanho = this.camera.tamanhoDoCarro;
    if (this.carro) {
      const g = this.carro.grupo;
      g.position.set(gx, h, gz);
      g.rotation.set(-rampa, giro, 0, 'YXZ');
      g.scale.setScalar(tamanho);
      this.carro.rodar(v * dt, volante);
    }
    this.sombra.position.set(gx, h + 0.02, gz);
    this.sombra.rotation.set(-rampa, giro, 0, 'YXZ');
    this.sombra.scale.setScalar(tamanho);
    const { onde, entrou, falta } = this.tuneis.em(this.s);
    this.camera.quadro(dt, { x: gx, h, z: gz, rumo: giro, v, fechado: onde !== 'fora' });
    const c = this.camera.camera;
    const jeito = this.camera.agora;
    comuns.uPredios.value = jeito.predios;
    // no viaduto e na rampa a sombra do carro cai na pista, que é pintada depois do chão
    this.sombra.renderOrder = Math.abs(h) > 0.03 ? ORDEM.sombraNoAlto : ORDEM.sombraCarro;
    comuns.uCarro.value.set(gx, h, gz);
    if (c.position.y < 500) this.cidade.abrirPara(comuns.uCarro.value, c.position, 1.3 * tamanho, dt);
    this.aliviar(dt, gx, gz, jeito.adiante);
    this.desdeBlocos += dt;
    if (this.desdeBlocos > 0.35) {
      this.desdeBlocos = 0;
      this.cidade.raio = (this.ritmo.curto ? Math.min(560, this.alcance) : this.alcance) * 0.75 * jeito.alcance * (1 + Math.max(0, this.camera.zoom - 0.5) * 1.6) * MathUtils.clamp(this.camera.mapa ** -0.7, 0.75, 1.35); // mapa menor, mais cidade na tela
      // na rua, monta mais para a frente do carro; do alto, monta em volta do que a tela mostra
      const olhar = c.getWorldDirection(this.olhar);
      const [de, passo, para] = this.camera.vista > 250 && olhar.y < -0.5 ? [c.position, c.position.y / -olhar.y, olhar] : [{ x: gx, z: gz }, this.cidade.raio * jeito.adiante, this.frente];
      this.cidade.atualizar(gx, gz, de.x + para.x * passo, de.z + para.z * passo);
    }
    // com a cidade montada mais para a frente, a névoa também começa mais longe
    // ela conta a partir da câmera: quanto mais atrás do carro, mais longe tem de ir para mostrar a mesma rua
    comuns.uAlcance.value = this.cidade.raio * (0.74 + MathUtils.lerp(jeito.adiante, JEITOS.padrao.adiante, MathUtils.smoothstep(this.camera.vista, 230, 330))) + MathUtils.clamp(this.camera.recuo - 200, 0, 260 / Math.min(1, this.camera.mapa));
    comuns.uAltura.value = Math.max(0, c.position.y);
    // ---------- da rua para o mapa ----------
    uPonto.value = this.camera.porPonto;
    const alto = this.camera.altura;
    // pela escala, e não pela altura: assim a troca acontece igual na tela do carro e no celular em pé
    // e só na subida: com o mapa bem reduzido, atrás do carro, continua sendo a cidade em 3D
    uMapa.value = MathUtils.clamp((uPonto.value * alto - 0.75) / 0.95, 0, Math.min(1, this.camera.subiu * 4));
    const soMapa = uMapa.value > 0.995;
    this.geral.grupo.visible = uMapa.value > 0.005;
    this.cidade.grupo.visible = this.sombra.visible = this.tuneis.grupo.visible = !soMapa;
    // ---------- embaixo da terra ----------
    const porBaixo = c.position.y < 0.12 && onde !== 'fora';
    this.tuneis.porBaixo(porBaixo);
    for (const m of doChao) m.visible = !porBaixo;
    // no meio do túnel não se vê a cidade; perto da saída ela volta
    if (onde === 'dentro' && entrou > 16 && falta > 260 && alto < 20) this.cidade.grupo.visible = false;
    const soSeta = this.marcas.quadro(c, { x: gx, z: gz, h, rumo, comprimento: 4.55 * tamanho }, porBaixo, jeito.placas);
    if (this.carro) this.carro.grupo.visible = !soSeta;
    this.letreiros.quadro(dt, c, this.camera.vista, this.cidade, { x: gx, z: gz, h, rumo }, onde !== 'dentro' && !soMapa, jeito.placas, this.caminho);
    // antes de desenhar: mudar o tamanho apaga a tela, e o quadro sairia vazio
    this.medirRitmo(dt);
    this.r.render(this.cena, c);
  }

  /** No modo leve só os prédios de perto ficam de pé: a rua, a rota e as placas continuam indo até o fim */
  private aliviar(dt: number, x: number, z: number, adiante: number) {
    const { leve } = this.ritmo;
    if (leve !== this.aliviado) this.aoAliviar((this.aliviado = leve));
    this.leve = MathUtils.clamp(this.leve + (leve ? dt : -dt) / 1.5, 0, 1);
    const perto = this.leve ? MathUtils.lerp(Math.max(PERTO, this.cidade.raio * 1.6), PERTO, this.leve) : 1e6;
    const de = { x: x + this.frente.x * adiante * 160, z: z + this.frente.z * adiante * 160 };
    comuns.uPerto.value = this.cidade.perto = perto;
    comuns.uPertoDe.value.set(de.x, de.z);
    this.cidade.pertoDe = de;
  }

  private medirRitmo(dt: number) {
    if (dt > 0.25) return;
    this.ritmo.medir(dt);
    if (this.ritmo.nitidez !== uNitidez.value) this.aplicarTamanho();
  }

  destruir() {
    this.cidade.destruir();
    this.r.dispose();
    this.r.forceContextLoss();
  }
}

/** Uma mancha escura e macia embaixo do carro */
function sombraDoCarro() {
  return new ShaderMaterial({
    vertexShader: 'varying vec2 vP; void main() { vP = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); gl_Position.z -= .0005 * gl_Position.w; }',
    fragmentShader: `varying vec2 vP;
      void main() {
        vec2 q = abs(vP) - vec2(.62, 1.95);
        float d = length(max(q, 0.)) + min(max(q.x, q.y), 0.);
        gl_FragColor = vec4(0., 0., .01, .5 * (1. - smoothstep(-.28, .72, d)));
      }`,
    transparent: true,
    depthWrite: false,
  });
}
