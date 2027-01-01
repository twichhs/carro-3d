/** O desenho da próxima manobra. A ponta da seta segue o ângulo de verdade da esquina. */
import type { Manobra } from '../rota/montar.ts';

const G = Math.PI / 180;

/** haste que sobe, dobra em P e termina apontando para o ângulo `a` (0 = em frente, positivo à direita) */
function dobra(a: number, px: number, py: number, base: number, comp: number, raio: number, farpa = 11) {
  const [dx, dy] = [Math.sin(a), -Math.cos(a)];
  const [x, y] = [px + dx * comp, py + dy * comp];
  const ponta = (lado: number) => {
    const b = a + lado * 143 * G;
    return `${x + Math.sin(b) * farpa} ${y - Math.cos(b) * farpa}`;
  };
  return { haste: `M${px} ${base}V${py + raio}Q${px} ${py} ${px + dx * raio} ${py + dy * raio}L${x} ${y}`, ponta: `M${ponta(-1)}L${x} ${y}L${ponta(1)}` };
}

const traco = { fill: 'none', stroke: 'currentColor', strokeLinecap: 'round', strokeLinejoin: 'round' } as const;

export function Seta({ manobra: m, className }: { manobra: Manobra; className?: string }) {
  const limite = (v: number, max: number) => Math.max(-max, Math.min(max, v));
  let desenho;
  if (m.tipo === 'chegada' || m.tipo === 'parada') {
    desenho = (
      <>
        <path d="M24 44C21 35 10 30 10 19a14 14 0 0 1 28 0c0 11-11 16-14 25Z" {...traco} strokeWidth={4.6} />
        <circle cx="24" cy="19" r="4.6" fill="currentColor" />
      </>
    );
  } else if (m.tipo === 'retorno') {
    // o carro anda pela direita, então o retorno é para a esquerda
    const s = m.lado > 0 ? 'matrix(-1 0 0 1 48 0)' : undefined;
    desenho = <path transform={s} d="M34 43V18a10 10 0 0 0-20 0v15M5.5 25.5 14 34l8.5-8.5" {...traco} strokeWidth={5.4} />;
  } else if (m.tipo === 'rotatoria') {
    const a = limite(m.angulo, 165 * G);
    const [cx, cy, r] = [24, 23, 9.5];
    // no Brasil a rotatória gira para a esquerda: do fundo, pela direita, até a saída
    const [sx, sy] = [cx + Math.sin(a) * r, cy - Math.cos(a) * r];
    const volta = Math.PI - a; // quanto se anda no círculo
    const [tx, ty] = [cx + Math.sin(a) * 20, cy - Math.cos(a) * 20];
    const p = (l: number) => `${tx + Math.sin(a + l * 143 * G) * 8.5} ${ty - Math.cos(a + l * 143 * G) * 8.5}`;
    desenho = (
      <>
        <circle cx={cx} cy={cy} r={r} {...traco} strokeWidth={4.2} opacity={0.3} />
        <path d={`M${cx} 45V${cy + r}A${r} ${r} 0 ${volta > Math.PI ? 1 : 0} 0 ${sx} ${sy}L${tx} ${ty}`} {...traco} strokeWidth={5} />
        <path d={`M${p(-1)}L${tx} ${ty}L${p(1)}`} {...traco} strokeWidth={5} />
      </>
    );
  } else if (m.tipo === 'mantenha' || m.tipo === 'saida') {
    const certo = dobra(m.lado * 34 * G, 24 - m.lado * 3, 28, 44, 22, 7);
    const outro = dobra(-m.lado * 20 * G, 24 - m.lado * 3, 28, 44, 21, 7);
    desenho = (
      <>
        <path d={outro.haste} {...traco} strokeWidth={5} opacity={0.3} />
        <path d={certo.haste} {...traco} strokeWidth={5.4} />
        <path d={certo.ponta} {...traco} strokeWidth={5.4} />
      </>
    );
  } else {
    const a = limite(Math.abs(m.angulo) < 28 * G ? m.lado * 28 * G : m.angulo, 125 * G);
    // curva fechada: abre mais para os lados, senão a ponta cai em cima da haste
    const fechada = Math.cos(a) < -0.2;
    const d = dobra(a, 24 - Math.sin(a) * (fechada ? 12 : 9), fechada ? 14 : 22, 44, Math.abs(a) > 60 * G ? 20 : 17, 6.5, fechada ? 9.5 : 11);
    desenho = (
      <>
        <path d={d.haste} {...traco} strokeWidth={5.4} />
        <path d={d.ponta} {...traco} strokeWidth={5.4} />
      </>
    );
  }
  return (
    <svg viewBox="0 0 48 48" className={className} aria-hidden>
      {desenho}
    </svg>
  );
}
