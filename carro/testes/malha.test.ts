import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { Busca, simples, type Complemento } from '../src/rota/busca.ts';
import { Calculadora } from '../src/rota/calcular.ts';
import { Malha } from '../src/rota/malha.ts';
import { planejar } from '../src/rota/planejar.ts';
import { paraMetros } from '../src/rota/projecao.ts';

const ler = (n: string) => {
  const b = readFileSync(new URL(`../public/${n}`, import.meta.url));
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
};
// o mapa é grande e pode não estar nesta cópia do projeto
const tem = existsSync(new URL('../public/grafo.bin', import.meta.url));
const masp = paraMetros(-23.5614, -46.6559);

it('na busca, letra dobrada não atrapalha e número romano continua valendo', () => {
  expect(simples('Casa Bauducco')).toBe(simples('casa bauduco'));
  expect(simples('Pio XII')).not.toBe(simples('Pio XI'));
  expect(simples('AACD')).toBe('aacd');
});

describe.skipIf(!tem)('mapa de verdade', () => {
  const m = new Malha(ler('grafo.bin'));
  const c = new Calculadora(m);
  const complemento = JSON.parse(readFileSync(new URL('../public/complemento.json', import.meta.url), 'utf8')).lugares as Complemento[];
  const b = new Busca(ler('busca.bin'), m, complemento);

  // [o que se digita, latitude, longitude, folga em metros]
  it.each([
    ['paulista 1578', -23.5614, -46.6559, 150],
    ['av. paulista, 1578', -23.5614, -46.6559, 150],
    ['masp', -23.5614, -46.6559, 200],
    ['shopping ibirapuera', -23.6104, -46.667, 300],
    ['aeroporto de congonhas', -23.6266, -46.6564, 900],
    ['congonhas', -23.6266, -46.6564, 900],
    ['terminal tietê', -23.5163, -46.625, 350],
    ['hospital das clinicas', -23.557, -46.669, 500],
    ['parque ibirapuera', -23.5874, -46.6576, 900],
    ['aeroporto guarulhos', -23.4257, -46.4818, 700],
    ['mercado municipal', -23.5418, -46.6295, 200],
    ['catedral da se', -23.5512, -46.6343, 200],
    ['allianz parque', -23.5275, -46.6785, 250],
    ['neo quimica arena', -23.5453, -46.4742, 300],
    ['pinacoteca', -23.5343, -46.6339, 200],
    ['r oscar freire 900', -23.5634, -46.6687, 400],
    ['mooca', -23.557, -46.6, 2500],
    ['shopping aricanduva', -23.5664, -46.5047, 500],
    ['jardim zoologico', -23.6508, -46.6205, 1200],
    ['usp', -23.5595, -46.7313, 2500],
    ['ibirapuera', -23.5874, -46.6576, 900],
    ['paulista', -23.5614, -46.6559, 1300],
    ['santo andre', -23.655, -46.53, 2500],
    // o que o lugar é, e não como se chama; e com letra faltando
    ['estacao brigadeiro', -23.5686, -46.648, 300],
    ['metro consolacao', -23.5578, -46.6605, 300],
    ['loja bauduco', -23.5583, -46.6605, 100],
  ])('acha "%s" no lugar certo', (texto, lat, lon, folga) => {
    const r = b.procurar(texto, masp, 4);
    const alvo = paraMetros(lat, lon);
    const d = r.map((a) => Math.round(Math.hypot(a.x - alvo.x, a.y - alvo.y)));
    // "ibirapuera" pode ser o parque ou o shopping: basta estar à vista
    expect(Math.min(...d.slice(0, texto === 'ibirapuera' ? 3 : 1)), r.map((a, i) => `${a.nome} [${a.tipo}] ${a.onde}: a ${d[i]} m do certo`).join('\n')).toBeLessThan(folga);
  });

  it.each(['sacolão de lapa', 'sacolao da lapa', 'hortifruti lapa'])('"%s" acha o sacolão da Lapa', (texto) => {
    const [a] = b.procurar(texto, masp);
    expect(a.nome).toBe('Sacolão Municipal da Lapa');
    expect(a.parecido).toBeUndefined();
  });
  it('sem dizer o bairro, vêm os de perto', () => {
    for (const a of b.procurar('sacolão', masp, 4)) expect(a.dist, a.nome).toBeLessThan(8000);
  });
  it('com letra errada ou palavra a mais, mostra o parecido e avisa', () => {
    const [a] = b.procurar('decatlon morumbi', masp);
    expect([a.nome, a.parecido]).toEqual(['Decathlon', true]);
    expect(b.procurar('xyzw qqq', masp)).toEqual([]);
  });
  it('número longe dos conhecidos sai como aproximado', () => {
    expect(b.procurar('estrada do sabao 800', masp, 1)[0].onde).toMatch(/^Número aproximado/);
    expect(b.procurar('paulista 1578', masp, 1)[0].onde).not.toMatch(/aproximado/);
  });
  it('os lugares do complemento ficam ao lado da rua do endereço', () => {
    for (const l of complemento) expect(m.perto(l.x, l.y, 120).some((p) => simples(m.nomeDe(p.trecho)) === simples(l.rua)), l.nome).toBe(true);
  });

  // onde o carro para no fim da rota: a rua certa, e não a dos fundos
  it.each([
    ['aeroporto guarulhos', -23.4257, -46.4818, 600, /Terminal|Hélio Smidt|^$/],
    ['aeroporto de congonhas', -23.6257, -46.6605, 350, /Lineu Gomes|Washington Lu[ií]s/],
    ['masp', -23.5614, -46.6559, 120, /Avenida Paulista/],
    ['parque ibirapuera', -23.5836, -46.6586, 900, /Álvares Cabral|República do Líbano|Quarto Centenário/],
    ['hospital das clinicas', -23.5572, -46.6698, 250, /Carvalho de Aguiar/],
    ['shopping ibirapuera', -23.6104, -46.667, 300, /Ibirapuera|Moaci|Jamaris|Maracatins/],
  ])('chega em "%s" pela rua certa', (texto, lat, lon, folga, rua) => {
    const de = paraMetros(-23.5432, -46.6426); // Praça da República
    const r = planejar(m, c, [], de, null, b.procurar(texto, masp, 1)[0], false)[0];
    const fim = r.linha.slice(-3);
    const alvo = paraMetros(lat, lon);
    expect(Math.hypot(fim[0] - alvo.x, fim[1] - alvo.y), r.ruas.at(-1)!.nome).toBeLessThan(folga);
    expect(r.ruas.at(-1)!.nome).toMatch(rua);
  });

  it('uma alça que volta para a mesma avenida é dita como retorno', () => {
    // da Paulista não se vira à esquerda na Augusta: o caminho passa e volta
    const de = paraMetros(-23.5617, -46.6554);
    const r = planejar(m, c, [], de, (313 * Math.PI) / 180, b.procurar('shopping morumbi', masp, 1)[0], false)[0];
    expect(r.manobras[0].tipo).toBe('retorno');
    expect(r.manobras[1].para).toBe('Rua Augusta');
  });

  it('o número entra no nome da rua', () => {
    expect(b.procurar('paulista 1578', masp, 1)[0].nome).toBe('Avenida Paulista, 1578');
  });

  // conferidas em mapas comuns: quilômetros esperados, com folga para caminhos parecidos
  it.each([
    ['parque ibirapuera', 2.5, 8],
    ['aeroporto de congonhas', 7, 13],
    ['terminal tietê', 6.5, 12],
    ['aeroporto guarulhos', 25, 36],
    ['neo quimica arena', 18, 28],
  ])('vai da Paulista até "%s"', (texto, min, max) => {
    const q = b.procurar(texto, masp, 1)[0];
    const r = c.rota(m.perto(masp.x, masp.y, 200).slice(0, 4), m.perto(q.x, q.y, 1200).slice(0, 4), null)!;
    const km = r.passos.reduce((s, x) => s + m.comp[x.trecho] * (x.ate - x.de), 0) / 1000;
    expect(km).toBeGreaterThan(min);
    expect(km).toBeLessThan(max);
    const media = km / (r.tempo / 3600);
    expect(media).toBeGreaterThan(16);
    expect(media).toBeLessThan(75);
    // os trechos se ligam um no outro, sempre no sentido permitido
    const pontas = (x: (typeof r)['passos'][number]) => (x.aoContrario ? [m.para[x.trecho], m.de[x.trecho]] : [m.de[x.trecho], m.para[x.trecho]]);
    for (let i = 1; i < r.passos.length; i++) expect(pontas(r.passos[i])[0]).toBe(pontas(r.passos[i - 1])[1]);
    for (const x of r.passos) expect(m.pode(x.trecho, x.aoContrario)).toBe(true);
  });
});
