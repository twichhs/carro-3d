/**
 * A câmera em volta do carro. Andando, ela fica atrás e acompanha as curvas; o dedo olha em volta e,
 * ao soltar, ela volta. Parado, o carro gira no embalo do dedo, como os cartões do app de finanças.
 * Para mostrar a rota inteira ela sobe até a vista do alto, e depois desce de novo para trás do carro.
 */
import { MathUtils, PerspectiveCamera, Vector3 } from 'three';

const { clamp, lerp } = MathUtils;
const menorArco = (a: number) => ((((a + Math.PI) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2)) - Math.PI;
const suaveS = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);

export interface Alvo {
  x: number;
  h: number;
  z: number;
  /** para onde o carro aponta, em radianos (0 = sul do mundo 3D, +z) */
  rumo: number;
  /** metros por segundo */
  v: number;
  /** entre paredes, num túnel ou na rampa dele */
  fechado?: boolean;
}
/** Um pedaço da cidade, em metros do mundo 3D */
export interface Caixa {
  x1: number;
  z1: number;
  x2: number;
  z2: number;
}

export interface Margens {
  cima: number;
  direita: number;
  baixo: number;
  esquerda: number;
}

/** Como a câmera acompanha a viagem. Em pé, a tela é estreita: por isso há dois ângulos de abertura. */
export interface Jeito {
  /** o zoom com que a viagem começa */
  zoom: number;
  /** a que distância do carro fica o zoom 1, em metros */
  longe: number;
  /** quanto ela olha para baixo ao se afastar; menos que isto mostra mais rua à frente */
  inclina: number;
  /** abertura vertical, em graus: tela deitada e em pé */
  deitada: number;
  emPe: number;
  /** até quantos metros à frente do carro ela mira */
  frente: number;
  /** quanto se afasta a cada m/s: mais depressa, mais estrada */
  corre: number;
  /** altura dos prédios: mais baixos, não tapam a rua */
  predios: number;
  /** quanta cidade montar em volta, e quanto dela fica à frente do carro */
  alcance: number;
  adiante: number;
  /** de quanto mais longe se veem semáforos, saídas e radares */
  placas: number;
}
export type NomeJeito = 'padrao' | 'longa' | 'panoramica';
/**
 * A perspectiva engana: com a câmera perto e a lente aberta, os primeiros 100 m tomam metade da tela e correm, e a rua
 * a 400 m parece logo ali e não chega nunca. Por isso, andando, ela fica mais longe com a lente mais fechada: vê-se
 * a mesma estrada, com as distâncias mais por igual. `longe` e a abertura mudam juntos; os testes medem o resultado.
 */
export const JEITOS: Record<NomeJeito, Jeito> = {
  padrao: { zoom: 0.7, longe: 300, inclina: 0.74, deitada: 42, emPe: 54, frente: 45, corre: 0.004, predios: 1, alcance: 1, adiante: 0.36, placas: 1 },
  longa: { zoom: 0.87, longe: 640, inclina: 0.52, deitada: 36, emPe: 48, frente: 190, corre: 0.007, predios: 0.55, alcance: 1.15, adiante: 0.75, placas: 2.6 },
  panoramica: { zoom: 0.8, longe: 360, inclina: 0.47, deitada: 50, emPe: 58, frente: 100, corre: 0.005, predios: 0.9, alcance: 1.1, adiante: 0.62, placas: 1.8 },
};
export const NOME_JEITO: Record<NomeJeito, string> = { padrao: 'Padrão', longa: 'Longa distância', panoramica: 'Panorâmica 3D' };
/** Parado, a câmera é outra: perto do carro, para vê-lo */
const PARADO: Jeito = { zoom: 0.7, longe: 150, inclina: 0.74, deitada: 46, emPe: 60, frente: 30, corre: 0, predios: 1, alcance: 1, adiante: 0.36, placas: 1 };

/**
 * A escala do mapa: 1 é a natural, 2 é tudo com o dobro do tamanho. Ela não mexe na câmera nem no carro, que ficam
 * iguais na tela: só a cidade cresce ou encolhe em volta dele. Chegar perto e afastar é trabalho do zoom e dos jeitos.
 */
export const ESCALA_MIN = 0.5;
export const ESCALA_MAX = 2;
/** o menor tamanho do carro na tela, em pontos */
const ICONE = 30;
/** no túnel, a que distância do carro ela fica, em metros */
const NO_TUNEL = 18;

export class Camera {
  readonly camera = new PerspectiveCamera(48, 1, 0.4, 12000);
  /** 0 colada no carro, 1 bem do alto */
  zoom = 0.3;
  /** o jeito escolhido para a viagem, e o deste instante, que vai mudando aos poucos até ele */
  jeito = JEITOS.padrao;
  escala = 1;
  agora: Jeito & { escala: number } = { ...PARADO, escala: 1 };
  /** a escala de verdade neste quadro: no túnel e na vista do alto ela volta a 1 */
  mapa = 1;
  private zoomAgora = 0.3;
  /** o zoom de verdade neste quadro: no túnel ela chega mais perto do que foi pedido */
  zoomReal = 0.3;
  /** giro extra em relação a olhar por trás do carro, e o quanto o dedo levantou a câmera */
  giro = 0;
  sobe = 0;
  private vGiro = 0;
  private vSobe = 0;
  private rumo: number | null = null;
  private dedo = false;
  private parada = 0;
  /** para onde ela está indo sozinha; o dedo cancela */
  private mira: { giro: number; sobe: number; k: number } | null = null;
  private avanco = 0;
  private aperto = 0;
  /** a velocidade, sem os trancos: se a escala mudasse a cada freada, a rua pareceria correr sozinha */
  private vCalma = 0;
  /** parado, a câmera pode ficar onde o dedo deixou */
  livre = true;
  /** partes da tela cobertas por painéis, em pontos: o carro e a rota se ajeitam no que sobra */
  margens: Margens = { cima: 0, direita: 0, baixo: 0, esquerda: 0 };
  margensDoAlto: Margens = this.margens;
  private desvio = { x: 0, y: 0 };
  private tela = { l: 1, a: 1 };
  private ponto = new Vector3();
  /** quem pediu menos movimento não voa: troca de vista na hora */
  calma = false;

  private caixa: Caixa | null = null;
  /** a menor altura da vista do alto, em metros */
  private minimo = 420;
  private noAlto = false;
  private voo = 0;
  private passeio = { x: 0, z: 0, k: 1 };
  /** altura da câmera e distância até o ponto para onde ela olha, em metros */
  altura = 0;
  distancia = 0;
  /** até o carro: em linha reta e só pelo chão */
  ateCarro = 0;
  recuo = 0;

  medir(l: number, a: number) {
    this.tela = { l, a };
    this.camera.aspect = l / a;
    this.abrir();
  }
  /** em pé, a tela é estreita: abre o ângulo para caber a rua */
  private abrir() {
    const j = this.agora;
    this.camera.fov = lerp(this.tela.l > this.tela.a ? j.deitada : j.emPe, this.comum, suaveS(this.aperto));
  }
  private get comum() {
    return this.tela.l > this.tela.a ? PARADO.deitada : PARADO.emPe;
  }
  /** a altura em que uma lente comum veria as coisas deste tamanho: diz se a vista ainda é de rua ou já é de mapa */
  get vista() {
    return this.altura * Math.min(1, Math.tan((this.camera.fov * Math.PI) / 360) / Math.tan((this.comum * Math.PI) / 360));
  }
  /**
   * Quantas vezes maior que o de verdade desenhar o carro. De longe ele cresce, para não virar um pontinho;
   * e desfaz a escala do mapa, para ficar do mesmo tamanho na tela enquanto a cidade muda em volta.
   */
  get tamanhoDoCarro() {
    return clamp((ICONE * this.porPonto * this.ateCarro * this.mapa * (1 - suaveS(this.voo))) / 4.55, 1, 3) / this.mapa;
  }
  /** 0 atrás do carro, 1 na vista do alto */
  get subiu() {
    return this.voo;
  }
  /** metros por ponto da tela, a um metro da câmera */
  get porPonto() {
    return (2 * Math.tan((this.camera.fov * Math.PI) / 360)) / this.tela.a;
  }

  /** Sobe para mostrar esta parte da cidade; sem ela, desce para o carro */
  verDoAlto(c: Caixa | null, minimo = 420) {
    if (c) {
      this.caixa = c;
      this.minimo = minimo;
      this.passeio = { x: 0, z: 0, k: 1 };
    }
    this.noAlto = !!c;
  }
  get subindo() {
    return this.noAlto;
  }
  get voando() {
    return this.voo > 0 && this.voo < 1;
  }

  pegar() {
    this.dedo = true;
    this.mira = null;
    this.vGiro = this.vSobe = 0;
  }
  arrastar(dx: number, dy: number, dt: number) {
    if (this.noAlto) {
      const m = this.porPonto * this.altura;
      this.passeio.x -= dx * m;
      this.passeio.z -= dy * m;
      return;
    }
    const k = 4.4 / Math.min(this.tela.l, this.tela.a * 1.5);
    const [g, s] = [-dx * k, dy * k * 0.7];
    this.giro += g;
    this.sobe = clamp(this.sobe + s, -1.2, 1.4);
    const t = Math.max(0.004, dt);
    this.vGiro = this.vGiro * 0.55 + (g / t) * 0.45;
    this.vSobe = this.vSobe * 0.55 + (s / t) * 0.45;
    this.parada = 0;
  }
  soltar(paradoHa: number) {
    this.dedo = false;
    this.parada = 0;
    if (paradoHa > 0.09) this.vGiro = this.vSobe = 0;
    this.vGiro = clamp(this.vGiro, -9, 9);
    this.vSobe = clamp(this.vSobe, -3, 3);
  }
  aproximar(d: number) {
    if (this.noAlto) this.passeio.k = clamp(this.passeio.k * Math.exp(d * 1.6), 0.08, 3);
    else this.zoom = clamp(this.zoom + d, 0, 1);
  }
  /** vai girando até este ângulo em volta do carro e fica nele; `de` começa de outro */
  olhar(giro: number, sobe: number, zoom: number, de?: number) {
    this.vGiro = this.vSobe = 0;
    this.zoom = zoom;
    this.mira = { giro, sobe, k: 1.5 };
    if (de !== undefined) [this.giro, this.sobe] = [de, sobe];
    if (this.calma) [this.giro, this.sobe] = [giro, sobe];
  }
  /** volta para trás do carro */
  centrar() {
    this.mira = { giro: 0, sobe: 0, k: 4 };
    this.vGiro = this.vSobe = 0;
    this.passeio = { x: 0, z: 0, k: 1 };
  }
  get olhandoEmVolta() {
    if (this.noAlto) return Math.hypot(this.passeio.x, this.passeio.z) > this.altura * 0.12 || Math.abs(Math.log(this.passeio.k)) > 0.3;
    return Math.abs(menorArco(this.giro)) > 0.5 || Math.abs(this.sobe) > 0.35;
  }
  /** pula direto para o lugar certo, sem viajar até lá */
  assentar() {
    this.rumo = null;
    this.zoomAgora = this.zoom;
    this.assentou = true;
    this.voo = this.noAlto ? 1 : 0;
  }

  private assentou = true;

  quadro(dt: number, a: Alvo) {
    const suave = (k: number) => 1 - Math.exp(-dt * k);
    // parada, a vista é sempre a mesma; andando, é a que a pessoa escolheu
    const quer = this.livre ? { ...PARADO, escala: 1 } : { ...this.jeito, escala: this.escala };
    const muda = this.assentou || this.calma ? 1 : suave(2.6);
    this.vCalma += (Math.min(a.v, 34) - this.vCalma) * (this.assentou ? 1 : suave(0.3));
    this.assentou = false;
    // a escala segue o dedo na barra; a câmera, essa vai com calma
    for (const k of Object.keys(quer) as (keyof typeof quer)[]) this.agora[k] += (quer[k] - this.agora[k]) * (k === 'escala' ? Math.max(muda, suave(9)) : muda);
    this.abrir();
    const j = this.agora;
    if (this.rumo === null) [this.rumo, this.aperto] = [a.rumo, a.fechado ? 1 : 0];
    this.rumo += menorArco(a.rumo - this.rumo) * suave(1.4 + Math.min(a.v, 12) * 0.16);
    this.zoomAgora += (this.zoom - this.zoomAgora) * suave(6);
    // no túnel não há espaço para subir nem para olhar de lado
    this.aperto = clamp(this.aperto + (a.fechado ? dt : -dt) / 2.2, 0, 1);
    const aperto = suaveS(this.aperto);
    if (a.fechado && !this.noAlto) {
      this.giro = clamp(menorArco(this.giro), -0.18, 0.18); // mais que isso, ela atravessa a parede
      this.sobe = clamp(this.sobe, -0.15, 0);
    }
    const z = (this.zoomReal = lerp(this.zoomAgora, Math.min(this.zoomAgora, Math.log(NO_TUNEL / 6.4) / Math.log(j.longe / 6.4)), aperto));
    if (!this.dedo) {
      this.parada += dt;
      this.giro += this.vGiro * dt;
      this.sobe = clamp(this.sobe + this.vSobe * dt, -1.2, 1.4);
      const atrito = Math.exp(-dt * 2.1);
      this.vGiro *= atrito;
      this.vSobe *= atrito;
      // andando, volta sozinha para trás do carro depois de um instante
      if (!this.livre && this.parada > 2.2) this.mira ??= { giro: 0, sobe: 0, k: 2.4 };
      if (this.mira) {
        const { giro, sobe, k } = this.mira;
        this.giro += menorArco(giro - this.giro) * suave(k);
        this.sobe += (sobe - this.sobe) * suave(k);
      }
    }

    // ---------- atrás do carro ----------
    let dist = 6.4 * (j.longe / 6.4) ** z * (1 + this.vCalma * j.corre);
    let altura = clamp(0.1 + j.inclina * z ** 2 + this.sobe, 0.03, 1.5);
    let ang = this.rumo + Math.PI + this.giro;
    const { l, a: h } = this.tela;
    const g = this.margens;
    let [mx, my] = [((g.esquerda - g.direita) / (2 * l)) * 0.7, ((g.cima - g.baixo) / (2 * h)) * 0.8];
    // andando, olha para a frente: o mais longe que der sem o carro descer para trás dos painéis
    const chao = 0.72 + z * 1.2 + Math.sin(altura) * dist;
    const desce = altura + Math.atan((1 - (2 * (g.baixo + 12)) / h - 2 * my) * Math.tan((this.camera.fov * Math.PI) / 360));
    const cabe = Math.cos(altura) * dist - 2.4 - chao / Math.tan(Math.min(1.5, desce));
    const frente = this.livre ? 0 : clamp(Math.min(1.5 + a.v * 0.16 + z * j.frente * 0.87, cabe), 0, j.frente) * Math.max(0, Math.cos(this.giro));
    // quando a câmera chega perto, recua depressa, senão o carro desce para fora da tela
    this.avanco += (frente - this.avanco) * suave(this.avanco > Math.max(0, cabe) ? 12 : 1.6);
    const p = this.ponto.set(a.x + Math.sin(this.rumo) * this.avanco, a.h + 0.72 + z * 1.2, a.z + Math.cos(this.rumo) * this.avanco);

    // ---------- do alto ----------
    const sobe = this.noAlto ? 1 : 0;
    if (this.voo !== sobe) this.voo = this.calma ? sobe : clamp(this.voo + Math.sign(sobe - this.voo) * (dt / 1.9), 0, 1);
    if (this.voo > 0 && this.caixa) {
      const k = suaveS(this.voo);
      const c = this.caixa;
      const t = Math.tan((this.camera.fov * Math.PI) / 360);
      const m = this.margensDoAlto;
      const livreL = Math.max(120, l - m.esquerda - m.direita);
      const livreA = Math.max(120, h - m.cima - m.baixo);
      const longe = Math.max(this.minimo, (Math.max((c.x2 - c.x1) / livreL, (c.z2 - c.z1) / livreA) * h * 1.16) / (2 * t)) / this.passeio.k;
      const d = Math.exp(lerp(Math.log(dist), Math.log(longe), k));
      // o alvo só anda bastante quando a câmera já está alta: assim o carro não foge da tela na subida
      const w = longe > dist * 1.05 ? clamp((d - dist) / (longe - dist), 0, 1) : k;
      p.lerp({ x: (c.x1 + c.x2) / 2 + this.passeio.x, y: 0, z: (c.z1 + c.z2) / 2 + this.passeio.z }, w);
      ang += menorArco(-ang) * k;
      altura = lerp(altura, 1.38, suaveS(Math.min(1, this.voo * 1.25)));
      dist = d;
      [mx, my] = [lerp(mx, (m.esquerda - m.direita) / (2 * l), k), lerp(my, (m.cima - m.baixo) / (2 * h), k)];
    }

    const c = this.camera;
    let y = Math.max(a.h * (1 - this.voo) + 0.35, p.y + Math.sin(altura) * dist);
    // embaixo do teto do túnel, descendo aos poucos até ele
    if (this.voo === 0) y = lerp(y, Math.min(y, a.h + 4.3), aperto);
    c.position.set(p.x + Math.sin(ang) * Math.cos(altura) * dist, y, p.z + Math.cos(ang) * Math.cos(altura) * dist);
    c.up.set(altura > 1.3 ? -Math.sin(ang) : 0, 1, altura > 1.3 ? -Math.cos(ang) : 0);
    c.lookAt(p);
    // Crescer a cidade em volta do carro dá a mesma imagem que encolher a câmera e o carro dentro dela, sem girar nada.
    // Assim o mapa continua em metros, e rota, placas e distâncias não precisam saber da escala.
    this.mapa = j.escala ** ((1 - aperto) * (1 - suaveS(this.voo)));
    c.position.set(a.x + (c.position.x - a.x) / this.mapa, a.h + (c.position.y - a.h) / this.mapa, a.z + (c.position.z - a.z) / this.mapa);
    this.altura = c.position.y;
    this.distancia = dist / this.mapa;
    this.recuo = Math.hypot(c.position.x - a.x, c.position.z - a.z);
    this.ateCarro = Math.hypot(this.recuo, c.position.y - a.h);
    // na rampa a câmera passa rente ao chão: enxerga mais de perto, para ele não ser cortado
    c.near = a.fechado && this.altura < 20 ? 0.1 : Math.max(0.4 / Math.max(1, this.mapa), (this.altura - 260) * 0.5);
    c.far = Math.max(12000, this.altura * 5);
    this.desvio.x += (mx - this.desvio.x) * suave(4);
    this.desvio.y += (my - this.desvio.y) * suave(4);
    c.setViewOffset(l, h, -this.desvio.x * l, -this.desvio.y * h, l, h);
    c.updateMatrixWorld();
  }
}
