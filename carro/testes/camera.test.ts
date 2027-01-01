import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { Camera, ESCALA_MAX, ESCALA_MIN, JEITOS, type NomeJeito } from '../src/mundo/camera.ts';
import { lerEscala } from '../src/preferencias.ts';

type Tela = [number, number];
const TELAS: [string, Tela][] = [
  ['tela do carro', [800, 480]],
  ['celular em pé', [412, 915]],
];
const NOMES = ['padrao', 'longa', 'panoramica'] as const;
const TAMANHOS = [ESCALA_MIN, 1, ESCALA_MAX] as const;

/** a câmera da viagem, com os painéis: embaixo e, na tela em pé, também em cima */
function viajando(nome: NomeJeito, [l, a]: Tela, escala = 1) {
  const c = new Camera();
  c.medir(l, a);
  c.livre = false;
  c.jeito = JEITOS[nome];
  c.escala = escala;
  c.zoom = c.jeito.zoom;
  c.margens = l > a ? { cima: 0, direita: 0, baixo: 115, esquerda: 145 } : { cima: 104, direita: 0, baixo: 195, esquerda: 0 };
  c.assentar();
  return c;
}
const andar = (c: Camera, v: number, segundos = 20, fechado = false) => {
  for (let i = 0; i < segundos * 20; i++) c.quadro(0.05, { x: 0, h: 0, z: 0, rumo: Math.PI, v, fechado });
};
/** anda reto para o norte e mede, na tela, onde está o carro, até onde se vê a rua e como as distâncias aparecem */
function vista(nome: NomeJeito, tela: Tela, v = 15, escala = 1) {
  const [, a] = tela;
  const c = viajando(nome, tela, escala);
  andar(c, v);
  const y = (d: number) => ((1 - new Vector3(0, 0, -d).project(c.camera).y) / 2) * a;
  /** pontos da tela por metro de rua, a `d` metros do carro */
  const passo = (d: number) => (y(d - 1) - y(d + 1)) / 2;
  let ate = 0;
  while (ate < 3000 && y(ate + 5) > c.margens.cima) ate += 5;
  return { carro: y(0), livre: a - c.margens.baixo, ate, altura: c.altura, passo };
}

describe.each(TELAS)('câmera: %s', (_, tela) => {
  it('longa distância e panorâmica mostram pelo menos o dobro da estrada', () => {
    const [p, l, n] = NOMES.map((j) => vista(j, tela).ate);
    expect(l, `padrão ${p} m, longa ${l} m`).toBeGreaterThan(p * 2);
    expect(n, `padrão ${p} m, panorâmica ${n} m`).toBeGreaterThan(p * 2);
  });
  it.each(NOMES.flatMap((j) => TAMANHOS.map((e) => [j, e] as const)))('%s, escala %s: o carro fica à vista, acima dos painéis', (j, e) => {
    for (const v of [0, 8, 15, 33]) {
      const { carro, livre } = vista(j, tela, v, e);
      expect(carro).toBeLessThan(livre);
      expect(carro).toBeGreaterThan(tela[1] * 0.4);
    }
  });
  it('mais depressa, mais longe', () => expect(vista('longa', tela, 30).altura).toBeGreaterThan(vista('longa', tela, 8).altura * 1.1));
});

/** até dezembro de 2026, a rua ao lado do carro passava `antes` vezes mais depressa que a de 400 m à frente */
describe.each(TELAS)('escala: %s', (_, tela) => {
  it.each([
    ['longa', 10.2],
    ['panoramica', 39.7],
    ['padrao', 75.1],
  ] as const)('%s: as distâncias aparecem bem mais por igual que antes', (j, antes) => {
    const { passo } = vista(j, tela, 17);
    expect(passo(0) / passo(400)).toBeLessThan(antes * 0.6);
  });
  it('na longa, a rua passa mais devagar e ainda se veem 500 m à frente', () => {
    const { passo, ate } = vista('longa', tela, 17);
    expect(passo(0)).toBeLessThan((tela[0] > tela[1] ? 2.5 : 4.22) * 0.8);
    expect(ate).toBeGreaterThan(500);
  });
  // quem afasta e aproxima é a câmera: a escala só muda o mapa
  it.each(NOMES.flatMap((j) => [0.5, 0.8, 1.3, 2].map((e) => [j, e] as const)))('%s a %s: o mapa muda de tamanho, a câmera e o carro não', (j, e) => {
    const [a, b] = [viajando(j, tela), viajando(j, tela, e)];
    for (const c of [a, b]) andar(c, 15);
    const na = (c: Camera, x: number, y: number, z: number) => new Vector3(x, y, z).project(c.camera).toArray().slice(0, 2);
    expect(b.camera.quaternion.angleTo(a.camera.quaternion)).toBeLessThan(1e-6);
    expect(b.camera.fov).toBe(a.camera.fov);
    // os cantos do carro, no tamanho em que ele é desenhado, caem nos mesmos pontos da tela
    for (const [x, y, z] of [[0.87, 0, 2.27], [-0.87, 1.47, -2.27], [0, 0, 0]]) {
      const [p, q] = [a, b].map((c) => na(c, x * c.tamanhoDoCarro, y * c.tamanhoDoCarro, z * c.tamanhoDoCarro));
      expect(q[0]).toBeCloseTo(p[0], 6);
      expect(q[1]).toBeCloseTo(p[1], 6);
    }
    // e o que está a 100 m aparece onde antes estava o que ficava a 100 m vezes a escala
    const [p, q] = [na(a, 20 * e, 0, -100 * e), na(b, 20, 0, -100)];
    expect(q[0]).toBeCloseTo(p[0], 6);
    expect(q[1]).toBeCloseTo(p[1], 6);
  });
});

describe('escala na viagem', () => {
  const [, tela] = TELAS[0];
  it('uma freada não muda a escala de repente', () => {
    const c = viajando('longa', tela);
    andar(c, 25);
    const antes = c.distancia;
    andar(c, 5, 1);
    expect(Math.abs(c.distancia / antes - 1)).toBeLessThan(0.04);
  });
  it.each(TAMANHOS)('%s: no túnel a câmera fica embaixo do teto', (e) => {
    const c = viajando('longa', tela, e);
    andar(c, 15, 20, true);
    expect(c.altura).toBeLessThan(4.4);
    expect(c.distancia).toBeLessThan(21);
  });
  it.each(TAMANHOS)('%s: parado, a vista do carro é a mesma', (e) => {
    const c = viajando('longa', tela, e);
    c.livre = true;
    c.zoom = 0.08;
    andar(c, 0);
    expect(c.distancia).toBeCloseTo(6.4 * (150 / 6.4) ** 0.08, 1);
    expect(c.camera.fov).toBeCloseTo(46, 1);
  });
  it('do alto, a rota inteira cabe igual em qualquer escala', () => {
    const [a, b] = [1, ESCALA_MAX].map((e) => {
      const c = viajando('longa', tela, e);
      c.verDoAlto({ x1: 0, x2: 5000, z1: -4000, z2: 0 });
      andar(c, 0);
      return c.altura;
    });
    expect(b).toBeCloseTo(a, 3);
  });
  it('quem tinha escolhido um dos três tamanhos antigos continua com ele', () => {
    expect(['reduzida', 'padrao', 'ampliada', undefined, 1.25, 9, 'x'].map(lerEscala)).toEqual([0.75, 1, 1.5, 1, 1.25, ESCALA_MAX, 1]);
  });
});
