/** Procura ruas, números e lugares pelo nome, sem internet. O índice vem de busca.bin (mapa/f_busca.py). */
import { Leitor } from '../mundo/leitura.ts';
import type { Malha } from './malha.ts';

export const TIPOS = ['shopping', 'hospital', 'estacao', 'aeroporto', 'parque', 'estadio', 'museu', 'ensino', 'posto', 'mercado', 'hotel', 'igreja', 'comida', 'saude', 'servico', 'loja', 'lugar', 'predio', 'bairro'] as const;
export type Tipo = (typeof TIPOS)[number] | 'rua' | 'ponto';

export interface Achado {
  tipo: Tipo;
  nome: string;
  /** bairro e cidade */
  onde: string;
  x: number;
  y: number;
  /** metros em linha reta até quem procura */
  dist: number;
  /** a rua da entrada, quando o mapa sabe */
  rua?: string;
  /** não é bem o que se escreveu: só o mais próximo disso */
  parecido?: boolean;
}

/** Um lugar que falta no mapa aberto e veio de outra lista (public/complemento.json) */
export interface Complemento {
  tipo: Tipo;
  nome: string;
  endereco: string;
  rua: string;
  x: number;
  y: number;
}

/** Sem acento, sem pontuação e sem letra dobrada: "Bauducco" e "bauduco" são a mesma procura. Pio XII continua diferente de Pio XI. */
export const simples = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/(?<=[a-z])([a-hj-wyz])\1+/g, '$1')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

const ABREVIA: Record<string, string> = {
  av: 'avenida', ave: 'avenida', r: 'rua', al: 'alameda', pca: 'praca', pc: 'praca', rod: 'rodovia', est: 'estrada', estr: 'estrada', tv: 'travessa', vd: 'viaduto', lgo: 'largo', dr: 'doutor', dra: 'doutora', prof: 'professor', profa: 'professora', eng: 'engenheiro',
  brig: 'brigadeiro', gal: 'general', gen: 'general', cel: 'coronel', cap: 'capitao', ten: 'tenente', mal: 'marechal', pres: 'presidente', gov: 'governador', sen: 'senador', dep: 'deputado', min: 'ministro', pe: 'padre', sta: 'santa', sto: 'santo', s: 'sao', cons: 'conselheiro', com: 'comendador', des: 'desembargador', jd: 'jardim', vl: 'vila', pq: 'parque', hosp: 'hospital', shop: 'shopping',
};

/** Palavras que dizem o que o lugar é: a "estação Brigadeiro" no mapa se chama só "Brigadeiro" */
const O_QUE_E = new Map(
  Object.entries<Tipo[]>({
    estacao: ['estacao'], metro: ['estacao'], trem: ['estacao'], shopping: ['shopping'], hospital: ['hospital'], posto: ['posto'], mercado: ['mercado'], supermercado: ['mercado'],
    loja: ['loja', 'comida', 'mercado', 'saude', 'servico'], restaurante: ['comida'], lanchonete: ['comida'], padaria: ['comida'], farmacia: ['saude'], banco: ['servico'],
    hotel: ['hotel'], igreja: ['igreja'], escola: ['ensino'], colegio: ['ensino'], faculdade: ['ensino'], parque: ['parque'], predio: ['predio'], edificio: ['predio'],
  }).map(([palavra, tipos]) => [simples(palavra), tipos]),
);

/** Nomes diferentes para a mesma compra: quem procura um aceita o outro */
const SINONIMOS = new Map(
  [
    ['sacolao', 'hortifruti', 'horti fruti', 'quitanda', 'varejao'],
    ['farmacia', 'drogaria'],
    ['padaria', 'panificadora'],
    ['academia', 'fitness'],
  ].flatMap((g) => g.map((p) => [simples(p), g.map(simples).filter((q) => q !== simples(p))] as const)),
);
/** Há muitos com o mesmo nome, ou quase: o que decide é estar perto */
const COMERCIO = new Set<Tipo>(['posto', 'mercado', 'comida', 'saude', 'servico', 'loja']);
/** até onde vai "na Lapa", em metros a partir do meio do bairro */
const BAIRRO_ATE = 3200;

/** Uma letra a mais, a menos ou trocada (ou duas vizinhas invertidas) */
function quaseIgual(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  const [ra, rb] = [a.slice(i), b.slice(i)];
  return ra.slice(1) === rb.slice(1) || ra.slice(1) === rb || ra === rb.slice(1) || (ra.length > 1 && ra[0] === rb[1] && ra[1] === rb[0] && ra.slice(2) === rb.slice(2));
}

/** quanto cada tipo de lugar costuma ser o que a pessoa quer */
const PESO: Record<string, number> = { aeroporto: 30, shopping: 26, hospital: 22, estacao: 22, parque: 14, estadio: 16, museu: 16, ensino: 6, mercado: 8, posto: 4, hotel: 6, igreja: 2, comida: 2, saude: 2, servico: 4, loja: 0, lugar: 5, predio: 1, bairro: 16 };

interface Item {
  tipo: Tipo;
  nome: string;
  /** o nome e os apelidos (MASP, USP), sem acento e com um espaço na frente */
  chaves: string[];
  onde: string;
  x: number;
  y: number;
  peso: number;
  rua: number;
  num: number;
  endereco: string;
  entrada: string;
}

const LIGA = new Set(['de', 'da', 'do', 'das', 'dos', 'e']);
const LIGACOES = / (de|da|do|das|dos|e)(?= )/g;

export class Busca {
  private itens: Item[] = [];
  private numeros = new Map<number, Int32Array>();
  /** nomes já simplificados, para não repetir a conta */
  private feitos = new Map<string, string>();

  constructor(arquivo: ArrayBuffer, malha: Malha, complemento: Complemento[] = []) {
    const [nb, nt, nl] = new Uint32Array(arquivo, 0, 3);
    const L = new Leitor(new Uint8Array(arquivo, 12, nb));
    const linhas = new TextDecoder().decode(new Uint8Array(arquivo, 12 + nb, nt)).split('\n');
    const lugar = (i: number) => linhas[i];
    L.i();
    const [nr, np] = [L.i(), L.i()];
    L.i();
    const junto = (b: number, c: number) => [lugar(b), lugar(c)].filter((v, i, a) => v && a.indexOf(v) === i).join(', ');
    let nome = 0;
    for (let i = 0; i < nr; i++) {
      nome += L.i();
      const [x, y] = [L.i() * 4, L.i() * 4];
      L.i();
      const [b, c, classe, comp] = [L.i(), L.i(), L.i(), L.i()];
      const n = malha.nomes[nome];
      this.itens.push({ tipo: 'rua', nome: n, chaves: [this.simplificar(n)], onde: junto(b, c), x, y, peso: Math.max(0, 14 - classe * 2) + Math.min(10, Math.log2(1 + comp) * 1.4), rua: i, num: 0, endereco: '', entrada: n });
    }
    const textos = nl + 1;
    for (let i = 0; i < np; i++) {
      const [cat, x, y, b, c, tam, rua, num] = [L.i(), L.i() * 4, L.i() * 4, L.i(), L.i(), L.i(), L.i(), L.i()];
      const [n, ...apelidos] = linhas[textos + i].split('\t');
      const tipo = TIPOS[cat];
      const famoso = tam >= 400;
      this.itens.push({ tipo, nome: n, chaves: [n, ...apelidos].map((v) => this.simplificar(v)), onde: tipo === 'bairro' && c && lugar(c) !== n ? lugar(c) : junto(b, c), x, y, peso: PESO[tipo] + Math.sqrt(tam % 400) * 0.6 + (famoso ? 9 : 0), rua: -1, num, endereco: rua ? lugar(rua) + (num ? `, ${num}` : '') : '', entrada: rua ? lugar(rua) : '' });
    }
    for (const { tipo, nome: n, endereco, rua, x, y } of complemento) this.itens.push({ tipo, nome: n, chaves: [this.simplificar(n)], onde: '', x, y, peso: PESO[tipo] + 4, rua: -1, num: 0, endereco, entrada: rua });
    const k = L.i();
    let r = 0;
    for (let i = 0; i < k; i++) {
      r += L.i();
      const n = L.i();
      const v = new Int32Array(n * 3);
      let [a, x, y] = [0, 0, 0];
      for (let j = 0; j < n; j++) {
        a += L.i();
        x += L.i();
        y += L.i();
        v.set([a, x * 4, y * 4], j * 3);
      }
      this.numeros.set(r, v);
    }
  }

  private simplificar(s: string) {
    let v = this.feitos.get(s);
    if (v === undefined) this.feitos.set(s, (v = ' ' + simples(s)));
    return v;
  }

  get tamanho() {
    return this.itens.length;
  }

  /** Se nada combina, corrige letra trocada; se ainda assim nada, larga uma palavra e avisa que é só parecido */
  procurar(texto: string, aqui: { x: number; y: number }, quantos = 12): Achado[] {
    const certo = this.achar(texto, aqui, quantos);
    if (certo.length) return certo;
    const palavras = simples(texto).split(' ').filter(Boolean);
    const parecidos = (t: string[]) => this.achar(t.join(' '), aqui, quantos).map((a) => ({ ...a, parecido: true }));
    for (const [i, p] of palavras.entries()) {
      if (p.length < 5 || /\d/.test(p) || this.vocabulario.has(p)) continue;
      const trocas = [...this.vocabulario].filter(([v]) => quaseIgual(v, p)).sort((a, b) => b[1] - a[1]);
      for (const [v] of trocas.slice(0, 4)) {
        const r = parecidos(palavras.with(i, v));
        if (r.length) return r;
      }
    }
    // a palavra mais comum é a que menos ajuda a achar: sai primeiro
    const uteis = palavras.filter((p) => !LIGA.has(p));
    if (uteis.length < 2) return [];
    const ordem = uteis.map((_, i) => i).sort((a, b) => (this.vocabulario.get(uteis[b]) ?? 1e9) - (this.vocabulario.get(uteis[a]) ?? 1e9));
    for (const i of ordem) {
      const r = parecidos(uteis.filter((_, j) => j !== i));
      if (r.length) return r;
    }
    return [];
  }

  /** cada palavra dos nomes e quantas vezes aparece; só se monta quando a procura não acha nada */
  private palavrasDosNomes: Map<string, number> | null = null;
  private get vocabulario() {
    if (!this.palavrasDosNomes) {
      this.palavrasDosNomes = new Map();
      for (const it of this.itens) for (const c of it.chaves) for (const p of c.split(' ')) if (p.length > 1) this.palavrasDosNomes.set(p, (this.palavrasDosNomes.get(p) ?? 0) + 1);
    }
    return this.palavrasDosNomes;
  }

  /** "sacolão da Lapa": a parte do fim que é nome de bairro, e quantas palavras sobram antes dela */
  private bairroNoFim(palavras: string[], aqui: { x: number; y: number }): { antes: number; x: number; y: number }[] {
    for (let antes = 1; antes < palavras.length; antes++) {
      const nome = ' ' + palavras.slice(antes).join(' ');
      const l = this.itens.filter((it) => it.tipo === 'bairro' && it.chaves.some((c) => c.replace(LIGACOES, '') === nome));
      const nota = (b: Item) => b.peso - Math.log2(1 + Math.hypot(b.x - aqui.x, b.y - aqui.y) / 900) * 3.6;
      if (l.length) return l.sort((a, b) => nota(b) - nota(a)).slice(0, 1).map(({ x, y }) => ({ antes, x, y }));
    }
    return [];
  }

  private achar(texto: string, aqui: { x: number; y: number }, quantos: number): Achado[] {
    // "aeroporto guarulhos" e "aeroporto de guarulhos" são a mesma procura
    const palavras = simples(texto)
      .split(' ')
      .filter((p, i, a) => p && (i === a.length - 1 || !LIGA.has(p)));
    if (!palavras.length) return [];
    const formas = palavras.map((p, i) => {
      const f = ABREVIA[p] && simples(ABREVIA[p]);
      // a última palavra ainda pode estar pela metade
      return f && (i < palavras.length - 1 || palavras.length === 1) ? [' ' + f, ' ' + p] : [' ' + p];
    });
    // "paulista 1578": o último número é o da casa, a não ser que faça parte do nome
    const numero = palavras.length > 1 && /^\d{1,5}$/.test(palavras.at(-1)!) ? Number(palavras.at(-1)) : 0;
    const [bairro] = this.bairroNoFim(palavras, aqui);
    const achados: { it: Item; nota: number; comNumero: boolean }[] = [];
    let corte = -Infinity;
    for (const it of this.itens) {
      let nota = this.comparar(it, formas, formas.length);
      let de: { x: number; y: number } = it;
      if (nota === null && bairro && it.tipo !== 'rua') {
        const d = Math.hypot(it.x - bairro.x, it.y - bairro.y);
        if (d < BAIRRO_ATE && (nota = this.comparar(it, formas, bairro.antes)) !== null) {
          nota += 5 - (d / BAIRRO_ATE) * 10;
          de = bairro; // quem disse o bairro quer perto dele, e não perto daqui
        }
      }
      let comNumero = false;
      if (nota === null && numero && it.tipo === 'rua') {
        nota = this.comparar(it, formas, formas.length - 1);
        comNumero = true;
      }
      if (nota === null) continue;
      nota += it.peso - Math.log2(1 + Math.hypot(de.x - aqui.x, de.y - aqui.y) / 900) * (COMERCIO.has(it.tipo) ? 5 : 3.6);
      if (nota < corte) continue;
      achados.push({ it, nota, comNumero });
      if (achados.length > 400) {
        achados.sort((a, b) => b.nota - a.nota);
        achados.length = 120;
        corte = achados[119].nota;
      }
    }
    achados.sort((a, b) => b.nota - a.nota);
    const saida: Achado[] = [];
    const vistos = new Set<string>();
    for (const { it, comNumero } of achados) {
      const k = it.nome + '|' + it.onde;
      if (vistos.has(k)) continue;
      vistos.add(k);
      let { x, y, nome } = it;
      let onde = it.endereco || it.onde;
      if (comNumero) {
        const p = this.numeroPerto(it.rua, numero);
        if (p) [x, y] = p;
        nome = `${it.nome}, ${numero}`;
        // melhor dizer do que levar a pessoa ao quarteirão errado com ar de certeza
        if (!p || p[2] > 150) onde = `Número aproximado, ${onde}`;
      }
      saida.push({ tipo: it.tipo, nome, onde, x, y, dist: Math.hypot(x - aqui.x, y - aqui.y), rua: it.entrada });
      if (saida.length >= quantos) break;
    }
    return saida;
  }

  /** O quanto o nome combina com as primeiras `n` palavras procuradas; null se faltar alguma */
  private comparar(it: Item, formas: string[][], n: number): number | null {
    let melhor: number | null = null;
    for (const chave of it.chaves) {
      let nota = 0;
      let usado = 0;
      let i = 0;
      for (; i < n; i++) {
        let pos = -1;
        let f = '';
        for (f of formas[i]) if ((pos = chave.indexOf(f)) >= 0) break;
        if (pos < 0) {
          const outro = SINONIMOS.get(formas[i][0].slice(1))?.find((s) => chave.includes(' ' + s));
          if (outro) {
            nota += 5;
            usado += outro.length + 1;
          } else if (O_QUE_E.get(formas[i][0].slice(1))?.includes(it.tipo)) nota += 5;
          // pode ser o bairro: "augusta consolação"
          else if (i > 0 && this.simplificar(it.onde).includes(formas[i][0])) nota += 6;
          else break;
          continue;
        }
        usado += f.length;
        const depois = chave[pos + f.length];
        nota += depois === undefined || depois === ' ' ? 9 : 3;
        if (pos === 0) nota += 5;
      }
      if (i < n) continue;
      // o que sobra do nome é o que a pessoa não disse; sem sobra, é ele mesmo
      const resto = chave.length - usado - (chave.match(LIGACOES) ?? []).join('').length;
      // uma loja que se chama só "Sacolão" não é mais certa que as outras: ninguém deu o nome dela
      nota += resto <= 0 ? (COMERCIO.has(it.tipo) && n === 1 ? 4 : 20) : -Math.min(9, resto * 0.22);
      if (melhor === null || nota > melhor) melhor = nota;
    }
    return melhor;
  }

  /** Onde fica o número na rua, entre os dois conhecidos mais próximos, e a quantos números está do mais perto deles */
  private numeroPerto(rua: number, n: number): [x: number, y: number, longe: number] | null {
    const v = this.numeros.get(rua);
    if (!v) return null;
    let [a, b] = [-1, -1];
    for (let i = 0; i < v.length; i += 3) {
      if (v[i] <= n) a = i;
      else {
        b = i;
        break;
      }
    }
    if (a < 0) a = b;
    if (b < 0) b = a;
    const vao = v[b] - v[a];
    const longe = Math.min(Math.abs(n - v[a]), Math.abs(v[b] - n));
    // números muito longe um do outro não dizem onde está o do meio
    if (vao > 600) return n - v[a] < v[b] - n ? [v[a + 1], v[a + 2], longe] : [v[b + 1], v[b + 2], longe];
    const t = vao ? (n - v[a]) / vao : 0;
    return [v[a + 1] + (v[b + 1] - v[a + 1]) * t, v[a + 2] + (v[b + 2] - v[a + 2]) * t, longe];
  }

  /** Lugares de um tipo perto daqui: posto, mercado, hospital */
  perto(tipo: Tipo, aqui: { x: number; y: number }, quantos = 10): Achado[] {
    return this.itens
      .filter((i) => i.tipo === tipo)
      .map((i) => ({ tipo: i.tipo, nome: i.nome, onde: i.endereco || i.onde, x: i.x, y: i.y, dist: Math.hypot(i.x - aqui.x, i.y - aqui.y), rua: i.entrada }))
      .sort((a, b) => a.dist - b.dist)
      .slice(0, quantos);
  }
}
