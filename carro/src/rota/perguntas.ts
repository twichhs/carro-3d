/** O que a tela pode pedir ao trabalhador de rotas, e o que volta. */
import type { Achado, Tipo } from './busca.ts';
import type { Radar, Rota } from './montar.ts';
import type { Destino } from './planejar.ts';

export interface Ponto {
  x: number;
  y: number;
}
export interface RuaAqui {
  nome: string;
  limite: number;
  x: number;
  y: number;
  h: number;
  /** rumo da rua no sentido em que se anda */
  rumo: number;
  dist: number;
}
/** Ruas principais em pedaços (x1, y1, x2, y2), por importância, para a vista do alto */
export type Tracado = Float32Array[];

export interface Perguntas {
  iniciar: { pede: { raiz: string }; volta: { radares: Radar[]; data: string } };
  procurar: { pede: { texto: string; aqui: Ponto }; volta: Achado[] };
  perto: { pede: { tipo: Tipo; aqui: Ponto }; volta: Achado[] };
  rota: { pede: { de: Ponto; rumo: number | null; para: Destino; paradas: Destino[]; alternativa: boolean }; volta: Rota[] };
  rua: { pede: Ponto & { rumo: number | null }; volta: RuaAqui | null };
  tracado: { pede: null; volta: Tracado };
}
export type Assunto = keyof Perguntas;
