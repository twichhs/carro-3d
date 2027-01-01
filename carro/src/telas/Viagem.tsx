/** A viagem com paradas: por onde passar, em que ordem, e onde ela termina. */
import { ArrowDown, ArrowUp, Plus, Route, Send, X } from 'lucide-react';
import { Botao } from 'comum/ui.tsx';
import { Lateral } from '../componentes/Lateral.tsx';
import { Ponto } from '../componentes/Ponto.tsx';
import { abrirJanela, fecharJanela, mudarPlano, tracarPlano, useEstado } from '../estado.ts';
import { MAXIMO_DE_PONTOS } from '../preferencias.ts';

export function Viagem() {
  const plano = useEstado((e) => e.plano);
  const noCarro = useEstado((e) => !!e.celular?.conectado);
  const mover = (i: number, para: number) => {
    const l = [...plano];
    l.splice(para, 0, ...l.splice(i, 1));
    mudarPlano(l);
  };
  return (
    <Lateral titulo="Viagem com paradas" aoFechar={fecharJanela}>
      {plano.length ? (
        <ol className="grid gap-1">
          {plano.map((p, i) => {
            const fim = i === plano.length - 1;
            return (
              <li key={`${p.nome}${p.x}${plano.slice(0, i).filter((q) => q.x === p.x && q.y === p.y).length}`} className="flex min-h-14 items-center gap-1 rounded-2xl bg-realce py-1 pr-1 pl-2.5">
                <Ponto i={i} fim={fim} className="text-[18px]" />
                <span className="min-w-0 flex-1 px-1.5">
                  <span className="line-clamp-2 leading-5 font-medium">{p.nome}</span>
                  <span className="block truncate text-[13px] leading-[18px] text-tinta-3">{fim ? 'Destino final' : p.onde}</span>
                </span>
                <Mexer rotulo={`Passar por ${p.nome} antes`} Icone={ArrowUp} parado={i === 0} aoTocar={() => mover(i, i - 1)} />
                <Mexer rotulo={`Passar por ${p.nome} depois`} Icone={ArrowDown} parado={fim} aoTocar={() => mover(i, i + 1)} />
                <Mexer rotulo={`Tirar ${p.nome}`} Icone={X} aoTocar={() => mudarPlano(plano.filter((_, j) => j !== i))} />
              </li>
            );
          })}
        </ol>
      ) : (
        <p className="px-2 py-1 text-tinta-2">Coloque os lugares na ordem em que vai passar. O último é o destino final.</p>
      )}
      <div className="mt-3 grid gap-2">
        {plano.length < MAXIMO_DE_PONTOS && (
          <Botao tipo="contorno" onClick={() => abrirJanela('buscar')}>
            <Plus size={18} aria-hidden />
            {plano.length ? 'Adicionar outro lugar' : 'Adicionar o primeiro lugar'}
          </Botao>
        )}
        {plano.length > 0 && (
          <Botao onClick={() => void tracarPlano()}>
            {noCarro ? <Send size={18} aria-hidden /> : <Route size={18} aria-hidden />}
            {noCarro ? 'Enviar para o carro' : 'Ver o caminho'}
          </Botao>
        )}
      </div>
    </Lateral>
  );
}

const Mexer = ({ rotulo, Icone, parado, aoTocar }: { rotulo: string; Icone: typeof X; parado?: boolean; aoTocar: () => void }) => (
  <button type="button" aria-label={rotulo} disabled={parado} onClick={aoTocar} className="grid size-10 shrink-0 place-items-center rounded-full text-tinta-2 active:bg-realce-2 disabled:opacity-25">
    <Icone size={18} aria-hidden />
  </button>
);
