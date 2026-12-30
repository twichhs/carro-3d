/**
 * Todo valor é guardado em CENTAVOS, como número inteiro.
 * Assim 0,10 + 0,20 dá exatamente 0,30, sem as sobras dos números quebrados.
 */
export type Centavos = number;

const formato = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const formatoInteiro = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 });

/** O sinal de menos tipográfico, do mesmo tamanho do "+" */
export const MENOS = '−';

/** 123456 → "1.234,56" (sem sinal) */
export const reais = (c: Centavos) => formato.format(Math.abs(c) / 100);

/** −13749 → "−R$ 137,49". O espaço é do tipo que não quebra, para o R$ não ficar sozinho no fim da linha */
export const emReais = (c: Centavos) => `${c < 0 ? MENOS : ''}R$\u00a0${reais(c)}`;

/** −13749 → "− 137,49" e 13749 → "+ 137,49" */
export const comSinal = (c: Centavos) => (c === 0 ? '0,00' : `${c < 0 ? MENOS : '+'} ${reais(c)}`);

/** Valor curto para gráfico: "1.329" ou "−137" */
export const curto = (c: Centavos) => `${c < 0 ? MENOS : ''}${formatoInteiro.format(Math.abs(Math.trunc(c / 100)))}`;

/** Separa o que vai grande do que vai pequeno: { inteiro: "137", centavos: "49" } */
export function partesDoValor(c: Centavos) {
  const [inteiro, centavos] = reais(c).split(',');
  return { negativo: c < 0, inteiro, centavos };
}

/** Lê o que a pessoa digita da direita para a esquerda, como na maquininha: "4500" → 45,00 */
export function digitosParaCentavos(texto: string, maximo = 9): Centavos {
  const digitos = texto.replace(/\D/g, '').replace(/^0+/, '').slice(0, maximo);
  return digitos ? Number(digitos) : 0;
}

/** Lê um valor escrito por banco ou planilha: "1.234,56", "1234.56", "R$ 50", "(12,00)" */
export function lerDinheiro(texto: string): Centavos | null {
  let s = texto.trim().replace(/[R$\s\u00a0]/g, '').replace(/−/g, '-');
  if (!s) return null;
  const negativo = s.startsWith('-') || (s.startsWith('(') && s.endsWith(')'));
  s = s.replace(/[()+-]/g, '');
  if (!/^[\d.,]+$/.test(s)) return null;
  const virgula = s.lastIndexOf(',');
  const ponto = s.lastIndexOf('.');
  if (virgula >= 0 && ponto >= 0) s = virgula > ponto ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
  else if (virgula >= 0) s = s.replace(/\./g, '').replace(',', '.');
  else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
  const v = Number(s);
  if (!Number.isFinite(v)) return null;
  const c = Math.round(v * 100);
  return negativo ? -c : c;
}
