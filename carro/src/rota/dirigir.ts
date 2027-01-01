/**
 * Leva o carro pelo caminho. A posição vem do GPS ou da simulação; daqui saem o lugar do carro no mapa 3D
 * e tudo que o painel mostra: velocidade, limite, próxima manobra, radar e hora de chegada.
 */
import { menorArco } from './calcular.ts';
import type { Manobra, Radar, Rota, Rua } from './montar.ts';
import type { RuaAqui } from './perguntas.ts';
import { comTransito, pedacos, type Pedacos } from './transito.ts';

export interface Lugar {
  x: number;
  y: number;
  h: number;
  /** radianos a partir do norte, no sentido do relógio */
  rumo: number;
  /** metros por segundo */
  v: number;
  /** subida (positiva) ou descida, em radianos */
  rampa: number;
  /** quanto as rodas da frente viram; positivo para a esquerda */
  volante: number;
}

export interface Leitura {
  x: number;
  y: number;
  /** null quando o aparelho não sabe para onde está virado */
  rumo: number | null;
  v: number;
  /** raio de erro, em metros */
  precisao: number;
  /** milissegundos, no relógio de performance.now() */
  quando: number;
}

const { min, max, hypot, atan2, abs, exp } = Math;
const EIXO = 1.3; // meia distância entre eixos

export class Percurso {
  constructor(readonly rota: Rota) {}

  private i(s: number): number {
    const a = this.rota.s;
    let [lo, hi] = [0, a.length - 2];
    while (lo < hi) {
      const m = (lo + hi + 1) >> 1;
      if (a[m] <= s) lo = m;
      else hi = m - 1;
    }
    return max(0, lo);
  }
  private valor(a: Float32Array, s: number): number {
    const i = this.i(s);
    const S = this.rota.s;
    const t = min(1, max(0, (s - S[i]) / (S[i + 1] - S[i] || 1)));
    return a[i] + (a[i + 1] - a[i]) * t;
  }
  ponto(s: number): [number, number, number] {
    const { linha: l, s: S } = this.rota;
    const i = this.i(s);
    const d = S[i + 1] - S[i] || 1;
    // antes da partida e depois da chegada, segue reto: é onde ficam as rodas de trás e da frente
    const t = (s - S[i]) / d;
    return [0, 1, 2].map((k) => l[i * 3 + k] + (l[i * 3 + 3 + k] - l[i * 3 + k]) * (k < 2 ? t : min(1, max(0, t)))) as [number, number, number];
  }
  /** O carro com as quatro rodas na linha: as de trás e as da frente estão nela, e ele aponta de umas para as outras */
  em(s: number, v = 0): Lugar {
    const [ax, ay, ah] = this.ponto(s - EIXO);
    const [bx, by, bh] = this.ponto(s + EIXO);
    const [cx, cy] = this.ponto(s + EIXO + 1);
    const rumo = atan2(bx - ax, by - ay);
    const volante = -menorArco(atan2(cx - bx, cy - by) - rumo) * 1.4;
    return { x: (ax + bx) / 2, y: (ay + by) / 2, h: (ah + bh) / 2, rumo, v, rampa: atan2(bh - ah, EIXO * 2), volante: min(0.6, max(-0.6, volante)) };
  }
  ritmo(s: number) {
    return this.valor(this.rota.v, s);
  }
  /** quanto falta até um ponto do caminho; o trânsito entra na mesma proporção do resto da viagem */
  ateLa(s: number, ate: number, quando?: Date) {
    const [t, fim] = [this.valor(this.rota.t, s), this.valor(this.rota.t, ate)];
    const livre = this.rota.tempo - t;
    return { metros: max(0, ate - s), segundos: livre > 0 ? (this.falta(s, quando).segundos * max(0, fim - t)) / livre : 0 };
  }
  private pedacos: Pedacos | null = null;
  /** `quando`: saindo a esta hora, com o trânsito de costume; sem ela, a conta é com a rua livre */
  falta(s: number, quando?: Date) {
    const t = this.valor(this.rota.t, s);
    return { metros: max(0, this.rota.total - s), segundos: quando ? comTransito((this.pedacos ??= pedacos(this.rota)), t, quando) : max(0, this.rota.tempo - t) };
  }
  rua(s: number): Rua {
    const r = this.rota.ruas;
    let i = 0;
    while (i + 1 < r.length && r[i + 1].s <= s) i++;
    return r[i];
  }
  manobras(s: number): Manobra[] {
    const m = this.rota.manobras;
    let i = 0;
    while (i < m.length - 1 && m[i].s <= s) i++;
    return m.slice(i, i + 2);
  }
  radar(s: number) {
    return this.rota.radares.find((r) => r.s > s - 8) ?? null;
  }
  /** O ponto do caminho mais perto de onde o GPS diz que estamos, procurando só por perto de `s` */
  encaixar(x: number, y: number, rumo: number | null, de: number, ate: number, esperado?: number): { s: number; dist: number } {
    const { linha: l, s: S } = this.rota;
    let me = { s: de, dist: Infinity, nota: Infinity };
    for (let i = this.i(max(0, de)); i < S.length - 1 && S[i] <= ate; i++) {
      const [ax, ay, bx, by] = [l[i * 3], l[i * 3 + 1], l[i * 3 + 3], l[i * 3 + 4]];
      const [dx, dy] = [bx - ax, by - ay];
      const t = min(1, max(0, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
      const dist = hypot(x - ax - dx * t, y - ay - dy * t);
      const s = S[i] + (S[i + 1] - S[i]) * t;
      // a volta do quarteirão passa colada na ida: a direção e o quanto já se andou desempatam
      const nota = dist + (rumo === null ? 0 : (1 - Math.cos(rumo - atan2(dx, dy))) * 14) + (esperado === undefined ? 0 : min(20, abs(s - esperado) * 0.08));
      if (nota < me.nota) me = { s, dist, nota };
    }
    return me;
  }
}

export interface NoRadar {
  radar: Radar;
  dist: number;
  acima: boolean;
}

export interface Painel {
  kmh: number;
  limite: number;
  rua: string;
  manobra: { m: Manobra; dist: number } | null;
  depois: { m: Manobra; dist: number } | null;
  radar: NoRadar | null;
  falta: { metros: number; segundos: number } | null;
  /** a próxima parada, antes do destino */
  parada: { nome: string; metros: number; segundos: number } | null;
  /** 0 a 1 do caminho */
  feito: number;
  tunel: boolean;
  semSinal: boolean;
}

/** A partir de quantos metros o radar aparece: uns 14 segundos antes, nunca menos de 250 m */
export const alcanceDoRadar = (v: number) => min(700, max(250, v * 14));

export type Evento = 'radar' | 'acima' | 'manobra' | 'parada' | 'chegou' | 'fora';

export class Direcao {
  percurso: Percurso | null = null;
  fonte: 'simulada' | 'gps' = 'simulada';
  s = 0;
  v = 0;
  pausada = false;
  /** a simulação pode andar mais depressa */
  rapidez = 1;
  /** a hora de chegada conta o trânsito de costume */
  transito = true;
  lugar: Lugar;
  rua: RuaAqui | null = null;
  aoEvento: (e: Evento) => void = () => {};
  /** todos os radares, para avisar mesmo sem rota */
  radares: Radar[] = [];
  private leitura: Leitura | null = null;
  private sLido = 0;
  private fora = 0;
  private atras = 0;
  private avisado: Radar | null = null;
  private falado: Manobra | null = null;
  private apito = 0;
  private terminou = false;
  /** por quantas paradas já se passou nesta rota */
  paradasFeitas = 0;

  constructor(lugar: Lugar) {
    this.lugar = lugar;
  }

  comecar(rota: Rota, fonte: 'simulada' | 'gps') {
    this.percurso = new Percurso(rota);
    this.fonte = fonte;
    this.s = 0;
    this.sLido = 0;
    this.fora = this.atras = 0;
    this.terminou = false;
    this.paradasFeitas = 0;
    this.pausada = false;
    this.avisado = this.falado = null;
    if (fonte === 'simulada') this.v = 0;
    else if (this.leitura) this.s = this.sLido = this.percurso.encaixar(this.lugar.x, this.lugar.y, null, 0, 150).s;
  }
  encerrar() {
    this.percurso = null;
    if (this.fonte === 'simulada') this.v = 0;
    // parar no meio de um túnel deixa o carro na rua de cima
    this.lugar = { ...this.lugar, h: max(0, this.lugar.h), rampa: 0, v: this.v, volante: 0 };
    this.avisado = this.falado = null;
  }

  /** Chegou uma posição do GPS */
  ler(l: Leitura) {
    this.leitura = l;
    const p = this.percurso;
    if (!p || this.fonte !== 'gps') return;
    // parou ali perto, num estacionamento ou na rua do lado: a parada está feita, mesmo sem passar na porta
    const d = this.paradaAgora;
    if (d && l.v < 1.5 && l.precisao < 60 && hypot(l.x - d.x, l.y - d.y) < 130) this.fazerParada();
    const a = p.encaixar(l.x, l.y, l.v > 1 ? l.rumo : null, this.sLido - 40, this.sLido + 260 + l.v * 6, this.s);
    if (a.dist < max(32, l.precisao * 1.3 + 12)) {
      this.fora = 0;
      // voltar muito no caminho quase sempre é erro do GPS: só acredita se insistir
      this.atras = a.s < this.sLido - 15 ? this.atras + 1 : 0;
      if (this.atras === 0 || this.atras > 3) this.sLido = a.s;
    } else if (++this.fora === 3) this.aoEvento('fora');
  }
  /** Quanto tempo faz que o GPS não diz nada, em segundos */
  private calado(agora: number) {
    return this.leitura ? (agora - this.leitura.quando) / 1000 : Infinity;
  }

  /** Anda `dt` segundos. `agora` é performance.now() */
  andar(dt: number, agora: number) {
    if (this.percurso) this.fonte === 'gps' ? this.seguirGps(dt, agora) : this.simular(dt);
    else if (this.fonte === 'gps') this.passear(dt, agora);
    this.avisar(dt);
  }

  private simular(dt: number) {
    const p = this.percurso!;
    const alvo = this.pausada || this.terminou ? 0 : p.ritmo(this.s);
    this.v += min(2.4 * dt, max(-4.5 * dt, alvo - this.v));
    if (!this.pausada && !this.terminou) this.v = max(this.v, 0.25);
    this.s = min(p.rota.total, this.s + this.v * dt * this.rapidez);
    this.lugar = p.em(this.s, this.v);
    this.conferirChegada(0.5);
  }

  private seguirGps(dt: number, agora: number) {
    const p = this.percurso!;
    const calado = this.calado(agora);
    const l = this.leitura!;
    // no túnel o GPS some: segue na mesma velocidade até ele voltar
    const alvo = calado < 4 || (p.rua(this.s).tunel && calado < 150) ? l.v : 0;
    this.v += (alvo - this.v) * (1 - exp(-dt * 2.2));
    const esperado = this.sLido + l.v * min(calado, 2.5);
    const erro = esperado - this.s;
    if (calado < 4) {
      if (abs(erro) > 70) this.s = esperado;
      else this.s += max(-this.v * dt * 0.8, erro * (1 - exp(-dt * 1.3))); // corrige sem andar de ré
    } else this.sLido = this.s;
    this.s = min(p.rota.total, max(0, this.s + this.v * dt));
    this.lugar = p.em(this.s, this.v);
    this.conferirChegada(18);
  }

  /** Sem rota: segue o GPS, encostando na rua mais perto */
  private passear(dt: number, agora: number) {
    const l = this.leitura;
    if (!l) return;
    const calado = this.calado(agora);
    this.v += ((calado < 4 ? l.v : 0) - this.v) * (1 - exp(-dt * 2.2));
    if (this.v < 0.3) this.v = l.v < 0.3 ? 0 : this.v;
    const r = this.rua;
    const naRua = r && r.dist < 28;
    const rumoCerto = naRua ? r.rumo : (l.rumo ?? this.lugar.rumo);
    const { x, y, h, rumo } = this.lugar;
    const giro = menorArco(rumoCerto - rumo) * (1 - exp(-dt * 3));
    const novo = rumo + (this.v > 0.6 || naRua ? giro : 0);
    const passo = this.v * dt;
    const [ax, ay] = [naRua ? r.x : l.x, naRua ? r.y : l.y];
    const adiante = l.v * min(calado, 2.5);
    const [ex, ey] = [ax + Math.sin(rumoCerto) * adiante - x, ay + Math.cos(rumoCerto) * adiante - y];
    const longe = hypot(ex, ey) > 90;
    const k = longe ? 1 : 1 - exp(-dt * (this.v > 0.6 ? 1.5 : 0.9));
    this.lugar = {
      x: x + ex * k + (longe ? 0 : Math.sin(novo) * passo),
      y: y + ey * k + (longe ? 0 : Math.cos(novo) * passo),
      h: h + ((naRua ? max(0, r.h) : 0) - h) * (1 - exp(-dt * 2)), // sem rota não há túnel desenhado
      rumo: longe ? rumoCerto : novo,
      v: this.v,
      rampa: 0,
      volante: min(0.5, max(-0.5, -menorArco(rumoCerto - rumo) * 0.8)),
    };
  }

  get paradaAgora() {
    return this.percurso?.rota.paradas?.[this.paradasFeitas] ?? null;
  }
  private fazerParada() {
    this.paradasFeitas++;
    this.aoEvento('parada');
  }

  private conferirChegada(folga: number) {
    const d = this.paradaAgora;
    if (d && d.s - this.s <= folga) this.fazerParada();
    if (this.terminou || this.percurso!.rota.total - this.s > folga) return;
    this.terminou = true;
    this.aoEvento('chegou');
  }

  private radarAdiante(): NoRadar | null {
    const kmh = this.v * 3.6;
    const p = this.percurso;
    const alcance = alcanceDoRadar(this.v);
    if (p) {
      const r = p.radar(this.s);
      if (!r || r.s - this.s > alcance) return null;
      return { radar: r, dist: max(0, r.s - this.s), acima: r.limite > 0 && kmh > r.limite + 0.5 };
    }
    if (this.fonte !== 'gps' || this.v < 3) return null;
    const { x, y, rumo } = this.lugar;
    const [sx, sy] = [Math.sin(rumo), Math.cos(rumo)];
    let me: NoRadar | null = null;
    for (const r of this.radares) {
      const [dx, dy] = [r.x - x, r.y - y];
      const f = dx * sx + dy * sy;
      if (f < -8 || f > alcance || (me && f > me.dist)) continue;
      if (abs(dx * sy - dy * sx) > 14 + f * 0.07) continue;
      const k = Math.cos(r.rumo - rumo);
      if (k > 0.75 || (r.doisSentidos && k < -0.75)) me = { radar: r, dist: max(0, f), acima: r.limite > 0 && kmh > r.limite + 0.5 };
    }
    return me;
  }

  private noRadar: NoRadar | null = null;
  private avisar(dt: number) {
    this.noRadar = this.radarAdiante();
    const r = this.noRadar;
    this.apito -= dt;
    if (r && this.v > 0.5) {
      if (this.avisado !== r.radar) {
        this.avisado = r.radar;
        this.apito = 1.6;
        this.aoEvento(r.acima ? 'acima' : 'radar');
      } else if (r.acima && this.apito <= 0) {
        this.apito = 1.6;
        this.aoEvento('acima');
      }
    }
    const m = this.percurso?.manobras(this.s)[0];
    if (m && m !== this.falado && m.s - this.s < max(60, this.v * 6) && m.tipo !== 'chegada' && m.tipo !== 'parada') {
      this.falado = m;
      this.aoEvento('manobra');
    }
  }

  painel(agora: number): Painel {
    const p = this.percurso;
    const kmh = Math.round(this.v * 3.6);
    const base = { kmh, radar: this.noRadar, semSinal: this.fonte === 'gps' && this.calado(agora) > 6 };
    if (!p) return { ...base, limite: this.rua?.limite ?? 0, rua: this.rua?.nome ?? '', manobra: null, depois: null, falta: null, parada: null, feito: 0, tunel: false };
    const rua = p.rua(this.s);
    const [a, b] = p.manobras(this.s);
    const d = this.paradaAgora;
    const quando = this.transito ? new Date() : undefined;
    return {
      ...base,
      limite: rua.limite,
      rua: rua.nome,
      manobra: a ? { m: a, dist: max(0, a.s - this.s) } : null,
      depois: b && b.s - a.s < 260 ? { m: b, dist: b.s - a.s } : null,
      falta: p.falta(this.s, quando),
      parada: d ? { nome: d.nome, ...p.ateLa(this.s, d.s, quando) } : null,
      feito: this.s / p.rota.total,
      tunel: rua.tunel,
      semSinal: base.semSinal && !rua.tunel,
    };
  }

  get ultimaLeitura() {
    return this.leitura;
  }
  get chegou() {
    return this.terminou;
  }
}
