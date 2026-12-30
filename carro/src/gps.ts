/** Lê o GPS do aparelho e completa o que ele às vezes não diz: a direção e a velocidade. */
import { carro, type Posicao } from './nativo.ts';
import type { Leitura } from './rota/dirigir.ts';
import { paraMetros } from './rota/projecao.ts';

export type EstadoGps = 'desligado' | 'procurando' | 'ligado' | 'negado' | 'indisponivel';

export class Gps {
  private id: number | null = null;
  private antes: Leitura | null = null;

  constructor(
    private aoLer: (l: Leitura) => void,
    private aoMudar: (e: EstadoGps) => void,
  ) {}

  ligar() {
    if (this.id !== null) return;
    if (carro) {
      this.id = 0; // na tela do carro quem lê o GPS é o Android; cada posição chega por `receber`
      return this.aoMudar('procurando');
    }
    if (!('geolocation' in navigator) || !window.isSecureContext) return this.aoMudar('indisponivel');
    this.aoMudar('procurando');
    this.id = navigator.geolocation.watchPosition(
      (p) => {
        const { latitude: lat, longitude: lon, heading, speed: v, accuracy: precisao } = p.coords;
        this.receber({ lat, lon, rumo: Number.isNaN(heading) ? null : heading, v, precisao, idade: 0 });
      },
      (e) => {
        if (e.code === e.PERMISSION_DENIED) {
          this.desligar();
          this.aoMudar('negado');
        } else if (!this.antes) this.aoMudar('procurando'); // sem sinal ainda: continua tentando
      },
      { enableHighAccuracy: true, maximumAge: 0, timeout: 15000 },
    );
  }

  desligar() {
    if (this.id !== null && !carro) navigator.geolocation.clearWatch(this.id);
    this.id = null;
    this.antes = null;
    this.aoMudar('desligado');
  }

  receber(p: Posicao) {
    if (this.id === null) return;
    this.aoMudar('ligado');
    this.aoLer(this.completar(p));
  }

  private completar(p: Posicao): Leitura {
    const { x, y } = paraMetros(p.lat, p.lon);
    const quando = performance.now() - p.idade;
    const a = this.antes;
    const dt = a ? (quando - a.quando) / 1000 : 0;
    const andou = a ? Math.hypot(x - a.x, y - a.y) : 0;
    // parado, o ponto passeia dentro do erro do GPS: isso não é velocidade
    const v = p.v ?? (dt > 0.2 && andou > p.precisao * 0.5 ? andou / dt : 0);
    let rumo = p.rumo !== null && v > 0.8 ? (p.rumo * Math.PI) / 180 : null;
    if (rumo === null && a && andou > Math.max(4, p.precisao * 0.5)) rumo = Math.atan2(x - a.x, y - a.y);
    const l: Leitura = { x, y, rumo: rumo ?? (v < 0.8 ? null : (a?.rumo ?? null)), v: v < 0.5 ? 0 : v, precisao: p.precisao, quando };
    this.antes = l;
    return l;
  }
}
