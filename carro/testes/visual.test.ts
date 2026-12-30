import { describe, expect, it } from 'vitest';
import { ajustarTema, BRANCO, PRETO, type Forca } from '../src/mundo/cores.ts';
import { Ritmo } from '../src/mundo/ritmo.ts';

/** luz de verdade que a cor manda, de 0 a 1 */
const luz = (cor: string) => [1, 3, 5].map((i) => (parseInt(cor.slice(i, i + 2), 16) / 255) ** 2.2).reduce((t, v, i) => t + v * [0.2126, 0.7152, 0.0722][i], 0);
const contraste = (a: string, b: string) => (Math.max(luz(a), luz(b)) + 0.05) / (Math.min(luz(a), luz(b)) + 0.05);
const normal = { brilho: 'total', predios: 'normal', ruas: 'normal' } as const;

describe('cores do mapa', () => {
  it('no normal e com brilho total, nada muda', () => {
    expect(ajustarTema(BRANCO, normal)).toEqual(BRANCO);
    expect(ajustarTema(PRETO, normal)).toEqual(PRETO);
  });
  it('o brilho baixo manda menos da metade da luz, e o texto continua legível', () => {
    const [m, b] = (['medio', 'baixo'] as const).map((brilho) => ajustarTema(BRANCO, { ...normal, brilho }));
    expect(luz(m.fundo)).toBeLessThan(0.75);
    expect(luz(b.fundo)).toBeLessThan(0.5);
    for (const t of [m, b]) for (const c of [t.texto, t.textoFraco]) expect(contraste(c, t.fundo)).toBeGreaterThan(4.5);
  });
  it('o brilho não mexe no fundo preto', () => expect(ajustarTema(PRETO, { ...normal, brilho: 'baixo' })).toEqual(PRETO));
  it.each([['claro', BRANCO], ['preto', PRETO]] as const)('%s: quanto mais forte, mais prédios e ruas se destacam', (_, t) => {
    const de = (f: Forca) => ajustarTema(t, { brilho: 'medio', predios: f, ruas: f });
    for (const parte of ['quina', 'contorno', 'avenida'] as const) {
      const [s, n, f] = (['suave', 'normal', 'forte'] as const).map((x) => contraste(de(x)[parte], de(x).fundo));
      expect(n).toBeGreaterThan(s);
      expect(f).toBeGreaterThan(n);
    }
  });
});

describe('ritmo', () => {
  const rodar = (r: Ritmo, quadros: number, segundos: number) => {
    for (let t = 0; t < segundos; t += 1 / quadros) r.medir(1 / quadros);
  };
  it('na tela do carro, 30 quadros por segundo não é lentidão', () => {
    const r = new Ritmo();
    r.quadros = 30;
    rodar(r, 30, 120);
    expect([r.leve, r.nitidez, r.curto]).toEqual([false, 1, false]);
  });
  it('engasgando, tira primeiro os prédios de longe e só depois a nitidez', () => {
    const r = new Ritmo();
    r.quadros = 30;
    rodar(r, 18, 8 + 5);
    expect([r.leve, r.nitidez]).toEqual([true, 1]);
    rodar(r, 18, 6);
    expect(r.nitidez).toBeLessThan(1);
    rodar(r, 18, 30);
    expect(r.nitidez).toBe(0.7);
    expect(r.curto).toBe(true);
  });
  it('a cidade abrindo e um engasgo sozinho não contam', () => {
    const r = new Ritmo();
    rodar(r, 15, 7.5);
    rodar(r, 60, 5);
    rodar(r, 20, 2.1);
    rodar(r, 60, 5);
    expect([r.leve, r.nitidez]).toEqual([false, 1]);
  });
  it('fluido de novo, os prédios voltam, mas uma vez só', () => {
    const r = new Ritmo();
    rodar(r, 20, 8 + 5);
    expect(r.leve).toBe(true);
    rodar(r, 60, 100);
    expect(r.leve).toBe(false);
    rodar(r, 20, 6);
    rodar(r, 60, 300);
    expect(r.leve).toBe(true);
  });
  it('a escolha da pessoa vale mais', () => {
    const r = new Ritmo();
    r.modo = 'sempre';
    expect(r.leve).toBe(true);
    r.modo = 'nunca';
    rodar(r, 15, 60);
    expect(r.leve).toBe(false);
  });
  it('girar a tela não desfaz a nitidez já ajustada', () => {
    const r = new Ritmo();
    r.usarTeto(2);
    r.modo = 'sempre';
    rodar(r, 20, 8 + 5);
    const n = r.nitidez;
    expect(n).toBeLessThan(2);
    r.usarTeto(2);
    expect(r.nitidez).toBe(n);
  });
});
