/** Avisos sonoros curtos, feitos na hora: não há arquivo de áudio. */
import { carro } from './nativo.ts';

let ctx: AudioContext | null = null;

/** O navegador só libera som depois de um toque; quem começa a viagem chama isto */
export function acordarSom() {
  if (carro) return;
  ctx ??= new AudioContext();
  if (ctx.state === 'suspended') void ctx.resume();
}

function nota(quando: number, tom: number, dura: number, forca: number) {
  const c = ctx!;
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = 'sine';
  o.frequency.value = tom;
  const t = c.currentTime + quando;
  // entra e sai macio, para não estalar
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(forca, t + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dura);
  o.connect(g).connect(c.destination);
  o.start(t);
  o.stop(t + dura + 0.02);
}

const TOQUES = {
  /** radar adiante, dentro do limite: duas notas calmas */
  radar: [
    [0, 880, 0.28, 0.22],
    [0.16, 1174.7, 0.42, 0.22],
  ],
  /** acima do limite: três batidas rápidas */
  acima: [
    [0, 1318.5, 0.13, 0.34],
    [0.15, 1318.5, 0.13, 0.34],
    [0.3, 1318.5, 0.2, 0.34],
  ],
  chegou: [
    [0, 783.99, 0.3, 0.18],
    [0.14, 987.77, 0.3, 0.18],
    [0.28, 1174.7, 0.6, 0.2],
  ],
} as const;

export function tocar(qual: keyof typeof TOQUES) {
  // no carro quem toca é o Android, para a música abaixar durante o aviso
  if (carro) return carro.tocar(JSON.stringify(TOQUES[qual]));
  if (!ctx || ctx.state !== 'running') return;
  for (const [quando, tom, dura, forca] of TOQUES[qual]) nota(quando, tom, dura, forca);
}
