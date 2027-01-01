/** O que o app lembra, só neste aparelho: cor do carro, jeito do mapa, som e os lugares da pessoa. */
import { ESCALA_MAX, ESCALA_MIN, type NomeJeito } from './mundo/camera.ts';
import type { Brilho, Forca } from './mundo/cores.ts';
import type { Nomes } from './mundo/letreiros.ts';
import type { ModoLeve } from './mundo/ritmo.ts';
import type { Destino } from './rota/planejar.ts';

/** Destino incluído: com mais que isto, ninguém confere a ordem numa olhada */
export const MAXIMO_DE_PONTOS = 6;

/** Onde o carro ficou estacionado */
export interface Vaga {
  x: number;
  y: number;
  /** raio de erro do GPS na hora, em metros */
  precisao: number;
  rua: string;
  /** Date.now() */
  quando: number;
}

export interface Preferencias {
  cor: string;
  /** a cor do fundo do mapa; no automático ele escurece à noite */
  fundo: 'auto' | 'branco' | 'preto';
  /** a luz do mapa claro */
  brilho: Brilho;
  /** o quanto cada um se destaca do fundo */
  predios: Forca;
  ruas: Forca;
  /** só os prédios de perto, para o movimento não engasgar */
  leve: ModoLeve;
  /** que lugares têm o nome escrito no mapa */
  nomes: Nomes;
  /** como a câmera acompanha a viagem */
  camera: NomeJeito;
  /** o tamanho do mapa em volta do carro, durante a viagem; 1 é o natural */
  escala: number;
  /** a pessoa já viu a escolha da escala, que abre sozinha na primeira vez */
  viuEscala: boolean;
  /** a duração conta o trânsito de costume no horário, ou é com a rua livre */
  tempo: 'transito' | 'livre';
  som: boolean;
  casa: Destino | null;
  trabalho: Destino | null;
  recentes: Destino[];
  vaga: Vaga | null;
}

const CHAVE = 'carro';
const PADRAO: Preferencias = { cor: 'platinum', fundo: 'auto', brilho: 'medio', predios: 'normal', ruas: 'normal', leve: 'auto', nomes: 'principais', camera: 'longa', escala: 1, viuEscala: false, tempo: 'transito', som: true, casa: null, trabalho: null, recentes: [], vaga: null };

/** Até dezembro de 2026 eram três tamanhos com nome */
export function lerEscala(v: unknown): number {
  const n = typeof v === 'string' ? { reduzida: 0.75, ampliada: 1.5 }[v] : v;
  return typeof n === 'number' && n > 0 ? Math.min(ESCALA_MAX, Math.max(ESCALA_MIN, n)) : 1;
}

export function lerPreferencias(): Preferencias {
  try {
    const { ceu, ...p } = JSON.parse(localStorage.getItem(CHAVE) ?? '{}') as Partial<Preferencias> & { ceu?: string };
    // até dezembro de 2026 o fundo se chamava céu
    const antigo = ceu === 'dia' ? 'branco' : ceu === 'noite' ? 'preto' : undefined;
    return { ...PADRAO, ...(antigo && { fundo: antigo }), ...p, escala: lerEscala(p.escala) };
  } catch {
    return PADRAO; // guardado pela metade: começa do zero, não há dado insubstituível aqui
  }
}

export function gravarPreferencias(p: Preferencias) {
  try {
    localStorage.setItem(CHAVE, JSON.stringify(p));
  } catch {
    // sem espaço ou navegação anônima: segue sem lembrar
  }
}

export const mesmoLugar = (a: Destino, b: Destino) => a.nome === b.nome && Math.hypot(a.x - b.x, a.y - b.y) < 60;

/** O destino novo vai para o topo, sem repetir */
export const comRecente = (lista: Destino[], d: Destino): Destino[] => [d, ...lista.filter((r) => !mesmoLugar(r, d))].slice(0, 6);
