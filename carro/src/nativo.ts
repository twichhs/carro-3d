/**
 * A conversa com o Android. O APK tem duas páginas iguais: a do celular, que fala por um plugin do Capacitor
 * (PonteDoCelular.java), e a da tela do carro, que troca mensagens com PaginaNoCarro.java. No navegador, nenhuma existe.
 */
import { registerPlugin } from '@capacitor/core';
import { noCelular } from 'comum/celular.ts';
import type { Tipo } from './rota/busca.ts';
import type { Destino } from './rota/planejar.ts';

export { noCelular };

/* ---------- a página na tela do carro ---------- */

interface PonteDoCarro {
  pronta(): void;
  situacao(json: string): void;
  resposta(numero: number, json: string): void;
  tocar(notas: string): void;
}
export const carro = (globalThis as { nativo?: PonteDoCarro }).nativo ?? null;

/** esquerda, cima, direita e baixo, em pixels da tela */
type Lados = [number, number, number, number];

export interface Posicao {
  lat: number;
  lon: number;
  /** graus a partir do norte */
  rumo: number | null;
  /** metros por segundo */
  v: number | null;
  precisao: number;
  /** milissegundos desde que o GPS mediu */
  idade: number;
}

/** O que o Android manda para a página do carro */
export type Mensagem =
  | ({ tipo: 'posicao' } & Posicao)
  | { tipo: 'semGps' }
  | { tipo: 'comGps' }
  | { tipo: 'ir'; destino: Destino; partir: boolean }
  | { tipo: 'fazer'; oque: string }
  | { tipo: 'procurar'; numero: number; texto: string }
  | { tipo: 'perto'; numero: number; de: Tipo }
  | { tipo: 'area'; largura: number; altura: number; visivel: Lados | null; estavel: Lados | null }
  | { tipo: 'escuro'; sim: boolean }
  | { tipo: 'arrastar'; dx: number; dy: number }
  | { tipo: 'aproximar'; fator: number };

/* ---------- a página no celular ---------- */

export interface Celular {
  /** o app está aberto na tela do carro */
  conectado: boolean;
  gps: 'nao' | 'usando' | 'sempre';
  /** o Android Auto aceita a origem registrada do app: ver Origem.java */
  origem: boolean;
  /** quando esta instalação foi feita, em ms */
  instalado: number;
  androidAuto: boolean;
}

interface PonteDoCelular {
  situacao(): Promise<Celular>;
  mandar(p: { destino: Destino; partir: boolean }): Promise<void>;
  /** abre o instalador do Android para o app se instalar de novo com a origem certa */
  corrigirOrigem(): Promise<void>;
  liberarGps(): Promise<Celular>;
  abrirAndroidAuto(): Promise<void>;
  telaAcesa(p: { sim: boolean }): Promise<void>;
  addListener(evento: 'mudou', aoMudar: (s: Celular) => void): Promise<unknown>;
}
export const celular = noCelular ? registerPlugin<PonteDoCelular>('Carro') : null;
