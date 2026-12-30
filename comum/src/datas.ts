/** Data no formato AAAA-MM-DD */
export type DataISO = string;
/** Mês no formato AAAA-MM */
export type Mes = string;

const dois = (n: number) => String(n).padStart(2, '0');

export const dataISO = (ano: number, mes: number, dia: number): DataISO => `${ano}-${dois(mes)}-${dois(dia)}`;

export function partesData(iso: DataISO) {
  const [ano, mes, dia] = iso.split('-').map(Number);
  return { ano, mes, dia };
}

export function partesMes(mes: Mes) {
  const [ano, m] = mes.split('-').map(Number);
  return { ano, mes: m };
}

export const mesDe = (iso: DataISO): Mes => iso.slice(0, 7);

export function somaMeses(mes: Mes, n: number): Mes {
  const p = partesMes(mes);
  const total = p.ano * 12 + (p.mes - 1) + n;
  return `${Math.floor(total / 12)}-${dois((total % 12) + 1)}`;
}

/** Quantos meses separam `de` e `ate` (negativo se `ate` vem antes) */
export function difMeses(de: Mes, ate: Mes): number {
  const a = partesMes(de);
  const b = partesMes(ate);
  return (b.ano - a.ano) * 12 + (b.mes - a.mes);
}

/** Lista de meses de `de` até `ate`, incluindo os dois */
export function mesesEntre(de: Mes, ate: Mes): Mes[] {
  const n = difMeses(de, ate);
  return n < 0 ? [] : Array.from({ length: n + 1 }, (_, i) => somaMeses(de, i));
}

export function diasNoMes(mes: Mes): number {
  const p = partesMes(mes);
  return new Date(Date.UTC(p.ano, p.mes, 0)).getUTCDate();
}

/** O dia `dia` do mês, limitado ao último dia (31 em fevereiro vira 28 ou 29) */
export function diaNoMes(mes: Mes, dia: number): DataISO {
  const p = partesMes(mes);
  return dataISO(p.ano, p.mes, Math.min(Math.max(1, dia), diasNoMes(mes)));
}

const paraUTC = (iso: DataISO) => {
  const p = partesData(iso);
  return Date.UTC(p.ano, p.mes - 1, p.dia);
};

export function somaDias(iso: DataISO, n: number): DataISO {
  const d = new Date(paraUTC(iso) + n * 86400000);
  return dataISO(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
}

export const difDias = (de: DataISO, ate: DataISO) => Math.round((paraUTC(ate) - paraUTC(de)) / 86400000);

/** 0 = domingo … 6 = sábado */
export const diaDaSemana = (iso: DataISO) => new Date(paraUTC(iso)).getUTCDay();

export function hojeISO(): DataISO {
  const d = new Date();
  return dataISO(d.getFullYear(), d.getMonth() + 1, d.getDate());
}

/** Domingo de Páscoa (algoritmo de Meeus/Jones/Butcher) */
export function pascoa(ano: number): DataISO {
  const a = ano % 19;
  const b = Math.floor(ano / 100);
  const c = ano % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const soma = h + l - 7 * m + 114;
  return dataISO(ano, Math.floor(soma / 31), (soma % 31) + 1);
}

const cacheFeriados = new Map<number, Set<DataISO>>();

/** Feriados nacionais e dias sem expediente bancário (Carnaval e Corpus Christi) */
export function feriados(ano: number): Set<DataISO> {
  const pronto = cacheFeriados.get(ano);
  if (pronto) return pronto;
  const fixos = ['01-01', '04-21', '05-01', '09-07', '10-12', '11-02', '11-15', '11-20', '12-25'];
  const dias = new Set<DataISO>(fixos.map((md) => `${ano}-${md}`));
  const p = pascoa(ano);
  for (const n of [-48, -47, -2, 60]) dias.add(somaDias(p, n));
  cacheFeriados.set(ano, dias);
  return dias;
}

export function ehDiaUtil(iso: DataISO, sabadoConta = false): boolean {
  const s = diaDaSemana(iso);
  if (s === 0 || feriados(partesData(iso).ano).has(iso)) return false;
  return s !== 6 || sabadoConta;
}

/** O N-ésimo dia útil do mês (ex.: 5º dia útil, dia do salário) */
export function enesimoDiaUtil(mes: Mes, n: number, sabadoConta = false): DataISO {
  const ultimo = diasNoMes(mes);
  let conta = 0;
  for (let dia = 1; dia <= ultimo; dia++) {
    const iso = diaNoMes(mes, dia);
    if (ehDiaUtil(iso, sabadoConta) && ++conta === n) return iso;
  }
  return diaNoMes(mes, ultimo);
}

export function proximoDiaUtil(iso: DataISO): DataISO {
  let dia = iso;
  for (let i = 0; i < 10 && !ehDiaUtil(dia); i++) dia = somaDias(dia, 1);
  return dia;
}

/* ---------- textos ---------- */

export const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const DIAS = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];

export const maiuscula = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
/** "dezembro" */
export const nomeMes = (mes: Mes) => MESES[partesMes(mes).mes - 1];
/** "dezembro de 2026" */
export const mesPorExtenso = (mes: Mes) => `${nomeMes(mes)} de ${partesMes(mes).ano}`;
/** "dez" */
export const mesCurto = (mes: Mes) => nomeMes(mes).slice(0, 3);
/** "dez/26" */
export const mesAno = (mes: Mes) => `${mesCurto(mes)}/${String(partesMes(mes).ano).slice(2)}`;
/** "8 de janeiro" */
export const diaPorExtenso = (iso: DataISO) => {
  const p = partesData(iso);
  return `${p.dia === 1 ? '1º' : p.dia} de ${MESES[p.mes - 1]}`;
};
/** "08/01" */
export const diaMes = (iso: DataISO) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
export const nomeDia = (iso: DataISO) => DIAS[diaDaSemana(iso)];
export const DIAS_CURTOS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
