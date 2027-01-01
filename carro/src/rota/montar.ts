/** Transforma o caminho calculado em algo para dirigir: uma linha suave na faixa certa, as manobras, os radares e as velocidades. */
import { menorArco, type Calculadora, type Passo } from './calcular.ts';
import { F, type Malha } from './malha.ts';

export type TipoManobra = 'leve' | 'vire' | 'forte' | 'retorno' | 'rotatoria' | 'saida' | 'mantenha' | 'parada' | 'chegada';

export interface Manobra {
  tipo: TipoManobra;
  /** -1 esquerda, 1 direita, 0 em frente */
  lado: -1 | 0 | 1;
  /** onde acontece, em metros desde a partida */
  s: number;
  /** a rua em que se entra */
  para: string;
  /** o que diz a placa da saída */
  placa: string;
  /** quanto a direção muda, em radianos (positivo para a direita) */
  angulo: number;
  /** na rotatória, qual saída pegar */
  saida: number;
}

/** 0 radar de velocidade, 1 lombada eletrônica, 2 avanço de sinal, 3 velocidade e avanço de sinal */
export type TipoRadar = 0 | 1 | 2 | 3;
export interface Radar {
  x: number;
  y: number;
  /** rumo de quem é fiscalizado, em radianos a partir do norte */
  rumo: number;
  doisSentidos: boolean;
  tipo: TipoRadar;
  /** km/h; 0 quando a base não diz ou quando ele não mede velocidade */
  limite: number;
  rua: string;
}
export interface RadarNaRota extends Radar {
  s: number;
}

export interface Rua {
  /** começa aqui, em metros */
  s: number;
  nome: string;
  /** limite da via no mapa; 0 quando não se sabe */
  limite: number;
  classe: number;
  tunel: boolean;
}

export interface Rota {
  /** x, y, altura a cada 2,5 m, já na faixa em que o carro anda */
  linha: Float32Array;
  /** metros desde a partida em cada ponto */
  s: Float32Array;
  /** segundos desde a partida em cada ponto, sem trânsito */
  t: Float32Array;
  /** velocidade da simulação em cada ponto, em m/s */
  v: Float32Array;
  ruas: Rua[];
  manobras: Manobra[];
  radares: RadarNaRota[];
  total: number;
  tempo: number;
  /** as ruas principais, para dizer por onde vai */
  via: string[];
  /** onde ficam as paradas do meio do caminho, em metros desde a partida */
  paradas?: { s: number; nome: string; x: number; y: number }[];
}

const PASSO = 2.5;
/** a maior inclinação dentro de um túnel: 7 m a cada 100 */
const DESCIDA = 0.07;

/** a mesma conta que fez o desenho das ruas (mapa/b_relevo.py) */
function largura(m: Malha, e: number) {
  const f = m.sinais[e];
  const n = m.faixas[e];
  if (f & F.ligacao) return n * 3.4 + 1.6;
  return Math.max(n * 3.25 + 0.8, [8, 8, 7.4, 7.4, 8.2, 7, f & F.maoUnica ? 6.6 : 7.4, 5.5, 3.6][f & F.classe]);
}

/**
 * Distância do meio da rua até o meio da faixa em que o carro anda, para a direita. `lado` escolhe a faixa da ponta, perto
 * de uma curva. As ruas com faixa de ônibus, ou com mais faixas para um lado, trazem as medidas no arquivo.
 */
export function faixa(m: Malha, e: number, aoContrario: boolean, lado: -1 | 0 | 1): number {
  const maoUnica = !!(m.sinais[e] & F.maoUnica);
  const p = m.posicoes.get(e);
  if (p) return p[(aoContrario && !maoUnica ? 3 : 0) + lado + 1];
  const l = largura(m, e);
  const n = Math.max(1, m.faixas[e]);
  // as da minha mão, e quantas ficam à esquerda delas
  const minhas = maoUnica ? n : aoContrario ? Math.floor(n / 2) : Math.ceil(n / 2);
  if (!minhas || (n === 1 && !maoUnica)) return l / 4;
  const i = lado < 0 ? 0 : lado > 0 ? minhas - 1 : Math.floor(minhas / 2);
  return ((n - minhas + i + 0.5) * (l - 0.7)) / n + 0.35 - l / 2;
}

/** média com os vizinhos; as pontas ficam onde estão */
function alisar(a: Float64Array, vao: number, vezes = 1): Float64Array {
  const n = a.length;
  for (let q = 0; q < vezes; q++) {
    const soma = new Float64Array(n + 1);
    for (let i = 0; i < n; i++) soma[i + 1] = soma[i] + a[i];
    const b = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const k = Math.min(vao, i, n - 1 - i);
      b[i] = (soma[i + k + 1] - soma[i - k]) / (k * 2 + 1);
    }
    a = b;
  }
  return a;
}

/** Nas esquinas mais fechadas um carro de verdade abre a curva: alisa mais, só ali, até caber no raio de giro */
function abrirCurvas(x: Float64Array, y: Float64Array) {
  const n = x.length;
  for (let vez = 0; vez < 14; vez++) {
    const mexer = new Uint8Array(n);
    let achou = false;
    for (let i = 2; i < n - 2; i++) {
      const [ax, ay, bx, by] = [x[i] - x[i - 2], y[i] - y[i - 2], x[i + 2] - x[i], y[i + 2] - y[i]];
      const g = Math.abs(menorArco(Math.atan2(bx, by) - Math.atan2(ax, ay)));
      if (g < 0.25 || g / Math.max(0.5, (Math.hypot(ax, ay) + Math.hypot(bx, by)) / 2) < 0.2) continue;
      achou = true;
      for (let j = Math.max(1, i - 7); j <= Math.min(n - 2, i + 7); j++) mexer[j] = 1;
    }
    if (!achou) return;
    const [ax, ay] = [alisar(x, 3), alisar(y, 3)];
    for (let i = 0; i < n; i++) if (mexer[i]) [x[i], y[i]] = [ax[i], ay[i]];
  }
}

const saidaDe = (p: Passo) => p.trecho * 2 + (p.aoContrario ? 1 : 0);

export function montarRota(m: Malha, c: Calculadora, passos: Passo[], radares: Radar[], destino: { x: number; y: number }): Rota {
  // ---------- 1. linha do meio das ruas, com um ponto a cada 2,5 m ----------
  const cx: number[] = [];
  const cy: number[] = [];
  const ch: number[] = [];
  const dono: number[] = []; // de qual passo é cada ponto
  const comeca: number[] = []; // primeiro ponto de cada passo
  let sobra = 0;
  passos.forEach((p, k) => {
    const g = m.geometria(p.trecho, p.aoContrario);
    const [de, ate] = [m.comp[p.trecho] * p.de, m.comp[p.trecho] * p.ate];
    comeca.push(cx.length);
    let s = 0;
    let quer = de + (k ? sobra : 0);
    for (let i = 1; i < g.length; i++) {
      const [ax, ay, ah] = g[i - 1];
      const [bx, by, bh] = g[i];
      const l = Math.hypot(bx - ax, by - ay);
      while (l > 0 && quer <= s + l && quer <= ate) {
        const t = (quer - s) / l;
        cx.push(ax + (bx - ax) * t);
        cy.push(ay + (by - ay) * t);
        ch.push(ah + (bh - ah) * t);
        dono.push(k);
        quer += PASSO;
      }
      s += l;
    }
    sobra = Math.max(0, quer - ate);
  });
  if (cx.length < 2) {
    // partida e chegada no mesmo lugar: uma linha curtinha basta
    const p = passos[0];
    const g = m.geometria(p.trecho, p.aoContrario);
    for (const q of [g[0], g[1]]) {
      cx.push(q[0]);
      cy.push(q[1]);
      ch.push(q[2]);
      dono.push(0);
    }
  }
  const n = cx.length;
  // quando a boca do túnel está no nível da rua, ele desce aos poucos, em vez de despencar
  const noTunel = (i: number) => !!(m.sinais[passos[dono[i]].trecho] & F.tunel);
  for (let i = 1; i < n; i++) if (noTunel(i)) ch[i] = Math.max(ch[i], ch[i - 1] - DESCIDA * PASSO);
  for (let i = n - 2; i >= 0; i--) if (noTunel(i)) ch[i] = Math.max(ch[i], ch[i + 1] - DESCIDA * PASSO);
  // ao lado da rampa de um túnel em que a rota não entra, ela segue no nível da rua
  for (let i = 0, j = 0; i < n; i = j + 1) {
    let entra = false;
    for (j = i; j < n && ch[j] < 0; j++) entra ||= noTunel(j);
    if (!entra) ch.fill(0, i, j);
  }

  // ---------- 2. manobras ----------
  const brutas = acharManobras(m, c, passos);

  // ---------- 3. a linha vai para a faixa do carro ----------
  const lado = new Float64Array(n);
  for (let i = 0; i < n; i++) lado[i] = faixa(m, passos[dono[i]].trecho, passos[dono[i]].aoContrario, 0);
  for (const b of brutas) {
    if (!b.lado || b.tipo === 'chegada' || b.tipo === 'rotatoria') continue;
    // chega pela faixa da ponta e entra na rua nova também por ela
    const i0 = comeca[b.passo];
    for (let i = Math.max(0, i0 - 32); i < Math.min(n, i0 + 6); i++) lado[i] = faixa(m, passos[dono[i]].trecho, passos[dono[i]].aoContrario, b.lado);
  }
  const desvio = alisar(lado, 7, 2);
  const [mx, my] = [alisar(Float64Array.from(cx), 2, 2), alisar(Float64Array.from(cy), 2, 2)];
  const mh = alisar(Float64Array.from(ch), 3, 2);
  let qx: Float64Array = new Float64Array(n);
  let qy: Float64Array = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const [a, b] = [Math.max(0, i - 2), Math.min(n - 1, i + 2)];
    const [dx, dy] = [mx[b] - mx[a], my[b] - my[a]];
    const l = Math.hypot(dx, dy) || 1;
    qx[i] = mx[i] + (dy / l) * desvio[i];
    qy[i] = my[i] - (dx / l) * desvio[i];
  }
  [qx, qy] = [alisar(qx, 2, 2), alisar(qy, 2, 2)];
  abrirCurvas(qx, qy);

  // ---------- 4. distância, tempo e velocidade em cada ponto ----------
  const linha = new Float32Array(n * 3);
  const s = new Float32Array(n);
  const t = new Float32Array(n);
  let [ds, dt] = [0, 0];
  for (let i = 0; i < n; i++) {
    if (i) {
      const l = Math.hypot(qx[i] - qx[i - 1], qy[i] - qy[i - 1]);
      const p = passos[dono[i]];
      ds += l;
      dt += l / m.ritmo(p.trecho);
      if (dono[i] !== dono[i - 1] && m.semaforo[p.aoContrario ? m.para[p.trecho] : m.de[p.trecho]]) dt += 7;
    }
    linha.set([qx[i], qy[i], mh[i]], i * 3);
    s[i] = ds;
    t[i] = dt;
  }
  const v = velocidades(m, passos, dono, qx, qy, s);

  // ---------- 5. nome e limite ao longo do caminho ----------
  const ruas: Rua[] = [];
  passos.forEach((p, k) => {
    const i = Math.min(comeca[k], n - 1);
    const r: Rua = { s: k ? s[i] : 0, nome: m.nomeDe(p.trecho), limite: m.limiteDe(p.trecho), classe: m.classe(p.trecho), tunel: !!(m.sinais[p.trecho] & F.tunel) };
    const u = ruas.at(-1);
    if (u && u.nome === r.nome && u.limite === r.limite && u.classe === r.classe && u.tunel === r.tunel) return;
    ruas.push(r);
  });
  const manobras: Manobra[] = brutas.map(({ passo, ...b }) => ({ ...b, s: s[Math.min(comeca[passo], n - 1)] }));
  const fim = passos.at(-1)!;
  const rumoFim = Math.atan2(qx[n - 1] - qx[Math.max(0, n - 4)], qy[n - 1] - qy[Math.max(0, n - 4)]);
  const [ex, ey] = [destino.x - qx[n - 1], destino.y - qy[n - 1]];
  const paraDireita = ex * Math.cos(rumoFim) - ey * Math.sin(rumoFim);
  manobras.push({ tipo: 'chegada', lado: Math.abs(paraDireita) < 6 ? 0 : paraDireita > 0 ? 1 : -1, s: ds, para: m.nomeDe(fim.trecho), placa: '', angulo: 0, saida: 0 });

  // por onde vai: as ruas em que se anda mais
  const soma = new Map<string, number>();
  ruas.forEach((r, i) => r.nome && soma.set(r.nome, (soma.get(r.nome) ?? 0) + ((ruas[i + 1]?.s ?? ds) - r.s) * (r.classe < 3 ? 1.5 : 1)));
  const via = [...soma].sort((a, b) => b[1] - a[1]).slice(0, 2).map((x) => x[0]);
  return { linha, s, t, v, ruas, manobras, radares: radaresNaRota(linha, s, radares, ruas), total: ds, tempo: dt, via };
}

/** Anda no limite da via, freia antes das curvas e para na chegada */
function velocidades(m: Malha, passos: Passo[], dono: number[], x: Float64Array, y: Float64Array, s: Float32Array): Float32Array {
  const n = s.length;
  const v = new Float64Array(n);
  const curva = new Float64Array(n);
  for (let i = 4; i < n - 4; i++) {
    const a = Math.atan2(x[i] - x[i - 4], y[i] - y[i - 4]);
    const b = Math.atan2(x[i + 4] - x[i], y[i + 4] - y[i]);
    curva[i] = Math.abs(menorArco(b - a)) / Math.max(4, (s[i + 4] - s[i - 4]) / 2);
  }
  for (let i = 0; i < n; i++) {
    const e = passos[dono[i]].trecho;
    const limite = (m.limiteDe(e) || m.limitePadrao(e)) / 3.6;
    // ninguém fica cravado no limite: a velocidade respira um pouco
    const folga = 0.955 + 0.03 * Math.sin(s[i] / 97) + 0.015 * Math.sin(s[i] / 31);
    v[i] = Math.min(limite * folga, Math.sqrt(2.5 / Math.max(curva[i], 1e-5)));
  }
  v[0] = 0.4;
  v[n - 1] = 0;
  for (let i = 1; i < n; i++) v[i] = Math.min(v[i], Math.sqrt(v[i - 1] ** 2 + 2 * 1.5 * (s[i] - s[i - 1])));
  for (let i = n - 2; i >= 0; i--) v[i] = Math.min(v[i], Math.sqrt(v[i + 1] ** 2 + 2 * 1.9 * (s[i + 1] - s[i])));
  return Float32Array.from(v);
}

/** Os radares que fiscalizam quem passa por este caminho, neste sentido */
export function radaresNaRota(linha: Float32Array, s: Float32Array, radares: Radar[], ruas: Rua[] = []): RadarNaRota[] {
  const L = 60;
  const cel = new Map<string, number[]>();
  for (let i = 0; i < s.length; i++) {
    const k = `${Math.floor(linha[i * 3] / L)}_${Math.floor(linha[i * 3 + 1] / L)}`;
    const l = cel.get(k);
    if (l) l.push(i);
    else cel.set(k, [i]);
  }
  const nomeEm = (q: number) => {
    let i = 0;
    while (i + 1 < ruas.length && ruas[i + 1].s <= q) i++;
    return ruas[i]?.nome ?? '';
  };
  const achados: (RadarNaRota & { d: number })[] = [];
  for (const r of radares) {
    const [ci, cj] = [Math.floor(r.x / L), Math.floor(r.y / L)];
    let me = { d: 20, i: -1 };
    for (let a = -1; a <= 1; a++) {
      for (let b = -1; b <= 1; b++) {
        for (const i of cel.get(`${ci + a}_${cj + b}`) ?? []) {
          const d = Math.hypot(linha[i * 3] - r.x, linha[i * 3 + 1] - r.y);
          if (d >= me.d) continue;
          const [p, q] = [Math.max(0, i - 3), Math.min(s.length - 1, i + 3)];
          const rumo = Math.atan2(linha[q * 3] - linha[p * 3], linha[q * 3 + 1] - linha[p * 3 + 1]);
          const k = Math.cos(rumo - r.rumo);
          if (k > 0.6 || (r.doisSentidos && k < -0.6)) me = { d, i };
        }
      }
    }
    if (me.i < 0) continue;
    // a mais de 10 m pode ser a pista ao lado (Marginal local e expressa): aí o nome da rua decide
    const nome = nomeEm(s[me.i]);
    if (me.d > 10 && r.rua && nome && r.rua !== nome) continue;
    achados.push({ ...r, s: s[me.i], d: me.d });
  }
  achados.sort((a, b) => a.s - b.s);
  // dois registros do mesmo aparelho, ou um por faixa: avisa uma vez só
  const saida: RadarNaRota[] = [];
  let dAntes = 0;
  for (const { d, ...r } of achados) {
    const u = saida.at(-1);
    if (u && r.s - u.s < 130) {
      // fica o limite de quem está mais perto da nossa linha
      if (r.limite && (!u.limite || d < dAntes - 3)) u.limite = r.limite;
      continue;
    }
    saida.push(r);
    dAntes = d;
  }
  return saida;
}

/** ponto a `d` metros da ponta de um passo, para medir a direção sem se enganar com cantos pequenos */
function rumoPerto(m: Malha, p: Passo, noFim: boolean, d: number): number {
  const g = m.geometria(p.trecho, p.aoContrario);
  if (noFim) g.reverse();
  let falta = Math.min(d, m.comp[p.trecho] * 0.9);
  let [x, y] = [g[1][0], g[1][1]];
  for (let i = 1; i < g.length; i++) {
    const l = Math.hypot(g[i][0] - g[i - 1][0], g[i][1] - g[i - 1][1]);
    const t = l ? Math.min(1, falta / l) : 1;
    x = g[i - 1][0] + (g[i][0] - g[i - 1][0]) * t;
    y = g[i - 1][1] + (g[i][1] - g[i - 1][1]) * t;
    falta -= l;
    if (falta <= 0) break;
  }
  const a = Math.atan2(x - g[0][0], y - g[0][1]);
  return noFim ? a + Math.PI : a;
}

type Bruta = Omit<Manobra, 's'> & { passo: number };

function acharManobras(m: Malha, c: Calculadora, passos: Passo[]): Bruta[] {
  const lista: Bruta[] = [];
  const inicioDe = (p: Passo) => (p.aoContrario ? m.para[p.trecho] : m.de[p.trecho]);
  /** nome da rua em que se entra; numa alça sem nome, o da rua aonde ela leva */
  const nomeAdiante = (k: number) => {
    for (let i = k, d = 0; i < passos.length && d < 2500; i++) {
      const nome = m.nomeDe(passos[i].trecho);
      if (nome) return nome;
      d += m.comp[passos[i].trecho];
    }
    return '';
  };
  const placa = (k: number) => {
    for (let i = k; i < Math.min(passos.length, k + 3); i++) {
      const d = m.destinoDe(passos[i].trecho);
      // quem mapeia às vezes escreve em minúsculas; três nomes já bastam para reconhecer a placa
      if (d) return d.split(', ').slice(0, 3).map((n) => n.charAt(0).toUpperCase() + n.slice(1)).join(', ');
    }
    return '';
  };
  for (let k = 1; k < passos.length; k++) {
    const [a, b] = [passos[k - 1], passos[k]];
    const no = inicioDe(b);
    const [fa, fb] = [m.sinais[a.trecho], m.sinais[b.trecho]];

    // rotatória: uma manobra só, da entrada até a saída certa
    if (fb & F.rotatoria && !(fa & F.rotatoria)) {
      let j = k;
      let saida = 0;
      while (j < passos.length && m.sinais[passos[j].trecho] & F.rotatoria) {
        const fim = passos[j].aoContrario ? m.de[passos[j].trecho] : m.para[passos[j].trecho];
        for (let i = m.saiIni[fim]; i < m.saiIni[fim + 1]; i++) {
          if (!(m.sinais[m.sai[i] >> 1] & F.rotatoria)) {
            saida++;
            break;
          }
        }
        j++;
      }
      if (j < passos.length) {
        const ang = menorArco(rumoPerto(m, passos[j], false, 14) - rumoPerto(m, a, true, 14));
        lista.push({ tipo: 'rotatoria', lado: Math.abs(ang) < 0.5 ? 0 : ang > 0 ? 1 : -1, passo: k, para: nomeAdiante(j), placa: '', angulo: ang, saida });
      }
      k = j;
      continue;
    }

    const opcoes: { s: number; ang: number }[] = [];
    const ra = rumoPerto(m, a, true, 11);
    const ang = menorArco(rumoPerto(m, b, false, 11) - ra);
    for (let i = m.saiIni[no]; i < m.saiIni[no + 1]; i++) {
      const t = m.sai[i];
      if (t >> 1 === a.trecho || t === saidaDe(b)) continue;
      const f = m.sinais[t >> 1];
      if (f & F.privada || ((f & F.classe) >= 8 && (fb & F.classe) < 8)) continue;
      opcoes.push({ s: t, ang: menorArco(c.rumo(t, 0) - ra) });
    }
    const vira = Math.abs(ang);
    const lado = (ang > 0 ? 1 : -1) as -1 | 1;
    const mesma = m.nome[a.trecho] === m.nome[b.trecho] && m.nome[a.trecho] !== 0;
    const base = { passo: k, para: nomeAdiante(k), placa: '', angulo: ang, saida: 0 };
    if (vira > 2.75) {
      lista.push({ ...base, tipo: 'retorno', lado });
      continue;
    }
    // sem outra saída, a rua só faz uma curva
    if (!opcoes.length) continue;
    const reta = Math.min(...opcoes.map((o) => Math.abs(o.ang)));
    const [ca, cb] = [m.classe(a.trecho), m.classe(b.trecho)];
    if (vira > 0.85) {
      // a própria avenida dobra e as outras são ruas menores
      if (mesma && vira < 1.05 && opcoes.every((o) => m.classe(o.s >> 1) > cb + 1)) continue;
      lista.push({ ...base, tipo: vira > 2.1 ? 'forte' : 'vire', lado, placa: fb & F.ligacao ? placa(k) : '' });
      continue;
    }
    // daqui para baixo é quase em frente: só avisa se der para confundir
    const rivais = opcoes.filter((o) => Math.abs(menorArco(o.ang - ang)) < 1.0 && (m.classe(o.s >> 1) <= Math.max(ca, cb) + 1 || m.sinais[o.s >> 1] & F.ligacao));
    if (!rivais.length) {
      if (vira > 0.5 && !mesma && reta < vira) lista.push({ ...base, tipo: 'leve', lado });
      continue;
    }
    const rival = rivais.reduce((x, y) => (Math.abs(menorArco(x.ang - ang)) < Math.abs(menorArco(y.ang - ang)) ? x : y));
    const doLado = (ang > rival.ang ? 1 : -1) as -1 | 1;
    if (fb & F.ligacao && !(fa & F.ligacao)) lista.push({ ...base, tipo: 'saida', lado: doLado, placa: placa(k) });
    else if (m.sinais[rival.s >> 1] & F.ligacao && !(fb & F.ligacao)) {
      // a alça sai e nós seguimos na principal: não precisa avisar
      if (vira > 0.5 && !mesma) lista.push({ ...base, tipo: 'leve', lado });
    } else if (vira > 0.45 && !mesma && reta < vira) lista.push({ ...base, tipo: 'leve', lado });
    else if (Math.abs(menorArco(rival.ang - ang)) < 0.75 && m.classe(rival.s >> 1) <= cb + 1 && !(cb >= 5 && mesma)) lista.push({ ...base, tipo: 'mantenha', lado: doLado, placa: fb & F.ligacao ? placa(k) : '' });
  }
  return juntar(m, passos, retornos(m, passos, lista));
}

/** Uma alça que devolve à mesma avenida, no sentido contrário, é um retorno, mesmo com várias saídas no meio */
function retornos(m: Malha, passos: Passo[], lista: Bruta[]): Bruta[] {
  const r: Bruta[] = [];
  let ate = -1;
  for (const b of lista) {
    if (b.passo <= ate) continue;
    r.push(b);
    const nome = m.nomeDe(passos[b.passo - 1].trecho);
    if (!nome || b.tipo === 'rotatoria') continue;
    const antes = rumoPerto(m, passos[b.passo - 1], true, 14);
    for (let j = b.passo, d = 0; j < passos.length && d < 280; d += m.comp[passos[j++].trecho]) {
      const este = m.nomeDe(passos[j].trecho);
      if (este && este !== nome) break;
      if (este !== nome || Math.abs(menorArco(rumoPerto(m, passos[j], false, 14) - antes)) < 2.6) continue;
      const de = m.geometria(passos[b.passo].trecho, passos[b.passo].aoContrario)[0];
      const para = m.geometria(passos[j].trecho, passos[j].aoContrario)[0];
      const direita = (para[0] - de[0]) * Math.cos(antes) - (para[1] - de[1]) * Math.sin(antes);
      const lado = direita > 0 ? 1 : -1;
      r[r.length - 1] = { ...b, tipo: 'retorno', lado, para: nome, placa: '', angulo: Math.PI * lado };
      ate = j;
      break;
    }
  }
  return r;
}

/** Duas viradas coladas são uma coisa só para quem dirige: atravessar o canteiro e voltar é um retorno */
function juntar(m: Malha, passos: Passo[], lista: Bruta[]): Bruta[] {
  const entre = (a: Bruta, b: Bruta) => {
    let d = 0;
    for (let i = a.passo; i < b.passo; i++) d += m.comp[passos[i].trecho] * (passos[i].ate - passos[i].de);
    return d;
  };
  const r: Bruta[] = [];
  for (const b of lista) {
    const a = r.at(-1);
    if (a) {
      const d = entre(a, b);
      const vira = (x: Bruta) => x.tipo === 'vire' || x.tipo === 'forte';
      if (d < 34 && vira(a) && vira(b) && a.lado === b.lado && Math.abs(a.angulo + b.angulo) > 2.5) {
        r[r.length - 1] = { ...a, tipo: 'retorno', para: b.para, angulo: a.angulo + b.angulo };
        continue;
      }
      // "mantenha-se" colado numa curva só atrapalha
      if (d < 45 && a.tipo === 'mantenha' && b.tipo !== 'mantenha') {
        r[r.length - 1] = b;
        continue;
      }
      if (d < 45 && b.tipo === 'mantenha') {
        r[r.length - 1] = { ...a, para: b.para || a.para, placa: a.placa || b.placa };
        continue;
      }
      // desvios leves em seguida viram um só, com a direção final
      const leve = (x: Bruta) => x.tipo === 'leve' || x.tipo === 'saida';
      if (d < 28 && leve(a) && leve(b)) {
        const angulo = a.angulo + b.angulo;
        r[r.length - 1] = { ...a, tipo: Math.abs(angulo) > 0.85 ? 'vire' : a.tipo, lado: Math.abs(angulo) > 0.2 ? (angulo > 0 ? 1 : -1) : b.lado, para: b.para || a.para, placa: b.placa || a.placa, angulo };
        continue;
      }
    }
    r.push(b);
  }
  return r;
}
