import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Rota } from '../src/rota/montar.ts';
import { paraMetros } from '../src/rota/projecao.ts';
import { comTransito, feriado, pedacos, peso } from '../src/rota/transito.ts';

const paulista = paraMetros(-23.5614, -46.6559);
const em = (o: { x: number; y: number }, d: Date) => peso(o.x, o.y, d);
// quarta-feira, 10 de março de 2027
const quarta = (h: number, m = 0) => new Date(2027, 2, 10, h, m);

/** meia hora de rua livre sem sair da Paulista */
const parada = (() => {
  const n = 121;
  const [s, t, linha] = [new Float32Array(n), new Float32Array(n), new Float32Array(n * 3)];
  for (let i = 0; i < n; i++) {
    s[i] = i * 125;
    t[i] = i * 15;
    linha.set([paulista.x, paulista.y, 0], i * 3);
  }
  return { s, t, linha, tempo: 1800, total: 15000 } as Rota;
})();

describe('trânsito de costume', () => {
  it('no pico da tarde a viagem no centro dobra; de madrugada é livre', () => {
    expect(em(paulista, quarta(18, 30))).toBeCloseTo(2.07, 2);
    expect(em(paulista, quarta(3, 30))).toBeCloseTo(1, 2);
    expect(em(paulista, quarta(18, 30))).toBeGreaterThan(em(paulista, quarta(12)));
  });
  it('pesa menos longe do centro, e menos ainda na estrada', () => {
    const [guarulhos, santos] = [paraMetros(-23.45, -46.53), paraMetros(-23.95, -46.33)];
    const h = quarta(18, 30);
    expect(em(guarulhos, h)).toBeLessThan(em(paulista, h));
    expect(em(santos, h)).toBeLessThan(em(guarulhos, h));
    expect(em(santos, h)).toBeGreaterThan(1);
  });
  it('muda aos poucos, sem salto na virada da hora nem do dia', () => {
    for (let m = 0; m < 7 * 24 * 60; m += 5) {
      const [a, b] = [0, 5].map((d) => em(paulista, new Date(2027, 2, 7, 0, m + d)));
      expect(Math.abs(a - b), `aos ${m} min da semana`).toBeLessThan(0.05);
    }
  });
  it('feriado anda como domingo', () => {
    for (const [a, m, d] of [[2027, 1, 8], [2027, 1, 9], [2027, 2, 26], [2027, 4, 27], [2026, 11, 25], [2027, 6, 9]]) expect(feriado(new Date(a, m, d)), `${d}/${m + 1}/${a}`).toBe(true);
    expect(feriado(quarta(9))).toBe(false);
    expect(em(paulista, new Date(2026, 11, 25, 18, 30))).toBeCloseTo(1.34, 2);
  });
  it('soma o caminho inteiro e só o que falta dele', () => {
    const p = pedacos(parada);
    expect(p.at(-1)!.ate).toBe(1800);
    const tudo = comTransito(p, 0, quarta(18));
    expect(tudo / 1800).toBeGreaterThan(1.95);
    expect(tudo / 1800).toBeLessThan(2.1);
    expect(comTransito(p, 1800, quarta(18))).toBe(0);
    expect(comTransito(p, 900, quarta(18))).toBeCloseTo(tudo / 2, -2);
    // saindo no pico, a parte que cai depois dele anda melhor
    expect(comTransito(p, 0, quarta(19, 30))).toBeLessThan(1800 * em(paulista, quarta(19, 30)));
  });
});

const lista = new URL('../public/radares.json', import.meta.url);
describe.skipIf(!existsSync(lista))('radares', () => {
  const r: [number, number, number, number, number, number, number, string, string][] = JSON.parse(readFileSync(lista, 'utf8')).radares;
  it('os da CET dizem o que multam, e quem não mede velocidade não tem limite', () => {
    const cet = r.filter((x) => x[8] === 'cetsp');
    const n = (t: number) => cet.filter((x) => x[4] === t).length;
    expect(n(3)).toBeGreaterThan(100);
    expect(n(2)).toBeGreaterThan(20);
    expect(n(0)).toBeGreaterThan(n(3));
    for (const x of cet) if (x[4] === 2) expect(x[5]).toBe(0);
  });
});
