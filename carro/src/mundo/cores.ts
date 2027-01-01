/** As cores do mapa. Tudo é cor chapada: fundo liso, ruas, prédios e os traços deles. */

/** quanta luz o mapa claro manda: tela de carro muito forte ofusca no branco puro */
export type Brilho = 'total' | 'medio' | 'baixo';
/** o quanto os prédios ou as ruas se destacam do fundo */
export type Forca = 'suave' | 'normal' | 'forte';

/**
 * A cor de cada trecho de uma viagem com paradas, na ordem; a primeira é a da rota comum. Ficam de fora o âmbar e o
 * vermelho, que na rota querem dizer radar, e os tons claros, porque o número da parada é escrito em branco por cima.
 */
export const CORES_DA_ROTA = ['#2f7dff', '#15924a', '#d6338f', '#8250df', '#0b8ea3', '#8a6d3b'];
export const corDoTrecho = (i: number) => CORES_DA_ROTA[i % CORES_DA_ROTA.length];

export interface Tema {
  /** fundo preto */
  noite: boolean;
  fundo: string;
  rua: string;
  avenida: string;
  /** a beirada das ruas */
  contorno: string;
  /** o tom muda conforme o lado para onde a parede olha, e é isso que dá volume */
  parede: [string, string];
  teto: string;
  quina: string;
  /** a tinta do asfalto */
  branca: string;
  amarela: string;
  bicicleta: string;
  trilho: string;
  /** nomes de lugares e ruas */
  texto: string;
  textoFraco: string;
  /** as ruas na vista do alto, das vias expressas às menores */
  doAlto: string[];
  /** a grossura do traço dos prédios e da beirada das ruas; 1 é a normal */
  traco: { predios: number; ruas: number };
}

export const BRANCO: Tema = {
  noite: false,
  fundo: '#ffffff',
  rua: '#d3d8e0',
  avenida: '#a3adbb',
  contorno: '#98a2b1',
  parede: ['#eceef2', '#f8f9fb'],
  teto: '#fdfdfe',
  quina: '#a7afbd',
  branca: '#ffffff',
  amarela: '#ffc531',
  bicicleta: '#d2a19a',
  trilho: '#8a94a4',
  texto: '#232a35',
  textoFraco: '#515b6a',
  doAlto: ['#8b95a6', '#bcc4d0', '#d3d8e0', '#e4e7ec'],
  traco: { predios: 1, ruas: 1 },
};

export const PRETO: Tema = {
  noite: true,
  fundo: '#000000',
  rua: '#242830',
  avenida: '#353c48',
  contorno: '#5a6375',
  parede: ['#0b0d11', '#171a20'],
  teto: '#121419',
  quina: '#4a5160',
  branca: '#e9edf2',
  amarela: '#f0b73c',
  bicicleta: '#5b302e',
  trilho: '#5d6778',
  texto: '#f2f5f9',
  textoFraco: '#b4bdca',
  doAlto: ['#7d889c', '#4d5564', '#343a46', '#23272f'],
  traco: { predios: 1, ruas: 1 },
};

const LUZ: Record<Brilho, number> = { total: 1, medio: 0.86, baixo: 0.72 };
const PREDIOS: Record<Forca, [cor: number, traco: number]> = { suave: [0.5, 0.8], normal: [1, 1], forte: [1.9, 1.5] };
const RUAS: Record<Forca, [cor: number, traco: number]> = { suave: [0.7, 0.8], normal: [1, 1], forte: [1.45, 1.5] };

const conta = (cor: string, f: (v: number, canal: number) => number) =>
  '#' + [1, 3, 5].map((i, canal) => Math.round(Math.min(255, Math.max(0, f(parseInt(cor.slice(i, i + 2), 16), canal)))).toString(16).padStart(2, '0')).join('');

/** O tema com os ajustes da pessoa: afasta as cores do fundo (ou aproxima) e, no claro, baixa a luz */
export function ajustarTema(t: Tema, { brilho, predios, ruas }: { brilho: Brilho; predios: Forca; ruas: Forca }): Tema {
  const luz = t.noite ? 1 : LUZ[brilho];
  const base = t.noite ? 0 : 255;
  // o cinza puxa de leve para o azul, como o resto do mapa
  const baixar = (cor: string, k = luz) => conta(cor, (v, canal) => v * k * (1 + (canal - 1) * 0.12 * (1 - k)));
  const [p, tracoP] = PREDIOS[predios];
  const [r, tracoR] = RUAS[ruas];
  const predio = (cor: string) => baixar(conta(cor, (v) => base + (v - base) * p));
  const rua = (cor: string) => baixar(conta(cor, (v) => base + (v - base) * r));
  // a tinta do asfalto escurece menos: assim as faixas aparecem mais
  const tinta = (cor: string) => baixar(cor, Math.sqrt(luz));
  return {
    ...t,
    fundo: baixar(t.fundo),
    rua: rua(t.rua),
    avenida: rua(t.avenida),
    contorno: rua(t.contorno),
    parede: [predio(t.parede[0]), predio(t.parede[1])],
    teto: predio(t.teto),
    quina: predio(t.quina),
    branca: tinta(t.branca),
    amarela: tinta(t.amarela),
    bicicleta: baixar(t.bicicleta),
    trilho: rua(t.trilho),
    textoFraco: baixar(t.textoFraco),
    doAlto: t.doAlto.map(rua),
    traco: { predios: tracoP, ruas: tracoR },
  };
}
