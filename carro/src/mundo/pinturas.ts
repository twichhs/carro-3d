/** As cores de fábrica do City 2024 no Brasil */
export interface Pintura {
  id: string;
  nome: string;
  /** cor da lataria, já escurecida para a luz do cenário */
  cor: string;
  /** cor da bolinha de escolha */
  amostra: string;
  metal: number;
}

export const PINTURAS: Pintura[] = [
  { id: 'platinum', nome: 'Prata Platinum', cor: '#a9adb1', amostra: '#b9bdc1', metal: 0.72 },
  { id: 'topazio', nome: 'Branco Topázio', cor: '#e9e8e3', amostra: '#efeeea', metal: 0.12 },
  { id: 'tafeta', nome: 'Branco Tafetá', cor: '#eef0f0', amostra: '#f7f8f8', metal: 0 },
  { id: 'basalto', nome: 'Cinza Basalto', cor: '#3f434a', amostra: '#4b4f57', metal: 0.62 },
  { id: 'cristal', nome: 'Preto Cristal', cor: '#07080a', amostra: '#15161a', metal: 0.4 },
  { id: 'cosmico', nome: 'Azul Cósmico', cor: '#10264f', amostra: '#1b3a74', metal: 0.55 },
];

export const pinturaPorId = (id: string | undefined) => PINTURAS.find((p) => p.id === id) ?? PINTURAS[0];
