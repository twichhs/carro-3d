import { hojeISO, type DataISO } from './datas.ts';

export interface Copia {
  data: DataISO;
  ler(): Promise<string>;
}

/** Onde o app guarda os dados. No navegador é o localStorage; no APK é um arquivo do celular (celular.ts). */
export interface Armazem {
  ler(): Promise<string | null>;
  gravar(texto: string): Promise<void>;
  /** Cópias automáticas, uma por dia, da mais nova para a mais velha */
  copias(): Promise<Copia[]>;
}

export function armazemDoNavegador(chave: string, maximoDeCopias = 7): Armazem {
  const prefixo = `${chave}:copia:`;
  const datas = () =>
    Object.keys(localStorage)
      .filter((k) => k.startsWith(prefixo))
      .map((k) => k.slice(prefixo.length))
      .sort()
      .reverse();

  return {
    async ler() {
      return localStorage.getItem(chave);
    },
    async gravar(texto) {
      const antes = localStorage.getItem(chave);
      const hoje = hojeISO();
      // a primeira mudança do dia guarda como estava antes dela
      if (antes && antes !== texto && !localStorage.getItem(prefixo + hoje)) {
        try {
          localStorage.setItem(prefixo + hoje, antes);
        } catch {
          // sem espaço para a cópia: o dado principal é mais importante
        }
        for (const velha of datas().slice(maximoDeCopias)) localStorage.removeItem(prefixo + velha);
      }
      try {
        localStorage.setItem(chave, texto);
      } catch (erro) {
        const maisVelha = datas().at(-1);
        if (!maisVelha) throw erro;
        localStorage.removeItem(prefixo + maisVelha);
        localStorage.setItem(chave, texto);
      }
    },
    async copias() {
      return datas().map((data) => ({ data, ler: async () => localStorage.getItem(prefixo + data) ?? '' }));
    },
  };
}
