/** O painel durante a viagem: manobra, radar, velocidade e chegada. */
import { Binoculars, Focus, Map, Pause, Play, Ruler, Volume2, VolumeX, X } from 'lucide-react';
import { Botao, BotaoRedondo, cx } from 'comum/ui.tsx';
import { Ponto } from '../componentes/Ponto.tsx';
import { Placa } from '../componentes/Placa.tsx';
import { Seta } from '../componentes/Seta.tsx';
import { abrirJanela, encerrar, mudarPrefs, mudarRapidez, pausar, pularParada, recentrar, trocarCamera, trocarVista, useEstado } from '../estado.ts';
import { NOME_JEITO } from '../mundo/camera.ts';
import { BotaoVaga } from './Vaga.tsx';
import { alcanceDoRadar, type NoRadar } from '../rota/dirigir.ts';
import type { Manobra } from '../rota/montar.ts';
import { acao, distancia, duracao, horario } from '../rota/textos.ts';

export function Velocidade() {
  const { kmh, limite, rua, radar, semSinal } = useEstado((e) => e.painel);
  const acima = (limite > 0 && kmh > limite) || !!radar?.acima;
  return (
    <section aria-label="Velocidade" className={cx('velocidade vidro-fosco self-end justify-self-start', acima && 'acima')} style={{ gridArea: 'vel' }}>
      <span className="flex items-center gap-[0.75em]">
        <span className="flex items-end gap-[0.35em]">
          <b>{kmh}</b>
          <span className="pb-[0.35em] text-[0.95em] text-tinta-2">km/h</span>
        </span>
        {limite > 0 && <Placa limite={limite} alerta={acima} className="text-[1.15em]" />}
      </span>
      {(semSinal || rua) && <span className="hidden truncate text-[0.92em] text-tinta-2 landscape:block">{semSinal ? 'Sem sinal de GPS' : rua}</span>}
    </section>
  );
}

const NOME_RADAR = ['Radar de velocidade', 'Lombada eletrônica', 'Radar de avanço de sinal', 'Velocidade e avanço de sinal'];

export function CartaoRadar({ radar: r }: { radar: NoRadar }) {
  const v = useEstado((e) => e.painel.kmh) / 3.6;
  const falta = Math.min(1, r.dist / alcanceDoRadar(v));
  return (
    <section
      role="status"
      className="entrar vidro-fosco vidro-guia relative flex items-center gap-[0.8em] self-start overflow-hidden px-[0.9em] py-[0.7em]"
      style={{ gridArea: 'radar', borderColor: `color-mix(in srgb, var(${r.acima ? '--vermelha' : '--ambar'}) 55%, transparent)` }}
    >
      {(r.radar.limite > 0 || r.radar.tipo < 2) && <Placa limite={r.radar.limite} alerta={r.acima} className="text-[1.25em]" />}
      <span className="min-w-0">
        <span className="block text-[1.15em] font-semibold">{r.acima ? `Reduza para ${r.radar.limite}` : NOME_RADAR[r.radar.tipo]}</span>
        <span className="block tabular-nums text-tinta-2">
          em {distancia(r.dist)}
          {r.acima && r.radar.tipo === 3 && ', multa também o sinal'}
        </span>
      </span>
      {/* a linha de baixo encolhe até o radar */}
      <span className="absolute inset-x-0 bottom-0 h-[0.28em] origin-left" style={{ transform: `scaleX(${falta})`, background: r.acima ? 'var(--vermelha)' : 'var(--ambar)' }} aria-hidden />
    </section>
  );
}

/** A rua em que se entra; se o nome não muda, ou não existe, diz o que fazer */
const nome = (m: Manobra, rua: string) =>
  (m.tipo === 'chegada' || m.tipo === 'retorno' || !m.para || m.para === rua ? acao(m) : m.para).replaceAll('-', '-\u2060'); // sem quebrar a linha em "Mantenha-se"

function CartaoManobra() {
  const { manobra, depois, rua } = useEstado((e) => e.painel);
  const refazendo = useEstado((e) => e.calculando);
  if (refazendo)
    return (
      <section className="vidro-fosco vidro-guia px-[1.1em] py-[0.9em] text-[1.15em] font-semibold" style={{ gridArea: 'guia' }}>
        Refazendo a rota
      </section>
    );
  if (!manobra) return null;
  const { m, dist } = manobra;
  return (
    <section aria-label="Próxima manobra" className="vidro-fosco vidro-guia self-start" style={{ gridArea: 'guia' }}>
      <div className="flex items-center gap-[0.85em] p-[0.8em]">
        <span className="botao-aceso grid size-[3.9em] shrink-0 place-items-center rounded-[1em]">
          <Seta manobra={m} className="size-[2.9em]" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[1.9em] leading-[1.1] font-semibold tracking-[-0.02em] tabular-nums">{dist < 15 ? 'Agora' : distancia(dist)}</span>
          <span className="mt-[0.15em] line-clamp-2 text-[1.08em] leading-[1.25] text-balance">{nome(m, rua)}</span>
          {(m.tipo === 'rotatoria' || m.placa) && <span className="block truncate text-tinta-2">{m.tipo === 'rotatoria' ? `${m.saida}ª saída` : `Placa: ${m.placa}`}</span>}
          {m.tipo === 'parada' && <span className="block truncate text-tinta-2">{acao(m)}</span>}
        </span>
      </div>
      {depois && (
        <div className="flex items-center gap-[0.5em] border-t border-linha px-[1.1em] py-[0.45em] text-tinta-2">
          Depois
          <Seta manobra={depois.m} className="size-[1.6em]" />
          {/* sem rua nova para dizer, a seta basta */}
          <span className="truncate">{depois.m.tipo === 'chegada' || depois.m.tipo === 'parada' || depois.m.tipo === 'retorno' ? depois.m.tipo : depois.m.para === m.para ? '' : depois.m.para}</span>
        </div>
      )}
    </section>
  );
}

function Chegada() {
  const { falta, parada, feito, rua, semSinal } = useEstado((e) => e.painel);
  const fonte = useEstado((e) => e.fonte);
  const feitas = useEstado((e) => e.feitas);
  const pausada = useEstado((e) => e.pausada);
  const rapidez = useEstado((e) => e.rapidez);
  if (!falta) return null;
  return (
    <section aria-label="Chegada" className="vidro-fosco vidro-guia relative flex flex-wrap items-center gap-[0.4em] self-end overflow-hidden py-[0.55em] pr-[0.55em] pl-[1.1em] landscape:justify-self-end" style={{ gridArea: 'fim' }}>
      <span className="absolute inset-x-0 top-0 h-[0.22em] origin-left bg-azul" style={{ transform: `scaleX(${feito})` }} aria-hidden />
      {parada && (
        <span className="proxima-parada flex w-full items-center gap-[0.6em] border-b border-linha pb-[0.4em]">
          <Ponto i={feitas} className="text-[1.05em]" />
          <span className="min-w-0 flex-1">
            <span className="block truncate font-medium">{parada.nome}</span>
            <span className="block truncate text-[0.9em] tabular-nums text-tinta-2">
              Parada às {horario(new Date(Date.now() + parada.segundos * 1000))}, {distancia(parada.metros)}
            </span>
          </span>
          <button type="button" onClick={pularParada} className="so-no-celular min-h-[2.9em] rounded-full bg-realce px-[1.1em] font-medium active:scale-95">
            Pular
          </button>
        </span>
      )}
      <span className="min-w-0 flex-1 pr-[0.6em]">
        <span className="block text-[1.5em] leading-[1.15] font-semibold tracking-[-0.02em] tabular-nums">{horario(new Date(Date.now() + falta.segundos * 1000))}</span>
        <span className="block truncate tabular-nums text-tinta-2">
          {duracao(falta.segundos)}, {distancia(falta.metros)}
        </span>
        <span className="block truncate text-[0.9em] text-tinta-3 landscape:hidden">{semSinal ? 'Sem sinal de GPS' : rua}</span>
      </span>
      {fonte === 'simulada' && (
        <>
          <button type="button" onClick={mudarRapidez} aria-label={`Simulação em ${rapidez} vez${rapidez > 1 ? 'es' : ''} a velocidade. Trocar`} className="so-no-celular min-h-[2.9em] min-w-[2.9em] rounded-full bg-realce font-semibold tabular-nums active:scale-95">
            {rapidez}×
          </button>
          <button type="button" onClick={pausar} aria-label={pausada ? 'Continuar a simulação' : 'Pausar a simulação'} className="so-no-celular grid size-[2.9em] place-items-center rounded-full bg-realce active:scale-95">
            {pausada ? <Play className="size-[1.25em]" aria-hidden /> : <Pause className="size-[1.25em]" aria-hidden />}
          </button>
        </>
      )}
      <button type="button" onClick={encerrar} aria-label="Encerrar a viagem" className="so-no-celular grid size-[2.9em] place-items-center rounded-full bg-vermelha/15 text-vermelha active:scale-95">
        <X className="size-[1.35em]" aria-hidden />
      </button>
    </section>
  );
}

export function Direcao() {
  const radar = useEstado((e) => e.painel.radar);
  const som = useEstado((e) => e.prefs.som);
  const doAlto = useEstado((e) => e.doAlto);
  const longe = useEstado((e) => e.longeDoCarro);
  const jeito = useEstado((e) => e.prefs.camera);
  return (
    <div className="painel">
      <CartaoManobra />
      {radar && <CartaoRadar radar={radar} />}
      <div className="botoes so-no-celular grid justify-items-end gap-[0.65em]">
        <BotaoRedondo aria-label={som ? 'Desligar o som dos radares' : 'Ligar o som dos radares'} aria-pressed={som} onClick={() => mudarPrefs({ som: !som })} className="redondo">
          {som ? <Volume2 aria-hidden /> : <VolumeX aria-hidden />}
        </BotaoRedondo>
        <BotaoRedondo aria-label={doAlto ? 'Voltar para trás do carro' : 'Ver a rota inteira'} aria-pressed={doAlto} onClick={trocarVista} className={cx('redondo', doAlto && 'text-azul')}>
          <Map aria-hidden />
        </BotaoRedondo>
        <BotaoRedondo aria-label={`Câmera: ${NOME_JEITO[jeito]}. Trocar`} onClick={trocarCamera} className="redondo">
          <Binoculars aria-hidden />
        </BotaoRedondo>
        <BotaoRedondo aria-label="Escala do mapa" onClick={() => abrirJanela('escala')} className="redondo">
          <Ruler aria-hidden />
        </BotaoRedondo>
        {longe && (
          <BotaoRedondo aria-label="Centralizar no carro" onClick={recentrar} className="redondo entrar text-azul">
            <Focus aria-hidden />
          </BotaoRedondo>
        )}
      </div>
      <Velocidade />
      <Chegada />
    </div>
  );
}

export function Chegou() {
  const destino = useEstado((e) => e.destino)!;
  return (
    <div className="painel">
      <section role="status" className="entrar vidro-fosco vidro-guia grid gap-[0.9em] p-[1.1em]" style={{ gridArea: 'guia' }}>
        <span>
          <span className="block text-[1.5em] leading-[1.2] font-semibold tracking-[-0.02em]">Você chegou</span>
          <span className="block text-tinta-2">{destino.nome}</span>
        </span>
        <Botao onClick={encerrar} className="so-no-celular">
          Concluir
        </Botao>
        <BotaoVaga className="so-no-celular" />
      </section>
    </div>
  );
}
