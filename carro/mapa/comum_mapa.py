# peças usadas pelas etapas do mapa
import numpy as np
T = 500.           # lado do bloco, em metros
U = 8.             # 1 metro = 8 unidades
INC = {0: .05, 1: .055, 2: .06, 3: .07}
def adensar(r):
    """pontos da rua com altura; onde há rampa, põe pontos a cada 10 m para a subida ficar suave. Devolve xy, z e o índice de cada nó original"""
    xy, z = r['xy'], r['z']
    if np.abs(z).max() < .05: return xy, np.zeros(len(xy)), np.arange(len(xy))
    inc = INC.get(r['c'], .09); P = [xy[0]]; Z = [float(z[0])]; I = [0]
    for a, b, za, zb in zip(xy[:-1], xy[1:], z[:-1], z[1:]):
        L = float(np.hypot(*(b - a))); n = max(1, int(L // 10)) if abs(za) + abs(zb) > .05 else 1
        for k in range(1, n + 1):
            s = L * k / n; P.append(a + (b - a) * (k / n))
            if r['alt_ok']: v = za + (zb - za) * k / n
            else:
                sg = 1 if za + zb >= 0 else -1; v = sg * max(sg * za - s * inc, sg * zb - (L - s) * inc, 0.); lin = za + (zb - za) * k / n; v = v if sg * v < sg * lin else lin
            Z.append(float(v))
        I.append(len(P) - 1)
    P = np.array(P); Z = np.array(Z); fixo = np.zeros(len(Z), bool); fixo[I] = True
    for _ in range(3):
        m = Z.copy(); m[1:-1] = (Z[:-2] + 2 * Z[1:-1] + Z[2:]) / 4; Z = np.where(fixo, Z, m)
    return P, Z, np.array(I)
def varint(v):
    """inteiros com sinal -> bytes (zigzag + varint), tudo de uma vez"""
    v = np.asarray(v, dtype=np.int64); u = np.where(v < 0, -2 * v - 1, 2 * v).astype(np.uint64)
    n = 1 + (u >= 1 << 7).astype(int) + (u >= 1 << 14) + (u >= 1 << 21) + (u >= 1 << 28); fim = np.cumsum(n); out = np.zeros(int(fim[-1]) if len(fim) else 0, dtype=np.uint8); ini = fim - n
    for k in range(5):
        m = n > k; b = (u[m] >> np.uint64(7 * k)) & np.uint64(127); mais = n[m] > k + 1; out[ini[m] + k] = (b | (mais.astype(np.uint64) << np.uint64(7))).astype(np.uint8)
    return out.tobytes()


PEQUENAS = {'da', 'de', 'do', 'das', 'dos', 'e', 'a', 'ao', 'à', 'para', 'via', 'p/'}
def arrumar(texto):
    """o que está escrito na placa, com as maiúsculas no lugar: 'av. rebouças' vira 'Av. Rebouças'"""
    p = texto.split()
    return ' '.join(w if w.lower() in PEQUENAS and i or not w[:1].islower() else w[0].upper() + w[1:] for i, w in enumerate(p))
