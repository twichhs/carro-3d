/** A página na tela do carro: obedece aos botões do Android Auto e conta a ele o que está acontecendo. */
import { PERTO } from './componentes/tipos.ts';
import { acordar, aproximar, avisar, camera, cancelar, comGpsDeNovo, encerrar, escolherRota, escurecer, estacionar, irPara, ler, lugaresPerto, mudarPrefs, ouvir, partir, pausar, procurar, receberPosicao, recentrar, semGps, trocarCamera, trocarGps, trocarVista, usarArea } from './estado.ts';
import { carro, type Mensagem } from './nativo.ts';
import type { Achado, Tipo } from './rota/busca.ts';
import type { Destino } from './rota/planejar.ts';
import { distancia } from './rota/textos.ts';

export function ligarNaTelaDoCarro() {
  document.documentElement.classList.add('no-carro');
  Object.assign(window, { doNativo: receber });
  trocarGps(); // aqui ele liga sozinho
  ouvir(contar);
  contar();
  carro!.pronta();
}

/** Os botões que o Android Auto desenha estão em TelaDoMapa.java */
const BOTOES: Record<string, () => void> = {
  partir: () => partir('gps'),
  simular: () => partir('simulada'),
  outra: () => escolherRota((ler().escolhida + 1) % ler().rotas.length),
  cancelar,
  encerrar,
  estacionar: () => void estacionar(),
  pausar,
  vista: trocarVista,
  camera: trocarCamera,
  centralizar: recentrar,
  som: () => mudarPrefs({ som: !ler().prefs.som }),
  casa: () => void ir(ler().prefs.casa),
  trabalho: () => void ir(ler().prefs.trabalho),
};

let gesto = 0;

function receber(m: Mensagem) {
  switch (m.tipo) {
    case 'posicao':
      return receberPosicao(m);
    case 'semGps':
      return semGps();
    case 'comGps':
      return comGpsDeNovo();
    case 'ir':
      return void ir(m.destino, m.partir);
    case 'fazer':
      return BOTOES[m.oque]?.();
    case 'procurar':
      return void responder(m.numero, m.texto.trim() ? procurar(m.texto).then(linhas) : comeco());
    case 'perto':
      return void responder(m.numero, lugaresPerto(m.de).then(linhas));
    case 'escuro':
      return escurecer(m.sim);
    case 'arrastar': {
      const c = camera();
      if (!c) return;
      // o Android Auto não diz quando o dedo sai da tela
      if (gesto) clearTimeout(gesto);
      else c.pegar();
      c.arrastar(m.dx / devicePixelRatio, m.dy / devicePixelRatio, 0.016);
      gesto = window.setTimeout(() => {
        gesto = 0;
        c.soltar(1);
      }, 250);
      return acordar(5000);
    }
    case 'aproximar':
      return aproximar(-Math.log(m.fator) * (camera()?.subindo ? -0.62 : 0.42));
    case 'area': {
      const [e, c, d, b] = m.estavel ?? m.visivel ?? [0, 0, m.largura, m.altura];
      const k = devicePixelRatio;
      // os botões do Android Auto ficam no alto à direita, longe da manobra; só numa tela estreita os dois se encontram
      const estreita = (d - e) / k < 560;
      document.documentElement.style.setProperty('--botoes', `${c / k}px`);
      return usarArea({ esquerda: e / k, cima: estreita ? c / k : 0, direita: (m.largura - d) / k, baixo: (m.altura - b) / k });
    }
  }
}

async function ir(destino: Destino | null, jaPartir = false) {
  if (!destino) return;
  if (ler().gps === 'procurando') {
    avisar('Procurando o GPS, para sair de onde você está.');
    await comGps(10_000);
  }
  await irPara(destino);
  if (jaPartir && ler().gps === 'ligado' && ler().fase === 'escolhendo' && ler().rotas.length) partir('gps');
}

/** Espera a primeira posição, mas não para sempre */
const comGps = (ate: number) =>
  new Promise<void>((pronto) => {
    const fim = () => {
      clearTimeout(t);
      parar();
      pronto();
    };
    const t = setTimeout(fim, ate);
    const parar = ouvir(() => ler().gps !== 'procurando' && fim());
  });

/* ---------- a busca, na lista do Android Auto ---------- */

interface Linha {
  nome: string;
  detalhe: string;
  /** a mensagem que volta quando a pessoa toca na linha */
  acao: { tipo: 'ir'; destino: Destino; partir: false } | { tipo: 'perto'; de: Tipo };
}
const para = (nome: string, detalhe: string, { nome: n, onde, x, y, rua }: Destino): Linha => ({ nome, detalhe, acao: { tipo: 'ir', destino: { nome: n, onde, x, y, rua }, partir: false } });
const linhas = (l: Achado[]) => l.map((a) => para(a.nome, a.onde ? `${a.parecido ? 'Parecido: ' : ''}${distancia(a.dist)}, ${a.onde}` : distancia(a.dist), a));

/** Antes de digitar: casa, trabalho, os últimos destinos e o que há por perto */
function comeco(): Linha[] {
  const { casa, trabalho, recentes } = ler().prefs;
  return [
    ...(casa ? [para('Casa', casa.nome, casa)] : []),
    ...(trabalho ? [para('Trabalho', trabalho.nome, trabalho)] : []),
    ...recentes.slice(0, 3).map((d) => para(d.nome, d.onde, d)),
    ...PERTO.map((p): Linha => ({ nome: `${p.nome} por perto`, detalhe: '', acao: { tipo: 'perto', de: p.tipo } })),
  ];
}

async function responder(numero: number, lista: Linha[] | Promise<Linha[]>) {
  carro!.resposta(numero, JSON.stringify(await Promise.resolve(lista).catch(() => [])));
}

/* ---------- o que os botões precisam saber ---------- */

let contado = '';
function contar() {
  const { fase, calculando, rotas, doAlto, prefs, longeDoCarro, fonte, pausada, gps, destino, paradas, feitas } = ler();
  const agora = JSON.stringify({
    fase,
    calculando,
    rotas: rotas.length,
    doAlto,
    som: prefs.som,
    longe: longeDoCarro && fase !== 'parado',
    simulando: fonte === 'simulada',
    pausada,
    casa: !!prefs.casa,
    trabalho: !!prefs.trabalho,
    comGps: gps === 'ligado',
    // se a conexão cair, a viagem volta com as paradas que faltam
    destino: destino && { ...destino, paradas, feitas },
  });
  if (agora !== contado) carro!.situacao((contado = agora));
}
