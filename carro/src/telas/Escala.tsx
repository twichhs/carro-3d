/** O tamanho do mapa em volta do carro. O painel é baixo, para ver o mapa mudando atrás dele enquanto a barra anda. */
import { Minus, Plus } from 'lucide-react';
import { fecharJanela, mudarPrefs, useEstado } from '../estado.ts';
import { ESCALA_MAX, ESCALA_MIN } from '../mundo/camera.ts';

export const porCento = (escala: number) => `${Math.round(escala * 100)}%`;
/** Na barra, dobrar e cortar pela metade ficam à mesma distância do meio, que é o tamanho natural */
const [DE, ATE] = [Math.log2(ESCALA_MIN), Math.log2(ESCALA_MAX)];
/** de 5 em 5%, para o número ser redondo */
const redonda = (n: number) => Math.min(ESCALA_MAX, Math.max(ESCALA_MIN, Math.round(n * 20) / 20));

export function EscalaDoMapa() {
  const escala = useEstado((e) => e.prefs.escala);
  const mudar = (n: number) => mudarPrefs({ escala: redonda(n) });
  const onde = Math.log2(escala);
  return (
    <section role="dialog" aria-label="Escala do mapa" className="barra-cores vidro-fosco fixed z-40 grid gap-1.5 rounded-[24px] p-4">
      <div className="flex items-center justify-between gap-3">
        <h2 className="titulo flex-1">
          Escala do mapa <span className="ml-1 font-medium tabular-nums text-tinta-2">{porCento(escala)}</span>
        </h2>
        {escala !== 1 && (
          <button type="button" onClick={() => mudar(1)} aria-label="Voltar a 100%" className="min-h-11 rounded-full px-3 font-medium text-azul active:bg-realce">
            100%
          </button>
        )}
        <button type="button" onClick={fecharJanela} className="min-h-11 rounded-full bg-realce px-4 font-semibold active:scale-95">
          Pronto
        </button>
      </div>
      <div className="flex items-center gap-3">
        <Passo rotulo="Diminuir o mapa" Icone={Minus} parado={escala <= ESCALA_MIN} aoTocar={() => mudar(escala - 0.1)} />
        <input
          type="range"
          aria-label="Escala do mapa"
          aria-valuetext={porCento(escala)}
          min={DE}
          max={ATE}
          step={0.01}
          value={onde}
          onChange={(e) => mudar(2 ** Number(e.target.value))}
          className="deslizante min-w-0 flex-1"
          style={{ ['--cheio' as string]: `${((onde - DE) / (ATE - DE)) * 100}%` }}
        />
        <Passo rotulo="Aumentar o mapa" Icone={Plus} parado={escala >= ESCALA_MAX} aoTocar={() => mudar(escala + 0.1)} />
      </div>
      <p className="text-[13px] leading-[18px] text-tinta-3">Só o mapa muda de tamanho. O carro e a câmera ficam onde estão.</p>
    </section>
  );
}

const Passo = ({ rotulo, Icone, parado, aoTocar }: { rotulo: string; Icone: typeof Plus; parado: boolean; aoTocar: () => void }) => (
  <button type="button" aria-label={rotulo} disabled={parado} onClick={aoTocar} className="grid size-11 shrink-0 place-items-center rounded-full bg-realce active:scale-95 disabled:opacity-35">
    <Icone size={20} aria-hidden />
  </button>
);
