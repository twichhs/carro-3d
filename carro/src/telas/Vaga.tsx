/** Onde o carro ficou estacionado: guardar o lugar e, depois, achar o caminho de volta até ele. */
import { ExternalLink, SquareParking } from 'lucide-react';
import { Botao } from 'comum/ui.tsx';
import { esquecerVaga, estacionar, fecharJanela, useEstado } from '../estado.ts';
import type { Vaga } from '../preferencias.ts';
import { paraGraus } from '../rota/projecao.ts';
import { distancia, haQuanto } from '../rota/textos.ts';

const LADOS = ['norte', 'nordeste', 'leste', 'sudeste', 'sul', 'sudoeste', 'oeste', 'noroeste'];
const longe = (v: Vaga, aqui: { x: number; y: number } | null) => (aqui ? Math.hypot(v.x - aqui.x, v.y - aqui.y) : null);

/** Guarda a vaga ou, se já há uma, abre o painel dela */
export function BotaoVaga({ className }: { className?: string }) {
  const vaga = useEstado((e) => e.prefs.vaga);
  const guardando = useEstado((e) => e.guardandoVaga);
  return (
    <Botao tipo="contorno" disabled={guardando} onClick={() => void estacionar()} className={className}>
      <SquareParking size={18} aria-hidden />
      {guardando ? 'Marcando o lugar' : vaga ? 'Estacionei aqui (trocar)' : 'Estacionei aqui'}
    </Botao>
  );
}

export function AcharCarro() {
  const vaga = useEstado((e) => e.prefs.vaga);
  const aqui = useEstado((e) => e.aqui);
  if (!vaga) return null;
  const d = longe(vaga, aqui);
  const lado = aqui && LADOS[Math.round(((Math.atan2(vaga.x - aqui.x, vaga.y - aqui.y) * 180) / Math.PI + 360) / 45) % 8];
  const { lat, lon } = paraGraus(vaga.x, vaga.y);
  const coordenadas = `${lat.toFixed(6)},${lon.toFixed(6)}`;
  return (
    <section role="dialog" aria-label="Carro estacionado" className="barra-cores vidro-fosco fixed z-40 grid gap-3 rounded-[24px] p-4">
      <div className="flex items-start justify-between gap-4">
        <span className="min-w-0">
          <h2 className="titulo">{d === null ? 'Seu carro está aqui' : d < 25 ? 'Você está ao lado do carro' : `Carro a ${distancia(d)}`}</h2>
          <p className="text-[14px] leading-5 text-tinta-2">
            {vaga.rua || 'Fora de uma rua do mapa'}, {haQuanto(vaga.quando)}
          </p>
        </span>
        <button type="button" onClick={fecharJanela} className="min-h-11 shrink-0 rounded-full bg-realce px-4 font-semibold active:scale-95">
          Pronto
        </button>
      </div>
      <p className="text-[13px] leading-[18px] text-tinta-3">
        {d === null ? 'Ligue a localização para ver a que distância você está. ' : d >= 25 ? `Em linha reta, para o ${lado}. No mapa, o norte fica para cima. ` : ''}
        {vaga.precisao > 25 && `O GPS estava fraco: a vaga pode estar a uns ${Math.round(vaga.precisao)} m deste ponto. `}
        <span className="select-text tabular-nums">{coordenadas}</span>
      </p>
      <div className="grid grid-cols-2 gap-2">
        <Botao tipo="contorno" onClick={() => window.open(`https://www.google.com/maps/dir/?api=1&destination=${coordenadas}&travelmode=walking`, '_blank', 'noopener')}>
          <ExternalLink size={18} aria-hidden />
          Ir a pé
        </Botao>
        <Botao onClick={esquecerVaga}>Já achei</Botao>
      </div>
      <p className="text-[13px] leading-[18px] text-tinta-3">“Ir a pé” abre o Google Maps com o lugar do carro.</p>
    </section>
  );
}
