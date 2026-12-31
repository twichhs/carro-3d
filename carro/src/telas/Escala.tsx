/** O tamanho das coisas na tela durante a viagem. O painel é baixo, para ver o mapa mudando atrás dele. */
import { Escolha } from 'comum/ui.tsx';
import { fecharJanela, mudarPrefs, useEstado } from '../estado.ts';
import type { NomeEscala } from '../mundo/camera.ts';

export const ESCALAS_NA_TELA: { id: NomeEscala; nome: string; efeito: string }[] = [
  { id: 'reduzida', nome: 'Reduzida', efeito: 'Cabe mais cidade na tela e a rua passa mais devagar.' },
  { id: 'padrao', nome: 'Padrão', efeito: 'O meio-termo: distâncias equilibradas e faixas fáceis de ver.' },
  { id: 'ampliada', nome: 'Ampliada', efeito: 'Tudo maior e mais perto, com mais detalhe. A rua passa mais depressa.' },
];

export function EscalaDoMapa() {
  const { escala } = useEstado((e) => e.prefs);
  return (
    <section role="dialog" aria-label="Escala do mapa" className="barra-cores vidro-fosco fixed z-40 grid gap-3 rounded-[24px] p-4">
      <div className="flex items-center justify-between gap-4">
        <h2 className="titulo">Escala do mapa</h2>
        <button type="button" onClick={fecharJanela} className="min-h-11 rounded-full bg-realce px-4 font-semibold active:scale-95">
          Pronto
        </button>
      </div>
      <Escolha compacta rotulo="Escala do mapa" valor={escala} opcoes={ESCALAS_NA_TELA.map(({ id, nome }) => ({ id, nome }))} aoMudar={(escala) => mudarPrefs({ escala })} />
      <p className="text-[14px] leading-5 text-tinta-2">{ESCALAS_NA_TELA.find((e) => e.id === escala)!.efeito}</p>
      <p className="text-[13px] leading-[18px] text-tinta-3">Vale para as três câmeras. Dá para trocar quando quiser.</p>
    </section>
  );
}
