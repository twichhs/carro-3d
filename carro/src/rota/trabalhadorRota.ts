/** Guarda a malha de ruas e o índice de lugares, e faz as contas pesadas fora da tela. */
import { Busca, type Complemento } from './busca.ts';
import { Calculadora } from './calcular.ts';
import { faixa, type Radar, type TipoRadar } from './montar.ts';
import { F, Malha } from './malha.ts';
import type { Assunto, Perguntas, Tracado } from './perguntas.ts';
import { planejarViagem } from './planejar.ts';

let malha: Malha;
let conta: Calculadora;
let busca: Busca;
let radares: Radar[] = [];
let pronto: Promise<Perguntas['iniciar']['volta']> | null = null;

async function baixar(url: string) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`Não consegui abrir ${url.split('/').at(-1)} (${r.status})`);
  return r;
}

async function iniciar(raiz: string) {
  const [g, b, r, c] = await Promise.all([baixar(`${raiz}grafo.bin`).then((x) => x.arrayBuffer()), baixar(`${raiz}busca.bin`).then((x) => x.arrayBuffer()), baixar(`${raiz}radares.json`).then((x) => x.json() as Promise<{ data: string; radares: [number, number, number, number, number, number, number, string][] }>), baixar(`${raiz}complemento.json`).then((x) => x.json() as Promise<{ lugares: Complemento[] }>)]);
  malha = new Malha(g);
  conta = new Calculadora(malha);
  busca = new Busca(b, malha, c.lugares);
  radares = r.radares.map(([x, y, rumo, dois, tipo, limite, , rua]) => ({ x, y, rumo: (rumo * Math.PI) / 180, doisSentidos: !!dois, tipo: tipo as TipoRadar, limite, rua }));
  return { radares, data: r.data };
}

function tracado(): Tracado {
  const partes: number[][] = [[], [], [], []];
  for (let e = 0; e < malha.nTrechos; e++) {
    const f = malha.sinais[e];
    const c = f & F.classe;
    if (c > 4 || f & F.ligacao) continue;
    const p = partes[c < 2 ? 0 : c - 1];
    const g = malha.geometria(e);
    for (let i = 1; i < g.length; i++) p.push(g[i - 1][0], g[i - 1][1], g[i][0], g[i][1]);
  }
  return partes.map((p) => Float32Array.from(p));
}

const responder: { [K in Assunto]: (p: Perguntas[K]['pede']) => Perguntas[K]['volta'] | Promise<Perguntas[K]['volta']> } = {
  iniciar: ({ raiz }) => (pronto ??= iniciar(raiz)),
  procurar: ({ texto, aqui }) => busca.procurar(texto, aqui),
  perto: ({ tipo, aqui }) => busca.perto(tipo, aqui),
  rota: ({ de, rumo, para, paradas, alternativa }) => planejarViagem(malha, conta, radares, de, rumo, [...paradas, para], alternativa),
  rua: ({ x, y, rumo }) => {
    const l = malha.perto(x, y, 45);
    let me: { nota: number; volta: Perguntas['rua']['volta'] } = { nota: Infinity, volta: null };
    for (const p of l) {
      const f = malha.sinais[p.trecho];
      const k = rumo === null ? 1 : Math.cos(rumo - p.rumo);
      const contra = rumo === null ? !malha.pode(p.trecho, false) : k < 0;
      let nota = p.dist + (rumo === null ? 0 : (1 - Math.abs(k)) * 40) + (malha.pode(p.trecho, contra) ? 0 : 25) + ((f & F.classe) >= 8 ? 8 : 0);
      // parado, com GPS, ninguém está no túnel que passa embaixo
      if (f & F.tunel || p.h < -1) nota += rumo === null ? 60 : 12;
      if (nota >= me.nota) continue;
      const sentido = p.rumo + (contra ? Math.PI : 0);
      const d = faixa(malha, p.trecho, contra, 0);
      me = { nota, volta: { nome: malha.nomeDe(p.trecho), limite: malha.limiteDe(p.trecho), x: p.x + Math.cos(sentido) * d, y: p.y - Math.sin(sentido) * d, h: p.h, rumo: sentido, dist: p.dist } };
    }
    return me.volta;
  },
  tracado: () => tracado(),
};

self.onmessage = async (e: MessageEvent<{ id: number; assunto: Assunto; pede: never }>) => {
  const { id, assunto, pede } = e.data;
  try {
    if (assunto !== 'iniciar') await pronto;
    self.postMessage({ id, volta: await responder[assunto](pede) });
  } catch (erro) {
    self.postMessage({ id, erro: erro instanceof Error ? erro.message : String(erro) });
  }
};
