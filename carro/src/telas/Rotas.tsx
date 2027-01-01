/** Antes de sair: o caminho inteiro visto do alto, com uma segunda opção quando ela existe. */
import { Briefcase, House, LoaderCircle, Navigation, Play, Route } from 'lucide-react';
import { Botao, cx } from 'comum/ui.tsx';
import { Fechar } from '../componentes/Lateral.tsx';
import { Ponto } from '../componentes/Ponto.tsx';
import { avisar, cancelar, duracoes, escolherRota, mudarPrefs, partir, planejarParadas, useEstado } from '../estado.ts';
import { mesmoLugar } from '../preferencias.ts';
import { distancia, duracao, horario } from '../rota/textos.ts';

export function Rotas() {
  const { destino, paradas, feitas, rotas, escolhida, calculando, gps } = useEstado((e) => e);
  const comGps = gps === 'ligado';
  const pico = useEstado((e) => e.prefs.tempo === 'transito');
  return (
    <section aria-label="Escolha da rota" className="lateral vidro-fosco solta z-20 gap-3 p-4">
      <div className="flex items-start justify-between gap-3">
        <span className="min-w-0 pt-0.5">
          <h2 className="titulo line-clamp-2">{destino!.nome}</h2>
          {paradas.length ? (
            <ol aria-label="Paradas" className="mt-1.5 grid gap-1 text-[14px] leading-5 text-tinta-2">
              {[...paradas, destino!].map((p, i) => (
                <li key={i} className="flex min-w-0 items-center gap-2">
                  <Ponto i={feitas + i} fim={i === paradas.length} className="text-[13px]" />
                  <span className="truncate">{p.nome}</span>
                </li>
              ))}
            </ol>
          ) : (
            <p className="truncate text-[14px] text-tinta-2">{destino!.onde}</p>
          )}
        </span>
        <span className="so-no-celular">
          <Fechar aoFechar={cancelar} rotulo="Cancelar" />
        </span>
      </div>
      {calculando ? (
        <p role="status" className="flex min-h-[72px] items-center gap-3 text-tinta-2">
          <LoaderCircle size={20} className="girando text-azul" aria-hidden />
          Calculando o caminho
        </p>
      ) : (
        <>
          <div role="radiogroup" aria-label="Caminhos" className="grid gap-2">
            {rotas.map((r, i) => {
              const certa = i === escolhida;
              const n = r.radares.length;
              const { livre, transito } = duracoes(r);
              const tempo = pico ? transito : livre;
              return (
                <button
                  key={i}
                  type="button"
                  role="radio"
                  aria-checked={certa}
                  onClick={() => escolherRota(i)}
                  className={cx('grid gap-0.5 rounded-2xl border px-4 py-3 text-left transition-colors', certa ? 'border-azul bg-azul/14' : 'border-linha-forte bg-realce')}
                >
                  <span className="flex items-baseline justify-between gap-3">
                    <span className="text-[20px] leading-6 font-semibold tracking-[-0.02em] tabular-nums">{duracao(tempo)}</span>
                    <span className="text-[14px] tabular-nums text-tinta-2">{distancia(r.total)}</span>
                  </span>
                  <span className="text-[14px] leading-5 text-tinta-2">{pico ? `com o trânsito de costume; livre, ${duracao(livre)}` : `sem trânsito; o de costume agora, ${duracao(transito)}`}</span>
                  <span className="line-clamp-2 text-[14px] leading-5 text-tinta-2">Por {r.via.join(' e ')}</span>
                  <span className="text-[14px] leading-5 text-tinta-3">
                    {n ? `${n} ${n > 1 ? 'radares' : 'radar'}` : 'Sem radar conhecido'}, chega às {horario(new Date(Date.now() + tempo * 1000))}
                  </span>
                </button>
              );
            })}
          </div>
          <div className="so-no-celular flex gap-2">
            {comGps && (
              <Botao className="flex-1" onClick={() => partir('gps')}>
                <Navigation size={18} aria-hidden />
                Iniciar
              </Botao>
            )}
            <Botao className="flex-1" tipo={comGps ? 'contorno' : 'principal'} onClick={() => partir('simulada')}>
              <Play size={18} aria-hidden />
              {comGps ? 'Simular' : 'Simular a viagem'}
            </Botao>
          </div>
          <button type="button" onClick={planejarParadas} className="so-no-celular flex min-h-11 items-center justify-center gap-2 rounded-full font-medium text-azul active:bg-realce">
            <Route size={18} aria-hidden />
            {paradas.length ? 'Mudar as paradas' : 'Adicionar parada'}
          </button>
          <Guardar />
        </>
      )}
    </section>
  );
}

/** Guarda o destino como casa ou trabalho, para virar um atalho na tela inicial */
function Guardar() {
  const destino = useEstado((e) => e.destino)!;
  const { casa, trabalho } = useEstado((e) => e.prefs);
  const opcoes = [
    { chave: 'casa' as const, nome: 'Casa', Icone: House, atual: casa },
    { chave: 'trabalho' as const, nome: 'Trabalho', Icone: Briefcase, atual: trabalho },
  ];
  return (
    <div className="so-no-celular flex items-center gap-1 text-[14px] text-tinta-3">
      Guardar como
      {opcoes.map(({ chave, nome, Icone, atual }) => {
        const e = !!atual && mesmoLugar(atual, destino);
        return (
          <button
            key={chave}
            type="button"
            aria-pressed={e}
            onClick={() => {
              mudarPrefs({ [chave]: e ? null : destino });
              avisar(e ? `${nome} não aponta mais para cá.` : `Guardado como ${chave}, só neste aparelho.`, () => mudarPrefs({ [chave]: atual }));
            }}
            className={cx('inline-flex min-h-10 items-center gap-1.5 rounded-full px-2.5 font-medium', e ? 'bg-azul/14 text-azul' : 'text-tinta-2')}
          >
            <Icone size={16} aria-hidden />
            {nome}
          </button>
        );
      })}
    </div>
  );
}
