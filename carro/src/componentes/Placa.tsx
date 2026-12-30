import { cx } from 'comum/ui.tsx';

/** A placa brasileira de velocidade máxima */
export function Placa({ limite, className, alerta }: { limite: number; className?: string; alerta?: boolean }) {
  return (
    <span role="img" aria-label={limite ? `Limite de ${limite} km/h` : 'Limite desconhecido'} className={cx('placa', alerta && 'placa-alerta', className)}>
      {limite || '?'}
    </span>
  );
}
