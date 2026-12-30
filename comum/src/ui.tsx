/** Peças de tela usadas por todos os apps. As cores e o vidro vêm de tema.css. */
import { ChevronDown, X } from 'lucide-react';
import { useEffect, useId, useLayoutEffect, useRef, useState, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type RefObject, type SelectHTMLAttributes } from 'react';
import { createPortal } from 'react-dom';
import { digitosParaCentavos, reais, type Centavos } from './dinheiro.ts';

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ');

/* ---------- botões ---------- */

const TIPOS = {
  principal: 'botao-aceso',
  entrou: 'border border-verde/35 bg-verde/12 text-verde',
  saiu: 'border border-vermelha/35 bg-vermelha/12 text-vermelha',
  contorno: 'border border-linha-forte bg-realce text-tinta',
  suave: 'border border-azul/35 bg-azul/8 text-azul',
  perigo: 'bg-vermelha/12 text-vermelha',
  texto: 'text-azul',
};
const TAMANHOS = { normal: 'min-h-12 px-5 text-[15px]', grande: 'min-h-13 px-5 text-[16px]', pequeno: 'min-h-10 px-3.5 text-[14px]' };

export function Botao({ tipo = 'principal', tamanho = 'normal', largo, className, ...resto }: ButtonHTMLAttributes<HTMLButtonElement> & { tipo?: keyof typeof TIPOS; tamanho?: keyof typeof TAMANHOS; largo?: boolean }) {
  return (
    <button
      type="button"
      className={cx(
        'inline-flex items-center justify-center gap-2 font-semibold transition-transform active:scale-[0.98] disabled:opacity-40 disabled:active:scale-100',
        tipo === 'texto' ? 'min-h-11 text-left text-[15px]' : cx('rounded-[14px]', TAMANHOS[tamanho]),
        largo && 'w-full',
        TIPOS[tipo],
        className,
      )}
      {...resto}
    />
  );
}

/** Botão redondo de vidro, só com um símbolo */
export function BotaoRedondo({ className, ...resto }: ButtonHTMLAttributes<HTMLButtonElement> & { 'aria-label': string }) {
  return <button type="button" className={cx('vidro grid size-11 shrink-0 place-items-center rounded-full text-tinta-2 transition-transform active:scale-95 disabled:opacity-35 disabled:active:scale-100', className)} {...resto} />;
}

/** Botão que abre a escolha de arquivo do aparelho */
export function BotaoArquivo({ tipos, aoEscolher, children }: { tipos: string; aoEscolher: (arquivo: File) => void; children: ReactNode }) {
  return (
    <label className="inline-flex min-h-12 cursor-pointer items-center justify-center rounded-[14px] border border-linha-forte bg-realce px-5 text-[15px] font-semibold focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-azul">
      {children}
      <input
        type="file"
        accept={tipos}
        className="sr-only"
        onChange={(e) => {
          const arquivo = e.target.files?.[0];
          e.target.value = ''; // permite escolher o mesmo arquivo de novo
          if (arquivo) aoEscolher(arquivo);
        }}
      />
    </label>
  );
}

/** Barra de vidro que flutua embaixo da tela */
export const BarraFlutuante = ({ className, children }: { className: string; children: ReactNode }) => (
  <>
    <div className="nevoa" aria-hidden />
    <div className="pointer-events-none fixed inset-x-0 bottom-0 z-40 px-3 pb-[calc(10px+env(safe-area-inset-bottom))]">
      <div className={cx('vidro-fosco pointer-events-auto mx-auto max-w-[456px] rounded-[24px]', className)}>{children}</div>
    </div>
  </>
);

/* ---------- folha que sobe de baixo ---------- */

/** O que toda janela por cima da tela precisa: Esc fecha, Tab não escapa, a página não rola e o foco volta */
export function useJanela(janela: RefObject<HTMLElement | null>, aoFechar: () => void) {
  const fechar = useRef(aoFechar);
  fechar.current = aoFechar;
  // guardado antes de a janela aparecer, porque o primeiro campo dela já puxa o foco
  const [antes] = useState(() => document.activeElement as HTMLElement | null);

  useEffect(() => {
    const p = janela.current!;
    if (!p.contains(document.activeElement)) p.focus({ preventScroll: true });
    const tecla = (e: KeyboardEvent) => {
      // com duas janelas abertas, só a de cima responde
      if ([...document.querySelectorAll('[role=dialog]')].at(-1) !== p) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        fechar.current();
      }
      if (e.key !== 'Tab') return;
      const focaveis = [...p.querySelectorAll<HTMLElement>('button, input, select, textarea, a[href], [tabindex="0"]')].filter((x) => !x.hasAttribute('disabled') && x.offsetParent !== null);
      const [primeiro, ultimo] = [focaveis[0], focaveis.at(-1)];
      if (e.shiftKey && (document.activeElement === primeiro || document.activeElement === p)) {
        e.preventDefault();
        ultimo?.focus();
      } else if (!e.shiftKey && document.activeElement === ultimo) {
        e.preventDefault();
        primeiro?.focus();
      }
    };
    document.addEventListener('keydown', tecla);
    const rolagem = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', tecla);
      document.body.style.overflow = rolagem;
      antes?.focus?.({ preventScroll: true });
    };
  }, []);
}

export function Folha({ titulo, aoFechar, children }: { titulo: string; aoFechar: () => void; children: ReactNode }) {
  const painel = useRef<HTMLElement>(null);
  useJanela(painel, aoFechar);
  return createPortal(
    <div className="fixed inset-0 z-50 flex flex-col justify-end">
      <div className="folha-fundo absolute inset-0" onClick={aoFechar} aria-hidden />
      <section ref={painel} role="dialog" aria-modal="true" aria-label={titulo} tabIndex={-1} className="folha vidro-fosco relative mx-auto flex max-h-[92dvh] w-full max-w-[480px] flex-col rounded-t-[26px] border-b-0 pb-[env(safe-area-inset-bottom)] text-tinta outline-none">
        <div className="flex items-center justify-between gap-4 pt-3.5 pr-3 pb-3 pl-5">
          <h2 className="titulo">{titulo}</h2>
          <button type="button" onClick={aoFechar} aria-label="Fechar" className="grid size-10 shrink-0 place-items-center rounded-full bg-realce text-tinta-2">
            <X size={19} aria-hidden />
          </button>
        </div>
        {/* scroll-pb: o campo em que se escreve para acima do botão do fim, e não atrás dele, quando o teclado abre */}
        <div className="grid min-h-0 scroll-pb-24 grid-cols-1 content-start gap-5 overflow-y-auto overscroll-contain px-5 pt-1 pb-6">{children}</div>
      </section>
    </div>,
    document.body,
  );
}

/* ---------- campos ---------- */

export const Rotulo = ({ children }: { children: ReactNode }) => <p className="text-[14px] leading-5 font-medium text-tinta-2">{children}</p>;

export function Campo({ rotulo, ajuda, children }: { rotulo: string; ajuda?: ReactNode; children: (id: string) => ReactNode }) {
  const id = useId();
  return (
    <div className="grid gap-1.5">
      <label htmlFor={id} className="text-[14px] leading-5 font-medium text-tinta-2">
        {rotulo}
      </label>
      {children(id)}
      {ajuda && <p className="text-[13px] leading-[19px] text-tinta-3">{ajuda}</p>}
    </div>
  );
}

const estiloCampo = 'rounded-[14px] border border-linha-forte bg-fundo/45';
// a letra do campo tem 16px porque, com menos que isso, o celular aproxima a tela sozinho ao tocar
export const estiloEntrada = cx(estiloCampo, 'min-h-12 w-full px-3.5 text-[16px] text-tinta placeholder:text-tinta-3 focus:border-azul focus:ring-3 focus:ring-azul/20 focus:outline-none');

export function Entrada(props: InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={cx(estiloEntrada, props.className)} />;
}

export function Selecao(props: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <span className="relative block">
      <select {...props} className={cx(estiloEntrada, 'appearance-none pr-11 [&>option]:bg-folha')} />
      <ChevronDown size={19} aria-hidden className="pointer-events-none absolute top-3.5 right-3.5 text-tinta-3" />
    </span>
  );
}

/** Digita como na maquininha: os números entram pela direita, sem precisar de vírgula. `solta` tira a moldura, para usar dentro de uma lista. */
export function EntradaDinheiro({ valor, aoMudar, grande, negativo, solta, className, ...resto }: Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'> & { valor: Centavos; aoMudar: (v: Centavos) => void; grande?: boolean; negativo?: boolean; solta?: boolean }) {
  const ref = useRef<HTMLInputElement>(null);
  const texto = valor ? reais(valor) : '';
  useLayoutEffect(() => {
    const el = ref.current;
    if (el && document.activeElement === el) el.setSelectionRange(el.value.length, el.value.length);
  }, [texto]);
  return (
    <div className={cx('flex', solta ? 'items-center gap-1' : cx(estiloCampo, 'gap-2 focus-within:border-azul focus-within:ring-3 focus-within:ring-azul/20', grande ? 'items-baseline px-4 pt-2 pb-2.5' : 'min-h-12 items-center px-3.5'), className)}>
      <span className={cx('shrink-0 text-tinta-3', grande ? 'text-[20px]' : 'text-[16px]')}>{negativo ? '− R$' : 'R$'}</span>
      <input
        ref={ref}
        value={texto}
        onChange={(e) => aoMudar(digitosParaCentavos(e.target.value))}
        placeholder="0,00"
        inputMode="numeric"
        autoComplete="off"
        {...resto}
        className={cx('w-full min-w-0 bg-transparent outline-none', solta ? 'text-right placeholder:text-tinta-3' : 'placeholder:text-tinta-3/60', grande ? 'numero text-[42px]' : 'text-[16px] tabular-nums')}
      />
    </div>
  );
}

/** Poucas opções lado a lado. `compacta` é a versão do cabeçalho. */
export function Escolha<T extends string>({ valor, opcoes, aoMudar, rotulo, mostrarRotulo, compacta }: { valor: T; opcoes: { id: T; nome: string }[]; aoMudar: (v: T) => void; rotulo: string; mostrarRotulo?: boolean; compacta?: boolean }) {
  if (mostrarRotulo)
    return (
      <div className="grid gap-1.5">
        <Rotulo>{rotulo}</Rotulo>
        <Escolha valor={valor} opcoes={opcoes} aoMudar={aoMudar} rotulo={rotulo} />
      </div>
    );
  return (
    <div role="radiogroup" aria-label={rotulo} className={cx('flex border border-linha bg-fundo/45', compacta ? 'rounded-xl p-[3px]' : 'rounded-[14px] p-1')}>
      {opcoes.map((o) => (
        <button
          key={o.id}
          type="button"
          role="radio"
          aria-checked={valor === o.id}
          onClick={() => aoMudar(o.id)}
          className={cx(
            'flex-auto font-medium transition-colors',
            compacta ? 'min-h-8 rounded-[9px] px-2.5 text-[13px]' : 'min-h-10 rounded-[10px] px-2 text-[14px] leading-[18px]',
            valor === o.id ? 'bg-realce-2 text-tinta shadow-[inset_0_1px_0_var(--reflexo)]' : 'text-tinta-2',
          )}
        >
          {o.nome}
        </button>
      ))}
    </div>
  );
}

/** Opções soltas, para quando são muitas ou têm um símbolo junto */
export function Fichas<T extends string>({ valor, opcoes, aoMudar, rotulo, rolar }: { valor: T | null; opcoes: { id: T; nome: string; marca?: ReactNode }[]; aoMudar: (v: T) => void; rotulo: string; rolar?: boolean }) {
  return (
    <div role="radiogroup" aria-label={rotulo} className={cx('flex gap-2', rolar ? 'sem-barra -mx-5 overflow-x-auto px-5' : 'flex-wrap')}>
      {opcoes.map((o) => (
        <button
          key={o.id}
          type="button"
          role="radio"
          aria-checked={valor === o.id}
          onClick={() => aoMudar(o.id)}
          className={cx(
            'inline-flex min-h-10 shrink-0 items-center gap-2 rounded-full border px-3.5 text-[14px] font-medium whitespace-nowrap transition-colors',
            valor === o.id ? 'border-azul bg-azul/16 text-tinta' : 'border-linha-forte bg-realce text-tinta-2',
          )}
        >
          {o.marca}
          {o.nome}
        </button>
      ))}
    </div>
  );
}

export function Interruptor({ ligado, aoMudar, rotulo, ajuda }: { ligado: boolean; aoMudar: (v: boolean) => void; rotulo: string; ajuda?: string }) {
  return (
    <button type="button" role="switch" aria-checked={ligado} onClick={() => aoMudar(!ligado)} className="flex min-h-12 w-full items-center justify-between gap-4 py-2 text-left">
      <span>
        <span className="block font-medium">{rotulo}</span>
        {ajuda && <span className="block text-[13px] leading-[19px] text-tinta-3">{ajuda}</span>}
      </span>
      <span className={cx('relative h-7 w-12 shrink-0 rounded-full border transition-colors', ligado ? 'border-transparent bg-azul-forte' : 'border-linha-forte bg-realce-2')}>
        <span className={cx('absolute top-[3px] left-[3px] size-5 rounded-full bg-white shadow-sm transition-transform', ligado && 'translate-x-5')} />
      </span>
    </button>
  );
}

/* ---------- aviso com desfazer ---------- */

export interface AvisoNaTela {
  id: number;
  texto: string;
  desfazer?: () => void;
}

/** `lugar` é uma classe do próprio app, para quando embaixo da tela não serve */
export function Aviso({ aviso, aoSair, acima, lugar }: { aviso: AvisoNaTela | null; aoSair: () => void; acima?: boolean; lugar?: string }) {
  const sair = useRef(aoSair);
  sair.current = aoSair;
  useEffect(() => {
    if (!aviso) return;
    const t = setTimeout(() => sair.current(), aviso.desfazer ? 7000 : 4000);
    return () => clearTimeout(t);
  }, [aviso?.id]);
  return (
    <div role="status" className={cx('pointer-events-none fixed inset-x-0 z-[60] mx-auto flex max-w-[480px] justify-center px-4', lugar ?? (acima ? 'bottom-[calc(94px+env(safe-area-inset-bottom))]' : 'bottom-[calc(20px+env(safe-area-inset-bottom))]'))}>
      {aviso && (
        <div key={aviso.id} className="aviso vidro-fosco pointer-events-auto flex min-h-12 w-full items-center justify-between gap-3 rounded-2xl pr-1.5 pl-4">
          <span className="py-3 text-[14px] leading-5">{aviso.texto}</span>
          {aviso.desfazer && (
            <button
              type="button"
              className="min-h-11 shrink-0 rounded-xl px-3 text-[14px] font-semibold text-azul"
              onClick={() => {
                aviso.desfazer!();
                sair.current();
              }}
            >
              Desfazer
            </button>
          )}
        </div>
      )}
    </div>
  );
}
