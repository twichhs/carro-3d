/**
 * O molde das letras: cada uma é desenhada uma vez, e o que se guarda é a distância até a beirada dela.
 * Assim a mesma letra serve em qualquer tamanho, com a borda lisa e com contorno.
 */
import { DataTexture, LinearFilter, RedFormat } from 'three';

const FOLHA = 1024;
/** tamanho da letra no molde, folga em volta dela e lado de cada quadradinho */
export const CORPO = 32;
const FOLGA = 10;
const CELA = 56;
const PE = FOLGA + 34; // onde a letra se apoia, contando de cima
/** a distância guardada vai de -ALCANCE a +ALCANCE */
export const ALCANCE = 8;
const FONTE = `600 ${CORPO}px "Inter Variable", sans-serif`;

export interface Letra {
  /** canto de cima, à esquerda, e lado do quadradinho na folha (de 0 a 1) */
  u: number;
  v: number;
  /** quanto a escrita anda depois dela, em alturas de letra */
  avanco: number;
}
export const LADO_UV = CELA / FOLHA;
/** do canto do quadradinho até o pé da letra, em alturas de letra */
export const CANTO = { x: FOLGA / CORPO, y: PE / CORPO, lado: CELA / CORPO };

/** a distância ao quadrado até o ponto mais perto, numa linha (Felzenszwalb e Huttenlocher) */
function linha(g: Float64Array, ini: number, passo: number, n: number, f: Float64Array, v: Uint16Array, z: Float64Array) {
  v[0] = 0;
  z[0] = -1e20;
  z[1] = 1e20;
  for (let q = 0; q < n; q++) f[q] = g[ini + q * passo];
  for (let q = 1, k = 0; q < n; q++) {
    let s: number;
    do {
      const r = v[k];
      s = (f[q] - f[r] + q * q - r * r) / (q - r) / 2;
    } while (s <= z[k] && --k > -1);
    k++;
    v[k] = q;
    z[k] = s;
    z[k + 1] = 1e20;
  }
  for (let q = 0, k = 0; q < n; q++) {
    while (z[k + 1] < q) k++;
    const r = v[k];
    g[ini + q * passo] = f[r] + (q - r) * (q - r);
  }
}

export class Molde {
  private folha = new Uint8Array(FOLHA * FOLHA);
  readonly textura = new DataTexture(this.folha, FOLHA, FOLHA, RedFormat);
  private g: CanvasRenderingContext2D;
  private letras = new Map<string, Letra>();
  private larguras = new Map<string, number>();

  constructor() {
    const c = document.createElement('canvas');
    c.width = c.height = CELA;
    this.g = c.getContext('2d', { willReadFrequently: true })!;
    this.textura.minFilter = this.textura.magFilter = LinearFilter;
    this.textura.unpackAlignment = 1;
  }

  /** a fonte do app já chegou? Até lá não se desenha nada, para o molde não sair com outra letra */
  static pronta() {
    return document.fonts.load(FONTE, 'Aã0');
  }

  letra(ch: string): Letra {
    return this.letras.get(ch) ?? this.nova(ch);
  }
  /** largura de uma palavra, em alturas de letra */
  medir(texto: string) {
    let l = this.larguras.get(texto);
    if (l === undefined) {
      l = 0;
      for (const ch of texto) l += this.letra(ch).avanco;
      if (this.larguras.size > 4000) this.larguras.clear();
      this.larguras.set(texto, l);
    }
    return l;
  }

  private nova(ch: string): Letra {
    const porLinha = Math.floor(FOLHA / CELA);
    const n = this.letras.size;
    if (n >= porLinha * porLinha) return this.letras.get('?') ?? { u: 0, v: 0, avanco: 0.6 };
    const [x0, y0] = [(n % porLinha) * CELA, Math.floor(n / porLinha) * CELA];
    const { g } = this;
    g.clearRect(0, 0, CELA, CELA);
    g.font = FONTE;
    g.fillStyle = '#fff';
    g.fillText(ch, FOLGA, PE);
    const px = g.getImageData(0, 0, CELA, CELA).data;
    const N = CELA * CELA;
    const [fora, dentro] = [new Float64Array(N), new Float64Array(N)];
    for (let i = 0; i < N; i++) {
      const a = px[i * 4 + 3] / 255;
      // o ponto meio pintado diz por onde a beirada passa
      fora[i] = a === 1 ? 0 : a === 0 ? 1e20 : Math.max(0, 0.5 - a) ** 2;
      dentro[i] = a === 1 ? 1e20 : a === 0 ? 0 : Math.max(0, a - 0.5) ** 2;
    }
    const [f, v, z] = [new Float64Array(CELA), new Uint16Array(CELA), new Float64Array(CELA + 1)];
    for (const m of [fora, dentro]) {
      for (let x = 0; x < CELA; x++) linha(m, x, CELA, CELA, f, v, z);
      for (let y = 0; y < CELA; y++) linha(m, y * CELA, 1, CELA, f, v, z);
    }
    for (let i = 0; i < N; i++) {
      const d = Math.sqrt(fora[i]) - Math.sqrt(dentro[i]);
      this.folha[(y0 + Math.floor(i / CELA)) * FOLHA + x0 + (i % CELA)] = Math.max(0, Math.min(255, 127.5 - (d / ALCANCE) * 127.5));
    }
    this.textura.needsUpdate = true;
    const l = { u: x0 / FOLHA, v: y0 / FOLHA, avanco: g.measureText(ch).width / CORPO };
    this.letras.set(ch, l);
    return l;
  }
}
