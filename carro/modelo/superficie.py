"""Ferramentas para esculpir o carro: superfícies lisas a partir de uma malha de pontos medidos, recorte por contornos
(vidros, faróis, portas) e linhas desenhadas em cima da superfície. Só precisa de numpy e shapely."""
import collections

import numpy as np
import shapely


def _spline(nos, k, t):
    """valores das funções de base da B-spline de grau k nos parâmetros t (fórmula de Cox e De Boor)"""
    t = np.asarray(t, float)
    ult = np.flatnonzero(nos < nos[-1]).max()
    B = np.array([(t >= nos[i]) & ((t < nos[i + 1]) | ((i == ult) & (t >= nos[-1]))) for i in range(len(nos) - 1)], float)
    for g in range(1, k + 1):
        rampa = lambda i, B: (t - nos[i]) / (nos[i + g] - nos[i]) * B if nos[i + g] > nos[i] else np.zeros_like(t)
        B = np.array([rampa(i, B[i]) + B[i + 1] - rampa(i + 1, B[i + 1]) if nos[i + g + 1] > nos[i + 1] else rampa(i, B[i]) for i in range(len(nos) - 1 - g)])
    return B.T


def _base(n, det):
    """matriz que transforma n pontos de controle em (n-1)*det+1 pontos de uma B-spline cúbica presa nas pontas"""
    k = 3
    nos = np.concatenate([np.zeros(k), np.linspace(0, 1, n - k + 1), np.ones(k)])
    # abscissas de Greville: o parâmetro em que cada ponto de controle manda mais
    g = np.array([nos[i + 1:i + k + 1].mean() for i in range(n)])
    t = np.concatenate([np.linspace(a, b, det, endpoint=False) for a, b in zip(g[:-1], g[1:])] + [[1.0]])
    Q = _spline(nos, k - 1, t)
    D = np.stack([k * ((0 if nos[i + k] == nos[i] else Q[:, i] / (nos[i + k] - nos[i])) - (0 if nos[i + k + 1] == nos[i + 1] else Q[:, i + 1] / (nos[i + k + 1] - nos[i + 1]))) for i in range(n)], 1)
    return _spline(nos, k, t), D, _spline(nos, k, g)


def superficie(C, det=(6, 6), solto=0.0):
    """C[m][n][3]: a superfície passa pelos pontos (solto=0) ou só se aproxima deles, mais lisa (solto=1)"""
    C = np.asarray(C, float)
    m, n, _ = C.shape
    Bu, Du, Gu = _base(m, det[0])
    Bv, Dv, Gv = _base(n, det[1])
    P = np.einsum('ij,jkl->ikl', np.linalg.inv(Gu), C)
    P = np.einsum('ij,kjl->kil', np.linalg.inv(Gv), P)
    P = C * solto + P * (1 - solto)
    S = np.einsum('ij,kl,jlc->ikc', Bu, Bv, P)
    N = np.cross(np.einsum('ij,kl,jlc->ikc', Du, Bv, P), np.einsum('ij,kl,jlc->ikc', Bu, Dv, P))
    N /= np.linalg.norm(N, axis=2, keepdims=True) + 1e-12
    return S, N


Q2 = 2 ** .5


class Malha:
    """triângulos com posição, normal e um par (s, t) de cada vértice, para recortar por contorno"""

    def __init__(self, P, N, S, T):
        self.P, self.N, self.S, self.T = P, N, S, T

    @staticmethod
    def de_grade(P, N, S=None, inverter=False):
        m, n = P.shape[:2]
        i = np.arange(m * n).reshape(m, n)
        a, b, c, d = i[:-1, :-1].ravel(), i[1:, :-1].ravel(), i[1:, 1:].ravel(), i[:-1, 1:].ravel()
        # a diagonal mais curta segue melhor a curva
        p = P.reshape(-1, 3)
        curta = np.linalg.norm(p[a] - p[c], axis=1) <= np.linalg.norm(p[b] - p[d], axis=1)
        T = np.concatenate([np.where(curta[:, None], np.stack([a, b, c], 1), np.stack([a, b, d], 1)),
                            np.where(curta[:, None], np.stack([a, c, d], 1), np.stack([b, c, d], 1))])
        if inverter:
            T, N = T[:, ::-1], -N
        S = np.zeros((m * n, 2)) if S is None else S.reshape(-1, 2)
        return Malha(p, N.reshape(-1, 3), S, T)._limpa()

    def _limpa(self):
        a, b, c = (self.P[self.T[:, k]] for k in range(3))
        bom = np.linalg.norm(np.cross(b - a, c - a), axis=1) > 1e-10
        return Malha(self.P, self.N, self.S, self.T[bom])

    def __add__(self, o):
        k = len(self.P)
        return Malha(np.vstack([self.P, o.P]), np.vstack([self.N, o.N]), np.vstack([self.S, o.S]), np.vstack([self.T, o.T + k]))

    def coord(self, eixos):
        """x, y, z, s, t e as diagonais da frente (f) e de trás (r), onde os faróis dobram a esquina"""
        x, y, z = self.P.T
        cols = {'x': x, 'y': y, 'z': z, 's': self.S[:, 0], 't': self.S[:, 1], 'f': (x - y) / Q2, 'r': (-x - y) / Q2}
        return np.stack([cols[e] for e in eixos], 1)

    def _perto(self, forma, eixos, onde):
        """os triângulos que podem tocar a forma, já desenhados nos eixos dela"""
        A = self.coord(eixos)[self.T]
        x0, y0, x1, y1 = forma.bounds
        cand = (A[:, :, 0].max(1) >= x0) & (A[:, :, 0].min(1) <= x1) & (A[:, :, 1].max(1) >= y0) & (A[:, :, 1].min(1) <= y1)
        if onde is not None:
            cand &= onde(self)[self.T].all(1)
        ic = np.flatnonzero(cand)
        return ic, A[ic], shapely.polygons(A[ic])

    def recortar(self, forma, eixos, onde=None):
        """separa em (dentro, fora) do contorno desenhado nos eixos dados ('xz', 'yz', 'st'...). `onde` limita quem participa"""
        if forma.is_empty or not len(self.T):
            return self.vazia(), self
        t = self.T
        ic, A, tri = self._perto(forma, eixos, onde)
        shapely.prepare(forma)
        valido = shapely.area(tri) > 1e-13
        dentro = shapely.contains(forma, tri)
        toca = shapely.intersects(forma, tri) & ~dentro & valido
        din, dfo = [t[ic[dentro]]], [np.delete(t, ic[dentro | toca], axis=0)]
        P, N, S = [self.P], [self.N], [self.S]
        k = len(self.P)
        for j in np.flatnonzero(toca):
            tr = t[ic[j]]
            for geo, saida in ((tri[j].intersection(forma), din), (tri[j].difference(forma), dfo)):
                for g in getattr(geo, 'geoms', [geo]):
                    if g.geom_type != 'Polygon' or g.area < 1e-12:
                        continue
                    for q in shapely.constrained_delaunay_triangles(g).geoms:
                        w = _bari(A[j], np.array(q.exterior.coords)[:3])
                        P.append(w @ self.P[tr]); N.append(w @ self.N[tr]); S.append(w @ self.S[tr])
                        ref = np.cross(*(self.P[tr][1:] - self.P[tr][0]))
                        novo = P[-1]
                        ordem = [0, 1, 2] if np.dot(np.cross(novo[1] - novo[0], novo[2] - novo[0]), ref) >= 0 else [0, 2, 1]
                        saida.append(np.array([[k + o for o in ordem]])); k += 3
        P, N, S = np.vstack(P), np.vstack(N), np.vstack(S)
        N = N / (np.linalg.norm(N, axis=1, keepdims=True) + 1e-12)
        return Malha(P, N, S, np.vstack(din)).enxuta(), Malha(P, N, S, np.vstack(dfo)).enxuta()

    def riscar(self, linha, eixos, onde=None):
        """desenha uma linha em cima da superfície: devolve [pontos (n, 3)], um por traço contínuo"""
        if linha.is_empty or not len(self.T):
            return []
        ic, A, tri = self._perto(linha, eixos, onde)
        trechos = {}
        for j, g in enumerate(shapely.intersection(tri, linha)):
            for q in getattr(g, 'geoms', [g]):
                if q.geom_type != 'LineString' or q.length < 1e-7:
                    continue
                p = _bari(A[j], np.array(q.coords)) @ self.P[self.T[ic[j]]]
                a, b = (tuple(np.rint(v * 2e4).astype(int)) for v in (p[0], p[-1]))
                if a != b:
                    trechos.setdefault((min(a, b), max(a, b)), (a, b, p))
        return emendar(trechos.values())

    def vazia(self):
        return Malha(np.zeros((0, 3)), np.zeros((0, 3)), np.zeros((0, 2)), np.zeros((0, 3), int))

    def enxuta(self):
        """junta os vértices repetidos"""
        if not len(self.T):
            return self.vazia()
        u, inv = np.unique(self.T, return_inverse=True)
        m = Malha(self.P[u], self.N[u], self.S[u], inv.reshape(-1, 3))
        chave = np.round(np.hstack([m.P * 1e4, m.N * 120]))
        _, pri, inv = np.unique(chave, axis=0, return_index=True, return_inverse=True)
        t = inv.ravel()[m.T]
        t = t[(t[:, 0] != t[:, 1]) & (t[:, 1] != t[:, 2]) & (t[:, 0] != t[:, 2])]
        return Malha(m.P[pri], m.N[pri], m.S[pri], t)._limpa()

    def mapear(self, f):
        return Malha(f(self.P), self.N, self.S, self.T).normais_por_face(40)

    def normais_por_face(self, angulo=30.0):
        """normais novas, suaves onde o ângulo entre faces é pequeno e vivas onde é grande"""
        P, T = self.P, self.T
        fn = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]])
        fu = fn / (np.linalg.norm(fn, axis=1, keepdims=True) + 1e-15)
        _, inv = np.unique(np.round(P * 2e4).astype(np.int64), axis=0, return_inverse=True)
        inv = inv.ravel()
        por = [[] for _ in range(inv.max() + 1)]
        for f, tr in enumerate(T):
            for v in tr:
                por[inv[v]].append(f)
        cos = np.cos(np.radians(angulo))
        NP, NN, NS, NT = [], [], [], []
        for f, tr in enumerate(T):
            idx = []
            for v in tr:
                viz = np.array(por[inv[v]])
                n = fn[viz[fu[viz] @ fu[f] > cos]].sum(0)
                idx.append(len(NP)); NP.append(P[v]); NN.append(n / (np.linalg.norm(n) + 1e-15)); NS.append(self.S[v])
            NT.append(idx)
        return Malha(np.array(NP), np.array(NN), np.array(NS), np.array(NT)).enxuta()


def _bari(tri, p):
    a, b, c = tri
    M = np.array([[b[0] - a[0], c[0] - a[0]], [b[1] - a[1], c[1] - a[1]]])
    w = np.linalg.solve(M, (p - a).T).T if abs(np.linalg.det(M)) > 1e-18 else np.zeros((len(p), 2))
    return np.column_stack([1 - w.sum(1), w])


def emendar(trechos):
    """junta trechos (ponta, ponta, pontos) que se encostam em traços contínuos"""
    trechos = list(trechos)
    viz = collections.defaultdict(list)
    for k, (a, b, _) in enumerate(trechos):
        viz[a].append(k)
        viz[b].append(k)
    usado, saida = set(), []

    def andar(k, de):
        q = []
        while k is not None and k not in usado:
            usado.add(k)
            a, b, p = trechos[k]
            if a != de:
                a, b, p = b, a, p[::-1]
            q.append(p if not q else p[1:])
            de = b
            k = next((j for j in viz[b] if j not in usado), None) if len(viz[b]) == 2 else None
        return np.vstack(q)

    pontas = [(k, n) for n, v in viz.items() if len(v) != 2 for k in v]
    for k, n in pontas + [(k, t[0]) for k, t in enumerate(trechos)]:
        if k not in usado:
            saida.append(andar(k, n))
    return saida


def afinar(p, folga):
    """tira os pontos que mudam a linha em menos que a folga (Douglas-Peucker, em 3D)"""
    fica = np.zeros(len(p), bool)
    fica[[0, -1]] = True
    pilha = [(0, len(p) - 1)]
    while pilha:
        a, b = pilha.pop()
        if b - a < 2:
            continue
        d = p[b] - p[a]
        v = p[a + 1:b] - p[a]
        t = np.clip(v @ d / max(d @ d, 1e-18), 0, 1)
        e = np.linalg.norm(v - t[:, None] * d, axis=1)
        k = int(e.argmax())
        if e[k] > folga:
            fica[a + 1 + k] = True
            pilha += [(a, a + 1 + k), (a + 1 + k, b)]
    return p[fica]


def curva(pontos, n=12, fechada=False):
    """contorno liso (Catmull-Rom centrípeta). Um ponto escrito como (x, y, 1) é uma quina viva"""
    q = [tuple(p[:2]) for p in pontos]
    viva = [len(p) > 2 and bool(p[2]) for p in pontos]
    m = len(q)
    q = np.array(q, float)
    saida = []
    for i in range(m if fechada else m - 1):
        a, b = q[i], q[(i + 1) % m]
        p0 = a * 2 - b if viva[i] or (not fechada and i == 0) else q[i - 1]
        p3 = b * 2 - a if viva[(i + 1) % m] or (not fechada and i == m - 2) else q[(i + 2) % m]
        t0, t1 = 0, np.linalg.norm(a - p0) ** 0.5 + 1e-9
        t2 = t1 + np.linalg.norm(b - a) ** 0.5 + 1e-9
        t3 = t2 + np.linalg.norm(p3 - b) ** 0.5 + 1e-9
        t = np.linspace(t1, t2, n, endpoint=False)[:, None]
        A1 = (t1 - t) / (t1 - t0) * p0 + (t - t0) / (t1 - t0) * a
        A2 = (t2 - t) / (t2 - t1) * a + (t - t1) / (t2 - t1) * b
        A3 = (t3 - t) / (t3 - t2) * b + (t - t2) / (t3 - t2) * p3
        B1 = (t2 - t) / (t2 - t0) * A1 + (t - t0) / (t2 - t0) * A2
        B2 = (t3 - t) / (t3 - t1) * A2 + (t - t1) / (t3 - t1) * A3
        saida.append((t2 - t) / (t2 - t1) * B1 + (t - t1) / (t2 - t1) * B2)
    if not fechada:
        saida.append(q[-1:])
    return np.vstack(saida)


def area(pontos, n=10):
    g = shapely.Polygon(curva(pontos, n, True))
    return g if g.is_valid else shapely.make_valid(g)


def torno(perfil, n=64):
    """gira um perfil [(raio, lateral)] em volta do eixo lateral do carro"""
    perfil = np.asarray(perfil, float)
    a = np.linspace(0, 2 * np.pi, n + 1)
    P = np.stack([np.cos(a)[:, None] * perfil[:, 0], np.broadcast_to(perfil[:, 1], (n + 1, len(perfil))), np.sin(a)[:, None] * perfil[:, 0]], 2)
    return Malha.de_grade(P, np.zeros_like(P))


def placa(forma, ponto):
    """a forma (no plano) virada em triângulos; `ponto` leva os cantos dela para o carro"""
    q = np.array([v for g in getattr(forma, 'geoms', [forma]) for t in shapely.constrained_delaunay_triangles(g).geoms for v in list(t.exterior.coords)[:3]])
    P = ponto(q)
    return Malha(P, np.zeros_like(P), np.zeros((len(P), 2)), np.arange(len(P)).reshape(-1, 3))._limpa().normais_por_face(40)
