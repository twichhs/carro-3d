/** Conversa com o trabalhador de rotas: pergunta e espera a resposta. */
import type { Assunto, Perguntas } from './perguntas.ts';

export class Guia {
  private w = new Worker(new URL('./trabalhadorRota.ts', import.meta.url), { type: 'module' });
  private espera = new Map<number, { ok: (v: never) => void; nao: (e: Error) => void }>();
  private n = 0;

  constructor() {
    this.w.onmessage = (e: MessageEvent<{ id: number; volta?: never; erro?: string }>) => {
      const p = this.espera.get(e.data.id);
      this.espera.delete(e.data.id);
      if (e.data.erro !== undefined) p?.nao(new Error(e.data.erro));
      else p?.ok(e.data.volta as never);
    };
    this.w.onerror = (e) => {
      for (const p of this.espera.values()) p.nao(new Error(e.message || 'O cálculo de rotas parou.'));
      this.espera.clear();
    };
  }

  perguntar<K extends Assunto>(assunto: K, pede: Perguntas[K]['pede']): Promise<Perguntas[K]['volta']> {
    const id = ++this.n;
    return new Promise((ok, nao) => {
      this.espera.set(id, { ok: ok as (v: never) => void, nao });
      this.w.postMessage({ id, assunto, pede });
    });
  }

  fechar() {
    this.w.terminate();
  }
}
