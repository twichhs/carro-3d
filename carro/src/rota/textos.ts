/** Como o app fala: distância, tempo e manobras em português. */
import type { Manobra } from './montar.ts';

const MASCULINAS = new Set(['viaduto', 'túnel', 'largo', 'elevado', 'acesso', 'parque', 'complexo', 'corredor', 'boulevard', 'bulevar', 'caminho', 'beco', 'rodoanel', 'pátio', 'anel', 'retorno', 'trevo', 'ramo', 'terminal', 'passeio', 'calçadão', 'jardim', 'pontilhão', 'mergulhão', 'contorno', 'minhocão']);
const FEMININAS = new Set(['rua', 'avenida', 'alameda', 'praça', 'rodovia', 'estrada', 'marginal', 'ponte', 'travessa', 'via', 'viela', 'passagem', 'ladeira', 'vila', 'rampa', 'servidão', 'radial', 'interligação', 'saída', 'alça', 'esplanada', 'ligação', 'pista']);

/** "na Avenida Paulista", "no Viaduto do Chá" */
export function naRua(nome: string): string {
  const p = nome.split(' ')[0].toLowerCase();
  return `${MASCULINAS.has(p) ? 'no' : FEMININAS.has(p) ? 'na' : 'em'} ${nome}`;
}

/** "a Avenida Paulista", "o Viaduto do Chá" */
export function aRua(nome: string): string {
  const p = nome.split(' ')[0].toLowerCase();
  return `${MASCULINAS.has(p) ? 'o ' : FEMININAS.has(p) ? 'a ' : ''}${nome}`;
}

/** Arredonda como a gente fala: 1,2 km, 300 m, 40 m */
export function distancia(m: number): string {
  if (m >= 9950) return `${Math.round(m / 1000)} km`;
  if (m >= 950) return `${(m / 1000).toFixed(1).replace('.', ',')} km`;
  if (m >= 300) return `${Math.round(m / 50) * 50} m`;
  return `${Math.max(0, Math.round(m / 10) * 10)} m`;
}

export function duracao(seg: number): string {
  const min = Math.max(1, Math.round(seg / 60));
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  return min % 60 ? `${h} h ${min % 60} min` : `${h} h`;
}

export const horario = (d: Date) => d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });

export function haQuanto(quando: number, agora = Date.now()): string {
  const min = Math.round((agora - quando) / 60_000);
  if (min < 1) return 'agora mesmo';
  if (min < 60) return `há ${min} min`;
  if (min < 24 * 60) return `há ${Math.round(min / 60)} h`;
  const d = Math.round(min / 60 / 24);
  return `há ${d} ${d > 1 ? 'dias' : 'dia'}`;
}

const ORDINAIS = ['', '1ª', '2ª', '3ª', '4ª', '5ª', '6ª', '7ª', '8ª', '9ª'];

/** O que fazer, sem dizer onde: cabe numa linha */
export function acao(m: Manobra): string {
  const lado = m.lado < 0 ? 'à esquerda' : 'à direita';
  switch (m.tipo) {
    case 'vire':
      return `Vire ${lado}`;
    case 'forte':
      return `Curva fechada ${lado}`;
    case 'leve':
      return `Curva leve ${lado}`;
    case 'mantenha':
      return `Mantenha-se ${lado}`;
    case 'saida':
      return `Pegue a saída ${lado}`;
    case 'retorno':
      return 'Faça o retorno';
    case 'rotatoria':
      return `Na rotatória, pegue a ${ORDINAIS[m.saida] ?? `${m.saida}ª`} saída`;
    case 'parada':
      return m.lado ? `Sua parada fica ${lado}` : 'Sua parada';
    case 'chegada':
      return m.lado ? `Seu destino fica ${lado}` : 'Você chegou';
  }
}

/** A frase inteira, para a lista de passos e para a voz */
export function frase(m: Manobra): string {
  if (m.tipo === 'chegada' || m.tipo === 'parada') return acao(m);
  if (m.placa) return `${acao(m)}, sentido ${m.placa}`;
  if (!m.para) return acao(m);
  return m.tipo === 'rotatoria' || m.tipo === 'saida' ? `${acao(m)} para ${aRua(m.para)}` : `${acao(m)} ${naRua(m.para)}`;
}
