import { existsSync, readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { Busca } from '../src/rota/busca.ts';
import { Calculadora } from '../src/rota/calcular.ts';
import { Direcao, Percurso, type Evento, type Lugar } from '../src/rota/dirigir.ts';
import { F, Malha } from '../src/rota/malha.ts';
import type { Radar, Rota } from '../src/rota/montar.ts';
import { planejar } from '../src/rota/planejar.ts';
import { paraMetros } from '../src/rota/projecao.ts';
import { acao, aRua, distancia, duracao, frase, naRua } from '../src/rota/textos.ts';

const ler = (n: string) => {
  const b = readFileSync(new URL(`../public/${n}`, import.meta.url));
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
};
const tem = existsSync(new URL('../public/grafo.bin', import.meta.url));
const parado: Lugar = { x: 0, y: 0, h: 0, rumo: 0, v: 0, rampa: 0, volante: 0 };

describe.skipIf(!tem)('dirigindo no mapa de verdade', () => {
  let m: Malha;
  let c: Calculadora;
  let b: Busca;
  let radares: Radar[];
  const masp = paraMetros(-23.5614, -46.6559);
  const rotas = new Map<string, Rota[]>();
  const ate = (q: string) => {
    if (!rotas.has(q)) rotas.set(q, planejar(m, c, radares, masp, null, b.procurar(q, masp, 1)[0]));
    return rotas.get(q)!;
  };
  beforeAll(() => {
    m = new Malha(ler('grafo.bin'));
    c = new Calculadora(m);
    b = new Busca(ler('busca.bin'), m);
    radares = JSON.parse(readFileSync(new URL('../public/radares.json', import.meta.url), 'utf8')).radares.map((r: [number, number, number, number, 0 | 1 | 2, number, number, string]) => ({ x: r[0], y: r[1], rumo: (r[2] * Math.PI) / 180, doisSentidos: !!r[3], tipo: r[4], limite: r[5], rua: r[7] }));
  });

  it.each(['aeroporto de congonhas', 'aeroporto guarulhos', 'neo quimica arena', 'usp'])('a linha até "%s" é contínua e sem trancos', (q) => {
    const [r] = ate(q);
    let maior = 0;
    let giro = 0;
    const p = new Percurso(r);
    for (let i = 1; i < r.s.length; i++) maior = Math.max(maior, r.s[i] - r.s[i - 1]);
    for (let s = 5; s < r.total - 5; s += 1) {
      const d = p.em(s + 1).rumo - p.em(s).rumo;
      giro = Math.max(giro, Math.abs(Math.atan2(Math.sin(d), Math.cos(d))));
    }
    expect(maior).toBeLessThan(6);
    // num metro o carro não consegue girar mais que isto (raio de 3 m)
    expect(giro).toBeLessThan(0.34);
  });

  it('sai e chega numa rua, nunca dentro de um túnel', () => {
    for (const q of ['parque ibirapuera', 'aeroporto de congonhas', 'aeroporto guarulhos']) {
      const [r] = ate(q);
      // debaixo do MASP passa o túnel da Nove de Julho; em cima, a Paulista
      expect(r.ruas[0].tunel, r.ruas[0].nome).toBe(false);
      expect(r.ruas.at(-1)!.tunel, r.ruas.at(-1)!.nome).toBe(false);
    }
  });

  it('a simulação respeita o limite das ruas e termina na chegada', () => {
    const [r] = ate('aeroporto de congonhas');
    const d = new Direcao(parado);
    const eventos: Evento[] = [];
    d.aoEvento = (e) => eventos.push(e);
    d.comecar(r, 'simulada');
    let t = 0;
    let pico = 0;
    const radaresVistos = new Set<object>();
    while (!d.chegou && t < 4000) {
      d.andar(0.05, t * 1000);
      t += 0.05;
      const q = d.painel(t * 1000);
      pico = Math.max(pico, q.kmh);
      if (q.limite) expect(q.kmh).toBeLessThanOrEqual(q.limite + 6); // logo depois de a placa baixar ainda está freando
      if (q.radar) {
        radaresVistos.add(q.radar.radar);
        if (q.radar.dist < 5) expect(q.radar.acima).toBe(false);
      }
    }
    expect(d.chegou).toBe(true);
    expect(radaresVistos.size).toBe(r.radares.length);
    expect(eventos.filter((e) => e === 'radar').length).toBe(r.radares.length);
    expect(eventos.at(-1)).toBe('chegou');
    expect(pico).toBeGreaterThan(45);
    expect(t / 60).toBeGreaterThan(8);
    expect(t / 60).toBeLessThan(25);
  });

  it('acompanha um GPS que erra e que some no túnel', () => {
    const [r] = ate('aeroporto de congonhas');
    const certo = new Percurso(r);
    const d = new Direcao(certo.em(0));
    let fora = 0;
    d.aoEvento = (e) => e === 'fora' && fora++;
    let semente = 5;
    const sorte = () => (semente = (semente * 16807) % 2147483647) / 2147483647;
    let [s, v] = [0, 0];
    let pior = 0;
    let ultimo = 0;
    d.ler({ x: r.linha[0], y: r.linha[1], rumo: null, v: 0, precisao: 6, quando: 0 });
    d.comecar(r, 'gps');
    for (let k = 1; k < 20 * 480; k++) {
      const t = k * 50;
      v = certo.ritmo(s);
      s = Math.min(r.total, s + Math.max(v, 0.3) * 0.05);
      if (k % 20 === 0 && !certo.rua(s).tunel) {
        const p = certo.em(s);
        // até 7 m de erro para qualquer lado
        d.ler({ x: p.x + (sorte() - 0.5) * 14, y: p.y + (sorte() - 0.5) * 14, rumo: p.rumo + (sorte() - 0.5) * 0.4, v: v * (0.94 + sorte() * 0.12), precisao: 7, quando: t });
      }
      d.andar(0.05, t);
      expect(d.s, `aos ${t / 1000} s, certo ${s.toFixed(0)}, no túnel: ${certo.rua(s).tunel}`).toBeGreaterThanOrEqual(ultimo - 0.3); // nunca anda de ré
      ultimo = d.s;
      if (k > 200) pior = Math.max(pior, Math.abs(d.s - s));
    }
    expect(pior).toBeLessThan(45);
    expect(fora).toBe(0);
  });

  it('percebe quando sai do caminho', () => {
    const [r] = ate('neo quimica arena');
    const p = new Percurso(r);
    const d = new Direcao(p.em(0));
    let fora = 0;
    d.aoEvento = (e) => e === 'fora' && fora++;
    d.ler({ x: r.linha[0], y: r.linha[1], rumo: null, v: 10, precisao: 5, quando: 0 });
    d.comecar(r, 'gps');
    const a = p.em(0);
    for (let k = 1; k <= 12; k++) {
      // vai embora em linha reta para o lado
      d.ler({ x: a.x + Math.cos(a.rumo) * k * 14, y: a.y - Math.sin(a.rumo) * k * 14, rumo: a.rumo + Math.PI / 2, v: 14, precisao: 5, quando: k * 1000 });
      d.andar(1, k * 1000);
    }
    expect(fora).toBe(1);
  });

  it('avisa do radar mesmo sem rota, e só no sentido fiscalizado', () => {
    const r = radares.find((x) => !x.doisSentidos && x.limite === 50)!;
    for (const [vira, esperado] of [
      [0, 1],
      [Math.PI, 0],
    ]) {
      const rumo = r.rumo + vira;
      const d = new Direcao({ ...parado, x: r.x - Math.sin(rumo) * 320, y: r.y - Math.cos(rumo) * 320, rumo });
      d.fonte = 'gps';
      d.radares = [r];
      let avisos = 0;
      d.aoEvento = (e) => (e === 'radar' || e === 'acima') && avisos++;
      for (let k = 0; k < 30 * 20; k++) {
        const t = k * 50;
        const f = -320 + (k / 20) * 12;
        if (k % 20 === 0) d.ler({ x: r.x + Math.sin(rumo) * f, y: r.y + Math.cos(rumo) * f, rumo, v: 12, precisao: 4, quando: t });
        d.andar(0.05, t);
      }
      expect(avisos).toBe(esperado);
    }
  });

  // 25 rotas de verdade: com a máquina ocupada passa dos 5 segundos de costume
  it('toda rua de mão única é usada no sentido certo em rotas sorteadas', { timeout: 30_000 }, () => {
    let semente = 11;
    const sorte = () => (semente = (semente * 16807) % 2147483647) / 2147483647;
    let feitas = 0;
    for (let k = 0; k < 25; k++) {
      const [a, z] = [Math.floor(sorte() * m.nNos), Math.floor(sorte() * m.nNos)];
      const l = planejar(m, c, radares, { x: m.x[a], y: m.y[a] }, null, { nome: '', onde: '', x: m.x[z], y: m.y[z] }, false);
      expect(l.length).toBeGreaterThan(0);
      feitas++;
      expect(l[0].total).toBeGreaterThan(Math.hypot(m.x[a] - m.x[z], m.y[a] - m.y[z]) * 0.8 - 400);
      expect(l[0].manobras.at(-1)!.tipo).toBe('chegada');
      for (let i = 1; i < l[0].manobras.length; i++) expect(l[0].manobras[i].s).toBeGreaterThanOrEqual(l[0].manobras[i - 1].s);
    }
    expect(feitas).toBe(25);
    expect(F.maoUnica).toBe(32);
  });
});

describe('textos', () => {
  const base = { s: 0, placa: '', angulo: 0, saida: 0, lado: 1 as const };
  it('fala como gente', () => {
    expect(naRua('Avenida Paulista')).toBe('na Avenida Paulista');
    expect(naRua('Viaduto do Chá')).toBe('no Viaduto do Chá');
    expect(aRua('Rodoanel Mário Covas')).toBe('o Rodoanel Mário Covas');
    expect(distancia(1234)).toBe('1,2 km');
    expect(distancia(347)).toBe('350 m');
    expect(distancia(43)).toBe('40 m');
    expect(distancia(26900)).toBe('27 km');
    expect(duracao(60 * 74)).toBe('1 h 14 min');
    expect(duracao(20)).toBe('1 min');
    expect(frase({ ...base, tipo: 'vire', para: 'Rua Augusta' })).toBe('Vire à direita na Rua Augusta');
    expect(frase({ ...base, tipo: 'saida', para: 'Marginal Tietê', placa: 'Lapa' })).toBe('Pegue a saída à direita, sentido Lapa');
    expect(acao({ ...base, tipo: 'rotatoria', saida: 2, para: '' })).toBe('Na rotatória, pegue a 2ª saída');
  });
});
