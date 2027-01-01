/** Latitude e longitude ↔ metros a partir de um ponto fixo no sul da cidade: x para leste, y para norte. */
const LAT0 = -23.6;
const LON0 = -46.65;
const f = (LAT0 * Math.PI) / 180;
const MY = 111132.954 - 559.822 * Math.cos(2 * f) + 1.175 * Math.cos(4 * f);
const MX = 111412.84 * Math.cos(f) - 93.5 * Math.cos(3 * f) + 0.118 * Math.cos(5 * f);

export const paraGraus = (x: number, y: number) => ({ lat: LAT0 + y / MY, lon: LON0 + x / MX });
export const paraMetros = (lat: number, lon: number) => ({ x: (lon - LON0) * MX, y: (lat - LAT0) * MY });
