/** Placas de radar, o alfinete do destino e o ponto azul de onde o carro está. Nunca ficam pequenas demais para ler. */
import { CanvasTexture, CylinderGeometry, Group, Mesh, MeshBasicMaterial, Sprite, SpriteMaterial, SRGBColorSpace, Vector3, type PerspectiveCamera } from 'three';
import type { Radar, TipoRadar } from '../rota/montar.ts';
import { corDoTrecho, type Tema } from './cores.ts';
import { uMapa, uPonto } from './materiais.ts';
import { ORDEM } from './ordem.ts';

function desenho(l: number, a: number, pintar: (g: CanvasRenderingContext2D) => void) {
  const c = document.createElement('canvas');
  c.width = l;
  c.height = a;
  pintar(c.getContext('2d')!);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

const AMBAR = '#ffb020';
const TINTA = '#14171c';
/** uma câmera com o meio em x, y; `k` é a metade da largura */
function camera(g: CanvasRenderingContext2D, x: number, y: number, k: number) {
  g.fillStyle = TINTA;
  g.beginPath();
  g.roundRect(x - k, y - k * 0.58, k * 1.3, k * 1.16, k * 0.24);
  g.fill();
  g.beginPath();
  g.moveTo(x + k * 0.42, y - k * 0.12);
  g.lineTo(x + k, y - k * 0.5);
  g.lineTo(x + k, y + k * 0.5);
  g.lineTo(x + k * 0.42, y + k * 0.12);
  g.fill();
}

/** um semáforo com o meio em x, y; `k` é a metade da altura */
function semaforo(g: CanvasRenderingContext2D, x: number, y: number, k: number) {
  g.fillStyle = TINTA;
  g.beginPath();
  g.roundRect(x - k * 0.46, y - k, k * 0.92, k * 2, k * 0.3);
  g.fill();
  ['#ff4d4f', '#ffd21f', '#3ddc84'].forEach((cor, i) => {
    g.beginPath();
    g.arc(x, y + (i - 1) * k * 0.6, k * 0.24, 0, 7);
    g.fillStyle = cor;
    g.fill();
  });
}

/**
 * O radar: a placa de velocidade com uma etiqueta âmbar de câmera embaixo, para não se confundir com
 * as placas comuns da rua. O que multa avanço de sinal leva um semáforo no lugar da câmera. Sem limite, só a etiqueta.
 */
const placa = (limite: number, tipo: TipoRadar) =>
  desenho(128, 176, (g) => {
    const sinal = tipo > 1;
    if (!limite) {
      g.beginPath();
      g.roundRect(14, 38, 100, 100, 26);
      g.fillStyle = AMBAR;
      g.fill();
      if (sinal) semaforo(g, 64, 88, 38);
      else camera(g, 64, 88, 32);
      return;
    }
    g.beginPath();
    g.roundRect(24, 108, 80, 60, 18);
    g.fillStyle = AMBAR;
    g.fill();
    if (sinal) semaforo(g, 64, 149, 23);
    else camera(g, 64, 147, 17);
    g.beginPath();
    g.arc(64, 64, 63, 0, 7);
    g.fillStyle = '#d31f26';
    g.fill();
    g.beginPath();
    g.arc(64, 64, 48, 0, 7);
    g.fillStyle = '#fff';
    g.fill();
    g.fillStyle = TINTA;
    g.font = `700 ${limite > 99 ? 46 : 58}px "Inter Variable", sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(String(limite), 64, 68);
  });

const alfinete = (cor: string) =>
  desenho(128, 160, (g) => {
    g.beginPath();
    g.moveTo(64, 156);
    g.bezierCurveTo(52, 118, 12, 100, 12, 60);
    g.arc(64, 60, 52, Math.PI, 0);
    g.bezierCurveTo(116, 100, 76, 118, 64, 156);
    g.fillStyle = cor;
    g.fill();
    g.lineWidth = 6;
    g.strokeStyle = '#fff';
    g.stroke();
    g.beginPath();
    g.arc(64, 60, 20, 0, 7);
    g.fillStyle = '#fff';
    g.fill();
  });

/** uma bolinha com um texto curto: o número da parada, ou o P de onde o carro ficou */
const etiqueta = (texto: string, cor: string) =>
  desenho(128, 160, (g) => {
    g.beginPath();
    g.moveTo(64, 156);
    g.lineTo(40, 108);
    g.lineTo(88, 108);
    g.closePath();
    g.fillStyle = '#fff';
    g.fill();
    g.beginPath();
    g.arc(64, 62, 56, 0, 7);
    g.fillStyle = cor;
    g.fill();
    g.lineWidth = 8;
    g.strokeStyle = '#fff';
    g.stroke();
    g.fillStyle = '#fff';
    g.font = '700 70px "Inter Variable", sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(texto, 64, 67);
  });

const seta = () =>
  desenho(128, 128, (g) => {
    g.beginPath();
    g.arc(64, 64, 58, 0, 7);
    g.fillStyle = 'rgb(47 125 255 / .28)';
    g.fill();
    g.beginPath();
    g.moveTo(64, 20);
    g.lineTo(98, 100);
    g.lineTo(64, 82);
    g.lineTo(30, 100);
    g.closePath();
    g.fillStyle = '#2f7dff';
    g.fill();
    g.lineWidth = 8;
    g.lineJoin = 'round';
    g.strokeStyle = '#fff';
    g.stroke();
  });

const texturas = new Map<string, CanvasTexture>();
const naPlaca = ({ limite, tipo }: Radar) => {
  const k = `${limite} ${tipo > 1}`;
  let t = texturas.get(k);
  if (!t) texturas.set(k, (t = placa(limite, tipo)));
  return t;
};

interface Marca {
  sprite: Sprite;
  /** tamanho de verdade, em metros, e o menor na tela, em pontos */
  metros: number;
  pontos: number;
  /** e o maior, para não tapar o que está atrás */
  teto: number;
  /** no mapa do alto pode ter outro tamanho */
  noMapa: number;
}

const poste = new CylinderGeometry(0.07, 0.09, 4.6, 6, 1, true).translate(0, 2.3, 0);
const matPoste = new MeshBasicMaterial();

export class Marcas {
  readonly grupo = new Group();
  private radares = new Map<Radar, { peca: Mesh; marca: Marca; h: number }>();
  private fixos: Marca[] = [];
  private aqui: Marca;
  private eu: Marca;
  private vaga: Marca;
  private paradas: Marca[] = [];
  /** a pessoa a pé: o lugar e, se o GPS souber, para onde vai, em radianos a partir do norte */
  private rumoDaPessoa = 0;
  private cima = new Vector3();
  private doCaminho = new Set<Radar>();

  constructor() {
    this.aqui = this.nova(seta(), 4, 0, 34, 0.5, ORDEM.mapa + 8);
    this.aqui.sprite.visible = false;
    this.eu = this.nova(seta(), 4, 34, 34, 0.5, ORDEM.mapa + 10, 34);
    this.vaga = this.nova(etiqueta('P', '#2563eb'), 5, 34, 42, 0.02, ORDEM.mapa + 9, 44);
    this.eu.sprite.visible = this.vaga.sprite.visible = false;
  }

  private nova(t: CanvasTexture, metros: number, pontos: number, noMapa: number, base: number, ordem: number, teto = 1e9): Marca {
    const s = new Sprite(new SpriteMaterial({ map: t, transparent: true, depthTest: false, depthWrite: false}));
    s.center.set(0.5, base);
    s.renderOrder = ordem;
    this.grupo.add(s);
    return { sprite: s, metros, pontos, teto, noMapa };
  }

  usarTema(t: Tema) {
    matPoste.color.set(t.noite ? '#7b8699' : '#6b7686');
  }

  /** `cor`: a do último trecho, numa viagem com paradas */
  destino(onde: { x: number; y: number; h: number } | null, cor = '#e5383b') {
    for (const m of this.fixos) this.tirar(m);
    this.fixos = [];
    if (!onde) return;
    const m = this.nova(alfinete(cor), 5, 30, 38, 0.02, ORDEM.mapa + 9, 58);
    m.sprite.position.set(onde.x, onde.h + 2.6, -onde.y);
    this.fixos.push(m);
  }

  private tirar(m: Marca) {
    this.grupo.remove(m.sprite);
    m.sprite.material.map?.dispose();
    m.sprite.material.dispose();
  }

  /** As paradas que ainda faltam, com o número e a cor de cada uma, que não mudam quando se passa por outra */
  mostrarParadas(l: { x: number; y: number }[], feitas = 0) {
    for (const m of this.paradas) this.tirar(m);
    this.paradas = l.map((p, i) => {
      const m = this.nova(etiqueta(String(feitas + i + 1), corDoTrecho(feitas + i)), 5, 28, 34, 0.02, ORDEM.mapa + 9, 48);
      m.sprite.position.set(p.x, 2.6, -p.y);
      return m;
    });
  }
  estacionado(onde: { x: number; y: number } | null) {
    this.vaga.sprite.visible = !!onde;
    if (onde) this.vaga.sprite.position.set(onde.x, 2.2, -onde.y);
  }
  pessoa(onde: { x: number; y: number; rumo: number | null } | null) {
    this.eu.sprite.visible = !!onde;
    if (!onde) return;
    this.eu.sprite.position.set(onde.x, 0.5, -onde.y);
    this.rumoDaPessoa = onde.rumo ?? this.rumoDaPessoa;
  }

  /** Quais radares desenhar: os da rota sempre; os outros, só perto do carro */
  mostrarRadares(perto: Radar[], caminho: Radar[], altura: (r: Radar) => number = () => 0) {
    this.doCaminho = new Set(caminho);
    const quer = new Set([...perto, ...caminho]);
    const h = (r: Radar) => (this.doCaminho.has(r) ? altura(r) : 0);
    for (const [r, m] of this.radares) {
      if (quer.has(r) && Math.abs(m.h - h(r)) < 0.5) continue;
      this.grupo.remove(m.peca, m.marca.sprite);
      this.radares.delete(r);
    }
    for (const r of quer) {
      if (this.radares.has(r)) continue;
      // na calçada da direita de quem é fiscalizado
      const [x, z] = [r.x + Math.cos(r.rumo) * 7.5, -(r.y - Math.sin(r.rumo) * 7.5)];
      // no viaduto a placa sobe com a pista; no túnel fica embaixo do teto, sem a haste
      const peca = new Mesh(poste, matPoste);
      peca.renderOrder = ORDEM.placas;
      const alto = h(r);
      const noTunel = alto < -3;
      peca.position.set(x, noTunel ? -99 : alto, z);
      const marca = this.nova(naPlaca(r), 2.2, 36, 26, 0.5, ORDEM.aviso);
      marca.sprite.position.set(noTunel ? r.x : x, alto + (noTunel ? 4.4 : 5.2), noTunel ? -r.y : z);
      this.grupo.add(peca);
      this.radares.set(r, { peca, marca, h: alto });
    }
  }

  /** `comprimento`: o do carro desenhado, em metros. Devolve se a seta já tomou o lugar dele */
  quadro(cam: PerspectiveCamera, carro: { x: number; z: number; h: number; rumo: number; comprimento: number }, noTunel = false, longe = 1) {
    const alto = uMapa.value;
    const medir = (m: Marca) => {
      const d = m.sprite.position.distanceTo(cam.position);
      const ponto = uPonto.value * d;
      const t = alto > 0.5 ? m.noMapa * ponto : Math.min(m.teto, Math.max(m.metros / ponto, m.pontos)) * ponto;
      const img = m.sprite.material.map!.image as HTMLCanvasElement;
      m.sprite.scale.set((t * img.width) / img.height, t, 1);
      return d;
    };
    for (const [r, { peca, marca }] of this.radares) {
      medir(marca);
      // a partir do carro, e não da câmera, que pode estar bem atrás dele
      const d = Math.hypot(marca.sprite.position.x - carro.x, marca.sprite.position.z - carro.z);
      const noCaminho = this.doCaminho.has(r);
      peca.visible = alto < 0.5 && d < 500 * longe;
      // com rota, a placa de outra rua fica apagada para não confundir
      const [ate, forte] = noCaminho ? [650 * Math.min(longe, 2), 1] : this.doCaminho.size ? [160, 0.4] : [260, 1];
      marca.sprite.visible = alto > 0.5 ? noCaminho : d < ate && (!noTunel || (noCaminho && marca.sprite.position.y < 1));
      marca.sprite.material.opacity = alto > 0.5 ? 1 : forte * Math.min(1, Math.max(0, (ate - d) / 60));
    }
    for (const m of this.fixos) {
      const d = medir(m);
      m.sprite.visible = alto > 0.5 || d < 1200;
    }
    for (const m of this.paradas) medir(m);
    if (this.vaga.sprite.visible) medir(this.vaga);
    if (this.eu.sprite.visible) {
      medir(this.eu);
      const cima = this.cima.set(0, 1, 0).applyQuaternion(cam.quaternion);
      this.eu.sprite.material.rotation = Math.atan2(cima.x, -cima.z) - this.rumoDaPessoa;
    }
    // visto de longe o carro vira um pontinho: a seta toma o lugar dele
    const a = this.aqui;
    a.sprite.position.set(carro.x, carro.h, carro.z);
    const ponto = uPonto.value * a.sprite.position.distanceTo(cam.position);
    const forca = Math.min(1, Math.max(0, (22 - carro.comprimento / ponto) / 6));
    // com a pessoa no mapa, a seta é ela; o carro é o P
    a.sprite.visible = forca > 0 && !this.eu.sprite.visible;
    if (a.sprite.visible) {
      const cima = this.cima.set(0, 1, 0).applyQuaternion(cam.quaternion);
      a.sprite.material.rotation = Math.atan2(cima.x, -cima.z) - carro.rumo;
      a.sprite.material.opacity = forca;
      a.sprite.scale.setScalar(a.noMapa * ponto);
    }
    return forca === 1;
  }
}
