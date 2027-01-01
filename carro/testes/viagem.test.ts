import { existsSync, readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { Busca } from '../src/rota/busca.ts';
import { Calculadora } from '../src/rota/calcular.ts';
import { Direcao, Percurso, type Evento, type Lugar } from '../src/rota/dirigir.ts';
import { Malha } from '../src/rota/malha.ts';
import type { Rota } from '../src/rota/montar.ts';
import { planejar, planejarViagem, type Destino } from '../src/rota/planejar.ts';
import { paraGraus, paraMetros } from '../src/rota/projecao.ts';
import { haQuanto } from '../src/rota/textos.ts';

const ler = (n: string) => {
  const b = readFileSync(new URL(`../public/${n}`, import.meta.url));
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
};
const tem = existsSync(new URL('../public/grafo.bin', import.meta.url));
const parado: Lugar = { x: 0, y: 0, h: 0, rumo: 0, v: 0, rampa: 0, volante: 0 };

it('a vaga guardada vira a mesma latitude e longitude', () => {
  const { x, y } = paraMetros(-23.5614, -46.6559);
  const g = paraGraus(x, y);
  expect(g.lat).toBeCloseTo(-23.5614, 7);
  expect(g.lon).toBeCloseTo(-46.6559, 7);
});
it('diz há quanto tempo o carro está lá', () => {
  const min = 60_000;
  expect([0, 5, 90, 26 * 60, 72 * 60].map((m) => haQuanto(0, m * min))).toEqual(['agora mesmo', 'há 5 min', 'há 2 h', 'há 1 dia', 'há 3 dias']);
});

describe.skipIf(!tem)('viagem com paradas', () => {
  const masp = paraMetros(-23.5614, -46.6559);
  let pontos: Destino[];
  let rota: Rota;
  let m: Malha;
  let c: Calculadora;
  beforeAll(() => {
    m = new Malha(ler('grafo.bin'));
    c = new Calculadora(m);
    const b = new Busca(ler('busca.bin'), m);
    pontos = ['parque ibirapuera', 'shopping ibirapuera', 'aeroporto de congonhas'].map((q) => b.procurar(q, masp, 1)[0]);
    [rota] = planejarViagem(m, c, [], masp, null, pontos);
  });

  it('passa pelos lugares na ordem pedida', () => {
    expect(rota.paradas!.map((p) => p.nome)).toEqual(pontos.slice(0, 2).map((p) => p.nome));
    const p = new Percurso(rota);
    for (const d of rota.paradas!) {
      const [x, y] = p.ponto(d.s);
      expect(Math.hypot(x - d.x, y - d.y), d.nome).toBeLessThan(900);
    }
    expect(rota.manobras.map((x) => x.tipo).filter((t) => t === 'parada' || t === 'chegada')).toEqual(['parada', 'parada', 'chegada']);
    for (const l of [rota.manobras, rota.ruas, rota.paradas!]) for (let i = 1; i < l.length; i++) expect(l[i].s).toBeGreaterThanOrEqual(l[i - 1].s);
  });
  it('a linha é contínua e o carro não anda de ré nas paradas', () => {
    let maior = 0;
    for (let i = 1; i < rota.s.length; i++) {
      expect(rota.s[i]).toBeGreaterThan(rota.s[i - 1]);
      expect(rota.t[i]).toBeGreaterThanOrEqual(rota.t[i - 1]);
      maior = Math.max(maior, rota.s[i] - rota.s[i - 1]);
    }
    expect(maior).toBeLessThan(30);
    const p = new Percurso(rota);
    for (const d of rota.paradas!)
      for (let s = d.s - 15; s < d.s + 15; s++) {
        const g = p.em(s + 1).rumo - p.em(s).rumo;
        expect(Math.abs(Math.atan2(Math.sin(g), Math.cos(g))), `${d.nome} a ${Math.round(s - d.s)} m`).toBeLessThan(0.8);
      }
  });
  it('com um lugar só, é a rota de sempre', () => {
    const [a] = planejarViagem(m, c, [], masp, null, [pontos[2]], false);
    const [b] = planejar(m, c, [], masp, null, pontos[2], false);
    expect([a.total, a.paradas]).toEqual([b.total, undefined]);
  });
  it('na simulação avisa cada parada uma vez, segue sozinho e chega', () => {
    const d = new Direcao(parado);
    const ouvi: Evento[] = [];
    d.aoEvento = (e) => (e === 'parada' || e === 'chegou') && ouvi.push(e);
    d.transito = false;
    d.comecar(rota, 'simulada');
    expect(d.painel(0).parada?.nome).toBe(pontos[0].nome);
    expect(d.painel(0).parada!.segundos).toBeLessThan(d.painel(0).falta!.segundos);
    for (let i = 0; i < 40_000 && !d.chegou; i++) d.andar(0.2, i * 200);
    expect(ouvi).toEqual(['parada', 'parada', 'chegou']);
    expect(d.painel(0).parada).toBeNull();
  });
  it('estacionar perto da parada já conta; passar correndo por perto, não', () => {
    const d = new Direcao(parado);
    let n = 0;
    d.aoEvento = (e) => e === 'parada' && n++;
    d.comecar(rota, 'gps');
    const { x, y } = rota.paradas![0];
    d.ler({ x: x + 60, y, rumo: 0, v: 12, precisao: 8, quando: 0 });
    expect(n).toBe(0);
    d.ler({ x: x + 60, y, rumo: null, v: 0, precisao: 8, quando: 1000 });
    expect(n).toBe(1);
  });
});
