import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ESCALA, LADO, montarBloco, PLACA, type DadosBloco } from '../src/mundo/bloco.ts';
import { LINHA } from '../src/mundo/pintura.ts';
import { Busca } from '../src/rota/busca.ts';
import { Calculadora } from '../src/rota/calcular.ts';
import { Malha } from '../src/rota/malha.ts';
import { planejar } from '../src/rota/planejar.ts';
import { paraMetros } from '../src/rota/projecao.ts';

const ler = (n: string) => {
  const b = readFileSync(new URL(`../public/${n}`, import.meta.url));
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
};
// o mapa é grande e pode não estar nesta cópia do projeto
const tem = existsSync(new URL('../public/mapa/indice.json', import.meta.url)) && existsSync(new URL('../public/grafo.bin', import.meta.url));
const masp = paraMetros(-23.5614, -46.6559);

const blocos = new Map<string, DadosBloco | null>();
/** um bloco do mapa, do jeito que o app lê */
function bloco(i: number, j: number) {
  const k = `${i}_${j}`;
  if (!blocos.has(k)) {
    const [I, J] = [Math.floor(i / 4), Math.floor(j / 4)];
    const onde = `mapa/${I}_${J}.bin`;
    let d: DadosBloco | null = null;
    if (existsSync(new URL(`../public/${onde}`, import.meta.url))) {
      const b = ler(onde);
      const n = (j - J * 4) * 4 + i - I * 4;
      const [de, ate] = [0, 4].map((x) => new DataView(b).getUint32(n * 4 + x, true));
      if (ate > de) d = montarBloco(new Uint8Array(b, 68 + de, ate - de));
    }
    blocos.set(k, d);
  }
  return blocos.get(k)!;
}

const DIVISAS: number[] = [LINHA.faixa, LINHA.faixaRapida, LINHA.cheia, LINHA.continuidade, LINHA.amarela, LINHA.amarelaTracejada, LINHA.onibus];
const riscos = new Map<string, number[][]>();
/** as linhas que separam faixas neste bloco, em metros: [x1, y1, x2, y2] */
function divisas(i: number, j: number) {
  const k = `${i}_${j}`;
  if (!riscos.has(k)) {
    const l: number[][] = [];
    const t = bloco(i, j)?.tracos;
    for (let e = t?.partes[0] ?? 0; t && e < t.idx.length; e += 6) {
      const [a, b] = [t.idx[e] * 4, t.idx[e + 2] * 4];
      if (DIVISAS.includes(t.pos[a + 3])) l.push([a, b].flatMap((v) => [i * LADO + t.pos[v] / ESCALA, j * LADO - t.pos[v + 2] / ESCALA]));
    }
    riscos.set(k, l);
  }
  return riscos.get(k)!;
}

describe.skipIf(!tem)('o mapa desenhado', () => {
  const m = new Malha(ler('grafo.bin'));
  const c = new Calculadora(m);
  const b = new Busca(ler('busca.bin'), m);

  it('a Paulista tem as faixas, o corredor de ônibus, a ciclovia, a travessia, as placas e os nomes', () => {
    const d = bloco(Math.floor(masp.x / LADO), Math.floor(masp.y / LADO))!;
    const tipos = new Set<number>();
    for (let e = d.tracos.partes[0]; e < d.tracos.idx.length; e += 6) tipos.add(d.tracos.pos[d.tracos.idx[e] * 4 + 3]);
    for (const t of ['faixa', 'cheia', 'onibus', 'ciclovia'] as const) expect(tipos.has(LINHA[t]), t).toBe(true);
    expect(d.marcas.idx.length).toBeGreaterThan(300);
    const placas = d.escritos.placas.filter((_, i) => i % 5 === 0);
    for (const t of ['semaforo', 'rua'] as const) expect(placas.includes(PLACA[t]), t).toBe(true);
    expect(d.escritos.nomes).toContain('Museu de Arte de São Paulo');
  });

  it('os blocos abrem sem nenhum ponto fora do lugar', () => {
    const [i0, j0] = [Math.floor(masp.x / LADO), Math.floor(masp.y / LADO)];
    for (let i = i0 - 2; i <= i0 + 2; i++)
      for (let j = j0 - 2; j <= j0 + 2; j++) {
        const d = bloco(i, j)!;
        for (const { pos, idx } of [d.predios, d.viadutos, d.tracos, d.marcas]) {
          expect(idx.reduce((a, v) => Math.max(a, v), 0)).toBeLessThanOrEqual(pos.length / 4);
          let fora = 0;
          for (let v = 0; v < pos.length; v += 4) if (pos[v] < -90 * ESCALA || pos[v] > 590 * ESCALA || pos[v + 2] > 90 * ESCALA || pos[v + 2] < -590 * ESCALA) fora++;
          expect(fora, `bloco ${i}_${j}`).toBe(0);
        }
      }
  });

  // o que a pessoa vê primeiro: o carro tem que andar dentro da faixa, não em cima da linha
  it.each(['shopping patio higienopolis', 'hospital das clinicas', 'aeroporto de congonhas', 'terminal tiete'])('a rota até "%s" anda dentro das faixas pintadas', (q) => {
    const { linha, s } = planejar(m, c, [], masp, null, b.procurar(q, masp, 1)[0])[0];
    let [dentro, emCima] = [0, 0];
    for (let n = 6, ultimo = 0; n < s.length - 6; n++) {
      if (s[n] - ultimo < 10) continue;
      ultimo = s[n];
      const [x, y] = [linha[n * 3], linha[n * 3 + 1]];
      const [dx, dy] = [linha[n * 3 + 6] - linha[n * 3 - 6], linha[n * 3 + 7] - linha[n * 3 - 5]];
      let perto = 9;
      for (const [ax, ay, bx, by] of divisas(Math.floor(x / LADO), Math.floor(y / LADO))) {
        const [ux, uy] = [bx - ax, by - ay];
        const l = Math.hypot(ux, uy) || 1;
        const t = ((x - ax) * ux + (y - ay) * uy) / (l * l);
        // só as que correm no mesmo rumo do carro
        if (t < 0 || t > 1 || Math.abs(ux * dy - uy * dx) > 0.2 * l * Math.hypot(dx, dy)) continue;
        perto = Math.min(perto, Math.hypot(ax + ux * t - x, ay + uy * t - y));
      }
      if (perto < 0.8) emCima++;
      else if (perto < 3) dentro++;
    }
    expect(dentro).toBeGreaterThan(60);
    // trocar de faixa cruza a linha, e isso é certo; o caminho até o Clínicas tem cinco trocas em menos de 2 km
    expect(emCima / (dentro + emCima)).toBeLessThan(0.15);
  });
});
