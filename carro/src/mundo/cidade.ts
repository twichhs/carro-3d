/** Mantém montada a parte da cidade em volta do carro: pede blocos novos, guarda os de perto e solta os que ficaram para trás. */
import { BufferAttribute, BufferGeometry, Group, Mesh, Sphere, Vector3, type Material } from 'three';
import { ESCALA, LADO, U, type Contornos, type DadosBloco, type Escritos, type Solido } from './bloco.ts';
import { ABERTOS, comuns, matAvenidas, matMarcas, matMarcasAltas, matPredios, matRuas, matTracos, matTracosAltos, matViadutos, matViadutosAcima } from './materiais.ts';
import { ORDEM } from './ordem.ts';

interface Bloco {
  i: number;
  j: number;
  grupo: Group;
  /** a pintura do asfalto aparece só até uma certa distância: [objeto, metros] */
  detalhes: [Mesh, number][];
  predios: Mesh | null;
  soltar: () => void;
  /** o desenho no chão de cada prédio */
  contornos: Contornos & { pos: Int16Array };
  escritos: Escritos;
}

/** O que volta do trabalhador */
interface Entrega {
  i: number;
  j: number;
  dados?: DadosBloco | null;
  erro?: string;
}

const chave = (i: number, j: number) => `${i}_${j}`;

export class Cidade {
  readonly grupo = new Group();
  /** quantos metros em volta do carro ficam montados */
  raio = 820;
  /** até quantos metros deste ponto (x, z) desenhar prédios; o modo leve diminui */
  perto = Infinity;
  pertoDe = { x: 0, z: 0 };
  aoErro: (e: string) => void = () => {};
  private blocos = new Map<string, Bloco | 'pedido' | 'vazio'>();
  private operarios: Worker[];
  private ocupados: number[];
  private fila: { i: number; j: number }[] = [];

  constructor(raiz: string, quantos = Math.min(3, Math.max(1, (navigator.hardwareConcurrency || 4) - 2))) {
    this.operarios = Array.from({ length: quantos }, () => new Worker(new URL('./trabalhadorMapa.ts', import.meta.url), { type: 'module' }));
    this.ocupados = this.operarios.map(() => 0);
    this.operarios.forEach((o, k) => {
      o.postMessage({ raiz });
      o.onmessage = (e: MessageEvent<Entrega>) => this.chegou(k, e.data);
    });
    void fetch(`${raiz}mapa/indice.json`)
      .then((r) => r.json())
      .then((i) => (this.indice = i));
  }

  /** Este ponto está dentro do mapa? */
  temMapa(x: number, z: number) {
    const i = this.indice;
    return !i || i.tem[Math.floor(-z / (LADO * i.lado)) - i.y0]?.[Math.floor(x / (LADO * i.lado)) - i.x0] === '1';
  }
  private indice: { lado: number; x0: number; y0: number; tem: string[] } | null = null;

  /** Ainda há bloco perto do carro por chegar? */
  get carregando() {
    return this.fila.length + this.ocupados.reduce((a, b) => a + b, 0);
  }

  /** onde o carro está (x, z) e o meio do que deve ficar montado (cx, cz) */
  atualizar(x: number, z: number, cx: number, cz: number) {
    const fora = (i: number, j: number, px: number, pz: number) => {
      const [ax, az] = [Math.max(i * LADO - px, 0, px - (i + 1) * LADO), Math.max(-(j + 1) * LADO - pz, 0, pz + j * LADO)];
      return Math.hypot(ax, az);
    };
    const n = Math.ceil(this.raio / LADO) + 1;
    const [ci, cj] = [Math.floor(cx / LADO), Math.floor(-cz / LADO)];
    const quer: { i: number; j: number; d: number }[] = [];
    for (let i = ci - n; i <= ci + n; i++) {
      for (let j = cj - n; j <= cj + n; j++) {
        if (fora(i, j, cx, cz) < this.raio || fora(i, j, x, z) < 120) quer.push({ i, j, d: fora(i, j, x, z) });
      }
    }
    quer.sort((a, b) => a.d - b.d);
    for (const [k, b] of this.blocos) {
      if (b === 'pedido') continue;
      const [i, j] = k.split('_').map(Number);
      if (fora(i, j, cx, cz) < this.raio * 1.25) continue;
      if (b !== 'vazio') {
        this.grupo.remove(b.grupo);
        b.soltar();
      }
      this.blocos.delete(k);
    }
    // o que saiu de perto antes de ser pedido não precisa mais vir
    for (const f of this.fila) this.blocos.delete(chave(f.i, f.j));
    this.fila = quer.filter((q) => !this.blocos.has(chave(q.i, q.j)));
    for (const f of this.fila) this.blocos.set(chave(f.i, f.j), 'pedido');
    this.distribuir();
    for (const b of this.blocos.values()) {
      if (typeof b === 'string') continue;
      const d = fora(b.i, b.j, x, z);
      for (const [o, ate] of b.detalhes) o.visible = d < ate;
      // a folga é o que o carro anda até a próxima conferência
      if (b.predios) b.predios.visible = fora(b.i, b.j, this.pertoDe.x, this.pertoDe.z) < this.perto + 25;
    }
  }

  private distribuir() {
    while (this.fila.length) {
      const k = this.ocupados.indexOf(Math.min(...this.ocupados));
      if (this.ocupados[k] >= 2) return;
      const f = this.fila.shift()!;
      this.ocupados[k]++;
      this.operarios[k].postMessage(f);
    }
  }

  private chegou(k: number, m: Entrega) {
    this.ocupados[k]--;
    if (m.erro) {
      this.blocos.delete(chave(m.i, m.j));
      this.aoErro(m.erro);
    } else if (!m.dados) this.blocos.set(chave(m.i, m.j), 'vazio');
    else {
      const b = this.montar(m.i, m.j, m.dados);
      this.blocos.set(chave(m.i, m.j), b);
      this.grupo.add(b.grupo);
    }
    this.distribuir();
  }

  private montar(i: number, j: number, d: DadosBloco): Bloco {
    const grupo = new Group();
    grupo.position.set(i * LADO, 0, -j * LADO);
    const usadas: BufferGeometry[] = [];
    const bola = new Sphere(new Vector3((LADO / 2) * ESCALA, 40 * ESCALA, (-LADO / 2) * ESCALA), LADO * 0.86 * ESCALA);
    const malha = (atributos: Record<string, BufferAttribute>, idx: BufferAttribute, mat: Material, ordem: number, de = 0, ate = idx.count) => {
      if (ate <= de) return null;
      const g = new BufferGeometry();
      for (const [n, a] of Object.entries(atributos)) g.setAttribute(n, a);
      g.setIndex(idx);
      g.setDrawRange(de, ate - de);
      g.boundingSphere = bola;
      const m = new Mesh(g, mat);
      m.renderOrder = ordem;
      m.scale.setScalar(1 / ESCALA);
      m.matrixAutoUpdate = false;
      m.updateMatrix();
      grupo.add(m);
      usadas.push(g);
      return m;
    };
    const { asfalto, tracos, marcas } = d;
    const linhas = { aPonto: new BufferAttribute(tracos.pos, 4), aLado: new BufferAttribute(tracos.lado, 4, true), aS: new BufferAttribute(tracos.s, 1) };
    const iLinhas = new BufferAttribute(tracos.idx, 1);
    const [p0, p1] = tracos.partes;
    // o asfalto cobre a metade de dentro do contorno, e assim não sobra traço no meio dos cruzamentos
    malha(linhas, iLinhas, matTracos, ORDEM.contorno, 0, p0);
    const chao = { aXZ: new BufferAttribute(asfalto.pos, 2) };
    const iChao = new BufferAttribute(asfalto.idx, 1);
    malha(chao, iChao, matRuas, ORDEM.rua, 0, asfalto.parte);
    malha(chao, iChao, matAvenidas, ORDEM.avenida, asfalto.parte);
    const marcado = { aPonto: new BufferAttribute(marcas.pos, 4), aUv: new BufferAttribute(marcas.uv, 2) };
    const iMarcas = new BufferAttribute(marcas.idx, 1);
    const detalhes: Bloco['detalhes'] = [];
    const detalhe = (m: Mesh | null, ate: number) => m && detalhes.push([m, ate]);
    detalhe(malha(linhas, iLinhas, matTracos, ORDEM.tinta, p0, p1), 520);
    detalhe(malha(marcado, iMarcas, matMarcas, ORDEM.tinta + 0.5, 0, marcas.parte), 420);
    detalhe(malha(linhas, iLinhas, matTracosAltos, ORDEM.tintaAlta, p1), 520);
    detalhe(malha(marcado, iMarcas, matMarcasAltas, ORDEM.tintaAlta + 0.5, marcas.parte), 420);
    const solido = (s: Solido, mats: [Material, number][]): (Mesh | null)[] => {
      const a = { aPonto: new BufferAttribute(s.pos, 4), aBorda: new BufferAttribute(s.borda, 4) };
      const idx = new BufferAttribute(s.idx, 1);
      return mats.map(([mat, ordem]) => malha(a, idx, mat, ordem));
    };
    // os prédios vêm antes dos viadutos, para aparecerem através dos que ficam transparentes
    const [predios] = solido(d.predios, [[matPredios, ORDEM.predios]]);
    solido(d.viadutos, [
      [matViadutos, ORDEM.viaduto],
      [matViadutosAcima, ORDEM.viadutoAcima],
    ]);
    return { i, j, grupo, detalhes, predios, soltar: () => usadas.forEach((g) => g.dispose()), contornos: { ...d.contornos, pos: d.predios.pos }, escritos: d.escritos };
  }

  /** As placas e os lugares dos blocos a até `raio` metros deste ponto */
  *escritos(x: number, z: number, raio: number): Generator<{ x: number; z: number; e: Escritos }> {
    for (const b of this.blocos.values()) {
      if (typeof b === 'string') continue;
      const [bx, bz] = [b.i * LADO, -b.j * LADO];
      if (Math.hypot(Math.max(bx - x, 0, x - bx - LADO), Math.max(bz - LADO - z, 0, z - bz)) < raio) yield { x: bx, z: bz, e: b.escritos };
    }
  }

  private abertos = new Map<string, { x: number; z: number; id: number; quanto: number }>();
  /**
   * O prédio que tapa o carro vira só contorno: aquele em cima dele, ou cujas paredes cruzam abaixo do telhado
   * uma das três retas de vista, que vão do meio e dos lados do carro até a câmera.
   */
  abrirPara(carro: Vector3, camera: Vector3, meiaLargura: number, dt: number) {
    const [dx, dy, sobe] = [camera.x - carro.x, carro.z - camera.z, camera.y - carro.y]; // y do mapa: para o norte
    const l = Math.hypot(dx, dy) || 1;
    const agora = new Set<string>();
    for (const b of this.blocos.values()) {
      if (typeof b === 'string') continue;
      const { caixas, inicio, pos } = b.contornos;
      const [cx, cy] = [carro.x - b.i * LADO, -carro.z - b.j * LADO];
      const [x1, x2] = [(Math.min(cx, cx + dx) - meiaLargura) * U, (Math.max(cx, cx + dx) + meiaLargura) * U];
      const [y1, y2] = [(Math.min(cy, cy + dy) - meiaLargura) * U, (Math.max(cy, cy + dy) + meiaLargura) * U];
      for (let n = 0, c = 0; n < inicio.length; n++, c += 6) {
        if (caixas[c] > x2 || caixas[c + 2] < x1 || caixas[c + 1] > y2 || caixas[c + 3] < y1) continue;
        const alto = (caixas[c + 4] / 4) * comuns.uPredios.value - carro.y;
        if (alto <= 0) continue;
        let [tapa, dentro] = [false, false];
        for (let w = caixas[c + 5], v = inicio[n] * 4; w > 0 && !tapa; w--, v += 16) {
          const [px, py] = [pos[v] / ESCALA, -pos[v + 2] / ESCALA];
          const [ex, ey] = [pos[v + 4] / ESCALA - px, -pos[v + 6] / ESCALA - py];
          if (py > cy !== py + ey > cy && cx < (ex * (cy - py)) / ey + px) dentro = !dentro;
          const det = dx * ey - dy * ex;
          if (Math.abs(det) < 1e-6) continue;
          for (let lado = -1; lado < 2; lado++) {
            const [ax, ay] = [px - cx + (dy / l) * meiaLargura * lado, py - cy - (dx / l) * meiaLargura * lado];
            const [t, s] = [(ax * ey - ay * ex) / det, (ax * dy - ay * dx) / det]; // na reta: 0 no carro, 1 na câmera; e na parede
            if (t >= 0 && t <= 1 && s >= 0 && s <= 1 && sobe * t < alto) tapa = true;
          }
        }
        if (!tapa && !dentro) continue;
        const k = `${b.i}_${b.j}_${n}`;
        agora.add(k);
        if (!this.abertos.has(k)) this.abertos.set(k, { x: b.i * LADO, z: -b.j * LADO, id: n, quanto: 0 });
      }
    }
    let q = 0;
    for (const [k, a] of this.abertos) {
      a.quanto = Math.min(1, a.quanto + (agora.has(k) ? dt / 0.22 : -dt / 0.4));
      if (a.quanto <= 0) this.abertos.delete(k);
      else if (q < ABERTOS) comuns.uAbertos.value[q++].set(a.x, a.z, a.id, a.quanto);
    }
    while (q < ABERTOS) comuns.uAbertos.value[q++].set(0, 0, -1, 0);
  }

  /** Blocos já na tela */
  get montados() {
    let n = 0;
    for (const b of this.blocos.values()) if (typeof b !== 'string') n++;
    return n;
  }

  destruir() {
    this.operarios.forEach((o) => o.terminate());
    for (const b of this.blocos.values()) if (typeof b !== 'string') b.soltar();
  }
}
