/** O número de uma parada, na cor do trecho que leva até ela. Sem número é o destino. */
import { Flag } from 'lucide-react';
import { cx } from 'comum/ui.tsx';
import { corDoTrecho } from '../mundo/cores.ts';

export const Ponto = ({ i, fim, className }: { i: number; fim?: boolean; className?: string }) => (
  <span className={cx('grid size-[1.6em] shrink-0 place-items-center rounded-full font-semibold tabular-nums text-white', className)} style={{ background: corDoTrecho(i) }}>
    {fim ? <Flag className="size-[0.95em]" aria-label="Destino" /> : i + 1}
  </span>
);
