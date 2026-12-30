import { X } from 'lucide-react';
import { useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { cx, useJanela } from 'comum/ui.tsx';

/** Janela que sobe de baixo no celular e encosta na esquerda no carro, deixando a cidade à vista */
export function Lateral({ titulo, aoFechar, alta, topo, children }: { titulo: string; aoFechar: () => void; alta?: boolean; topo?: ReactNode; children: ReactNode }) {
  const painel = useRef<HTMLElement>(null);
  useJanela(painel, aoFechar);
  return createPortal(
    <>
      <div className="surgir fixed inset-0 z-[49] bg-black/40 landscape:bg-black/15" onClick={aoFechar} aria-hidden />
      <section ref={painel} role="dialog" aria-modal="true" aria-label={titulo} tabIndex={-1} className={cx('lateral vidro-fosco text-tinta', alta ? 'alta' : 'solta')}>
        {topo ?? (
          <div className="flex items-center justify-between gap-4 pt-3.5 pr-3 pb-2 pl-5">
            <h2 className="titulo">{titulo}</h2>
            <Fechar aoFechar={aoFechar} />
          </div>
        )}
        <div className="sem-barra min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 pb-4">{children}</div>
      </section>
    </>,
    document.body,
  );
}

export const Fechar = ({ aoFechar, rotulo = 'Fechar' }: { aoFechar: () => void; rotulo?: string }) => (
  <button type="button" onClick={aoFechar} aria-label={rotulo} className="grid size-11 shrink-0 place-items-center rounded-full bg-realce text-tinta-2 active:scale-95">
    <X size={20} aria-hidden />
  </button>
);
