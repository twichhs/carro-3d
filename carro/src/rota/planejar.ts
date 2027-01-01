/** Do lugar em que o carro está até o destino: escolhe onde sair e chegar, e oferece um segundo caminho. */
import { simples } from './busca.ts';
import type { Calculadora } from './calcular.ts';
import { F, type Malha, type Perto } from './malha.ts';
import { montarRota, type Radar, type Rota } from './montar.ts';

export interface Destino {
  nome: string;
  onde: string;
  x: number;
  y: number;
  rua?: string;
  /** por onde passar antes de chegar, em ordem */
  paradas?: Destino[];
  /** por quantas já passou: quando a tela do carro volta de uma queda, os números e as cores continuam os mesmos */
  feitas?: number;
}

/** Ruas em que dá para parar: nada de túnel, viaduto ou via expressa, a não ser que não haja outra */
function chegadas(m: Malha, d: Destino): Perto[] {
  const rua = d.rua ? simples(d.rua) : '';
  const daRua = (p: Perto) => !!rua && simples(m.nomeDe(p.trecho)) === rua;
  for (const raio of [120, 350, 900, 2500]) {
    const serve = (p: Perto) => {
      const f = m.sinais[p.trecho];
      return !(f & (F.tunel | F.ponte | F.ligacao)) && (f & F.classe) >= 1 && ((f & F.classe) > 1 || raio > 900);
    };
    let boas = m.perto(d.x, d.y, raio).filter(serve);
    if (!boas.length) continue;
    // parques e hospitais são grandes: a rua do endereço pode passar mais longe do meio deles que a rua dos fundos
    if (rua && raio < 900 && !boas.some(daRua)) boas = boas.concat(m.perto(d.x, d.y, 900).filter((p) => serve(p) && daRua(p)));
    return boas
      .map((p) => ({ ...p, dist: p.dist * (daRua(p) ? 0.35 : 1) }))
      .sort((a, b) => a.dist - b.dist)
      .filter((p, _, a) => p.dist < a[0].dist + 60)
      .slice(0, 6);
  }
  return m.perto(d.x, d.y, 4000).slice(0, 3);
}

function partidas(m: Malha, x: number, y: number, rumo: number | null): Perto[] {
  for (const raio of [30, 80, 250, 900, 3000]) {
    // quem tem sinal de GPS não está num túnel: debaixo do MASP passa um
    const l = m.perto(x, y, raio).filter((p) => !(m.sinais[p.trecho] & F.tunel));
    if (!l.length) continue;
    // andando, só servem as ruas na direção em que o carro vai
    const certas = rumo === null ? l : l.filter((p) => Math.abs(Math.cos(p.rumo - rumo)) > 0.6 && (Math.cos(p.rumo - rumo) > 0 ? m.pode(p.trecho, false) : m.pode(p.trecho, true)));
    if (certas.length || raio >= 80) return (certas.length ? certas : l).slice(0, 5);
  }
  return [];
}

export function planejar(m: Malha, c: Calculadora, radares: Radar[], de: { x: number; y: number }, rumo: number | null, para: Destino, comAlternativa = true): Rota[] {
  const [saem, chegam] = [partidas(m, de.x, de.y, rumo), chegadas(m, para)];
  if (!saem.length || !chegam.length) return [];
  const a = c.rota(saem, chegam, rumo);
  if (!a) return [];
  const rotas = [montarRota(m, c, a.passos, radares, para)];
  if (!comAlternativa || rotas[0].total < 1500) return rotas;
  const usados = new Set(a.passos.map((p) => p.trecho));
  for (let vez = 0; vez < 2 && rotas.length < 2; vez++) {
    const b = c.rota(saem, chegam, rumo, usados);
    if (!b) break;
    const outra = montarRota(m, c, b.passos, radares, para);
    // só interessa se for mesmo outro caminho, e não muito pior: a pista ao lado da mesma avenida não conta
    if (outra.tempo < rotas[0].tempo * 1.4 + 120 && parecidas(rotas[0], outra) < 0.7) rotas.push(outra);
    for (const p of b.passos) usados.add(p.trecho);
  }
  return rotas.sort((x, y) => x.tempo - y.tempo);
}

/** Passa por todos os pontos, na ordem. Com paradas não há segundo caminho: cada pedaço já é o mais rápido. */
export function planejarViagem(m: Malha, c: Calculadora, radares: Radar[], de: { x: number; y: number }, rumo: number | null, pontos: Destino[], comAlternativa = true): Rota[] {
  if (pontos.length === 1) return planejar(m, c, radares, de, rumo, pontos[0], comAlternativa);
  const pernas: Rota[] = [];
  for (const p of pontos) {
    const u = pernas.at(-1)?.linha;
    // da parada, o carro sai de onde parou e para o lado em que está virado
    const n = u ? u.length : 0;
    const daqui = u ? { x: u[n - 3], y: u[n - 2] } : de;
    const virado = u && n > 12 ? Math.atan2(u[n - 3] - u[n - 12], u[n - 2] - u[n - 11]) : u ? null : rumo;
    const [r] = planejar(m, c, radares, daqui, virado, p, false);
    if (!r) return [];
    pernas.push(r);
  }
  return [juntar(pernas, pontos)];
}

/** Várias rotas, uma começando onde a outra acaba, viram uma só */
export function juntar(pernas: Rota[], pontos: Destino[]): Rota {
  const [linha, s, t, v]: number[][] = [[], [], [], []];
  const r: Rota = { ...pernas[0], ruas: [], manobras: [], radares: [], via: [], paradas: [] };
  pernas.forEach((p, k) => {
    const n = p.s.length;
    let i0 = 0;
    let [ds, dt] = [0, 0];
    if (k) {
      const q = linha.length;
      const [x, y] = [linha[q - 3], linha[q - 2]];
      const [fx, fy] = [x - linha[q - 12], y - linha[q - 11]];
      const l = Math.hypot(fx, fy) || 1;
      // a perna nova pode começar um pouco atrás de onde a outra parou: esses pontos fariam o carro andar de ré
      while (i0 < Math.min(12, n - 2) && ((p.linha[i0 * 3] - x) * fx + (p.linha[i0 * 3 + 1] - y) * fy) / l < 1.5) i0++;
      // ela vai mesmo para o outro lado (rua sem saída): não há o que aparar
      if (i0 === Math.min(12, n - 2)) i0 = 0;
      const vao = Math.hypot(p.linha[i0 * 3] - x, p.linha[i0 * 3 + 1] - y);
      ds = s.at(-1)! + vao - p.s[i0];
      dt = t.at(-1)! + vao / 6 - p.t[i0];
    }
    const la = (d: number) => Math.max(ds + p.s[i0], ds + d);
    for (let i = i0; i < n; i++) {
      linha.push(p.linha[i * 3], p.linha[i * 3 + 1], p.linha[i * 3 + 2]);
      s.push(ds + p.s[i]);
      t.push(dt + p.t[i]);
      v.push(p.v[i]);
    }
    r.ruas.push(...p.ruas.map((a) => ({ ...a, s: la(a.s) })));
    r.radares.push(...p.radares.map((a) => ({ ...a, s: la(a.s) })));
    const ultima = k === pernas.length - 1;
    r.manobras.push(...p.manobras.map((a) => ({ ...a, s: la(a.s), ...(a.tipo === 'chegada' && !ultima && { tipo: 'parada' as const, para: pontos[k].nome }) })));
    if (!ultima) r.paradas!.push({ s: s.at(-1)!, nome: pontos[k].nome, x: pontos[k].x, y: pontos[k].y });
    for (const a of p.via) if (!r.via.includes(a) && r.via.length < 3) r.via.push(a);
  });
  return { ...r, linha: Float32Array.from(linha), s: Float32Array.from(s), t: Float32Array.from(t), v: Float32Array.from(v), total: s.at(-1)!, tempo: t.at(-1)! };
}

/** Quanto da rota `b` passa a menos de uns 100 m da rota `a`, de 0 a 1 */
function parecidas(a: Rota, b: Rota): number {
  const L = 70;
  const chave = (x: number, y: number) => Math.floor(x / L) * 65536 + Math.floor(y / L);
  const perto = new Set<number>();
  for (let i = 0; i < a.s.length; i += 8) {
    for (let p = -1; p <= 1; p++) for (let q = -1; q <= 1; q++) perto.add(chave(a.linha[i * 3] + p * L, a.linha[i * 3 + 1] + q * L));
  }
  let [junto, total] = [0, 0];
  for (let i = 0; i < b.s.length; i += 8) {
    total++;
    if (perto.has(chave(b.linha[i * 3], b.linha[i * 3 + 1]))) junto++;
  }
  return junto / total;
}
