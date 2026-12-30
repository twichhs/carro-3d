import { Component, type ReactNode } from 'react';
import { Botao } from './ui.tsx';

/** Se uma tela quebrar, mostra o que fazer em vez de deixar o app em branco. */
export class Protecao extends Component<{ children: ReactNode; aoExportar?: () => void }, { erro: Error | null }> {
  state = { erro: null as Error | null };

  static getDerivedStateFromError(erro: Error) {
    return { erro };
  }

  render() {
    if (!this.state.erro) return this.props.children;
    return (
      <main className="mx-auto grid max-w-[480px] gap-4 px-5 py-12">
        <h1 className="titulo">Esta tela parou de funcionar</h1>
        <p>Seus dados continuam guardados neste aparelho. Abra o app de novo; se repetir, {this.props.aoExportar && 'exporte um backup e '}mande esta mensagem para quem cuida do app:</p>
        <p className="vidro p-4 text-[14px] break-words">{this.state.erro.message}</p>
        <Botao
          onClick={() => {
            location.hash = '';
            location.reload();
          }}
        >
          Abrir de novo
        </Botao>
        {this.props.aoExportar && (
          <Botao tipo="contorno" onClick={this.props.aoExportar}>
            Exportar backup
          </Botao>
        )}
      </main>
    );
  }
}
