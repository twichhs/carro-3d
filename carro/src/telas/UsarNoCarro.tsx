/** Só no APK: o que liberar para o app abrir no carro, e a tela do celular enquanto o mapa está lá. */
import { BotaoVaga } from './Vaga.tsx';
import { Briefcase, Check, House, Route, Ruler, Search, SunMoon } from 'lucide-react';
import { useEffect, type ReactNode } from 'react';
import { Botao, cx } from 'comum/ui.tsx';
import { Lateral } from '../componentes/Lateral.tsx';
import { abrirJanela, avisar, fecharJanela, iniciarRotas, irPara, planejarParadas, useEstado } from '../estado.ts';
import { celular } from '../nativo.ts';

const TENTOU = 'reinstalou';

export function UsarNoCarro() {
  const c = useEstado((e) => e.celular)!;
  useEffect(() => {
    if (c.origem) localStorage.removeItem(TENTOU);
  }, [c.origem]);
  // o app já se instalou de novo e mesmo assim o Android não registrou a origem
  const tentou = localStorage.getItem(TENTOU);
  const recusou = !!tentou && tentou !== String(c.instalado);
  const reinstalar = () => {
    localStorage.setItem(TENTOU, String(c.instalado));
    void celular!.corrigirOrigem().catch(() => avisar('O instalador do Android não abriu. Tente de novo.'));
  };
  return (
    <Lateral titulo="Usar no carro" aoFechar={fecharJanela}>
      <ol className="grid gap-5 px-2 pt-1 text-[15px] leading-[22px] text-tinta-2">
        <Passo n={1} titulo="Localização o tempo todo" feito={c.gps === 'sempre'} acao={<Botao onClick={() => void celular!.liberarGps()}>Liberar</Botao>}>
          Para o GPS funcionar com o celular bloqueado no bolso. Na tela do Android, escolha “Permitir o tempo todo”.
        </Passo>
        <Passo n={2} titulo="Aparecer no Android Auto" feito={c.origem} acao={<Botao onClick={reinstalar}>Reinstalar</Botao>}>
          {recusou ? (
            <>
              O Android não registrou a origem desta vez. Tente mais uma. Se repetir, ligue o celular no computador pelo cabo e rode <b className="font-semibold text-tinta">npm run carro-instalar</b>.
            </>
          ) : (
            'O Android Auto só mostra apps com a origem da Play Store. Toque em “Reinstalar” e depois em “Atualizar”: o app se instala por cima dele mesmo com essa origem, sem perder nada. Ele fecha no meio; abra de novo e confira aqui. Repita a cada versão nova.'
          )}
        </Passo>
        {c.androidAuto ? (
          <Passo n={3} titulo="Fontes desconhecidas" acao={<Botao tipo="contorno" onClick={() => void celular!.abrirAndroidAuto()}>Abrir o Android Auto</Botao>}>
            Nos ajustes do Android Auto, toque 10 vezes em “Versão”. Depois, nos três pontinhos, abra as configurações do desenvolvedor e ligue “Fontes desconhecidas”. É uma vez só.
          </Passo>
        ) : (
          <Passo n={3} titulo="Android Auto">Ele não está instalado neste celular. Baixe na Play Store e volte aqui.</Passo>
        )}
        <Passo n={4} titulo="No carro">
          Primeiro veja se o Carro 3D aparece nos ajustes do Android Auto, em “Personalizar acesso rápido”. Depois, com o carro parado, conecte o celular e abra o app na tela.
        </Passo>
      </ol>
    </Lateral>
  );
}

function Passo({ n, titulo, feito, acao, children }: { n: number; titulo: string; feito?: boolean; acao?: ReactNode; children: ReactNode }) {
  return (
    <li className="grid grid-cols-[2rem_1fr] gap-x-3">
      <span className={cx('grid size-8 place-items-center rounded-full font-semibold tabular-nums', feito ? 'bg-azul/14 text-azul' : 'bg-realce text-tinta-2')}>{feito ? <Check size={17} strokeWidth={2.6} aria-label="Pronto" /> : n}</span>
      <div className="grid justify-items-start gap-2.5 pt-1">
        <h3 className="font-semibold text-tinta">{titulo}</h3>
        <p className="-mt-1.5">{feito ? 'Pronto.' : children}</p>
        {!feito && acao}
      </div>
    </li>
  );
}

/** O celular descansa: o mapa é desenhado só na tela do carro */
export function MapaNoCarro() {
  const { casa, trabalho } = useEstado((e) => e.prefs);
  const prontas = useEstado((e) => e.rotasProntas);
  useEffect(iniciarRotas, []);
  return (
    <div className="fixed inset-0 z-10 grid content-center justify-items-center gap-5 bg-fundo px-6 text-center">
      <span>
        <h1 className="titulo">O mapa está na tela do carro</h1>
        <p className="mt-1 text-tinta-2">Escolha o destino aqui e ele abre lá.</p>
      </span>
      <Botao disabled={!prontas} onClick={() => abrirJanela('buscar')}>
        <Search size={18} aria-hidden />
        Para onde?
      </Botao>
      <Botao tipo="contorno" disabled={!prontas} onClick={planejarParadas}>
        <Route size={18} aria-hidden />
        Viagem com paradas
      </Botao>
      <BotaoVaga />
      {(casa || trabalho) && (
        <span className="flex gap-2">
          {casa && (
            <Botao tipo="contorno" onClick={() => void irPara(casa)}>
              <House size={18} aria-hidden />
              Casa
            </Botao>
          )}
          {trabalho && (
            <Botao tipo="contorno" onClick={() => void irPara(trabalho)}>
              <Briefcase size={18} aria-hidden />
              Trabalho
            </Botao>
          )}
        </span>
      )}
      <Botao tipo="contorno" onClick={() => abrirJanela('visual')}>
        <SunMoon size={18} aria-hidden />
        Visual do mapa
      </Botao>
      <Botao tipo="contorno" onClick={() => abrirJanela('escala')}>
        <Ruler size={18} aria-hidden />
        Escala do mapa
      </Botao>
    </div>
  );
}
