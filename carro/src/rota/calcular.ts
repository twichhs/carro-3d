/** Procura o caminho mais rápido (A*), respeitando mão, conversões proibidas e semáforos. */
import { F, type Malha, type Perto } from './malha.ts';

export interface Passo {
  trecho: number;
  aoContrario: boolean;
  /** pedaço percorrido, de 0 a 1 no sentido em que se anda */
  de: number;
  ate: number;
}

/** Fila que devolve sempre o menor custo */
class Fila {
  private k = new Float64Array(1 << 16);
  private v = new Uint32Array(1 << 16);
  n = 0;
  por(custo: number, valor: number) {
    if (this.n === this.k.length) {
      const [k, v] = [new Float64Array(this.n * 2), new Uint32Array(this.n * 2)];
      k.set(this.k);
      v.set(this.v);
      [this.k, this.v] = [k, v];
    }
    let i = this.n++;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (this.k[p] <= custo) break;
      this.k[i] = this.k[p];
      this.v[i] = this.v[p];
      i = p;
    }
    this.k[i] = custo;
    this.v[i] = valor;
  }
  custo = 0;
  tirar(): number {
    const r = this.v[0];
    this.custo = this.k[0];
    const [k, v] = [this.k[--this.n], this.v[this.n]];
    let i = 0;
    for (;;) {
      let f = i * 2 + 1;
      if (f >= this.n) break;
      if (f + 1 < this.n && this.k[f + 1] < this.k[f]) f++;
      if (this.k[f] >= k) break;
      this.k[i] = this.k[f];
      this.v[i] = this.v[f];
      i = f;
    }
    this.k[i] = k;
    this.v[i] = v;
    return r;
  }
}

const RAPIDO = 27; // m/s: ninguém chega mais depressa que isto em linha reta
export const menorArco = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

export class Calculadora {
  private custo: Float64Array;
  private veio: Int32Array;
  private vez: Uint32Array;
  private rodada = 0;
  /** rumo de chegada e de saída de cada trecho, no sentido desenhado */
  private r0: Float32Array;
  private r1: Float32Array;

  constructor(private m: Malha) {
    const E = m.nTrechos;
    this.custo = new Float64Array(E * 2);
    this.veio = new Int32Array(E * 2);
    this.vez = new Uint32Array(E * 2);
    this.r0 = new Float32Array(E);
    this.r1 = new Float32Array(E);
    for (let e = 0; e < E; e++) {
      const [a, b] = [m.de[e], m.para[e]];
      const [i, f] = [m.ini[e], m.ini[e + 1]];
      const p = m.pontos;
      const [ax, ay, bx, by] = [m.x[a], m.y[a], m.x[b], m.y[b]];
      const [cx, cy] = f > i ? [p[i * 3], p[i * 3 + 1]] : [bx, by];
      const [dx, dy] = f > i ? [p[(f - 1) * 3], p[(f - 1) * 3 + 1]] : [ax, ay];
      this.r0[e] = Math.atan2(cx - ax, cy - ay);
      this.r1[e] = Math.atan2(bx - dx, by - dy);
    }
  }

  /** rumo com que se entra (0) ou se sai (1) de um trecho andando naquele sentido */
  rumo(s: number, ponta: 0 | 1): number {
    const e = s >> 1;
    if (s & 1) return (ponta ? this.r0[e] : this.r1[e]) + Math.PI;
    return ponta ? this.r1[e] : this.r0[e];
  }

  /** `evitar` encarece trechos já usados, para achar um caminho diferente */
  rota(de: Perto[], para: Perto[], rumo: number | null, evitar?: Set<number>): { passos: Passo[]; tempo: number; custo: number } | null {
    const { m, custo, veio, vez } = this;
    const vezAgora = ++this.rodada;
    const fila = new Fila();
    const alvo = new Map<number, Perto>();
    for (const p of para) {
      if (m.pode(p.trecho, false)) alvo.set(p.trecho * 2, p);
      if (m.pode(p.trecho, true)) alvo.set(p.trecho * 2 + 1, p);
    }
    const [ax, ay] = [para[0].x, para[0].y];
    const falta = (no: number) => Math.hypot(m.x[no] - ax, m.y[no] - ay) / RAPIDO;
    const fim = (s: number) => (s & 1 ? m.de[s >> 1] : m.para[s >> 1]);
    const peso = (e: number) => {
      const f = m.sinais[e];
      let k = 1;
      if (f & F.privada) k *= 4;
      if ((f & F.classe) === 8) k *= 1.7;
      if (evitar?.has(e)) k *= 1.5;
      return (m.comp[e] / m.ritmo(e)) * k;
    };
    const inicio = new Map<number, Perto>();
    let melhor = Infinity;
    let chegou = -1;
    for (const p of de) {
      for (const contra of [false, true]) {
        if (!m.pode(p.trecho, contra)) continue;
        const s = p.trecho * 2 + (contra ? 1 : 0);
        const t = contra ? 1 - p.t : p.t;
        let c = p.dist * 0.6 + peso(p.trecho) * (1 - t);
        // quem está andando não consegue dar meia-volta na hora
        if (rumo !== null && Math.cos(rumo - p.rumo - (contra ? Math.PI : 0)) < 0.2) c += 45;
        const a = alvo.get(s);
        if (a) {
          const ta = contra ? 1 - a.t : a.t;
          const direto = p.dist * 0.6 + peso(p.trecho) * (ta - t);
          if (ta >= t && direto < melhor) {
            melhor = direto;
            chegou = s;
            custo[s] = c;
            veio[s] = -1;
            vez[s] = vezAgora;
            inicio.set(s, p);
            continue;
          }
        }
        if (vez[s] === vezAgora && custo[s] <= c) continue;
        custo[s] = c;
        veio[s] = -1;
        vez[s] = vezAgora;
        inicio.set(s, p);
        fila.por(c + falta(fim(s)), s);
      }
    }
    if (chegou >= 0) {
      const a = alvo.get(chegou)!;
      const p = inicio.get(chegou)!;
      const c = !!(chegou & 1);
      const [t0, t1] = c ? [1 - p.t, 1 - a.t] : [p.t, a.t];
      return { passos: [{ trecho: chegou >> 1, aoContrario: c, de: t0, ate: t1 }], tempo: (m.comp[chegou >> 1] * (t1 - t0)) / m.ritmo(chegou >> 1), custo: melhor };
    }
    while (fila.n) {
      const s = fila.tirar();
      if (fila.custo >= melhor) break;
      const no = fim(s);
      const c = custo[s];
      if (fila.custo > c + falta(no) + 1e-6) continue; // versão antiga na fila
      const e = s >> 1;
      const so = m.so.get(e);
      const nao = m.nao.get(e);
      const rs = this.rumo(s, 1);
      const [i1, i2] = [m.saiIni[no], m.saiIni[no + 1]];
      const semSaida = i2 - i1 === 1;
      const semaforo = m.semaforo[no] ? 7 : 0;
      for (let i = i1; i < i2; i++) {
        const t = m.sai[i];
        const f = t >> 1;
        if (f === e && !semSaida) continue;
        if (nao?.includes(f)) continue;
        if (so?.length && so.some((q) => m.de[q] === no || m.para[q] === no) && !so.includes(f)) continue;
        const ang = menorArco(this.rumo(t, 0) - rs);
        const vira = Math.abs(ang);
        let extra = semaforo;
        if (f === e) extra += 25;
        else if (i2 - i1 > 1) {
          if (vira > 2.6) extra += 28;
          else if (vira > 0.7) extra += ang < 0 && !(m.sinais[e] & F.maoUnica) ? 9 : 4;
        }
        // sair de uma avenida para uma rua pequena e voltar logo depois não compensa
        if (m.classe(f) > m.classe(e) + 2) extra += 4;
        const a = alvo.get(t);
        if (a) {
          const ta = t & 1 ? 1 - a.t : a.t;
          const cc = c + extra + peso(f) * ta + a.dist * 0.6;
          if (cc < melhor && (f !== e || semSaida)) {
            melhor = cc;
            chegou = t;
            this.veioFim = s;
          }
        }
        const nc = c + extra + peso(f);
        if (vez[t] === vezAgora && custo[t] <= nc) continue;
        custo[t] = nc;
        veio[t] = s;
        vez[t] = vezAgora;
        fila.por(nc + falta(fim(t)), t);
      }
    }
    if (chegou < 0) return null;
    const passos: Passo[] = [];
    const a = alvo.get(chegou)!;
    passos.push({ trecho: chegou >> 1, aoContrario: !!(chegou & 1), de: 0, ate: chegou & 1 ? 1 - a.t : a.t });
    for (let s = this.veioFim; s >= 0; s = veio[s]) {
      const p = veio[s] < 0 ? inicio.get(s)! : null;
      passos.push({ trecho: s >> 1, aoContrario: !!(s & 1), de: p ? (s & 1 ? 1 - p.t : p.t) : 0, ate: 1 });
    }
    passos.reverse();
    let tempo = 0;
    for (let i = 0; i < passos.length; i++) {
      const p = passos[i];
      tempo += (m.comp[p.trecho] * (p.ate - p.de)) / m.ritmo(p.trecho);
      if (i && m.semaforo[p.aoContrario ? m.para[p.trecho] : m.de[p.trecho]]) tempo += 7;
    }
    return { passos, tempo, custo: melhor };
  }
  private veioFim = -1;
}
