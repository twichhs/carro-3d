/** A malha de ruas da Grande São Paulo, lida de grafo.bin (formato em mapa/e_grafo.py). */
import { Leitor } from '../mundo/leitura.ts';

/** O que cada bit de `sinais` do trecho quer dizer */
export const F = { classe: 15, ligacao: 16, maoUnica: 32, rotatoria: 64, privada: 128, ponte: 256, tunel: 512, alta: 1024, semaforo: 2048, destino: 4096, ref: 8192, contra: 16384, terra: 32768 } as const;

/** 0 via expressa … 6 rua residencial, 8 acesso */
export type Classe = number;

/** Velocidade média sem trânsito, em km/h, por classe de rua */
const MEDIA = [86, 64, 40, 34, 30, 25, 22, 11, 12];
const CELULA = 250;

export interface Perto {
  trecho: number;
  /** posição ao longo do trecho, de 0 a 1, no sentido em que foi desenhado */
  t: number;
  x: number;
  y: number;
  h: number;
  dist: number;
  /** rumo do trecho ali, em radianos a partir do norte */
  rumo: number;
}

export class Malha {
  nNos = 0;
  nTrechos = 0;
  x!: Float32Array;
  y!: Float32Array;
  semaforo!: Uint8Array;
  de!: Uint32Array;
  para!: Uint32Array;
  sinais!: Uint16Array;
  faixas!: Uint8Array;
  limite!: Uint8Array;
  nome!: Uint32Array;
  comp!: Float32Array;
  /** pontos do meio de cada trecho: x, y, h */
  ini!: Uint32Array;
  pontos!: Float32Array;
  /** altura das duas pontas, só nos trechos altos ou baixos */
  pontas = new Map<number, [number, number]>();
  destino = new Map<number, number>();
  ref = new Map<number, number>();
  /** onde o carro anda, nas ruas fora do padrão: primeira faixa, a do meio e a última, em metros à direita do meio da rua; na mão dupla, depois as da volta */
  posicoes = new Map<number, number[]>();
  nomes!: string[];
  /** saídas de cada nó: trecho * 2 + (1 se for ao contrário) */
  saiIni!: Uint32Array;
  sai!: Uint32Array;
  /** conversões proibidas e obrigatórias por trecho de chegada */
  nao = new Map<number, number[]>();
  so = new Map<number, number[]>();
  private gx = 0;
  private gy = 0;
  private gl = 0;
  private ga = 0;
  private celIni!: Uint32Array;
  private cel!: Uint32Array;

  constructor(arquivo: ArrayBuffer) {
    const cab = new Uint32Array(arquivo, 0, 2);
    const L = new Leitor(new Uint8Array(arquivo, 8, cab[0]));
    this.nomes = new TextDecoder().decode(new Uint8Array(arquivo, 8 + cab[0], cab[1])).split('\n');
    L.i();
    const N = (this.nNos = L.i());
    const E = (this.nTrechos = L.i());
    this.x = new Float32Array(N);
    this.y = new Float32Array(N);
    this.semaforo = new Uint8Array(N);
    let [x, y] = [0, 0];
    for (let i = 0; i < N; i++) {
      x += L.i();
      y += L.i();
      this.x[i] = x / 8;
      this.y[i] = y / 8;
      this.semaforo[i] = L.i();
    }
    this.de = new Uint32Array(E);
    this.para = new Uint32Array(E);
    this.sinais = new Uint16Array(E);
    this.faixas = new Uint8Array(E);
    this.limite = new Uint8Array(E);
    this.nome = new Uint32Array(E);
    this.comp = new Float32Array(E);
    this.ini = new Uint32Array(E + 1);
    let pts = new Float32Array(5_000_000);
    let n = 0;
    let [a, nome] = [0, 0];
    for (let e = 0; e < E; e++) {
      a += L.i();
      const b = a + L.i();
      const f = L.i();
      const fl = L.i();
      nome += L.i();
      const k = L.i();
      this.de[e] = a;
      this.para[e] = b;
      this.sinais[e] = f;
      this.faixas[e] = fl >> 4;
      this.limite[e] = (fl & 15) * 10;
      this.nome[e] = nome;
      if (f & F.destino) this.destino.set(e, L.i());
      if (f & F.ref) this.ref.set(e, L.i());
      if (f & 65536) this.posicoes.set(e, Array.from({ length: f & F.maoUnica ? 3 : 6 }, () => L.i() / 10));
      this.ini[e] = n / 3;
      if (n + k * 3 > pts.length) {
        const m = new Float32Array(pts.length * 1.5);
        m.set(pts);
        pts = m;
      }
      let [px, py] = [Math.round(this.x[a] * 8), Math.round(this.y[a] * 8)];
      for (let i = 0; i < k; i++) {
        px += L.i();
        py += L.i();
        pts[n + i * 3] = px / 8;
        pts[n + i * 3 + 1] = py / 8;
      }
      if (f & F.alta) {
        const z0 = L.i() / 10;
        for (let i = 0; i < k; i++) pts[n + i * 3 + 2] = L.i() / 10;
        this.pontas.set(e, [z0, L.i() / 10]);
      }
      n += k * 3;
      let c = 0;
      let [ux, uy] = [this.x[a], this.y[a]];
      for (let i = n - k * 3; i < n; i += 3) {
        c += Math.hypot(pts[i] - ux, pts[i + 1] - uy);
        [ux, uy] = [pts[i], pts[i + 1]];
      }
      this.comp[e] = c + Math.hypot(this.x[b] - ux, this.y[b] - uy);
    }
    this.ini[E] = n / 3;
    this.pontos = pts.slice(0, n);
    const R = L.i();
    let v = 0;
    for (let i = 0; i < R; i++) {
      v += L.i();
      const [ea, eb, so] = [L.i(), L.i(), L.i()];
      const m = so ? this.so : this.nao;
      const l = m.get(ea);
      if (l) l.push(eb);
      else m.set(ea, [eb]);
    }
    this.ligar();
    this.quadricular();
  }

  /** mão da rua: dá para andar neste sentido? */
  pode(trecho: number, aoContrario: boolean): boolean {
    const f = this.sinais[trecho];
    if (!(f & F.maoUnica)) return true;
    return !!(f & F.contra) === aoContrario;
  }

  private ligar() {
    const { nNos: N, nTrechos: E, de, para } = this;
    const conta = new Uint32Array(N + 1);
    for (let e = 0; e < E; e++) {
      if (this.pode(e, false)) conta[de[e] + 1]++;
      if (this.pode(e, true)) conta[para[e] + 1]++;
    }
    for (let i = 0; i < N; i++) conta[i + 1] += conta[i];
    this.saiIni = conta.slice();
    this.sai = new Uint32Array(conta[N]);
    for (let e = 0; e < E; e++) {
      if (this.pode(e, false)) this.sai[conta[de[e]]++] = e * 2;
      if (this.pode(e, true)) this.sai[conta[para[e]]++] = e * 2 + 1;
    }
  }

  private quadricular() {
    let [x1, y1, x2, y2] = [Infinity, Infinity, -Infinity, -Infinity];
    for (let i = 0; i < this.nNos; i++) {
      x1 = Math.min(x1, this.x[i]);
      x2 = Math.max(x2, this.x[i]);
      y1 = Math.min(y1, this.y[i]);
      y2 = Math.max(y2, this.y[i]);
    }
    this.gx = Math.floor(x1 / CELULA) - 2;
    this.gy = Math.floor(y1 / CELULA) - 2;
    this.gl = Math.floor(x2 / CELULA) + 3 - this.gx;
    this.ga = Math.floor(y2 / CELULA) + 3 - this.gy;
    const conta = new Uint32Array(this.gl * this.ga + 1);
    const lista: number[] = [];
    const quais = (e: number) => {
      lista.length = 0;
      let [ux, uy] = [this.x[this.de[e]], this.y[this.de[e]]];
      const ate = (vx: number, vy: number) => {
        const [i1, i2] = [Math.floor(Math.min(ux, vx) / CELULA) - this.gx, Math.floor(Math.max(ux, vx) / CELULA) - this.gx];
        const [j1, j2] = [Math.floor(Math.min(uy, vy) / CELULA) - this.gy, Math.floor(Math.max(uy, vy) / CELULA) - this.gy];
        for (let j = j1; j <= j2; j++) {
          for (let i = i1; i <= i2; i++) {
            const c = j * this.gl + i;
            if (c >= 0 && c < conta.length - 1 && !lista.includes(c)) lista.push(c);
          }
        }
        [ux, uy] = [vx, vy];
      };
      for (let i = this.ini[e]; i < this.ini[e + 1]; i++) ate(this.pontos[i * 3], this.pontos[i * 3 + 1]);
      ate(this.x[this.para[e]], this.y[this.para[e]]);
      return lista;
    };
    for (let e = 0; e < this.nTrechos; e++) for (const c of quais(e)) conta[c + 1]++;
    for (let i = 1; i < conta.length; i++) conta[i] += conta[i - 1];
    this.celIni = conta.slice();
    this.cel = new Uint32Array(conta[conta.length - 1]);
    for (let e = 0; e < this.nTrechos; e++) for (const c of quais(e)) this.cel[conta[c]++] = e;
  }

  /** Pontos do trecho em ordem (x, y, h), do começo ao fim ou ao contrário */
  geometria(e: number, aoContrario = false): number[][] {
    const z = this.pontas.get(e) ?? [0, 0];
    const p: number[][] = [[this.x[this.de[e]], this.y[this.de[e]], z[0]]];
    for (let i = this.ini[e]; i < this.ini[e + 1]; i++) p.push([this.pontos[i * 3], this.pontos[i * 3 + 1], this.pontos[i * 3 + 2]]);
    p.push([this.x[this.para[e]], this.y[this.para[e]], z[1]]);
    return aoContrario ? p.reverse() : p;
  }

  /** Trechos perto de um ponto, do mais perto para o mais longe */
  perto(x: number, y: number, raio: number): Perto[] {
    const achados = new Map<number, Perto>();
    const [i1, i2] = [Math.floor((x - raio) / CELULA) - this.gx, Math.floor((x + raio) / CELULA) - this.gx];
    const [j1, j2] = [Math.floor((y - raio) / CELULA) - this.gy, Math.floor((y + raio) / CELULA) - this.gy];
    for (let j = Math.max(0, j1); j <= Math.min(this.ga - 1, j2); j++) {
      for (let i = Math.max(0, i1); i <= Math.min(this.gl - 1, i2); i++) {
        const c = j * this.gl + i;
        for (let k = this.celIni[c]; k < this.celIni[c + 1]; k++) {
          const e = this.cel[k];
          if (achados.has(e)) continue;
          const p = this.encaixar(e, x, y);
          if (p.dist <= raio) achados.set(e, p);
        }
      }
    }
    return [...achados.values()].sort((a, b) => a.dist - b.dist);
  }

  encaixar(e: number, x: number, y: number): Perto {
    const g = this.geometria(e);
    let me = { d: Infinity, s: 0, x: 0, y: 0, h: 0, rumo: 0 };
    let s = 0;
    for (let i = 1; i < g.length; i++) {
      const [ax, ay, ah] = g[i - 1];
      const [bx, by, bh] = g[i];
      const [dx, dy] = [bx - ax, by - ay];
      const l2 = dx * dx + dy * dy || 1e-9;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / l2));
      const [px, py] = [ax + dx * t, ay + dy * t];
      const d = Math.hypot(x - px, y - py);
      const l = Math.sqrt(l2);
      if (d < me.d) me = { d, s: s + l * t, x: px, y: py, h: ah + (bh - ah) * t, rumo: Math.atan2(dx, dy) };
      s += l;
    }
    return { trecho: e, t: s ? Math.min(1, me.s / s) : 0, x: me.x, y: me.y, h: me.h, dist: me.d, rumo: me.rumo };
  }

  classe(e: number): Classe {
    return this.sinais[e] & F.classe;
  }
  /** Nome que a pessoa reconhece: a rua, ou o número da rodovia */
  nomeDe(e: number): string {
    return this.nomes[this.nome[e]] || this.nomes[this.ref.get(e) ?? 0] || '';
  }
  destinoDe(e: number): string {
    return this.nomes[this.destino.get(e) ?? 0];
  }
  /** Limite marcado no mapa, em km/h; 0 quando não se sabe */
  limiteDe(e: number): number {
    return this.limite[e];
  }
  /** Limite que o Código de Trânsito dá para uma rua sem placa, usado só para simular */
  limitePadrao(e: number): number {
    const c = this.classe(e);
    if (this.sinais[e] & F.ligacao) return 40;
    return [90, 70, 50, 50, 40, 40, 30, 20, 20][c];
  }
  /** metros por segundo que se espera andar ali, sem trânsito */
  ritmo(e: number): number {
    const f = this.sinais[e];
    const c = f & F.classe;
    let v = f & F.ligacao ? Math.min(MEDIA[c], 38) : MEDIA[c];
    const l = this.limite[e];
    if (l) v = Math.min(v, l * 0.94);
    if (f & F.rotatoria) v = Math.min(v, 22);
    if (f & F.terra) v *= 0.55;
    return v / 3.6;
  }
}
