import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { Camera, JEITOS, type NomeJeito } from '../src/mundo/camera.ts';

/** anda reto para o norte e mede, na tela, onde está o carro e até onde se vê a rua */
function vista(nome: NomeJeito, [l, a]: [number, number], v = 15) {
  const c = new Camera();
  c.medir(l, a);
  c.livre = false;
  c.jeito = JEITOS[nome];
  c.zoom = c.jeito.zoom;
  // os painéis da viagem: embaixo e, na tela em pé, também em cima
  c.margens = l > a ? { cima: 0, direita: 0, baixo: 115, esquerda: 145 } : { cima: 104, direita: 0, baixo: 195, esquerda: 0 };
  c.assentar();
  for (let i = 0; i < 400; i++) c.quadro(0.05, { x: 0, h: 0, z: 0, rumo: Math.PI, v });
  const y = (d: number) => ((1 - new Vector3(0, 0, -d).project(c.camera).y) / 2) * a;
  let ate = 0;
  while (ate < 3000 && y(ate + 5) > c.margens.cima) ate += 5;
  return { carro: y(0), livre: a - c.margens.baixo, ate, altura: c.altura };
}

describe.each([
  ['tela do carro', [800, 480]],
  ['celular em pé', [412, 915]],
] as [string, [number, number]][])('câmera: %s', (_, tela) => {
  it('longa distância e panorâmica mostram pelo menos o dobro da estrada', () => {
    const [p, l, n] = (['padrao', 'longa', 'panoramica'] as const).map((j) => vista(j, tela).ate);
    expect(l, `padrão ${p} m, longa ${l} m`).toBeGreaterThan(p * 2);
    expect(n, `padrão ${p} m, panorâmica ${n} m`).toBeGreaterThan(p * 2);
  });
  it.each(['padrao', 'longa', 'panoramica'] as const)('%s: o carro fica à vista, acima dos painéis', (j) => {
    for (const v of [0, 8, 15, 33]) {
      const { carro, livre } = vista(j, tela, v);
      expect(carro).toBeLessThan(livre);
      expect(carro).toBeGreaterThan(tela[1] * 0.4);
    }
  });
  it('mais depressa, mais longe', () => expect(vista('longa', tela, 30).altura).toBeGreaterThan(vista('longa', tela, 8).altura * 1.1));
});
