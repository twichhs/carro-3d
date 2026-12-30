import '@fontsource-variable/inter/opsz.css';
import './index.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Espelho, pedeEspelho } from 'comum/Espelho.tsx';
import { Protecao } from 'comum/Protecao.tsx';
import { carro, celular } from './nativo.ts';

const raiz = createRoot(document.getElementById('raiz')!);

if (pedeEspelho()) {
  raiz.render(
    <Espelho
      nome="Carro"
      telas={[
        { id: 'carro', nome: 'Tela do carro', largura: 800, altura: 480, canto: 18, crescer: true },
        { id: 'celular', nome: 'Celular', largura: 384, altura: 832, canto: 36 },
      ]}
    />,
  );
} else {
  // o mapa só começa a carregar dentro da tela, e não na moldura em volta dela
  void import('./App.tsx').then(async ({ App }) => {
    if (celular) await (await import('./estado.ts')).ligarNoCelular();
    raiz.render(
      <StrictMode>
        <Protecao>
          <App />
        </Protecao>
      </StrictMode>,
    );
    if (carro) (await import('./telaDoCarro.ts')).ligarNaTelaDoCarro();
  });
}
