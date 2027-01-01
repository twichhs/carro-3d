import { useEffect, useRef } from 'react';
import { Aviso, Botao, cx } from 'comum/ui.tsx';
import { acordar, aproximar, area, camera, faixaDoRelogio, iniciar, recentrar, tirarAviso, useEstado, usarMargens } from './estado.ts';
import { Buscar } from './telas/Buscar.tsx';
import { Chegou, Direcao } from './telas/Direcao.tsx';
import { EscalaDoMapa } from './telas/Escala.tsx';
import { Inicio } from './telas/Inicio.tsx';
import { CorDoCarro, MenuMais, Sobre } from './telas/Mais.tsx';
import { AcharCarro } from './telas/Vaga.tsx';
import { Viagem } from './telas/Viagem.tsx';
import { Rotas } from './telas/Rotas.tsx';
import { VisualDoMapa } from './telas/Visual.tsx';
import { MapaNoCarro, UsarNoCarro } from './telas/UsarNoCarro.tsx';

export function App() {
  const fase = useEstado((e) => e.fase);
  const janela = useEstado((e) => e.janela);
  const pronto = useEstado((e) => e.mundoPronto);
  const falha = useEstado((e) => e.falha);
  const aviso = useEstado((e) => e.aviso);
  const noCarro = useEstado((e) => !!e.celular?.conectado);
  useMargens(`${fase} ${janela}`);
  const folha = fase === 'escolhendo' || (janela && janela !== 'menu');
  const recado = <Aviso aviso={aviso} aoSair={tirarAviso} lugar={`aviso-carro ${folha ? 'na-folha' : fase}`} />;

  if (falha)
    return (
      <main className="mx-auto grid max-w-[440px] gap-4 px-5 py-12">
        <h1 className="titulo">O app não abriu</h1>
        <p className="text-tinta-2">{falha}</p>
        <Botao onClick={() => location.reload()}>Tentar de novo</Botao>
      </main>
    );
  if (noCarro)
    return (
      <>
        <MapaNoCarro />
        {janela === 'buscar' && <Buscar />}
        {janela === 'visual' && <VisualDoMapa />}
        {janela === 'escala' && <EscalaDoMapa />}
        {janela === 'viagem' && <Viagem />}
        {recado}
      </>
    );
  return (
    <>
      <Cidade />
      {!pronto && (
        <div role="status" className="fixed inset-0 grid place-items-center content-center gap-3 text-tinta-2">
          <div className="luz" aria-hidden />
          <span className="barra-abrindo" aria-hidden />
          Abrindo São Paulo
        </div>
      )}
      {pronto && (
        <main>
          {fase === 'parado' && <Inicio atras={!!janela && janela !== 'menu'} />}
          {fase === 'escolhendo' && <Rotas />}
          {fase === 'guiando' && <Direcao />}
          {fase === 'chegou' && <Chegou />}
          {janela === 'buscar' && <Buscar />}
          {janela === 'menu' && <MenuMais />}
          {janela === 'cor' && <CorDoCarro />}
          {janela === 'visual' && <VisualDoMapa />}
          {janela === 'escala' && <EscalaDoMapa />}
          {janela === 'viagem' && <Viagem />}
          {janela === 'vaga' && <AcharCarro />}
          {janela === 'sobre' && <Sobre />}
          {janela === 'carro' && <UsarNoCarro />}
        </main>
      )}
      {recado}
    </>
  );
}

/** Mede os painéis abertos, para o carro e a rota ficarem no espaço que sobra */
function useMargens(quando: string) {
  useEffect(() => {
    const medir = () => {
      const [l, a] = [window.innerWidth, window.innerHeight];
      const deitado = l > a;
      const m = { ...area, cima: Math.max(area.cima, faixaDoRelogio()) };
      const doAlto = { ...m }; // de cima, nada da rota pode ficar escondido
      const barra = document.querySelector('.painel ~ .barra-cores')?.getBoundingClientRect(); // na viagem, ela fica no lugar da chegada
      const caixa = !barra && document.querySelector('.lateral, .barra-cores')?.getBoundingClientRect();
      if (caixa) {
        if (deitado) m.esquerda = doAlto.esquerda = caixa.right;
        else m.baixo = doAlto.baixo = a - caixa.top;
      } else {
        for (const x of document.querySelectorAll('.painel > *')) {
          const r = x.getBoundingClientRect();
          if (!r.height) continue;
          if (x.matches('.botoes')) {
            doAlto.direita = Math.max(doAlto.direita, l - r.left);
            continue;
          }
          if (r.top > a * 0.5) m.baixo = doAlto.baixo = Math.max(m.baixo, a - r.top);
          else if (!deitado) m.cima = doAlto.cima = Math.max(m.cima, r.bottom);
          if (deitado && r.left < l * 0.2) {
            m.esquerda = Math.max(m.esquerda, r.right * 0.5);
            doAlto.esquerda = Math.max(doAlto.esquerda, r.right);
          }
        }
        if (barra) m.baixo = doAlto.baixo = Math.max(m.baixo, a - barra.top);
      }
      usarMargens(m, doAlto);
    };
    medir();
    const t = setTimeout(medir, 320); // depois da animação de entrada
    window.addEventListener('resize', medir);
    return () => {
      clearTimeout(t);
      window.removeEventListener('resize', medir);
    };
  }, [quando]);
}

/** O quadro da cidade: um dedo gira ou arrasta, dois aproximam */
function Cidade() {
  const ref = useRef<HTMLCanvasElement>(null);
  const pronto = useEstado((e) => e.mundoPronto);
  useEffect(() => {
    const el = ref.current!;
    iniciar(el);
    const dedos = new Map<number, { x: number; y: number }>();
    let antes = 0;
    let vao = 0;
    let toque = 0;
    const entre = () => {
      const [a, b] = [...dedos.values()];
      return Math.hypot(a.x - b.x, a.y - b.y);
    };
    const pegar = (e: PointerEvent) => {
      el.setPointerCapture(e.pointerId);
      dedos.set(e.pointerId, { x: e.clientX, y: e.clientY });
      antes = e.timeStamp;
      if (dedos.size === 1) camera()?.pegar();
      else vao = entre();
      acordar();
    };
    const mover = (e: PointerEvent) => {
      const d = dedos.get(e.pointerId);
      const c = camera();
      if (!d || !c) return;
      const [dx, dy] = [e.clientX - d.x, e.clientY - d.y];
      dedos.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (dedos.size === 1) c.arrastar(dx, dy, (e.timeStamp - antes) / 1000);
      else {
        const agora = entre();
        aproximar(-Math.log(agora / vao) * (c.subindo ? -0.62 : 0.42));
        vao = agora;
        c.arrastar(dx / 2, dy / 2, 1);
      }
      antes = e.timeStamp;
      acordar(5000);
    };
    const soltar = (e: PointerEvent) => {
      if (!dedos.delete(e.pointerId) || dedos.size) return;
      camera()?.soltar((e.timeStamp - antes) / 1000);
      acordar(5000);
      // dois toques rápidos voltam para o carro
      if (e.type === 'pointerup' && e.timeStamp - toque < 300) recentrar();
      toque = e.timeStamp;
    };
    const roda = (e: WheelEvent) => {
      e.preventDefault();
      aproximar(e.deltaY * (camera()?.subindo ? -0.0009 : 0.0007));
    };
    const tecla = (e: KeyboardEvent) => {
      const c = camera();
      if (!c) return;
      const p = { ArrowLeft: [40, 0], ArrowRight: [-40, 0], ArrowUp: [0, 30], ArrowDown: [0, -30] }[e.key];
      if (p) {
        c.pegar();
        c.arrastar(p[0], p[1], 1);
        c.soltar(1);
      } else if (e.key === '+' || e.key === '=') aproximar(c.subindo ? 0.12 : -0.06);
      else if (e.key === '-') aproximar(c.subindo ? -0.12 : 0.06);
      else return;
      e.preventDefault();
      acordar(3000);
    };
    const opcoes = { passive: false } as const;
    el.addEventListener('pointerdown', pegar);
    el.addEventListener('pointermove', mover);
    el.addEventListener('pointerup', soltar);
    el.addEventListener('pointercancel', soltar);
    el.addEventListener('wheel', roda, opcoes);
    el.addEventListener('keydown', tecla);
    return () => {
      el.removeEventListener('pointerdown', pegar);
      el.removeEventListener('pointermove', mover);
      el.removeEventListener('pointerup', soltar);
      el.removeEventListener('pointercancel', soltar);
      el.removeEventListener('wheel', roda);
      el.removeEventListener('keydown', tecla);
    };
  }, []);
  return <canvas ref={ref} tabIndex={0} aria-label="O City na cidade em 3D. As setas giram a vista; mais e menos aproximam." className={cx('cidade', pronto && 'pronta')} />;
}
