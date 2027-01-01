/** O piloto do app: liga o mapa 3D, as rotas, o GPS e o que aparece na tela. */
import { useSyncExternalStore } from 'react';
import type { AvisoNaTela } from 'comum/ui.tsx';
import { ligarCelular, pintarBarras } from 'comum/celular.ts';
import { Gps, type EstadoGps } from './gps.ts';
import { JEITOS, NOME_JEITO, type Caixa, type Margens, type NomeJeito } from './mundo/camera.ts';
import { ajustarTema, BRANCO, PRETO, corDoTrecho } from './mundo/cores.ts';
import { Mundo } from './mundo/mundo.ts';
import { pinturaPorId } from './mundo/pinturas.ts';
import { carro, celular, type Celular, type Posicao } from './nativo.ts';
import { comRecente, gravarPreferencias, lerPreferencias, MAXIMO_DE_PONTOS, type Preferencias } from './preferencias.ts';
import { Direcao, Percurso, type Leitura, type Lugar, type Painel } from './rota/dirigir.ts';
import { Guia } from './rota/guia.ts';
import type { Radar, RadarNaRota, Rota } from './rota/montar.ts';
import type { Destino } from './rota/planejar.ts';
import { acordarSom, tocar } from './som.ts';
import { estaDeNoite } from './sol.ts';

export type Fase = 'parado' | 'escolhendo' | 'guiando' | 'chegou';
export type Janela = 'buscar' | 'cor' | 'sobre' | 'menu' | 'carro' | 'visual' | 'escala' | 'viagem' | 'vaga' | null;

export interface Estado {
  /** a primeira imagem da cidade já apareceu */
  mundoPronto: boolean;
  rotasProntas: boolean;
  falha: string | null;
  fase: Fase;
  janela: Janela;
  painel: Painel;
  destino: Destino | null;
  /** por onde ainda passar antes do destino */
  paradas: Destino[];
  /** por quantas paradas já passou, ou pulou, nesta viagem */
  feitas: number;
  /** a viagem que está sendo montada; o último é o destino */
  plano: Destino[];
  /** a busca escolhe um lugar para o plano, e não um destino */
  planejando: boolean;
  guardandoVaga: boolean;
  /** onde a pessoa está, pelo GPS, sem encostar na rua */
  aqui: { x: number; y: number } | null;
  rotas: Rota[];
  escolhida: number;
  calculando: boolean;
  gps: EstadoGps;
  fonte: 'simulada' | 'gps';
  pausada: boolean;
  rapidez: number;
  /** olhando a rota inteira, de cima */
  doAlto: boolean;
  /** a pessoa arrastou a vista para longe do carro */
  longeDoCarro: boolean;
  noite: boolean;
  dataRadares: string;
  aviso: AvisoNaTela | null;
  prefs: Preferencias;
  /** só no APK, na página do celular */
  celular: Celular | null;
}

/** Enquanto não há GPS, o carro espera na Avenida Paulista, em frente ao MASP */
const PAULISTA: Lugar = { x: -554.3, y: 4180.2, h: 0, rumo: (313 * Math.PI) / 180, v: 0, rampa: 0, volante: 0 };
/** Parado, o carro aparece de frente, meio de lado; em pé, a tela é estreita e a câmera recua */
const vitrine = (): [number, number, number] => (window.innerWidth > window.innerHeight ? [-2.52, 0.14, 0.08] : [-2.5, 0.17, 0.2]);
const PAINEL_VAZIO: Painel = { kmh: 0, limite: 0, rua: '', manobra: null, depois: null, radar: null, falta: null, parada: null, feito: 0, tunel: false, semSinal: false };

/** na tela do carro, quem diz se está escuro é o Android Auto, que sabe do farol e do ajuste da pessoa */
let carroEscuro: boolean | null = null;
const deNoite = (p: Preferencias) => (p.fundo === 'auto' ? (carroEscuro ?? estaDeNoite(new Date())) : p.fundo === 'preto');
const prefs = lerPreferencias();
const temaDe = (p: Preferencias, noite: boolean) => ajustarTema(noite ? PRETO : BRANCO, p);

let estado: Estado = {
  mundoPronto: false,
  rotasProntas: false,
  falha: null,
  fase: 'parado',
  janela: null,
  painel: { ...PAINEL_VAZIO, rua: 'Avenida Paulista' },
  destino: null,
  paradas: [],
  feitas: 0,
  plano: [],
  planejando: false,
  guardandoVaga: false,
  aqui: null,
  rotas: [],
  escolhida: 0,
  calculando: false,
  gps: 'desligado',
  fonte: 'simulada',
  pausada: false,
  rapidez: 1,
  doAlto: false,
  longeDoCarro: false,
  noite: deNoite(prefs),
  dataRadares: '',
  aviso: null,
  prefs,
  celular: null,
};
const ouvintes = new Set<() => void>();
function definir(parte: Partial<Estado>) {
  estado = { ...estado, ...parte };
  for (const o of ouvintes) o();
}
export const ler = () => estado;
/** Chama a cada mudança; devolve como parar */
export const ouvir = (o: () => void) => {
  ouvintes.add(o);
  return () => ouvintes.delete(o);
};
export function useEstado<T>(ler: (e: Estado) => T): T {
  return useSyncExternalStore(ouvir, () => ler(estado));
}

/* ---------- as máquinas ---------- */

let mundo: Mundo | null = null;
const guia = new Guia();
const direcao = new Direcao(PAULISTA);
direcao.transito = prefs.tempo === 'transito';
let radares: Radar[] = [];
const raiz = new URL(import.meta.env.BASE_URL, location.href).href;
export const camera = () => mundo?.camera;

/** a última posição, crua */
let leitura: Leitura | null = null;
const gps = new Gps(
  (l) => {
    leitura = l;
    if (estado.janela === 'vaga' || estado.guardandoVaga) {
      definir({ aqui: { x: l.x, y: l.y } });
      acordar();
    }
    if (!mundo) return void (direcao.lugar = { ...direcao.lugar, x: l.x, y: l.y }); // só para a busca saber o que está perto
    if (!direcao.percurso && !mundo.cidade.temMapa(l.x, -l.y)) {
      gps.desligar();
      if (carro) setTimeout(() => gps.ligar(), 60_000); // andando, pode entrar no mapa
      avisar('Você está fora da Grande São Paulo, onde este mapa termina. O carro continua aqui.');
      return;
    }
    direcao.ler(l);
    if (l.v > 0.4) acordar();
    if (direcao.fonte !== 'gps' && !direcao.percurso) {
      // primeira posição de verdade: o carro sai da Paulista e vai para onde a pessoa está
      direcao.fonte = 'gps';
      direcao.lugar = { ...direcao.lugar, x: l.x, y: l.y, h: 0, rumo: l.rumo ?? 0, v: 0 };
      mundo.camera.assentar();
      definir({ fonte: 'gps' });
    }
    if (!direcao.percurso) void guia.perguntar('rua', { x: l.x, y: l.y, rumo: l.v > 1 ? l.rumo : null }).then((r) => (direcao.rua = r));
  },
  (g) => {
    definir({ gps: g });
    if (g === 'negado') avisar(`${celular ? 'O Android' : 'O navegador'} não deixou usar o GPS. Libere a localização para este app e tente de novo.`);
    if (g === 'indisponivel') avisar(window.isSecureContext ? 'Este aparelho não oferece GPS para o app.' : 'Aberto pelo Wi-Fi, o navegador não libera o GPS. A simulação funciona igual.');
  },
);

direcao.aoEvento = (e) => {
  if (e === 'chegou') {
    if (estado.prefs.som) tocar('chegou');
    definir({ fase: 'chegou', doAlto: false });
    mundo?.camera.verDoAlto(null);
    mundo?.camera.olhar(...vitrine());
    soltarTela();
  } else if (e === 'parada') {
    const [feita, ...faltam] = estado.paradas;
    if (estado.prefs.som) tocar('chegou');
    definir({ paradas: faltam, feitas: estado.feitas + 1 });
    direcao.paradasFeitas = 0;
    if (direcao.percurso) direcao.percurso.rota.paradas = direcao.percurso.rota.paradas?.slice(1);
    mundo?.marcas.mostrarParadas(faltam, estado.feitas);
    if (feita) avisar(`Parada: ${feita.nome}. Depois, ${(faltam[0] ?? estado.destino!).nome}.`);
  } else if (e === 'fora') void recalcular();
  else if (e !== 'manobra' && estado.prefs.som) tocar(e);
};

let rotasLigadas = false;
/** As rotas e a busca: o celular usa mesmo quando o mapa está na tela do carro */
export function iniciarRotas() {
  if (rotasLigadas) return;
  rotasLigadas = true;
  guia
    .perguntar('iniciar', { raiz })
    .then(async (r) => {
      radares = direcao.radares = r.radares;
      definir({ rotasProntas: true, dataRadares: r.data });
      if (mundo) mundo.geral.porRuas(await guia.perguntar('tracado', null));
    })
    .catch((e: Error) => definir({ falha: e.message }));
}

/** Chamado uma vez, com o quadro onde a cidade é desenhada */
export function iniciar(canvas: HTMLCanvasElement) {
  if (mundo) return;
  try {
    mundo = new Mundo(canvas, raiz);
  } catch {
    definir({ falha: 'Este aparelho não conseguiu abrir o mapa em 3D.' });
    return;
  }
  const m = mundo;
  m.camera.calma = matchMedia('(prefers-reduced-motion: reduce)').matches;
  m.camera.olhar(...vitrine(), -2.5);
  m.usarTema(temaDe(estado.prefs, estado.noite));
  m.ritmo.modo = estado.prefs.leve;
  m.usarNomes(estado.prefs.nomes);
  m.marcas.estacionado(estado.prefs.vaga);
  m.camera.jeito = JEITOS[estado.prefs.camera];
  m.camera.escala = estado.prefs.escala;
  m.letreiros.tampado = () => [...document.querySelectorAll('.vidro-fosco')].map((e) => e.getBoundingClientRect()).map((r) => [r.left, r.top, r.right, r.bottom]);
  medir();
  window.addEventListener('resize', medir);
  // tela de toque quase sempre é celular ou carro: monta um pouco menos de cidade
  if (matchMedia('(pointer: coarse)').matches) m.alcance = 680;
  const semDesfoque = (sim: boolean) => document.documentElement.classList.toggle('sem-desfoque', sim);
  if (carro) {
    m.alcance = 680;
    m.ritmo.quadros = 30;
    semDesfoque(true); // o vidro embaçado pesa, e com a música tocando faz falta
  } else m.aoAliviar = semDesfoque;
  m.trazerCarro(`${raiz}city.bin`)
    .then((c) => {
      c.pintar(pinturaPorId(estado.prefs.cor));
      temCarro = true;
    })
    .catch(() => definir({ falha: 'O modelo do carro não abriu. Feche e abra o app de novo.' }));
  m.cidade.aoErro = () => avisar('Um pedaço do mapa não abriu.');
  m.aoVoltar = () => acordar(3000);
  m.caminho = () => {
    const p = direcao.percurso;
    return p ? Array.from({ length: 40 }, (_, i) => Math.min(p.rota.total, direcao.s + 10 + i * (6 + i * 0.4))).map((s) => p.ponto(s)) : [];
  };
  iniciarRotas();
  requestAnimationFrame(quadro);
}

function medir() {
  const pedida = Number(new URLSearchParams(location.search).get('nitidez'));
  mundo?.medir(window.innerWidth, window.innerHeight, pedida || window.devicePixelRatio);
  barras();
  acordar();
}

/* ---------- a cada quadro ---------- */

let temCarro = false;
let antes = 0;
let ultimoPainel = 0;
let ultimosRadares = 0;
let vAntes = 0;
let freando = 0;
/** até quando continuar desenhando: parado e sem ninguém mexendo, o app descansa e poupa bateria */
let acordadoAte = 0;
let cochilo = 0;
/** sem rota: a última vez em que o carro andou. Parar no semáforo não muda a vista */
let andou = -Infinity;
/** a escolha da escala está aberta, com o carro parado */
let provava = false;
/** o painel do carro estacionado está aberto, e quando a vista dele foi acertada */
let achava = false;
let ultimaVista = 0;
export function acordar(ms = 1500) {
  acordadoAte = Math.max(acordadoAte, performance.now() + ms);
  if (cochilo) proximoQuadro(0);
}
/** Só de pedir um quadro o celular já redesenha a tela: por isso, sem precisar, o pedido espera */
function proximoQuadro(espera: number) {
  clearTimeout(cochilo);
  cochilo = espera ? window.setTimeout(proximoQuadro, espera, 0) : 0;
  if (!espera) requestAnimationFrame(quadro);
}

function quadro(agora: number) {
  const inicio = performance.now();
  try {
    desenhar(agora);
  } finally {
    // o Android Auto mostra 30 quadros por segundo; mais que isso só esquentaria o celular
    // o tempo gasto desenhando sai da espera, senão um quadro mais pesado atrasaria o seguinte
    proximoQuadro(agora > acordadoAte ? 200 : carro ? Math.max(1, 25 - (performance.now() - inicio)) : 0);
  }
}

function desenhar(agora: number) {
  const m = mundo!;
  const passou = (agora - antes) / 1000;
  const dt = Math.min(0.1, passou);
  antes = agora;
  const { fase } = estado;
  direcao.andar(Math.min(1.5, passou), agora);
  const { v } = direcao;
  const provando = estado.janela === 'escala' && fase === 'parado';
  if (provando !== provava) {
    // escolhendo a escala, o mapa aparece como na viagem; depois o carro volta para a vitrine
    provava = provando;
    if (provando) {
      m.camera.zoom = m.camera.jeito.zoom;
      m.camera.centrar();
    } else if (fase === 'parado' && v <= 1.5) m.camera.olhar(...vitrine());
    acordar(4000);
  }
  const achando = estado.janela === 'vaga' && fase === 'parado' ? estado.prefs.vaga : null;
  if (!!achando !== achava) {
    achava = !!achando;
    if (!achando && fase === 'parado') m.camera.verDoAlto(null);
    if (!achando) m.marcas.pessoa(null);
    ultimaVista = 0;
    acordar(4000);
  }
  if (v > 0.05 || m.cidade.carregando || m.camera.voando || m.letreiros.mexendo || !estado.mundoPronto) acordar();
  if (agora > acordadoAte) return;

  // procurando o carro, ele fica desenhado na vaga, e quem anda no mapa é a pessoa
  m.lugar = achando ? { ...direcao.lugar, x: achando.x, y: achando.y, h: 0, rampa: 0, v: 0 } : direcao.lugar;
  if (achando) {
    const eu = estado.aqui;
    m.marcas.pessoa(eu && { ...eu, rumo: leitura?.rumo ?? null });
    // enquanto a pessoa não mexe no mapa, a vista acompanha os dois
    if (agora - ultimaVista > 2500 && !(ultimaVista && m.camera.olhandoEmVolta)) {
      ultimaVista = agora;
      const c = caixaEntre(achando, eu ?? achando);
      const folga = 20 + Math.max(c.x2 - c.x1, c.z2 - c.z1) * 0.15; // o P e a seta não encostam na beirada
      m.camera.verDoAlto({ x1: c.x1 - folga, x2: c.x2 + folga, z1: c.z1 - folga, z2: c.z2 + folga }, 130);
    }
  }
  if (fase === 'parado' && v > 1.5) {
    // começou a andar sem rota: a câmera vai para trás do carro e se afasta, para mostrar a rua
    if (agora - andou > 90_000) {
      m.camera.zoom = m.camera.jeito.zoom;
      m.camera.centrar();
    }
    andou = agora;
  }
  const andando = provando || fase === 'guiando' || v > 1.5 || (fase === 'parado' && agora - andou < 90_000);
  m.camera.livre = !andando;

  // ---------- luzes do carro ----------
  const a = dt ? (v - vAntes) / dt : 0;
  vAntes = v;
  freando = a < -0.7 || (v < 0.2 && fase === 'guiando') ? 0.25 : freando - dt;
  const p = direcao.percurso;
  const manobra = p?.manobras(direcao.s)[0];
  const perto = manobra && manobra.tipo !== 'chegada' && manobra.tipo !== 'parada' && manobra.tipo !== 'rotatoria' && manobra.s - direcao.s < Math.max(45, v * 4.5);
  const pisca = (agora % 700) < 370;
  const tunel = !!p?.rua(direcao.s).tunel;
  m.luzes({ farol: estado.noite || tunel, freio: freando > 0, seta: perto && pisca ? manobra.lado : 0 });
  m.s = p ? direcao.s : -1;

  // ---------- radares ----------
  if (agora - ultimosRadares > 700) {
    ultimosRadares = agora;
    const { x, y } = direcao.lugar;
    m.marcas.mostrarRadares(
      radares.filter((r) => Math.abs(r.x - x) < 320 && Math.abs(r.y - y) < 320),
      p?.rota.radares ?? estado.rotas[estado.escolhida]?.radares ?? [],
      (r) => (p && 's' in r ? p.ponto((r as RadarNaRota).s)[2] : 0),
    );
  }
  const r = p?.radar(direcao.s);
  m.fitas.atualizar(dt, p ? direcao.s : -9, r ? { de: r.s - 110, ate: r.s + 6, acima: r.limite > 0 && v * 3.6 > r.limite + 0.5 } : null);
  m.quadro(dt);

  if (!estado.mundoPronto && temCarro && (m.cidade.montados >= 4 || !m.cidade.carregando)) {
    m.camera.olhar(...vitrine(), -3.2);
    m.camera.assentar();
    definir({ mundoPronto: true, ...(!carro && !estado.prefs.viuEscala && !estado.janela && fase === 'parado' && v < 1.5 && { janela: 'escala' as const }) });
    barras();
  }
  if (agora - ultimoPainel > 140) {
    ultimoPainel = agora;
    const longe = m.camera.olhandoEmVolta;
    const painel = fase === 'guiando' || fase === 'chegou' || direcao.fonte === 'gps' ? direcao.painel(agora) : estado.painel;
    definir({ painel, longeDoCarro: longe });
  }
}

/** Com outro app na tela do carro não há quadro para desenhar: a viagem e os avisos andam a cada posição do GPS */
let semTela = 0;
function andarSemTela() {
  const agora = performance.now();
  if (agora - antes < 600) return;
  direcao.andar(Math.min(2, (agora - Math.max(antes, semTela)) / 1000), agora);
  semTela = agora;
}

/* ---------- o que a pessoa faz ---------- */

let nAviso = 0;
export const avisar = (texto: string, desfazer?: () => void) => definir({ aviso: { id: ++nAviso, texto, desfazer } });
export const tirarAviso = () => definir({ aviso: null });

export const abrirJanela = (janela: Janela) => definir({ planejando: janela === 'buscar' && estado.janela === 'viagem', janela });
export function fecharJanela() {
  if (estado.janela === 'escala' && !estado.prefs.viuEscala) mudarPrefs({ viuEscala: true });
  definir({ janela: estado.janela === 'buscar' && estado.planejando ? 'viagem' : null, planejando: false });
}

export function mudarPrefs(p: Partial<Preferencias>) {
  const prefs = { ...estado.prefs, ...p };
  gravarPreferencias(prefs);
  usarPrefs(prefs);
}
function usarPrefs(prefs: Preferencias) {
  const antes = estado.prefs;
  const noite = deNoite(prefs);
  if (noite !== estado.noite || prefs.brilho !== antes.brilho || prefs.predios !== antes.predios || prefs.ruas !== antes.ruas) mundo?.usarTema(temaDe(prefs, noite));
  if (mundo) mundo.ritmo.modo = prefs.leve;
  if (prefs.camera !== antes.camera && mundo) {
    mundo.camera.jeito = JEITOS[prefs.camera];
    if (!mundo.camera.livre) mundo.camera.zoom = mundo.camera.jeito.zoom;
  }
  if (mundo) mundo.camera.escala = prefs.escala;
  direcao.transito = prefs.tempo === 'transito';
  if (prefs.nomes !== antes.nomes) mundo?.usarNomes(prefs.nomes);
  if (prefs.vaga !== antes.vaga) mundo?.marcas.estacionado(prefs.vaga);
  if (prefs.cor !== antes.cor) mundo?.pintar(pinturaPorId(prefs.cor));
  definir({ prefs, noite });
  barras();
  acordar();
}
/** Passa para a próxima câmera e diz o nome dela */
export function trocarCamera() {
  const nomes = Object.keys(JEITOS) as NomeJeito[];
  const camera = nomes[(nomes.indexOf(estado.prefs.camera) + 1) % nomes.length];
  mudarPrefs({ camera });
  if (estado.doAlto) trocarVista();
  avisar(`Câmera: ${NOME_JEITO[camera]}`);
}
// o dia vira noite com o app aberto
setInterval(() => estado.prefs.fundo === 'auto' && usarPrefs(estado.prefs), 60_000);
// o celular e a tela do carro guardam no mesmo lugar: o que muda num aparece no outro
window.addEventListener('storage', () => usarPrefs(lerPreferencias()));

export const procurar = (texto: string) => guia.perguntar('procurar', { texto, aqui: direcao.lugar });
export const lugaresPerto = (tipo: Parameters<typeof guia.perguntar<'perto'>>[1]['tipo']) => guia.perguntar('perto', { tipo, aqui: direcao.lugar });

/** A parte da cidade que contém todas estas rotas, a partir de um ponto do caminho */
function caixaDe(rotas: Rota[], desde = 0): Caixa {
  const c: Caixa = { x1: Infinity, z1: Infinity, x2: -Infinity, z2: -Infinity };
  const por = (x: number, z: number) => {
    c.x1 = Math.min(c.x1, x);
    c.x2 = Math.max(c.x2, x);
    c.z1 = Math.min(c.z1, z);
    c.z2 = Math.max(c.z2, z);
  };
  for (const r of rotas) for (let i = 0; i < r.s.length; i += 4) if (r.s[i] >= desde) por(r.linha[i * 3], -r.linha[i * 3 + 1]);
  for (const r of rotas) por(r.linha[r.linha.length - 3], -r.linha[r.linha.length - 2]);
  return c;
}

/** Vai direto para o lugar mais conhecido com este nome */
export async function irParaNome(nome: string) {
  const [a] = await procurar(nome);
  if (a) await irPara(a);
}

let pedido = 0;
const limpo = ({ nome, onde, x, y, rua }: Destino): Destino => ({ nome, onde, x, y, rua });
export async function irPara(para: Destino) {
  const d = limpo(para);
  if (estado.planejando) {
    // da tela da rota, a parada nova entra antes do destino; montando do zero, vai para o fim da fila
    const { plano, destino, fase } = estado;
    const temFim = fase === 'escolhendo' && destino && plano.at(-1)?.x === destino.x && plano.at(-1)?.y === destino.y;
    return definir({ plano: temFim ? [...plano.slice(0, -1), d, plano.at(-1)!] : [...plano, d], janela: 'viagem', planejando: false });
  }
  const paradas = (para.paradas ?? []).map(limpo);
  const feitas = para.feitas ?? 0;
  if (estado.celular?.conectado) return mandarAoCarro({ ...d, paradas });
  const este = ++pedido;
  definir({ fase: 'escolhendo', janela: null, destino: d, paradas, feitas, rotas: [], escolhida: 0, calculando: true, doAlto: true });
  mudarPrefs({ recentes: comRecente(estado.prefs.recentes, d) });
  mundo?.camera.verDoAlto(caixaEntre(direcao.lugar, d));
  mundo?.marcas.destino({ ...d, h: 0 }, corDoFim());
  mundo?.marcas.mostrarParadas(paradas, feitas);
  acordar(4000);
  try {
    const rotas = await guia.perguntar('rota', { de: direcao.lugar, rumo: direcao.v > 1.5 || direcao.fonte === 'simulada' ? direcao.lugar.rumo : null, para: d, paradas, alternativa: !paradas.length });
    if (este !== pedido) return;
    if (!rotas.length) {
      cancelar();
      avisar('Não achei um caminho de carro até lá.');
      return;
    }
    // com trânsito, a mais rápida pode ser a outra
    if (estado.prefs.tempo === 'transito') {
      const t = new Map(rotas.map((r) => [r, duracoes(r).transito]));
      rotas.sort((a, b) => t.get(a)! - t.get(b)!);
    }
    definir({ rotas, calculando: false });
    mostrarRotas();
    mundo?.camera.verDoAlto(caixaDe(rotas));
  } catch {
    if (este !== pedido) return;
    cancelar();
    avisar('A conta da rota falhou. Tente de novo.');
  }
}
/** Os dois tempos de um caminho, saindo agora, em segundos */
export const duracoes = (r: Rota) => ({ livre: r.tempo, transito: new Percurso(r).falta(0, new Date()).segundos });
const caixaEntre = (a: { x: number; y: number }, b: { x: number; y: number }): Caixa => ({ x1: Math.min(a.x, b.x), x2: Math.max(a.x, b.x), z1: Math.min(-a.y, -b.y), z2: Math.max(-a.y, -b.y) });

/** o destino leva a cor do último trecho; sem paradas, é o alfinete vermelho de sempre */
const corDoFim = () => (estado.paradas.length + estado.feitas ? corDoTrecho(estado.feitas + estado.paradas.length) : undefined);

function mostrarRotas() {
  const { rotas, escolhida } = estado;
  mundo?.fitas.mostrar(rotas, escolhida, estado.feitas);
  const l = rotas[escolhida].linha;
  mundo?.marcas.destino({ x: l[l.length - 3], y: l[l.length - 2], h: l[l.length - 1] }, corDoFim());
  ultimosRadares = 0;
  acordar(4000);
}

export function escolherRota(i: number) {
  if (i === estado.escolhida) return;
  definir({ escolhida: i });
  mostrarRotas();
}

export function cancelar() {
  pedido++;
  mundo?.fitas.limpar();
  mundo?.tuneis.mostrar(null);
  mundo?.marcas.destino(null);
  mundo?.marcas.mostrarParadas([]);
  mundo?.camera.verDoAlto(null);
  ultimosRadares = 0;
  definir({ fase: 'parado', rotas: [], destino: null, paradas: [], feitas: 0, calculando: false, doAlto: false });
  acordar(4000);
}

export function partir(fonte: 'simulada' | 'gps') {
  const rota = estado.rotas[estado.escolhida];
  if (!rota || !mundo) return;
  acordarSom();
  segurarTela();
  if (fonte === 'gps') {
    gps.ligar();
    if (estado.prefs.vaga) mudarPrefs({ vaga: null }); // saiu com o carro: a vaga já era
  }
  direcao.rapidez = 1;
  direcao.comecar(rota, fonte);
  mundo.fitas.mostrar([rota], 0, estado.feitas);
  mundo.tuneis.mostrar(rota);
  mundo.camera.verDoAlto(null);
  mundo.camera.centrar();
  mundo.camera.zoom = mundo.camera.jeito.zoom;
  definir({ fase: 'guiando', aviso: null, fonte, pausada: false, rapidez: 1, doAlto: false, rotas: [rota], escolhida: 0, painel: direcao.painel(performance.now()) });
  acordar(4000);
}

export function encerrar() {
  direcao.encerrar();
  direcao.fonte = estado.gps === 'ligado' ? 'gps' : 'simulada';
  soltarTela();
  definir({ fonte: direcao.fonte, painel: { ...PAINEL_VAZIO, rua: estado.painel.rua } });
  cancelar();
  andou = -Infinity;
  mundo?.camera.olhar(...vitrine());
}

let refazendo = false;
/** A pessoa saiu do caminho: acha outro a partir de onde ela está */
async function recalcular() {
  const { destino, paradas } = estado;
  if (refazendo || !destino || !mundo) return;
  refazendo = true;
  definir({ calculando: true });
  try {
    const l = (estado.fonte === 'gps' && direcao.ultimaLeitura) || direcao.lugar;
    const [rota] = await guia.perguntar('rota', { de: l, rumo: l.rumo, para: destino, paradas, alternativa: false });
    if (rota && estado.fase === 'guiando') {
      // uma parada pode ter sido feita enquanto a conta corria
      rota.paradas = rota.paradas?.slice(paradas.length - estado.paradas.length);
      direcao.comecar(rota, estado.fonte);
      mundo.fitas.mostrar([rota], 0, estado.feitas);
      mundo.tuneis.mostrar(rota);
      definir({ rotas: [rota], escolhida: 0 });
    }
  } catch {
    avisar('Não consegui refazer a rota.');
  }
  refazendo = false;
  definir({ calculando: false });
}

/** Desiste da próxima parada e segue para a seguinte */
export function pularParada() {
  const [, ...paradas] = estado.paradas;
  definir({ paradas, feitas: estado.feitas + 1 });
  if (direcao.percurso) direcao.percurso.rota.paradas = direcao.percurso.rota.paradas?.slice(1);
  mundo?.marcas.mostrarParadas(paradas, estado.feitas);
  void recalcular();
}

/* ---------- viagem com paradas ---------- */

/** Abre o plano: vazio, ou com a viagem que está na tela */
export function planejarParadas() {
  const { destino, paradas, fase, plano } = estado;
  definir({ plano: fase === 'escolhendo' && destino ? [...paradas, destino] : plano, janela: 'viagem', planejando: false });
}
export const mudarPlano = (plano: Destino[]) => definir({ plano: plano.slice(0, MAXIMO_DE_PONTOS) });
export async function tracarPlano() {
  const { plano } = estado;
  const fim = plano.at(-1);
  if (!fim) return;
  definir({ plano: [], planejando: false });
  await irPara({ ...fim, paradas: plano.slice(0, -1) });
}

/* ---------- o carro estacionado ---------- */

/** Guarda onde o carro ficou, com a melhor posição que o GPS der em alguns segundos */
export async function estacionar() {
  if (estado.guardandoVaga) return;
  const antes = estado.prefs.vaga;
  definir({ guardandoVaga: true });
  if (estado.gps !== 'ligado') gps.ligar();
  const inicio = performance.now();
  let boa: Leitura | null = null;
  // com sinal bom sai na hora; sem ele, espera melhorar um pouco
  for (;;) {
    const agora = performance.now();
    if (leitura && agora - leitura.quando < 8000 && (!boa || leitura.precisao <= boa.precisao)) boa = leitura;
    if ((boa && (boa.precisao <= 12 || agora - inicio > 6000)) || agora - inicio > 20_000 || estado.gps === 'negado' || estado.gps === 'indisponivel') break;
    await new Promise((r) => setTimeout(r, 300));
  }
  if (!boa) {
    definir({ guardandoVaga: false });
    if (estado.gps !== 'negado' && estado.gps !== 'indisponivel') avisar('O GPS não achou onde você está. Perto da saída da garagem costuma funcionar.');
    return;
  }
  const { x, y, precisao } = boa;
  const rua = await guia.perguntar('rua', { x, y, rumo: null }).then(
    (r) => r?.nome ?? '',
    () => '',
  );
  definir({ guardandoVaga: false, aqui: { x, y } });
  mudarPrefs({ vaga: { x, y, precisao, rua, quando: Date.now() } });
  avisar(`Vaga guardada${rua ? `: ${rua}` : ''}.${precisao > 25 ? ` O GPS está fraco, com erro de uns ${Math.round(precisao)} m.` : ''}`, () => mudarPrefs({ vaga: antes }));
}
export function acharCarro() {
  if (estado.gps !== 'ligado') gps.ligar();
  definir({ janela: 'vaga', aqui: leitura && { x: leitura.x, y: leitura.y } });
  acordar(4000);
}
export function esquecerVaga() {
  const { vaga } = estado.prefs;
  fecharJanela();
  mudarPrefs({ vaga: null });
  avisar('Vaga apagada.', () => mudarPrefs({ vaga }));
}

export function pausar() {
  direcao.pausada = !direcao.pausada;
  definir({ pausada: direcao.pausada });
}
export function mudarRapidez() {
  direcao.rapidez = direcao.rapidez === 1 ? 3 : 1;
  definir({ rapidez: direcao.rapidez });
}

/** Troca entre ver a rota de cima e a vista de trás do carro */
export function trocarVista() {
  const doAlto = !estado.doAlto;
  mundo?.camera.verDoAlto(doAlto && direcao.percurso ? caixaDe([direcao.percurso.rota], direcao.s) : null);
  definir({ doAlto });
  acordar(3000);
}
export function recentrar() {
  mundo?.camera.centrar();
  if (estado.doAlto && estado.fase === 'guiando') trocarVista();
  acordar(3000);
}
export function aproximar(d: number) {
  mundo?.camera.aproximar(d);
  acordar();
}

export function trocarGps() {
  if (estado.gps === 'ligado' || estado.gps === 'procurando') {
    gps.desligar();
    direcao.fonte = 'simulada';
    direcao.v = 0;
    definir({ fonte: 'simulada' });
  } else {
    acordarSom(); // o radar avisa mesmo sem rota
    gps.ligar();
  }
}

/** Quanto da tela os painéis cobrem, para o carro ficar no meio do que sobra */
export function usarMargens(m: Margens, doAlto: Margens) {
  if (mundo) [mundo.camera.margens, mundo.camera.margensDoAlto] = [m, doAlto];
  acordar();
}

/* ---------- a tela não apaga durante a viagem ---------- */

let trava: WakeLockSentinel | null = null;
function segurarTela() {
  if (carro) return; // quem cuida da tela do carro é o Android Auto
  if (celular) return void celular.telaAcesa({ sim: true });
  navigator.wakeLock?.request('screen').then(
    (t) => (trava = t),
    () => {}, // o sistema pode negar com a bateria baixa
  );
}
function soltarTela() {
  if (celular) return void celular.telaAcesa({ sim: false });
  void trava?.release();
  trava = null;
}
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && estado.fase === 'guiando') segurarTela();
  acordar();
});

/* ---------- só na tela do carro (telaDoCarro.ts) ---------- */

export function receberPosicao(p: Posicao) {
  gps.receber(p);
  andarSemTela();
}
export const semGps = () => {
  gps.desligar();
  definir({ gps: 'negado' });
};
export const comGpsDeNovo = () => gps.ligar();
export function escurecer(sim: boolean) {
  carroEscuro = sim;
  usarPrefs(estado.prefs);
}
/** O quanto o Android Auto cobre de cada lado */
export function usarArea(a: Margens) {
  for (const [lado, quanto] of Object.entries(a)) document.documentElement.style.setProperty(`--${lado}`, `${quanto}px`);
  Object.assign(area, a);
  window.dispatchEvent(new Event('resize'));
}
export const area: Margens = { cima: 0, direita: 0, baixo: 0, esquerda: 0 };

/* ---------- só no APK, na página do celular ---------- */

/** Chamado antes de a tela aparecer: com o app aberto no carro, o celular nem monta a cidade */
export async function ligarNoCelular() {
  const c = await celular!.situacao();
  definir({ celular: c });
  void celular!.addListener('mudou', usarCelular);
  barras();
  ligarCelular({ voltar, aoVoltarParaOApp: () => acordar(3000) });
  if (c.gps !== 'nao') gps.ligar(); // já liberado: abre onde a pessoa está
  // guardado no bolso e sem viagem, o GPS não gasta bateria
  let volta = false;
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      if (volta) gps.ligar();
      volta = false;
    } else if (estado.fase !== 'guiando' && (estado.gps === 'ligado' || estado.gps === 'procurando')) {
      gps.desligar();
      volta = true;
    }
  });
}

/** A altura do relógio e da bateria, quando a página passa por baixo deles */
export const faixaDoRelogio = () => parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--cima')) || 0;

/** Relógio e bateria: escuros só quando o mapa branco passa por baixo deles */
let barraClara: boolean | null = null;
function barras() {
  if (!celular) return;
  const clara = faixaDoRelogio() > 0 && !estado.noite && !estado.celular?.conectado;
  if (clara !== barraClara) pintarBarras((barraClara = clara) ? 'claro' : 'escuro');
}

/** O botão voltar do Android */
function voltar(): boolean {
  if (estado.janela) fecharJanela();
  else if (estado.fase === 'escolhendo') cancelar();
  else if (estado.fase === 'chegou') encerrar();
  else return false;
  return true;
}

async function usarCelular(c: Celular) {
  const mudou = c.conectado !== estado.celular?.conectado;
  const { fase, fonte, paradas } = estado;
  const destino = estado.destino && { ...estado.destino, paradas };
  definir({ celular: c });
  if (!mudou) return;
  if (c.conectado) {
    // a viagem que estava no celular continua na tela do carro
    if (destino && (fase === 'guiando' || fase === 'escolhendo')) await mandarAoCarro(destino, fase === 'guiando' && fonte === 'gps');
    location.reload(); // sem a cidade, sobra memória para a do carro
  } else if (document.visibilityState === 'visible') location.reload();
  else document.addEventListener('visibilitychange', () => location.reload(), { once: true });
}

async function mandarAoCarro(destino: Destino, partir = false) {
  mudarPrefs({ recentes: comRecente(estado.prefs.recentes, limpo(destino)) });
  definir({ janela: null });
  try {
    await celular!.mandar({ destino, partir });
    avisar(`${destino.nome}: enviado para a tela do carro.`);
  } catch {
    avisar('O carro desconectou. Tente de novo.');
  }
}

// no desenvolvimento, os testes conferem por aqui o que a tela não mostra
if (import.meta.env.DEV) Object.assign(window, { carro: { direcao, ler: () => estado, mundo: () => mundo, procurar, irPara, partir, pausar, encerrar, acordar, mudarPrefs } });
