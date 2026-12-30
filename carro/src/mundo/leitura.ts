/** Ferramentas para ler os arquivos do mapa e montar listas que cabem direto na placa de vídeo. */

/** Lista que cresce sozinha */
class Lista<T extends Int16Array | Int8Array | Uint8Array | Uint32Array | Float32Array> {
  n = 0;
  constructor(
    public a: T,
    private nova: (n: number) => T,
  ) {}
  caber(k: number) {
    if (this.n + k <= this.a.length) return;
    const b = this.nova(Math.max(this.a.length * 2, this.n + k));
    b.set(this.a as never);
    this.a = b;
  }
  fim(): T {
    return this.a.slice(0, this.n) as T;
  }
}
export const i16 = (n: number) => new Lista(new Int16Array(n), (k) => new Int16Array(k));
export const i8 = (n: number) => new Lista(new Int8Array(n), (k) => new Int8Array(k));
export const u8 = (n: number) => new Lista(new Uint8Array(n), (k) => new Uint8Array(k));
export const u32 = (n: number) => new Lista(new Uint32Array(n), (k) => new Uint32Array(k));
export const f32 = (n: number) => new Lista(new Float32Array(n), (k) => new Float32Array(k));

/** Lê os inteiros do arquivo, um atrás do outro */
export class Leitor {
  p = 0;
  constructor(readonly b: Uint8Array) {}
  i(): number {
    let v = 0;
    let k = 1;
    for (;;) {
      const x = this.b[this.p++];
      v += (x & 127) * k;
      if (x < 128) break;
      k *= 128;
    }
    return v % 2 ? -(v + 1) / 2 : v / 2;
  }
}
