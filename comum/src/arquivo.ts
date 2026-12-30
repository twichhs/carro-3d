/** Entrega um arquivo de texto para a pessoa guardar */
export function baixarArquivo(nome: string, texto: string, tipo = 'application/json') {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([texto], { type: tipo }));
  a.download = nome;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
}

/** No Android o mesmo arquivo aparece com tipos diferentes conforme o aplicativo que o salvou, então a lista é larga */
export const TIPOS_DE_BACKUP = '.json,application/json,application/octet-stream,text/plain';
export const TIPOS_DE_EXTRATO = '.csv,.txt,text/csv,text/comma-separated-values,application/csv,application/vnd.ms-excel,application/octet-stream,text/plain';

/** Lê um arquivo de texto. Bancos antigos ainda usam outra codificação de acentos. */
export async function lerArquivo(arquivo: File): Promise<string> {
  const bytes = await arquivo.arrayBuffer();
  const texto = new TextDecoder('utf-8').decode(bytes);
  return texto.includes('\ufffd') ? new TextDecoder('iso-8859-1').decode(bytes) : texto;
}
