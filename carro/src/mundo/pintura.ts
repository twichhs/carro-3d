/** O que se pinta no asfalto: os tipos de linha e o desenho das setas e das palavras. */

/** Na mesma ordem de mapa/c_pintura.py; os três últimos só existem aqui */
export const LINHA = { faixa: 0, faixaRapida: 1, cheia: 2, continuidade: 3, amarela: 4, amarelaTracejada: 5, amarelaDupla: 6, onibus: 7, ciclo: 8, ciclofaixa: 9, ciclovia: 10, trilho: 11, contorno: 12, letra: 13, letraFina: 14 } as const;
export const MARCA = { pedestre: 0, lombada: 1, retencao: 2, seta: 3, palavra: 4, zebrado: 5 } as const;
export const PALAVRAS = ['PARE', 'ÔNIBUS', 'ESCOLA'];
const ESQUERDA = 1;
const FRENTE = 2;
const DIREITA = 4;

type Ponto = readonly [number, number];

/** Letras de chão: retas, como as que se pintam com gabarito. x e y vão de 0 a 1 */
const LETRAS: Record<string, Ponto[][]> = {
  A: [[[0, 0], [0, 1], [1, 1], [1, 0]], [[0, 0.45], [1, 0.45]]],
  B: [[[0, 0.52], [0.85, 0.52], [0.85, 1], [0, 1], [0, 0], [1, 0], [1, 0.52], [0.85, 0.52]]],
  C: [[[1, 1], [0, 1], [0, 0], [1, 0]]],
  E: [[[1, 1], [0, 1], [0, 0], [1, 0]], [[0, 0.52], [0.8, 0.52]]],
  I: [[[0.5, 0], [0.5, 1]]],
  L: [[[0, 1], [0, 0], [1, 0]]],
  N: [[[0, 0], [0, 1], [1, 0], [1, 1]]],
  O: [[[0, 0], [0, 1], [1, 1], [1, 0], [0, 0]]],
  Ô: [[[0, 0], [0, 1], [1, 1], [1, 0], [0, 0]], [[0.15, 1.12], [0.5, 1.26], [0.85, 1.12]]],
  P: [[[0, 0], [0, 1], [1, 1], [1, 0.45], [0, 0.45]]],
  R: [[[0, 0], [0, 1], [1, 1], [1, 0.45], [0, 0.45]], [[0.45, 0.45], [1, 0]]],
  S: [[[1, 1], [0, 1], [0, 0.52], [1, 0.52], [1, 0], [0, 0]]],
  U: [[[0, 1], [0, 0], [1, 0], [1, 1]]],
  0: [[[0, 0], [0, 1], [1, 1], [1, 0], [0, 0]]],
  1: [[[0.2, 0.8], [0.6, 1], [0.6, 0]]],
  2: [[[0, 1], [1, 1], [1, 0.52], [0, 0.52], [0, 0], [1, 0]]],
  3: [[[0, 1], [1, 1], [1, 0], [0, 0]], [[0.2, 0.52], [1, 0.52]]],
  4: [[[0, 1], [0, 0.45], [1, 0.45]], [[1, 1], [1, 0]]],
  5: [[[1, 1], [0, 1], [0, 0.52], [1, 0.52], [1, 0], [0, 0]]],
  6: [[[1, 1], [0, 1], [0, 0], [1, 0], [1, 0.52], [0, 0.52]]],
  7: [[[0, 1], [1, 1], [0.4, 0]]],
  8: [[[0, 0], [0, 1], [1, 1], [1, 0], [0, 0]], [[0, 0.52], [1, 0.52]]],
  9: [[[1, 0.45], [0, 0.45], [0, 1], [1, 1], [1, 0], [0, 0]]],
};

/** Os traços de uma palavra: x para a direita, com o meio em 0, e y para a frente, com o pé em 0 */
export function escrever(palavra: string, largura: number, altura: number): Ponto[][] {
  const vao = 0.38; // entre as letras, em larguras de letra
  const l = largura / (palavra.length + vao * (palavra.length - 1));
  return [...palavra].flatMap((ch, i) => (LETRAS[ch] ?? []).map((t) => t.map(([x, y]) => [(x + i * (1 + vao)) * l - largura / 2, y * altura] as const)));
}

/** A seta em triângulos, para um comprimento de 5 m: x para a direita e y para a frente, com o meio em 0 */
export function seta(faz: number): Ponto[][] {
  const t: Ponto[][] = [];
  const quatro = (a: Ponto, b: Ponto, c: Ponto, d: Ponto) => t.push([a, b, c], [a, c, d]);
  const reta = !!(faz & FRENTE);
  const virar = (faz & ESQUERDA ? 1 : 0) + (faz & DIREITA ? 1 : 0);
  // com duas direções, a curva sai mais de baixo e a reta continua
  const sai = reta ? -1.1 : -0.1;
  quatro([-0.1, -2.5], [0.1, -2.5], [0.1, reta ? 0.9 : sai], [-0.1, reta ? 0.9 : sai]);
  if (reta) t.push([[-0.42, 0.9], [0.42, 0.9], [0, 2.5]]);
  if (!virar) return t;
  for (const l of [-1, 1]) {
    if (!(faz & (l < 0 ? ESQUERDA : DIREITA))) continue;
    const p = (x: number, y: number): Ponto => [x * l, sai + y];
    quatro(p(-0.1, 0), p(0.1, -0.05), p(0.38, 0.72), p(0.22, 0.86));
    quatro(p(0.22, 0.86), p(0.38, 0.72), p(0.72, 0.98), p(0.62, 1.2));
    t.push([p(0.52, 1.58), p(0.8, 0.56), p(1.42, 1.36)]);
  }
  return t;
}
