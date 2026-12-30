/** A que horas o sol nasce e se põe em São Paulo, para o mapa escurecer junto com o dia. */
const RAD = Math.PI / 180;
const LAT = -23.55 * RAD;
const LON = -46.63;

/** Minutos desde a meia-noite, no horário de Brasília */
export function solDoDia(d: Date): { nasce: number; poe: number } {
  const dia = Math.floor((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - Date.UTC(d.getFullYear(), 0, 0)) / 86400000);
  const g = ((2 * Math.PI) / 365) * (dia - 1);
  const equacao = 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g) - 0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g));
  const decl = 0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g) - 0.006758 * Math.cos(2 * g) + 0.000907 * Math.sin(2 * g);
  const meioDia = 720 - 4 * LON - equacao - 180;
  const meioArco = Math.acos(Math.cos(90.833 * RAD) / (Math.cos(LAT) * Math.cos(decl)) - Math.tan(LAT) * Math.tan(decl)) / RAD;
  return { nasce: meioDia - meioArco * 4, poe: meioDia + meioArco * 4 };
}

/** Já escureceu? Os faróis acendem uns minutos depois do pôr do sol */
export function estaDeNoite(d: Date): boolean {
  const m = d.getHours() * 60 + d.getMinutes();
  const { nasce, poe } = solDoDia(d);
  return m < nasce - 10 || m > poe + 10;
}
