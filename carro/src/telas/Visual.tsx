/** Os ajustes de como o mapa aparece. O painel é baixo, para ver o mapa mudando atrás dele. */
import type { ReactNode } from 'react';
import { Escolha } from 'comum/ui.tsx';
import { fecharJanela, mudarPrefs, useEstado } from '../estado.ts';
import type { Forca } from '../mundo/cores.ts';

const FORCAS: { id: Forca; nome: string }[] = [
  { id: 'suave', nome: 'Suave' },
  { id: 'normal', nome: 'Normal' },
  { id: 'forte', nome: 'Forte' },
];

export function VisualDoMapa() {
  const p = useEstado((e) => e.prefs);
  return (
    <section role="dialog" aria-label="Visual do mapa" className="barra-cores vidro-fosco fixed z-40 grid gap-2.5 rounded-[24px] p-4">
      <div className="flex items-center justify-between gap-4">
        <h2 className="titulo">Visual do mapa</h2>
        <button type="button" onClick={fecharJanela} className="min-h-11 rounded-full bg-realce px-4 font-semibold active:scale-95">
          Pronto
        </button>
      </div>
      <Linha nome="Fundo">
        <Escolha
          compacta
          rotulo="Fundo"
          valor={p.fundo}
          opcoes={[
            { id: 'auto', nome: 'Pelo horário' },
            { id: 'branco', nome: 'Claro' },
            { id: 'preto', nome: 'Preto' },
          ]}
          aoMudar={(fundo) => mudarPrefs({ fundo })}
        />
      </Linha>
      {p.fundo !== 'preto' && (
        <Linha nome="Brilho do claro">
          <Escolha
            compacta
            rotulo="Brilho do claro"
            valor={p.brilho}
            opcoes={[
              { id: 'baixo', nome: 'Baixo' },
              { id: 'medio', nome: 'Médio' },
              { id: 'total', nome: 'Total' },
            ]}
            aoMudar={(brilho) => mudarPrefs({ brilho })}
          />
        </Linha>
      )}
      <Linha nome="Nitidez dos prédios">
        <Escolha compacta rotulo="Nitidez dos prédios" valor={p.predios} opcoes={FORCAS} aoMudar={(predios) => mudarPrefs({ predios })} />
      </Linha>
      <Linha nome="Nitidez das ruas">
        <Escolha compacta rotulo="Nitidez das ruas" valor={p.ruas} opcoes={FORCAS} aoMudar={(ruas) => mudarPrefs({ ruas })} />
      </Linha>
      <Linha nome="Modo leve">
        <Escolha
          compacta
          rotulo="Modo leve"
          valor={p.leve}
          opcoes={[
            { id: 'auto', nome: 'Auto' },
            { id: 'sempre', nome: 'Sempre' },
            { id: 'nunca', nome: 'Nunca' },
          ]}
          aoMudar={(leve) => mudarPrefs({ leve })}
        />
      </Linha>
      <p className="text-[13px] leading-[18px] text-tinta-3">O modo leve tira os prédios de longe. A rua continua inteira. No Auto, ele entra se o mapa engasgar.</p>
    </section>
  );
}

const Linha = ({ nome, children }: { nome: string; children: ReactNode }) => (
  <div className="flex items-center justify-between gap-3">
    <span className="text-[14px] leading-[18px] font-medium">{nome}</span>
    <span className="w-[218px] shrink-0">{children}</span>
  </div>
);
