/**
 * Lê um bloco do mapa (500 x 500 m) e monta ruas, prédios, traços e a pintura do asfalto para a placa de vídeo.
 * Roda fora da tela, num trabalhador, para a imagem não engasgar enquanto a cidade carrega.
 * O formato do arquivo está explicado em mapa/c_blocos.py.
 */
import earcut from 'three/src/extras/lib/earcut.js';
import { f32, i16, i8, Leitor, u32, u8 } from './leitura.ts';
import { escrever, LINHA, MARCA, PALAVRAS, seta } from './pintura.ts';

export const LADO = 500;
/** o arquivo guarda 8 unidades por metro (16 na pintura); as posições vão para a placa com 32 por metro */
export const U = 8;
const UL = 16;
export const ESCALA = 32;

/** O que cada face é. As paredes vão de 0 a 250: o tom, conforme o lado para onde olham */
export const FACE = { teto: 251, avenida: 252, rua: 253, lateral: 254 } as const;

/** Faces chapadas que sabem onde ficam os próprios traços */
export interface Solido {
  /** x, altura, z e o que a face é */
  pos: Int16Array;
  /** quanto falta até cada uma das (até) quatro beiradas: 0 em cima dela, 1 do outro lado. O número do prédio vai junto, de 2 em diante */
  borda: Uint8Array;
  idx: Uint32Array;
}

/** Onde fica cada prédio do bloco, para achar o que tapa o carro */
export interface Contornos {
  /** por prédio: x1, y1, x2, y2 (em 1/8 m), altura (em 1/4 m) e quantas paredes */
  caixas: Int16Array;
  /** o primeiro vértice das paredes dele */
  inicio: Uint32Array;
}

/** Placas e lugares: quem desenha é a tela, porque o que aparece depende de onde o carro está */
export const PLACA = { semaforo: 0, pare: 1, limite: 2, rua: 3, destino: 4 } as const;
export interface Escritos {
  /** tipo, x, z, altura (metros) e rumo */
  placas: Float32Array;
  /** o texto de cada placa; a de limite tem o número */
  textos: string[];
  /** categoria, importância, x, z e altura do prédio (metros) */
  lugares: Float32Array;
  nomes: string[];
}

export interface DadosBloco {
  predios: Solido;
  contornos: Contornos;
  viadutos: Solido;
  /** as ruas até `parte`, depois as avenidas */
  asfalto: { pos: Int16Array; idx: Uint32Array; parte: number };
  /** linhas que nunca ficam finas demais na tela: até `partes[0]` o contorno do asfalto, até `partes[1]` a pintura do chão, depois a dos viadutos */
  tracos: { pos: Int16Array; lado: Int8Array; s: Float32Array; idx: Uint32Array; partes: [number, number] };
  /** faixas de pedestre, setas, retenções, lombadas e zebrados: no chão até `parte`, depois nos viadutos */
  marcas: { pos: Int16Array; uv: Int16Array; idx: Uint32Array; parte: number };
  escritos: Escritos;
}

/** quina de parede mais aberta que isto é curva, e não ganha traço */
const CURVA = Math.cos((26 * Math.PI) / 180);
/** de onde vem o tom de cada parede: uma luz parada, só para dar volume */
const LUZ = [Math.cos(0.62), Math.sin(0.62)];
/** as direções vão num byte; numa quina elas passam de 1 */
export const FOLGA_LADO = 3;

/** Uma pista elevada: o meio dela, em metros [x, y, altura], e metade da largura */
interface Pista {
  p: Float32Array;
  meia: number;
  face: number;
}

/** a parte da pista que está do chão para cima; embaixo dele quem desenha é o túnel da rota */
function acimaDoChao(p: Float32Array): Float32Array[] {
  const partes: number[][] = [];
  let r: number[] = [];
  for (let i = 3; i < p.length; i += 3) {
    const [ha, hb] = [p[i - 1], p[i + 2]];
    if (ha < 0 && hb < 0) continue;
    const em = (t: number) => [p[i - 3] + (p[i] - p[i - 3]) * t, p[i - 2] + (p[i + 1] - p[i - 2]) * t, Math.max(0, ha + (hb - ha) * t)];
    const cruza = ha / (ha - hb);
    if (!r.length) r.push(...em(ha < 0 ? cruza : 0));
    r.push(...em(hb < 0 ? cruza : 1));
    if (hb < 0) {
      partes.push(r);
      r = [];
    }
  }
  if (r.length) partes.push(r);
  return partes.filter((q) => q.some((v, i) => i % 3 === 2 && v > 0.02)).map((q) => new Float32Array(q));
}

/** este ponto está em cima da pista, na mesma altura que ela? */
function sobre({ p, meia }: Pista, x: number, y: number, h: number, folga: number): boolean {
  for (let i = 3; i < p.length; i += 3) {
    const [ax, ay, bx, by] = [p[i - 3], p[i - 2], p[i] - p[i - 3], p[i + 1] - p[i - 2]];
    const t = ((x - ax) * bx + (y - ay) * by) / (bx * bx + by * by || 1);
    if (t < -0.02 || t > 1.02 || Math.abs(p[i - 1] + (p[i + 2] - p[i - 1]) * t - h) > 1.4) continue;
    if (Math.hypot(x - ax - bx * t, y - ay - by * t) < meia + folga) return true;
  }
  return false;
}

/** quadrilátero sem reentrância, dispensa a conta demorada */
function convexo(p: number[]): boolean {
  let s = 0;
  for (let i = 0; i < 4; i++) {
    const [a, b, c] = [i * 2, ((i + 1) % 4) * 2, ((i + 2) % 4) * 2];
    const v = (p[b] - p[a]) * (p[c + 1] - p[b + 1]) - (p[b + 1] - p[a + 1]) * (p[c] - p[b]);
    if (v * s < 0) return false;
    s = v || s;
  }
  return true;
}

function solido(vertices: number) {
  const pos = i16(vertices * 4);
  const borda = u8(vertices * 4);
  const idx = u32(vertices * 2);
  let v = 0;
  return {
    caber(n: number) {
      pos.caber(n * 4);
      borda.caber(n * 4);
      idx.caber(n * 2);
    },
    /** x, altura e y já na escala da placa de vídeo */
    ponto(x: number, h: number, y: number, face: number, a: number, b: number, c: number, d: number) {
      pos.a[pos.n++] = x;
      pos.a[pos.n++] = h;
      pos.a[pos.n++] = -y; // no mundo 3D o norte aponta para -z
      pos.a[pos.n++] = face;
      borda.a[borda.n++] = a;
      borda.a[borda.n++] = b;
      borda.a[borda.n++] = c;
      borda.a[borda.n++] = d;
      return v++;
    },
    vertices: () => v,
    face(...cantos: number[]) {
      for (const c of cantos) idx.a[idx.n++] = c;
    },
    fim: (): Solido => ({ pos: pos.fim(), borda: borda.fim(), idx: idx.fim() }),
  };
}

/** pistas elevadas a menos disto uma da outra, em metros, são uma pista só */
const JUNTA = 0.4;
const PEDACO = 6;

export function montarBloco(bytes: Uint8Array): DadosBloco {
  const L = new Leitor(bytes);
  if (L.i() !== 3) throw new Error('mapa de outra versão');
  const S = ESCALA / U;

  // ---------- prédios ----------
  const total = L.i();
  const predios = solido(total * 24 + 8);
  const caixas = new Int16Array(total * 6);
  const inicio = new Uint32Array(total);
  let [px, py] = [0, 0];
  for (let b = 0; b < total; b++) {
    const h = L.i() / 4;
    const base = L.i() / 4;
    const n = L.i();
    const p: number[] = new Array(n * 2);
    let [x, y] = [px, py];
    for (let k = 0; k < n; k++) {
      x += L.i();
      y += L.i();
      if (!k) [px, py] = [x, y];
      p[k * 2] = x;
      p[k * 2 + 1] = y;
    }
    // a direção de cada parede diz o tom dela e quais quinas são de verdade
    const dir = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const [dx, dy] = [p[j * 2] - p[i * 2], p[j * 2 + 1] - p[i * 2 + 1]];
      const l = Math.hypot(dx, dy);
      if (l >= 1) dir.set([dx / l, dy / l], i * 2);
      else if (i) dir.copyWithin(i * 2, i * 2 - 2, i * 2);
    }
    const quina = (i: number) => {
      const a = ((i + n - 1) % n) * 2;
      return dir[a] * dir[i * 2] + dir[a + 1] * dir[i * 2 + 1] < CURVA;
    };
    predios.caber(n * 7);
    // o número do prédio, em duas metades de 7 bits; o bit que sobra é o do traço
    const [baixo, cima] = [(b & 127) * 2, ((b >> 7) & 127) * 2];
    const caixa = [Infinity, Infinity, -Infinity, -Infinity, h * 4, 0];
    let primeiro = -1;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const [ax, ay, bx, by] = [p[i * 2], p[i * 2 + 1], p[j * 2], p[j * 2 + 1]];
      if (Math.hypot(bx - ax, by - ay) < 1) continue;
      const tom = Math.round((0.5 + 0.5 * (dir[i * 2 + 1] * LUZ[0] - dir[i * 2] * LUZ[1])) * 250);
      const [e, d] = [quina(i) ? 0 : 1, quina(j) ? 0 : 1];
      const v = predios.ponto(ax * S, base * ESCALA, ay * S, tom, e + baixo, 1 + cima, 0, 1);
      predios.ponto(bx * S, base * ESCALA, by * S, tom, 1 + baixo, d + cima, 0, 1);
      predios.ponto(bx * S, h * ESCALA, by * S, tom, 1 + baixo, d + cima, 1, 0);
      predios.ponto(ax * S, h * ESCALA, ay * S, tom, e + baixo, 1 + cima, 1, 0);
      predios.face(v, v + 1, v + 2, v, v + 2, v + 3);
      if (primeiro < 0) primeiro = v;
      caixa[0] = Math.min(caixa[0], ax);
      caixa[1] = Math.min(caixa[1], ay);
      caixa[2] = Math.max(caixa[2], ax);
      caixa[3] = Math.max(caixa[3], ay);
      caixa[5]++;
    }
    if (primeiro >= 0) {
      caixas.set(caixa, b * 6);
      inicio[b] = primeiro;
    }
    const tri = n === 3 ? [0, 1, 2] : n === 4 && convexo(p) ? [0, 1, 2, 0, 2, 3] : earcut(p);
    const beirada = (a: number, c: number) => Math.abs(a - c) === 1 || Math.abs(a - c) === n - 1;
    for (let t = 0; t < tri.length; t += 3) {
      const c = [tri[t], tri[t + 1], tri[t + 2]];
      // o lado em frente a cada canto só ganha traço se for a beirada do telhado
      const semTraco = [!beirada(c[1], c[2]), !beirada(c[0], c[2]), !beirada(c[0], c[1])];
      const v = c.map((q, k) => {
        const f = [0, 1, 2].map((m) => (m === k || semTraco[m] ? 1 : 0));
        return predios.ponto(p[q * 2] * S, h * ESCALA, p[q * 2 + 1] * S, FACE.teto, f[0] + baixo, f[1] + cima, f[2], 1);
      });
      predios.face(...v);
    }
  }

  // ---------- traços: linhas que a placa de vídeo engorda até a espessura que a tela pedir ----------
  const tp = i16(48000);
  const tl = i8(48000);
  const ts = f32(12000);
  const ti = u32(36000);
  let tv = 0;
  /** dois pontos no mesmo lugar: a placa afasta cada um para um lado */
  const par = (x: number, h: number, y: number, nx: number, ny: number, tipo: number, s: number) => {
    for (const lado of [-127, 127]) {
      tp.a[tp.n++] = x * ESCALA;
      tp.a[tp.n++] = h * ESCALA;
      tp.a[tp.n++] = -y * ESCALA;
      tp.a[tp.n++] = tipo;
      tl.a[tl.n++] = (nx / FOLGA_LADO) * 127;
      tl.a[tl.n++] = (-ny / FOLGA_LADO) * 127;
      tl.a[tl.n++] = lado;
      tl.a[tl.n++] = 0;
      ts.a[ts.n++] = s;
    }
  };
  const caberTraco = (n: number) => {
    tp.caber(n * 8);
    tl.caber(n * 8);
    ts.caber(n * 2);
    ti.caber(n * 6);
  };
  const B = LADO * U;
  const naBorda = (x1: number, y1: number, x2: number, y2: number) => (x1 === x2 && (x1 <= 0 || x1 >= B)) || (y1 === y2 && (y1 <= 0 || y1 >= B));
  const contorno = (p: number[]) => {
    const n = p.length / 2;
    caberTraco(n * 2);
    // por canto, os pares de pontos onde um lado chega e o outro sai
    const chega = new Uint32Array(n);
    const sai = new Uint32Array(n);
    for (let i = 0; i < n; i++) {
      const [a, c] = [((i + n - 1) % n) * 2, ((i + 1) % n) * 2];
      let [ux, uy, vx, vy] = [p[i * 2] - p[a], p[i * 2 + 1] - p[a + 1], p[c] - p[i * 2], p[c + 1] - p[i * 2 + 1]];
      const [lu, lv] = [Math.hypot(ux, uy) || 1, Math.hypot(vx, vy) || 1];
      [ux, uy, vx, vy] = [ux / lu, uy / lu, vx / lv, vy / lv];
      const [x, y] = [p[i * 2] / U, p[i * 2 + 1] / U];
      chega[i] = sai[i] = tv;
      if (ux * vx + uy * vy < -0.7) {
        // a rua acaba em ponta: cada lado guarda a sua largura, senão o traço afina até sumir
        par(x, 0, y, uy, -ux, LINHA.contorno, 0);
        par(x, 0, y, vy, -vx, LINHA.contorno, 0);
        sai[i] += 2;
        tv += 4;
        continue;
      }
      const [nx, ny] = [uy + vy, -ux - vx];
      const q = Math.max(0.5, (nx * nx + ny * ny) / 2);
      par(x, 0, y, nx / q, ny / q, LINHA.contorno, 0);
      tv += 2;
    }
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      // na divisa do bloco a rua continua no vizinho: ali não há traço
      if (naBorda(p[i * 2], p[i * 2 + 1], p[j * 2], p[j * 2 + 1])) continue;
      const [a, c] = [sai[i], chega[j]];
      for (const k of [a, a + 1, c, c, a + 1, c + 1]) ti.a[ti.n++] = k;
    }
  };
  /** uma linha ao longo do caminho, deslocada para a esquerda; `s` corre em metros para desenhar o tracejado */
  const linha = (p: ArrayLike<number>, desvio: number, tipo: number, s: number) => {
    const n = p.length / 3;
    caberTraco(n * 2);
    let antes = -1;
    for (let i = 0; i < n; i++) {
      const [a, c] = [Math.max(0, i - 1) * 3, Math.min(n - 1, i + 1) * 3];
      let [ux, uy, vx, vy] = [p[i * 3] - p[a], p[i * 3 + 1] - p[a + 1], p[c] - p[i * 3], p[c + 1] - p[i * 3 + 1]];
      const [lu, lv] = [Math.hypot(ux, uy), Math.hypot(vx, vy)];
      [ux, uy] = lu ? [ux / lu, uy / lu] : [vx / (lv || 1), vy / (lv || 1)];
      [vx, vy] = lv ? [vx / lv, vy / lv] : [ux, uy];
      s += lu;
      const [x, y, h] = [p[i * 3], p[i * 3 + 1], p[i * 3 + 2]];
      const chega = tv;
      if (ux * vx + uy * vy < 0.2) {
        // quina viva, como nas letras: um lado termina e o outro começa, cada um passando um pouco do canto
        par(x + ux * 0.1, h, y + uy * 0.1, -uy, ux, tipo, s);
        par(x - vx * 0.1, h, y - vy * 0.1, -vy, vx, tipo, s);
        tv += 4;
      } else {
        let [nx, ny] = [-uy - vy, ux + vx];
        const q = Math.max(0.6, (nx * nx + ny * ny) / 2);
        [nx, ny] = [nx / q, ny / q];
        par(x + nx * desvio, h, y + ny * desvio, nx, ny, tipo, s);
        tv += 2;
      }
      if (i) for (const k of [antes, antes + 1, chega, antes + 1, chega + 1, chega]) ti.a[ti.n++] = k;
      antes = tv - 2;
    }
  };

  // ---------- asfalto: primeiro as ruas, depois as avenidas ----------
  const rp = i16(12000);
  const ri = u32(18000);
  let parteAsfalto = 0;
  for (const grupo of [0, 1]) {
    [px, py] = [0, 0];
    for (let g = L.i(); g > 0; g--) {
      const aneis: number[][] = [];
      for (let a = L.i(); a > 0; a--) {
        const p: number[] = [];
        for (let k = L.i(); k > 0; k--) {
          px += L.i();
          py += L.i();
          p.push(px, py);
        }
        aneis.push(p);
      }
      const furos: number[] = [];
      let soma = 0;
      for (const p of aneis) {
        if (soma) furos.push(soma);
        soma += p.length / 2;
        contorno(p);
      }
      const p = aneis.length > 1 ? aneis.flat() : aneis[0];
      const tri = earcut(p, furos);
      const v0 = rp.n / 2;
      rp.caber(p.length);
      ri.caber(tri.length);
      for (let i = 0; i < p.length; i += 2) {
        rp.a[rp.n++] = p[i] * S;
        rp.a[rp.n++] = -p[i + 1] * S;
      }
      for (const t of tri) ri.a[ri.n++] = v0 + t;
    }
    if (!grupo) parteAsfalto = ri.n;
  }
  const parte0 = ti.n;

  // ---------- marcas: cada uma sabe a posição dentro dela mesma, para desenhar as listras ----------
  const mp = i16(16000);
  const mu = i16(8000);
  const mi = u32(12000);
  const noAlto: (() => void)[] = [];
  const marca = (tipo: number, pts: [number, number, number, number][], h: number, tri: ArrayLike<number>) => {
    const v0 = mp.n / 4;
    mp.caber(pts.length * 4);
    mu.caber(pts.length * 2);
    mi.caber(tri.length);
    for (const [x, y, u, v] of pts) {
      mp.a[mp.n++] = x * ESCALA;
      mp.a[mp.n++] = h * ESCALA;
      mp.a[mp.n++] = -y * ESCALA;
      mp.a[mp.n++] = tipo;
      mu.a[mu.n++] = u * 256;
      mu.a[mu.n++] = v * 256;
    }
    for (let i = 0; i < tri.length; i++) mi.a[mi.n++] = v0 + tri[i];
  };
  [px, py] = [0, 0];
  for (let n = L.i(); n > 0; n--) {
    const g = (L.i() / 1024) * Math.PI * 2;
    const [c, s] = [Math.cos(g), Math.sin(g)];
    const p: number[] = [];
    for (let k = L.i(); k > 0; k--) {
      px += L.i();
      py += L.i();
      p.push(px / UL, py / UL);
    }
    const pts: [number, number, number, number][] = [];
    for (let i = 0; i < p.length; i += 2) pts.push([p[i], p[i + 1], (p[i] - p[0]) * c + (p[i + 1] - p[1]) * s, -(p[i] - p[0]) * s + (p[i + 1] - p[1]) * c]);
    marca(MARCA.zebrado, pts, 0, earcut(p));
    linha([...pts, pts[0]].flatMap(([x, y]) => [x, y, 0]), 0, LINHA.cheia, 0);
  }

  // ---------- linhas pintadas ----------
  [px, py] = [0, 0];
  const pintar = (p: ArrayLike<number>, tipo: number, s: number) => {
    if (tipo === LINHA.amarelaDupla) for (const lado of [-0.15, 0.15]) linha(p, lado, LINHA.amarela, s);
    else linha(p, 0, tipo, s);
  };
  for (let n = L.i(); n > 0; n--) {
    const t = L.i();
    const [tipo, temAltura] = [t >> 1, t & 1];
    const s = L.i() / 10;
    const k = L.i();
    const p = new Float32Array(k * 3);
    for (let i = 0; i < k; i++) {
      px += L.i();
      py += L.i();
      p.set([px / UL, py / UL, temAltura ? L.i() / 10 : 0], i * 3);
    }
    if (!temAltura) pintar(p, tipo, s);
    else
      for (const q of acimaDoChao(p)) {
        for (let i = 2; i < q.length; i += 3) q[i] += 0.03;
        noAlto.push(() => pintar(q, tipo, s));
      }
  }

  // ---------- viadutos ----------
  const viadutos = solido(800);
  const pistas: Pista[] = [];
  [px, py] = [0, 0];
  for (let n = L.i(); n > 0; n--) {
    const face = L.i() <= 3 ? FACE.avenida : FACE.rua;
    const larg = L.i() / 10;
    const k = L.i();
    const p = new Float32Array(k * 3);
    for (let i = 0; i < k; i++) {
      px += L.i();
      py += L.i();
      p.set([px / U, py / U, L.i() / 10], i * 3);
    }
    for (const q of acimaDoChao(p)) pistas.push({ p: q, meia: larg / 2 + 0.25, face });
  }
  /** um pedaço de pista entre dois cortes: esquerda (x, y), direita (x, y) e altura */
  const pedaco = (perto: Pista[], { meia, face }: Pista, a: number[], b: number[]) => {
    const [E, h1, h2] = [ESCALA, a[4], b[4]];
    // onde outra pista chega no mesmo nível, a beirada some: no meio do pedaço, ou perto de uma das pontas já por cima dela
    const encosta = (k: number, q: number, folga: number) => {
      const [x, y, h] = [a[k] + (b[k] - a[k]) * q, a[k + 1] + (b[k + 1] - a[k + 1]) * q, h1 + (h2 - h1) * q];
      return perto.some((o) => sobre(o, x, y, h, folga));
    };
    const junta = [0, 2].map((k) => encosta(k, 0.5, JUNTA) || encosta(k, 0.2, -0.2) || encosta(k, 0.8, -0.2));
    const [t1, t2] = [junta[0] ? 1 : 0, junta[1] ? 1 : 0];
    const v = viadutos.ponto(a[0] * E, h1 * E, a[1] * E, face, t1, 1, 1, 1);
    viadutos.ponto(a[2] * E, h1 * E, a[3] * E, face, 1, t2, 1, 1);
    viadutos.ponto(b[2] * E, h2 * E, b[3] * E, face, 1, t2, 1, 1);
    viadutos.ponto(b[0] * E, h2 * E, b[1] * E, face, t1, 1, 1, 1);
    viadutos.face(v, v + 1, v + 2, v, v + 2, v + 3);
    const f = JUNTA / (2 * meia);
    for (const k of [0, 2]) {
      let w: number;
      if (junta[k / 2]) {
        // uma aba entra embaixo da outra pista, senão o fundo aparece no vão entre as duas
        const aba = (c: number[], q: number) => viadutos.ponto((c[k] + (c[k] - c[2 - k]) * q) * E, c[4] * E, (c[k + 1] + (c[k + 1] - c[3 - k]) * q) * E, face, 1, 1, 1, 1);
        // a face de cima é a que olha para cima: a volta muda de um lado para o outro
        const cantos = [[a, f], [a, 0], [b, 0], [b, f]] as const;
        w = viadutos.vertices();
        for (const [c, q] of k ? [cantos[1], cantos[0], cantos[3], cantos[2]] : cantos) aba(c, q);
      } else {
        // a lateral: na rampa desce até o chão; no alto, só a espessura
        const pe = (h: number) => (h < 2.2 ? 0 : h - 0.9);
        w = viadutos.ponto(a[k] * E, pe(h1) * E, a[k + 1] * E, FACE.lateral, 1, 1, 0, 1);
        viadutos.ponto(b[k] * E, pe(h2) * E, b[k + 1] * E, FACE.lateral, 1, 1, 0, 1);
        viadutos.ponto(b[k] * E, h2 * E, b[k + 1] * E, FACE.lateral, 1, 1, 1, 1);
        viadutos.ponto(a[k] * E, h1 * E, a[k + 1] * E, FACE.lateral, 1, 1, 1, 1);
      }
      viadutos.face(w, w + 1, w + 2, w, w + 2, w + 3);
    }
  };
  // só quem passa perto entra na conta de cada pista
  const caixa = pistas.map(({ p, meia }) => {
    const c = [Infinity, Infinity, -Infinity, -Infinity];
    for (let i = 0; i < p.length; i += 3) {
      c[0] = Math.min(c[0], p[i] - meia - 1);
      c[1] = Math.min(c[1], p[i + 1] - meia - 1);
      c[2] = Math.max(c[2], p[i] + meia + 1);
      c[3] = Math.max(c[3], p[i + 1] + meia + 1);
    }
    return c;
  });
  for (const [quem, pista] of pistas.entries()) {
    const { p, meia } = pista;
    const c0 = caixa[quem];
    const perto = pistas.filter((_, o) => o !== quem && caixa[o][0] < c0[2] && caixa[o][2] > c0[0] && caixa[o][1] < c0[3] && caixa[o][3] > c0[1]);
    const n = p.length / 3;
    // esquerda e direita de cada ponto, com a altura
    const e = new Float32Array(n * 5);
    for (let i = 0; i < n; i++) {
      const [a, c] = [Math.max(0, i - 1) * 3, Math.min(n - 1, i + 1) * 3];
      const [dx, dy] = [p[c] - p[a], p[c + 1] - p[a + 1]];
      const l = Math.hypot(dx, dy) || 1;
      const mais = ((i === n - 1 ? 1 : 0) - (i ? 0 : 1)) * meia * 0.12; // avança sobre o vizinho, sem fresta nas curvas
      const [x, y] = [p[i * 3] + (dx / l) * mais, p[i * 3 + 1] + (dy / l) * mais];
      e.set([x - (dy / l) * meia, y + (dx / l) * meia, x + (dy / l) * meia, y - (dx / l) * meia, p[i * 3 + 2]], i * 5);
    }
    for (let i = 1; i < n; i++) {
      // em pedaços curtos, para o traço parar bem onde outra pista encosta
      const pedacos = Math.max(1, Math.ceil(Math.hypot(p[i * 3] - p[i * 3 - 3], p[i * 3 + 1] - p[i * 3 - 2]) / PEDACO));
      viadutos.caber(pedacos * 12);
      const corte = (q: number) => Array.from({ length: 5 }, (_, k) => e[i * 5 - 5 + k] + ((e[i * 5 + k] - e[i * 5 - 5 + k]) * q) / pedacos);
      let a = corte(0);
      for (let q = 1; q <= pedacos; q++) {
        const b = corte(q);
        pedaco(perto, pista, a, b);
        a = b;
      }
    }
  }

  // ---------- setas, faixas de pedestre, retenções, lombadas e palavras ----------
  [px, py] = [0, 0];
  const altas: (() => void)[] = [];
  for (let n = L.i(); n > 0; n--) {
    const tipo = L.i();
    px += L.i();
    py += L.i();
    const [x, y, h, g] = [px / UL, py / UL, L.i() / 10, (L.i() / 1024) * Math.PI * 2];
    const [esq, dir, comp, extra] = [L.i() / 10, L.i() / 10, L.i() / 10, L.i()];
    if (h < -0.05) continue; // no túnel quem pinta é a rota
    const [c, s] = [Math.cos(g), Math.sin(g)];
    // de "para a direita, para a frente" para o mapa
    const em = (a: number, b: number): [number, number] => [x + b * c + a * s, y + b * s - a * c];
    const z = h > 0.05 ? h + 0.04 : 0;
    const desenhar = () => {
      if (tipo === MARCA.palavra) {
        const palavra = extra >= 1000 ? String(extra - 1000) : PALAVRAS[extra];
        for (const t of escrever(palavra, esq + dir, comp)) linha(t.flatMap(([a, b]) => [...em(a, b - comp / 2), z]), 0, palavra.length > 4 ? LINHA.letraFina : LINHA.letra, 0);
      } else if (tipo === MARCA.seta) for (const t of seta(extra)) marca(MARCA.seta, t.map(([a, b]) => [...em(a, (b * comp) / 5), 0, 0]), z, [0, 1, 2]);
      else
        marca(
          tipo,
          [
            [...em(-esq, -comp / 2), -esq, 0],
            [...em(dir, -comp / 2), dir, 0],
            [...em(dir, comp / 2), dir, comp],
            [...em(-esq, comp / 2), -esq, comp],
          ],
          z,
          [0, 1, 2, 0, 2, 3],
        );
    };
    if (z) altas.push(desenhar);
    else desenhar();
  }
  const [parte1, parteMarcas] = [ti.n, mi.n];
  for (const f of noAlto) f();
  for (const f of altas) f();

  // ---------- placas e lugares ----------
  let nPlacas = L.i();
  const placas = new Float32Array(nPlacas * 5);
  const qualTexto: number[] = [];
  [px, py] = [0, 0];
  for (let i = 0; nPlacas > 0; nPlacas--, i += 5) {
    const tipo = L.i();
    px += L.i();
    py += L.i();
    placas.set([tipo, px / U, -py / U, L.i() / 10, (L.i() / 1024) * Math.PI * 2], i);
    qualTexto.push(L.i());
  }
  let nLugares = L.i();
  const lugares = new Float32Array(nLugares * 5);
  const qualNome: number[] = [];
  [px, py] = [0, 0];
  for (let i = 0; nLugares > 0; nLugares--, i += 5) {
    const [categoria, importancia] = [L.i(), L.i()];
    px += L.i();
    py += L.i();
    lugares.set([categoria, importancia, px / U, -py / U, L.i()], i);
    qualNome.push(L.i());
  }
  const tamanho = L.i();
  const textos = ['', ...new TextDecoder().decode(bytes.subarray(L.p, L.p + tamanho)).split('\n')];

  return {
    predios: predios.fim(),
    contornos: { caixas, inicio },
    viadutos: viadutos.fim(),
    asfalto: { pos: rp.fim(), idx: ri.fim(), parte: parteAsfalto },
    tracos: { pos: tp.fim(), lado: tl.fim(), s: ts.fim(), idx: ti.fim(), partes: [parte0, parte1] },
    marcas: { pos: mp.fim(), uv: mu.fim(), idx: mi.fim(), parte: parteMarcas },
    escritos: { placas, textos: qualTexto.map((t, i) => (placas[i * 5] === PLACA.limite ? String(t) : textos[t])), lugares, nomes: qualNome.map((t) => textos[t]) },
  };
}
