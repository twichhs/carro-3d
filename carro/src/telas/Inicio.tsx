/** O carro parado na rua: a busca, os atalhos e o menu. O resto da tela é para girar o City. */
import { Briefcase, Focus, House, LocateFixed, LocateOff, Menu, Search, SquareParking } from 'lucide-react';
import { BotaoRedondo, cx } from 'comum/ui.tsx';
import { abrirJanela, acharCarro, estacionar, irPara, recentrar, trocarGps, useEstado } from '../estado.ts';
import { carro } from '../nativo.ts';
import { CartaoRadar, Velocidade } from './Direcao.tsx';

export function Inicio({ atras }: { atras: boolean }) {
  const { casa, trabalho, vaga } = useEstado((e) => e.prefs);
  const guardando = useEstado((e) => e.guardandoVaga);
  const { rua, radar, kmh } = useEstado((e) => e.painel);
  const gps = useEstado((e) => e.gps);
  const longe = useEstado((e) => e.longeDoCarro);
  const prontas = useEstado((e) => e.rotasProntas);
  const comGps = gps === 'ligado';
  const andando = comGps && kmh > 4;
  return (
    <div className={cx('painel', atras && 'invisible')}>
      <section className="flex max-w-full min-w-0 self-start justify-self-start landscape:max-w-[27em]" style={{ gridRow: 1, gridColumn: '1 / -1' }}>
        <button type="button" onClick={trocarGps} aria-pressed={comGps} className="vidro-fosco flex min-h-[3em] min-w-0 items-center gap-[0.65em] rounded-full pr-[1.2em] pl-[0.95em] text-left active:scale-[0.98]">
          {gps === 'negado' || gps === 'indisponivel' ? <LocateOff className="size-[1.25em] shrink-0 text-ambar" aria-hidden /> : <LocateFixed className={cx('size-[1.25em] shrink-0', comGps ? 'text-azul' : 'text-tinta-3', gps === 'procurando' && 'girando')} aria-hidden />}
          <span className="min-w-0 leading-[1.25]">
            <span className="block truncate font-medium">{comGps ? rua || 'Fora de uma rua' : gps === 'procurando' ? 'Procurando o GPS' : carro ? 'GPS não liberado' : 'Usar minha localização'}</span>
            {!comGps && <span className="block truncate text-[0.86em] text-tinta-3">{carro && gps === 'negado' ? 'No celular, abra o app, Mais, Usar no carro' : `Por enquanto, na ${rua}`}</span>}
          </span>
        </button>
      </section>
      {radar && andando && <CartaoRadar radar={radar} />}
      <div className="botoes so-no-celular grid justify-items-end gap-[0.65em]">
        {longe && andando && (
          <BotaoRedondo aria-label="Centralizar no carro" onClick={recentrar} className="redondo text-azul">
            <Focus aria-hidden />
          </BotaoRedondo>
        )}
      </div>
      {andando && <Velocidade />}
      <nav aria-label="Principal" className={cx('so-no-celular grid gap-[0.65em] self-end', !andando && 'landscape:col-span-2 landscape:max-w-[27em]')} style={andando ? { gridArea: 'fim' } : { gridRow: '-2 / -1', gridColumn: '1 / -1' }}>
        {!andando && (
          <div className="atalhos flex flex-wrap gap-[0.5em]">
            <Atalho Icone={SquareParking} nome={guardando ? 'Marcando o lugar' : vaga ? 'Achar o carro' : 'Estacionei aqui'} aoTocar={() => (vaga ? acharCarro() : void estacionar())} />
            {casa && <Atalho Icone={House} nome="Casa" aoTocar={() => irPara(casa)} />}
            {trabalho && <Atalho Icone={Briefcase} nome="Trabalho" aoTocar={() => irPara(trabalho)} />}
          </div>
        )}
        <div className="vidro-fosco flex items-center gap-[0.3em] rounded-[1.5em] p-[0.4em]">
          <button type="button" disabled={!prontas} onClick={() => abrirJanela('buscar')} className="flex min-h-[3.2em] flex-1 items-center gap-[0.75em] rounded-[1.15em] bg-realce px-[1em] text-left text-[1.08em] font-medium active:bg-realce-2 disabled:text-tinta-3">
            <Search className="size-[1.3em] text-azul" aria-hidden />
            {prontas ? 'Para onde?' : 'Abrindo as ruas'}
          </button>
          <button type="button" onClick={() => abrirJanela('menu')} aria-haspopup="dialog" className="grid min-h-[3.2em] min-w-[4em] place-items-center content-center gap-[0.15em] rounded-[1.15em] text-tinta-2 active:bg-realce">
            <Menu className="size-[1.4em]" strokeWidth={1.8} aria-hidden />
            <span className="text-[0.8em] leading-none font-medium">Mais</span>
          </button>
        </div>
      </nav>
    </div>
  );
}

const Atalho = ({ Icone, nome, aoTocar }: { Icone: typeof House; nome: string; aoTocar: () => void }) => (
  <button type="button" onClick={aoTocar} className="vidro-fosco flex min-h-[2.8em] items-center gap-[0.5em] rounded-full px-[1.1em] font-medium active:scale-[0.98]">
    <Icone className="size-[1.15em] text-azul" aria-hidden />
    {nome}
  </button>
);
