/** Abre os pacotes do mapa e monta os blocos fora da tela. */
import { montarBloco } from './bloco.ts';

interface Indice {
  lado: number;
  x0: number;
  y0: number;
  tem: string[];
}
let raiz = '';
let indice: Promise<Indice>;
const pacotes = new Map<string, Promise<ArrayBuffer | null>>();

function pacote(I: number, J: number, ix: Indice) {
  const nome = `${I}_${J}`;
  let p = pacotes.get(nome);
  if (p) {
    pacotes.delete(nome); // volta para o fim da fila dos que podem sair
    pacotes.set(nome, p);
    return p;
  }
  const existe = ix.tem[J - ix.y0]?.[I - ix.x0] === '1';
  p = existe ? fetch(`${raiz}mapa/${nome}.bin`).then((r) => (r.ok ? r.arrayBuffer() : null)) : Promise.resolve(null);
  p.catch(() => pacotes.delete(nome));
  pacotes.set(nome, p);
  if (pacotes.size > 12) pacotes.delete(pacotes.keys().next().value!);
  return p;
}

self.onmessage = async (e: MessageEvent<{ raiz: string } | { i: number; j: number }>) => {
  if ('raiz' in e.data) {
    raiz = e.data.raiz;
    indice = fetch(`${raiz}mapa/indice.json`).then((r) => r.json());
    return;
  }
  const { i, j } = e.data;
  try {
    const ix = await indice;
    const [I, J] = [Math.floor(i / ix.lado), Math.floor(j / ix.lado)];
    const b = await pacote(I, J, ix);
    const k = (j - J * ix.lado) * ix.lado + (i - I * ix.lado);
    const tab = b && new DataView(b);
    const [de, ate] = tab ? [tab.getUint32(k * 4, true), tab.getUint32(k * 4 + 4, true)] : [0, 0];
    if (!b || ate === de) {
      self.postMessage({ i, j, dados: null });
      return;
    }
    const cab = (ix.lado * ix.lado + 1) * 4;
    const dados = montarBloco(new Uint8Array(b, cab + de, ate - de));
    const levar: ArrayBuffer[] = [];
    for (const v of Object.values(dados)) for (const w of Object.values(v)) if (ArrayBuffer.isView(w)) levar.push(w.buffer as ArrayBuffer);
    self.postMessage({ i, j, dados }, { transfer: levar });
  } catch (erro) {
    self.postMessage({ i, j, erro: String(erro) });
  }
};
