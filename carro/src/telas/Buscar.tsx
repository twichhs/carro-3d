/** Procura ruas, números e lugares enquanto a pessoa digita. Tudo no aparelho, sem internet. */
import { ArrowLeft, ChevronRight, Clock, MapPin, Route, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Fechar, Lateral } from '../componentes/Lateral.tsx';
import { ICONE, PERTO } from '../componentes/tipos.ts';
import { fecharJanela, irPara, irParaNome, lugaresPerto, planejarParadas, procurar, useEstado } from '../estado.ts';
import type { Achado, Tipo } from '../rota/busca.ts';
import { distancia } from '../rota/textos.ts';

/** Para quem abre o app pela primeira vez ter por onde começar */
const SUGESTOES = ['Parque Ibirapuera', 'Aeroporto de Congonhas', 'Mercado Municipal', 'Neo Química Arena'];

export function Buscar() {
  const recentes = useEstado((e) => e.prefs.recentes);
  const planejando = useEstado((e) => e.planejando);
  const [texto, setTexto] = useState('');
  const [tipo, setTipo] = useState<Tipo | null>(null);
  const [lista, setLista] = useState<Achado[] | null>(null);
  const campo = useRef<HTMLInputElement>(null);
  const vez = useRef(0);

  useEffect(() => {
    const esta = ++vez.current;
    if (!tipo && !texto.trim()) return setLista(null);
    // espera uma pausa na digitação; a resposta velha não passa na frente da nova
    const t = setTimeout(
      () => {
        void (tipo ? lugaresPerto(tipo) : procurar(texto)).then((l) => esta === vez.current && setLista(l));
      },
      tipo ? 0 : 70,
    );
    return () => clearTimeout(t);
  }, [texto, tipo]);

  const nomeTipo = PERTO.find((p) => p.tipo === tipo)?.nome;
  return (
    <Lateral
      titulo={planejando ? 'Adicionar lugar' : 'Para onde?'}
      alta
      aoFechar={fecharJanela}
      topo={
        <form
          className="flex items-center gap-2 p-3"
          onSubmit={(e) => {
            e.preventDefault();
            // a lista na tela pode ser de antes da última letra: procura de novo o que está escrito
            const esta = ++vez.current;
            void (tipo ? lugaresPerto(tipo) : procurar(texto)).then((l) => {
              if (esta !== vez.current) return;
              if (l[0] && !l[0].parecido) void irPara(l[0]);
              else if (texto.trim()) setLista(l);
            });
          }}
        >
          <span className="relative flex-1">
            <input
              ref={campo}
              autoFocus
              value={texto}
              onChange={(e) => {
                setTipo(null);
                setTexto(e.target.value);
              }}
              placeholder={planejando ? 'Adicionar rua ou lugar' : 'Rua, número ou lugar'}
              aria-label="Rua, número ou lugar"
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
              enterKeyHint="search"
              className="min-h-13 w-full rounded-2xl border border-linha-forte bg-fundo/45 pr-11 pl-4 text-[17px] text-tinta placeholder:text-tinta-3 focus:border-azul focus:ring-3 focus:ring-azul/20 focus:outline-none"
            />
            {texto && (
              <button
                type="button"
                aria-label="Limpar"
                onClick={() => {
                  setTexto('');
                  campo.current?.focus();
                }}
                className="absolute inset-y-0 right-0 grid w-11 place-items-center text-tinta-3"
              >
                <X size={18} aria-hidden />
              </button>
            )}
          </span>
          <Fechar aoFechar={fecharJanela} />
        </form>
      }
    >
      {tipo && (
        <button type="button" onClick={() => setTipo(null)} className="flex min-h-11 items-center gap-2 px-2 font-medium text-azul">
          <ArrowLeft size={18} aria-hidden />
          {nomeTipo} por perto
        </button>
      )}
      {lista ? (
        lista.length ? (
          <ul>
            {lista[0].parecido && <li className="px-2 pt-1 pb-2 text-[14px] leading-5 text-tinta-2">Não achei exatamente isso. O mais parecido:</li>}
            {lista.map((a, i) => (
              <Linha key={`${a.nome}${a.x}${i}`} Icone={ICONE[a.tipo]} nome={a.nome} onde={a.onde} lado={distancia(a.dist)} aoTocar={() => void irPara(a)} />
            ))}
          </ul>
        ) : (
          <p className="px-2 py-3 text-tinta-2">Este lugar não está no mapa do app, que funciona sem internet. Tente a rua e o número.</p>
        )
      ) : (
        <>
          <div className="grid grid-cols-3 gap-2 px-1 pt-1 pb-3">
            {PERTO.map(({ tipo: t, nome }) => {
              const Icone = ICONE[t];
              return (
                <button key={t} type="button" onClick={() => setTipo(t)} className="vidro grid min-h-[72px] place-items-center content-center gap-1.5 rounded-2xl text-[13px] font-medium active:scale-[0.97]">
                  <Icone size={21} strokeWidth={1.8} className="text-azul" aria-hidden />
                  {nome}
                </button>
              );
            })}
          </div>
          {!planejando && (
            <button type="button" onClick={planejarParadas} className="mb-2 flex min-h-13 w-full items-center gap-3 rounded-2xl bg-realce px-3 text-left font-medium active:bg-realce-2">
              <Route size={20} strokeWidth={1.8} className="text-azul" aria-hidden />
              <span className="flex-1">Viagem com paradas</span>
              <ChevronRight size={18} className="text-tinta-3" aria-hidden />
            </button>
          )}
          <h3 className="px-2 pt-1 pb-0.5 text-[14px] font-medium text-tinta-2">{recentes.length ? 'Recentes' : 'Para experimentar'}</h3>
          <ul>
            {recentes.length
              ? recentes.map((d) => <Linha key={`${d.nome}${d.x}`} Icone={Clock} nome={d.nome} onde={d.onde} aoTocar={() => void irPara(d)} />)
              : SUGESTOES.map((s) => <Linha key={s} Icone={MapPin} nome={s} aoTocar={() => void irParaNome(s)} />)}
          </ul>
        </>
      )}
    </Lateral>
  );
}

function Linha({ Icone, nome, onde, lado, aoTocar }: { Icone: typeof Clock; nome: string; onde?: string; lado?: string; aoTocar: () => void }) {
  return (
    <li>
      <button type="button" onClick={aoTocar} className="flex min-h-14 w-full items-center gap-3 rounded-2xl px-2 py-1.5 text-left hover:bg-realce active:bg-realce">
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-realce text-tinta-2">
          <Icone size={19} strokeWidth={1.8} aria-hidden />
        </span>
        <span className="min-w-0 flex-1">
          <span className="line-clamp-2 leading-5 font-medium">{nome}</span>
          {onde && <span className="block truncate text-[13px] leading-[18px] text-tinta-3">{onde}</span>}
        </span>
        {lado && <span className="shrink-0 text-[13px] tabular-nums text-tinta-2">{lado}</span>}
      </button>
    </li>
  );
}
