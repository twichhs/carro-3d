/** Símbolo e nome de cada tipo de lugar da busca */
import { BedDouble, Building2, Bus, Church, Fuel, GraduationCap, Hospital, House, Landmark, MapPin, Pill, Plane, Route, Shield, ShoppingBag, ShoppingCart, Store, Trees, Trophy, Utensils, type LucideIcon } from 'lucide-react';
import type { Tipo } from '../rota/busca.ts';

export const ICONE: Record<Tipo, LucideIcon> = {
  shopping: ShoppingBag,
  hospital: Hospital,
  estacao: Bus,
  aeroporto: Plane,
  parque: Trees,
  estadio: Trophy,
  museu: Landmark,
  ensino: GraduationCap,
  posto: Fuel,
  mercado: ShoppingCart,
  hotel: BedDouble,
  igreja: Church,
  comida: Utensils,
  saude: Pill,
  servico: Shield,
  loja: Store,
  lugar: MapPin,
  predio: Building2,
  bairro: House,
  rua: Route,
  ponto: MapPin,
};

/** Atalhos para achar o mais perto */
export const PERTO: { tipo: Tipo; nome: string }[] = [
  { tipo: 'posto', nome: 'Postos' },
  { tipo: 'mercado', nome: 'Mercados' },
  { tipo: 'comida', nome: 'Comida' },
  { tipo: 'hospital', nome: 'Hospitais' },
  { tipo: 'shopping', nome: 'Shoppings' },
  { tipo: 'parque', nome: 'Parques' },
];
