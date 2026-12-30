/**
 * Espelho do app no computador: a mesma página, dentro de um celular, no tamanho real da tela.
 * Só aparece quando a janela é larga; no celular o app abre direto.
 * Um app que também roda em outra tela, como a do carro, passa a lista em `telas`, e dá para trocar.
 */
import { useEffect, useState } from 'react';
import { Escolha } from './ui.tsx';

export interface TelaDoEspelho {
  id: string;
  nome: string;
  largura: number;
  altura: number;
  /** arredondado dos cantos da tela */
  canto: number;
  /** pode passar do tamanho real para ocupar a janela */
  crescer?: boolean;
}

const CELULAR: TelaDoEspelho = { id: 'celular', nome: 'Celular', largura: 384, altura: 832, canto: 36 };
const BORDA = 10;

export const pedeEspelho = () => window.self === window.top && window.innerWidth >= 720 && !new URLSearchParams(location.search).has('direto');

export function Espelho({ nome, telas = [CELULAR] }: { nome: string; telas?: TelaDoEspelho[] }) {
  const chave = `espelho:${nome}`;
  const [id, setId] = useState(() => (telas.length > 1 ? localStorage.getItem(chave) : null) ?? telas[0].id);
  const tela = telas.find((t) => t.id === id) ?? telas[0];
  const { largura, altura, canto, crescer } = tela;
  const varias = telas.length > 1;

  const medir = () => {
    const e = Math.min((window.innerHeight - (varias ? 100 : 32)) / (altura + BORDA * 2), (window.innerWidth - 32) / (largura + BORDA * 2));
    return crescer ? e : Math.min(1, e);
  };
  const [escala, setEscala] = useState(medir);
  useEffect(() => {
    const ajustar = () => setEscala(medir());
    ajustar();
    window.addEventListener('resize', ajustar);
    return () => window.removeEventListener('resize', ajustar);
  }, [tela]);

  return (
    <main className="grid min-h-dvh place-items-center content-center gap-3">
      <div className="luz" aria-hidden />
      {varias && (
        <div className="w-[300px]">
          <Escolha
            rotulo="Tela"
            valor={tela.id}
            opcoes={telas}
            aoMudar={(t) => {
              localStorage.setItem(chave, t);
              setId(t);
            }}
          />
        </div>
      )}
      <div style={{ width: (largura + BORDA * 2) * escala, height: (altura + BORDA * 2) * escala }}>
        <div className="origin-top-left overflow-hidden bg-black ring-1 ring-white/20" style={{ width: largura + BORDA * 2, height: altura + BORDA * 2, padding: BORDA, borderRadius: canto + BORDA, transform: `scale(${escala})` }}>
          <Quadro key={tela.id} nome={`${nome}, ${tela.id === 'celular' ? 'como no celular' : tela.nome.toLowerCase()}`} largura={largura} altura={altura} canto={canto} ampliada={escala} />
        </div>
      </div>
    </main>
  );
}

function Quadro({ nome, largura, altura, canto, ampliada }: { nome: string; largura: number; altura: number; canto: number; ampliada: number }) {
  // o endereço é decidido uma vez só: mudar depois recarregaria o app.
  // `nitidez` conta ao app que a tela está ampliada, para o que é desenhado em pontos não sair borrado
  const [src] = useState(() => `${location.pathname}?direto${ampliada > 1.05 ? `&nitidez=${(ampliada * window.devicePixelRatio).toFixed(2)}` : ''}${location.search.replace('?', '&')}${location.hash}`);
  return (
    <iframe
      title={nome}
      src={src}
      width={largura}
      height={altura}
      // a barra de rolagem do computador comeria a lateral; no celular ela não existe
      onLoad={(e) => e.currentTarget.contentDocument?.documentElement.classList.add('sem-barra')}
      className="block border-0 bg-fundo"
      style={{ borderRadius: canto }}
    />
  );
}
