/** O menu "Mais" e o que abre dele: cor do carro, jeito do mapa e sobre. */
import { Binoculars, CarFront, Clock, Info, MapPin, Palette, Ruler, SunMoon, Volume2, VolumeX } from 'lucide-react';
import { useRef } from 'react';
import { createPortal } from 'react-dom';
import { cx, Escolha, useJanela } from 'comum/ui.tsx';
import { Lateral } from '../componentes/Lateral.tsx';
import { ESCALAS_NA_TELA } from './Escala.tsx';
import { abrirJanela, fecharJanela, mudarPrefs, useEstado } from '../estado.ts';
import { JEITOS, type NomeJeito } from '../mundo/camera.ts';
import { PINTURAS, pinturaPorId } from '../mundo/pinturas.ts';

const linha = 'flex min-h-12 w-full items-center gap-3 rounded-2xl px-3 text-left';

export function MenuMais() {
  const prefs = useEstado((e) => e.prefs);
  const celular = useEstado((e) => e.celular);
  const painel = useRef<HTMLDivElement>(null);
  useJanela(painel, fecharJanela);
  const cor = pinturaPorId(prefs.cor);
  const Som = prefs.som ? Volume2 : VolumeX;
  return createPortal(
    <>
      <div className="folha-fundo fixed inset-0 z-[35]" onClick={fecharJanela} aria-hidden />
      <div ref={painel} role="dialog" aria-modal="true" aria-label="Menu" tabIndex={-1} className="menu-carro vidro-fosco fixed z-[45] grid w-[300px] gap-0.5 rounded-[24px] p-2 outline-none">
        <button type="button" onClick={() => abrirJanela('cor')} className={cx(linha, 'active:bg-realce')}>
          <Palette size={20} strokeWidth={1.8} className="text-tinta-2" aria-hidden />
          <span className="flex-1 font-medium">Cor do carro</span>
          <span className="text-[13px] text-tinta-3">{cor.nome}</span>
          <span className="size-5 rounded-full ring-1 ring-white/30" style={{ background: cor.amostra }} aria-hidden />
        </button>
        <button type="button" onClick={() => abrirJanela('visual')} className={cx(linha, 'active:bg-realce')}>
          <SunMoon size={20} strokeWidth={1.8} className="text-tinta-2" aria-hidden />
          <span className="flex-1 font-medium">Visual do mapa</span>
          <span className="text-[13px] text-tinta-3">Brilho, nitidez</span>
        </button>
        <button type="button" onClick={() => abrirJanela('escala')} className={cx(linha, 'active:bg-realce')}>
          <Ruler size={20} strokeWidth={1.8} className="text-tinta-2" aria-hidden />
          <span className="flex-1 font-medium">Escala do mapa</span>
          <span className="text-[13px] text-tinta-3">{ESCALAS_NA_TELA.find((e) => e.id === prefs.escala)!.nome}</span>
        </button>
        <button type="button" role="switch" aria-checked={prefs.som} onClick={() => mudarPrefs({ som: !prefs.som })} className={cx(linha, 'active:bg-realce')}>
          <Som size={20} strokeWidth={1.8} className="text-tinta-2" aria-hidden />
          <span className="flex-1 font-medium">Som dos radares</span>
          <span className="text-[13px] text-tinta-3">{prefs.som ? 'Ligado' : 'Desligado'}</span>
        </button>
        <div className="px-3 pt-2 pb-1.5">
          <span className="mb-2 flex items-center gap-3 font-medium">
            <Binoculars size={20} strokeWidth={1.8} className="text-tinta-2" aria-hidden />
            Câmera na viagem
          </span>
          <Escolha compacta rotulo="Câmera na viagem" valor={prefs.camera} opcoes={(Object.keys(JEITOS) as NomeJeito[]).map((id) => ({ id, nome: { padrao: 'Padrão', longa: 'Longa', panoramica: 'Panorâmica' }[id] }))} aoMudar={(camera) => mudarPrefs({ camera })} />
        </div>
        <div className="px-3 pt-2 pb-1.5">
          <span className="mb-2 flex items-center gap-3 font-medium">
            <Clock size={20} strokeWidth={1.8} className="text-tinta-2" aria-hidden />
            Duração da viagem
          </span>
          <Escolha
            compacta
            rotulo="Duração da viagem"
            valor={prefs.tempo}
            opcoes={[
              { id: 'transito', nome: 'Com horário de pico' },
              { id: 'livre', nome: 'Padrão' },
            ]}
            aoMudar={(tempo) => mudarPrefs({ tempo })}
          />
        </div>
        <div className="px-3 pt-2 pb-1.5">
          <span className="mb-2 flex items-center gap-3 font-medium">
            <MapPin size={20} strokeWidth={1.8} className="text-tinta-2" aria-hidden />
            Nomes dos lugares
          </span>
          <Escolha
            compacta
            rotulo="Nomes dos lugares"
            valor={prefs.nomes}
            opcoes={[
              { id: 'nenhum', nome: 'Nenhum' },
              { id: 'principais', nome: 'Principais' },
              { id: 'todos', nome: 'Todos' },
            ]}
            aoMudar={(nomes) => mudarPrefs({ nomes })}
          />
        </div>
        {celular && (
          <button type="button" onClick={() => abrirJanela('carro')} className={cx(linha, 'active:bg-realce')}>
            <CarFront size={20} strokeWidth={1.8} className="text-tinta-2" aria-hidden />
            <span className="flex-1 font-medium">Usar no carro</span>
            <span className="text-[13px] text-tinta-3">{celular.gps === 'sempre' && celular.origem ? 'Liberado' : 'Falta liberar'}</span>
          </button>
        )}
        <button type="button" onClick={() => abrirJanela('sobre')} className={cx(linha, 'active:bg-realce')}>
          <Info size={20} strokeWidth={1.8} className="text-tinta-2" aria-hidden />
          <span className="flex-1 font-medium">Sobre o mapa</span>
        </button>
      </div>
    </>,
    document.body,
  );
}

export function CorDoCarro() {
  const atual = useEstado((e) => e.prefs.cor);
  return (
    <section role="dialog" aria-label="Cor do carro" className="barra-cores vidro-fosco fixed z-40 grid gap-3 rounded-[24px] p-4">
      <div className="flex items-center justify-between gap-4">
        <span>
          <h2 className="titulo">Cor do carro</h2>
          <p className="text-[14px] text-tinta-2">{pinturaPorId(atual).nome}</p>
        </span>
        <button type="button" onClick={fecharJanela} className="min-h-11 rounded-full bg-realce px-4 font-semibold active:scale-95">
          Pronto
        </button>
      </div>
      <div role="radiogroup" aria-label="Cores de fábrica" className="flex justify-between gap-2">
        {PINTURAS.map((p) => (
          <button key={p.id} type="button" role="radio" aria-checked={p.id === atual} aria-label={p.nome} title={p.nome} onClick={() => mudarPrefs({ cor: p.id })} className={cx('grid size-12 place-items-center rounded-full transition-transform active:scale-95', p.id === atual && 'ring-2 ring-azul')}>
            <span className="size-9 rounded-full ring-1 ring-white/30" style={{ background: `radial-gradient(circle at 35% 28%, color-mix(in srgb, ${p.amostra} 60%, #fff), ${p.amostra} 58%)` }} />
          </button>
        ))}
      </div>
    </section>
  );
}

export function Sobre() {
  const data = useEstado((e) => e.dataRadares);
  const dia = data ? new Date(`${data}T12:00`).toLocaleDateString('pt-BR', { day: 'numeric', month: 'long', year: 'numeric' }) : '';
  return (
    <Lateral titulo="Sobre o mapa" aoFechar={fecharJanela}>
      <div className="grid gap-4 px-2 text-[15px] leading-[23px] text-tinta-2 [&_a]:text-azul [&_h3]:font-semibold [&_h3]:text-tinta">
        <div>
          <h3>Radares</h3>
          <p>
            A lista é de {dia} e não é completa: pode faltar radar novo e sobrar radar retirado. A placa da rua vale mais que o app.
          </p>
        </div>
        <div>
          <h3>Faixas e placas</h3>
          <p>
            Onde o mapa não informa, o app deduz as faixas, as setas e o PARE. Os semáforos mostram só o lugar, não a cor do momento. Vale sempre o que está na rua.
          </p>
        </div>
        <div>
          <h3>Tempo de viagem</h3>
          <p>
            “Com horário de pico” soma o trânsito de costume em cada dia e hora, pela média de 2025 da TomTom em São Paulo. “Padrão” é com a rua livre. O app funciona sem internet: não sabe de acidente, obra ou chuva de agora.
          </p>
        </div>
        <div>
          <h3>De onde vêm os dados</h3>
          <p>
            Ruas, prédios e lugares: ©{' '}
            <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">
              colaboradores do OpenStreetMap
            </a>
            , licença ODbL. Radares: CET-SP (com o que cada um multa), DER-SP (CC BY), ANTT e OpenStreetMap.
          </p>
        </div>
        <div>
          <h3>O carro</h3>
          <p>Modelo do City feito para este app a partir das medidas e fotos do LX 2024. Não é um produto da Honda.</p>
        </div>
      </div>
    </Lateral>
  );
}
