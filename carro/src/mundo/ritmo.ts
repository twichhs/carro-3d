/** Mede se o aparelho dá conta do desenho e decide o que aliviar: primeiro os prédios de longe, depois a nitidez. */
export type ModoLeve = 'auto' | 'sempre' | 'nunca';

/** quantos quadros entram em cada medida */
const MEDIDA = 40;
/** a cidade abrindo sempre engasga um pouco: os primeiros segundos não contam */
const ABRINDO = 8;
/** fluido por este tempo, em segundos, os prédios de longe voltam (uma vez só, para não ficar indo e vindo) */
const FOLGA = 90;
const MENOR = 0.7;

export class Ritmo {
  /** a tela do carro é desenhada a 30 quadros por segundo de propósito: isso não é lentidão */
  quadros: 30 | 60 = 60;
  nitidez = 1;
  /** nem assim deu: monta menos cidade */
  curto = false;
  private teto = 1;
  private jeito: ModoLeve = 'auto';
  private pesou = false;
  private voltou = false;
  private n = 0;
  private soma = 0;
  private ruins = 0;
  private bem = 0;
  private aberto = 0;

  get modo() {
    return this.jeito;
  }
  set modo(m: ModoLeve) {
    if (m === this.jeito) return;
    this.jeito = m;
    this.pesou = this.voltou = false;
    this.ruins = this.bem = 0;
  }
  /** só desenhar os prédios de perto */
  get leve() {
    return this.jeito === 'sempre' || (this.jeito === 'auto' && this.pesou);
  }

  /** a maior nitidez que a tela mostra; girar o aparelho não desfaz o que já se aprendeu dele */
  usarTeto(t: number) {
    if (t !== this.teto) this.nitidez = this.teto = t;
  }

  /** `dt` do quadro, em segundos */
  medir(dt: number) {
    if (this.aberto < ABRINDO) return void (this.aberto += dt);
    this.soma += dt;
    if (++this.n < MEDIDA) return;
    const total = this.soma;
    const m = total / this.n;
    this.n = this.soma = 0;
    const [ruim, bom] = this.quadros === 30 ? [1 / 24, 1 / 28] : [1 / 33, 1 / 52];
    if (m > ruim) {
      this.bem = 0;
      // um engasgo sozinho não conta
      if (++this.ruins < 2) return;
      this.ruins = 0;
      if (!this.leve && this.jeito === 'auto') this.pesou = true;
      else if (this.nitidez > MENOR) this.nitidez = Math.max(MENOR, this.nitidez * 0.86);
      else this.curto = true;
      return;
    }
    this.ruins = 0;
    if (m >= bom) return;
    if (this.nitidez < this.teto) this.nitidez = Math.min(this.teto, this.nitidez * 1.06);
    else if (this.pesou && !this.voltou && (this.bem += total) > FOLGA) {
      this.pesou = false;
      this.voltou = true;
    }
  }
}
