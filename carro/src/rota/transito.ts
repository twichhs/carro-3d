/**
 * Quanto o trânsito de costume alonga a viagem, por dia da semana e hora. Não é ao vivo: é a média de 2025.
 * Fonte: TomTom Traffic Index, São Paulo (tomtom.com/traffic-index/city/sao-paulo), lido em 30/12/2026.
 */
import type { Rota } from './montar.ts';
import { paraMetros } from './projecao.ts';

/** quantos % a mais que com a rua livre: de domingo a sábado, da meia-noite às 23 h */
const CENTRO = [
  [14, 8, 5, 2, 0, 2, 6, 9, 13, 16, 19, 24, 33, 33, 30, 28, 30, 31, 34, 29, 22, 17, 13, 9],
  [6, 4, 3, 1, 0, 9, 36, 61, 84, 82, 68, 60, 60, 58, 58, 62, 73, 75, 82, 57, 31, 18, 13, 8],
  [6, 4, 4, 2, 1, 9, 37, 64, 93, 98, 89, 79, 80, 77, 77, 83, 101, 101, 104, 78, 49, 26, 18, 10],
  [5, 3, 1, 0, 0, 8, 36, 61, 89, 95, 87, 78, 80, 77, 78, 84, 102, 104, 107, 81, 52, 28, 20, 12],
  [6, 4, 2, 0, 0, 8, 34, 60, 88, 94, 85, 78, 82, 79, 80, 87, 105, 108, 116, 90, 59, 32, 22, 14],
  [7, 3, 1, 0, 0, 7, 30, 51, 67, 70, 69, 70, 80, 81, 82, 91, 106, 107, 101, 72, 50, 37, 30, 22],
  [14, 8, 4, 1, 0, 4, 12, 20, 29, 37, 44, 51, 60, 63, 60, 52, 47, 45, 48, 47, 36, 29, 26, 22],
];
const METROPOLE = [
  [11, 6, 4, 1, 0, 2, 5, 8, 11, 15, 18, 23, 30, 28, 23, 22, 24, 28, 32, 28, 24, 19, 13, 8],
  [4, 2, 1, 0, 0, 15, 47, 68, 71, 61, 52, 46, 46, 46, 45, 47, 56, 66, 73, 51, 29, 18, 14, 8],
  [3, 1, 1, 0, 1, 15, 48, 71, 78, 73, 66, 57, 57, 55, 53, 56, 68, 79, 85, 63, 39, 24, 17, 10],
  [4, 2, 1, 0, 0, 14, 46, 68, 75, 70, 64, 57, 57, 56, 54, 57, 69, 80, 86, 64, 40, 25, 18, 10],
  [5, 3, 1, 0, 0, 13, 44, 66, 73, 69, 62, 56, 57, 56, 55, 59, 71, 82, 89, 68, 44, 28, 20, 12],
  [6, 2, 0, 0, 0, 13, 39, 56, 57, 54, 54, 53, 59, 60, 58, 64, 76, 84, 83, 63, 44, 32, 26, 18],
  [10, 6, 3, 1, 0, 5, 12, 20, 28, 34, 40, 44, 50, 50, 47, 42, 40, 40, 42, 41, 31, 25, 22, 18],
];

/** Dias sem expediente na capital, que têm trânsito de domingo: mês e dia */
const FERIADOS = new Set(['1-1', '1-25', '4-21', '5-1', '7-9', '9-7', '10-12', '11-2', '11-15', '11-20', '12-25']);
/** Os que andam com a Páscoa, em dias: segunda e terça de Carnaval, Sexta-Feira Santa e Corpus Christi */
const MOVEIS = [-48, -47, -2, 60];
const DIA = 86_400_000;

function pascoa(ano: number): number {
  const [a, b, c] = [ano % 19, Math.floor(ano / 100), ano % 100];
  const h = (19 * a + b - (b >> 2) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30;
  const l = (32 + 2 * (b % 4) + 2 * (c >> 2) - h - (c % 4)) % 7;
  const n = h + l - 7 * Math.floor((a + 11 * h + 22 * l) / 451) + 114;
  return Date.UTC(ano, Math.floor(n / 31) - 1, (n % 31) + 1);
}
export function feriado(d: Date): boolean {
  if (FERIADOS.has(`${d.getMonth() + 1}-${d.getDate()}`)) return true;
  return MOVEIS.includes(Math.round((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - pascoa(d.getFullYear())) / DIA));
}

const MEIO = paraMetros(-23.57, -46.66);
/** a que distância do meio da cidade vale cada tabela, em km. A TomTom não diz: é estimativa minha */
const CENTRO_ATE = 6;
const METROPOLE_DE = 10;
const METROPOLE_ATE = 25;
const ESTRADA_DE = 45;
/** na estrada, longe da capital, não há medida: conto um terço do trânsito da metrópole */
const NA_ESTRADA = 0.35;
const entre = (x: number, a: number, b: number) => Math.min(1, Math.max(0, (x - a) / (b - a)));

/** Por quanto multiplicar o tempo de rua livre neste lugar e nesta hora (1 é livre) */
export function peso(x: number, y: number, quando: Date): number {
  // cada número é a média de uma hora inteira: vale no meio dela, e entre um meio e outro muda aos poucos
  const t = quando.getHours() + quando.getMinutes() / 60 - 0.5;
  const em = (hora: number): [number, number] => {
    const d = new Date(quando.getFullYear(), quando.getMonth(), quando.getDate(), hora);
    const dia = feriado(d) ? 0 : d.getDay();
    return [CENTRO[dia][d.getHours()], METROPOLE[dia][d.getHours()]];
  };
  const h = Math.floor(t);
  const [[c0, m0], [c1, m1]] = [em(h), em(h + 1)];
  const [centro, metropole] = [c0 + (c1 - c0) * (t - h), m0 + (m1 - m0) * (t - h)];
  const km = Math.hypot(x - MEIO.x, y - MEIO.y) / 1000;
  const cidade = centro + (metropole - centro) * entre(km, CENTRO_ATE, METROPOLE_DE);
  return 1 + (cidade * (1 - (1 - NA_ESTRADA) * entre(km, METROPOLE_ATE, ESTRADA_DE))) / 100;
}

/** O caminho em pedaços de 1 km: onde fica o meio de cada um e quando ele termina, com a rua livre */
export type Pedacos = { x: number; y: number; ate: number }[];
export function pedacos({ s, t, linha, tempo }: Rota): Pedacos {
  const p: Pedacos = [];
  for (let i = 0, de = 0; i < s.length; i++) {
    if (s[i] - s[de] < 1000 && i < s.length - 1) continue;
    const m = (de + i) >> 1;
    p.push({ x: linha[m * 3], y: linha[m * 3 + 1], ate: i < s.length - 1 ? t[i] : tempo });
    de = i;
  }
  return p;
}

/** Segundos até o fim, saindo em `quando` do ponto que fica a `desde` segundos da partida (com a rua livre) */
export function comTransito(p: Pedacos, desde: number, quando: Date): number {
  let total = 0;
  for (const { x, y, ate } of p) {
    if (ate <= desde) continue;
    // o relógio anda junto: numa viagem longa o pico começa ou acaba no meio dela
    total += (ate - desde) * peso(x, y, new Date(quando.getTime() + total * 1000));
    desde = ate;
  }
  return total;
}
