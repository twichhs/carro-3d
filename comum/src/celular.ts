/** O que só existe quando o app roda como APK: guardar em arquivo, compartilhar, o botão voltar e as barras do Android. */
import { App } from '@capacitor/app';
import { Capacitor, SystemBars, SystemBarsStyle } from '@capacitor/core';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import type { Armazem } from './armazem.ts';
import { hojeISO } from './datas.ts';

export const noCelular = Capacitor.isNativePlatform();

/* ---------- dados num arquivo do aparelho ---------- */

const directory = Directory.Data;
const encoding = Encoding.UTF8;

/** Só "o arquivo não existe" vira null. Qualquer outro erro sobe: confundir os dois faria o app parecer vazio e gravar por cima. */
async function lerOuNada(path: string): Promise<string | null> {
  try {
    return String((await Filesystem.readFile({ path, directory, encoding })).data);
  } catch (erro) {
    if ((erro as { code?: string }).code === 'OS-PLUG-FILE-0008') return null;
    throw erro;
  }
}

const inteiro = (texto: string | null): texto is string => {
  try {
    return !!texto && !!JSON.parse(texto);
  } catch {
    return false;
  }
};

export function armazemDoCelular(chave: string, maximoDeCopias = 7): Armazem {
  const arquivo = `${chave}.json`;
  const novo = `${chave}.novo.json`;
  const pasta = `${chave}-copias`;
  /** O que está gravado agora */
  let atual: string | null = null;
  let datas: string[] | null = null;
  let fila: Promise<unknown> = Promise.resolve();

  /** Uma operação de cada vez, na ordem em que foram pedidas */
  function naFila<T>(fazer: () => Promise<T>): Promise<T> {
    const tarefa = fila.then(fazer);
    fila = tarefa.catch(() => {});
    return tarefa;
  }

  const lerDatas = async () => {
    if (datas) return datas;
    const lista = await Filesystem.readdir({ path: pasta, directory }).catch(() => ({ files: [] }));
    return (datas = lista.files.map((f) => f.name.replace('.json', '')).sort().reverse());
  };

  async function copiar(antes: string) {
    const hoje = hojeISO();
    const lista = await lerDatas();
    if (lista.includes(hoje) || !inteiro(antes)) return;
    await Filesystem.writeFile({ path: `${pasta}/${hoje}.json`, directory, encoding, data: antes, recursive: true });
    datas = [hoje, ...lista];
    for (const velha of datas.splice(maximoDeCopias)) await Filesystem.deleteFile({ path: `${pasta}/${velha}.json`, directory }).catch(() => {});
  }

  return {
    ler: () =>
      naFila(async () => {
        const guardado = await lerOuNada(arquivo);
        // se o celular desligou bem na hora da troca de arquivos, o novo está inteiro
        atual = inteiro(guardado) ? guardado : ((await lerOuNada(novo)) ?? guardado);
        return atual;
      }),
    gravar: (texto) =>
      naFila(async () => {
        // a primeira mudança do dia guarda como estava antes dela; sem espaço para a cópia, o dado principal vem primeiro
        if (atual && atual !== texto) await copiar(atual).catch(() => {});
        // escreve ao lado e troca no fim: o arquivo principal nunca fica pela metade
        await Filesystem.writeFile({ path: novo, directory, encoding, data: texto });
        await Filesystem.rename({ from: novo, to: arquivo, directory, toDirectory: directory });
        atual = texto;
      }),
    async copias() {
      return (await lerDatas()).map((data) => ({ data, ler: async () => (await lerOuNada(`${pasta}/${data}.json`)) ?? '' }));
    },
  };
}

/* ---------- compartilhar ---------- */

/** Abre o "compartilhar" do Android com o arquivo. Devolve false se a pessoa desistiu. */
export async function compartilharArquivo(nome: string, texto: string): Promise<boolean> {
  const { uri } = await Filesystem.writeFile({ path: nome, directory: Directory.Cache, encoding, data: texto });
  try {
    await Share.share({ title: nome, files: [uri], dialogTitle: 'Guardar o backup' });
    return true;
  } catch (erro) {
    if (/cancel/i.test((erro as Error).message)) return false;
    throw erro;
  }
}

/* ---------- botão voltar, volta do segundo plano e barras ---------- */

/** `voltar` devolve false quando não há mais para onde voltar: aí o app vai para trás, como os outros do Android */
export function ligarCelular({ voltar, aoVoltarParaOApp }: { voltar: () => boolean; aoVoltarParaOApp: () => void }) {
  if (!noCelular) return;
  void App.addListener('backButton', () => {
    if (!voltar()) void App.minimizeApp();
  });
  void App.addListener('resume', aoVoltarParaOApp);
}

/** Relógio, bateria e os botões do Android: claros no tema escuro, escuros no claro */
export function pintarBarras(tema: 'claro' | 'escuro') {
  if (noCelular) void SystemBars.setStyle({ style: tema === 'claro' ? SystemBarsStyle.Light : SystemBarsStyle.Dark });
}
