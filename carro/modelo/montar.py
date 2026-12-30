"""Desenha o Honda City em cores chapadas e traços:  python3 montar.py <saida.bin>
Precisa de numpy e shapely. Os contornos (vidros, faróis, portas) estão em contornos.json, medidos em fotos.

No carro, x aponta para a frente, y para a esquerda e z para cima, em metros. O arquivo guarda só a metade esquerda e as
peças do meio; o app espelha o resto (src/mundo/city.ts, que também tem as cores de cada tinta e a largura dos traços)."""
import json
import os
import struct
import sys

import numpy as np
import shapely
from shapely.affinity import scale, translate
from shapely.geometry import LineString, Point, Polygon, box

import carroceria as c
from superficie import Malha, Q2, afinar, area, curva, placa, torno

C = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'contornos.json')))

# a ordem vale nos dois lados: a tinta de cada face, a força de cada traço e onde ele está (que decide a cor dele)
TINTAS = ['lataria', 'vidro', 'preto', 'cromo', 'farol', 'celula', 'drl', 'lanterna', 'clara', 'led', 'refletor', 'pisca', 'pisca_direita', 'pisca_tras', 'pisca_tras_direita', 'espelho', 'pneu', 'aro', 'raio', 'placa', 'azul', 'emblema']
FORCAS = ['forte', 'medio', 'fino', 'vinco']
FUNDOS = ['lataria', 'escuro', 'claro']


def cont(nome, eixos):
    """contorno medido, nos eixos pedidos, com a marca de quina"""
    v = np.array(C[nome], float)
    k = {'x': v[:, 0], 'y': v[:, 1], 'z': v[:, 2], 's': v[:, 3], 't': v[:, 4], 'f': (v[:, 0] - v[:, 1]) / Q2, 'r': (-v[:, 0] - v[:, 1]) / Q2}
    return [(p, q, bool(w)) for p, q, w in zip(k[eixos[0]], k[eixos[1]], v[:, 5])]


class Desenho:
    """as faces, por tinta, e os traços de uma parte do carro"""

    def __init__(self):
        self.faces, self.tracos = {}, []

    def por(self, tinta, m):
        if len(m.T):
            self.faces[tinta] = self.faces[tinta] + m if tinta in self.faces else m

    def traco(self, linhas, forca='medio', fundo='lataria', folga=.0009):
        for p in linhas:
            p = afinar(np.asarray(p, float), folga)
            if np.linalg.norm(np.diff(p, axis=0), axis=1).sum() > .006:
                self.tracos.append((p, FORCAS.index(forca) * 4 + FUNDOS.index(fundo)))


meia, meio, roda = Desenho(), Desenho(), Desenho()      # a metade esquerda, o que fica no meio e a roda
A, B, P1, P2 = c.corpo(3)
A0, B0 = A, B
na_frente = lambda m: (m.S[:, 0] < 7) & (m.P[:, 0] > 0)
atras = lambda m: (m.S[:, 0] > 18) & (m.P[:, 0] < 0)
de_lado = lambda m: m.P[:, 1] > .35
em_cima = lambda m: m.S[:, 1] > 6


def lado(x, z):
    """y da lateral de baixo no ponto (x, z)"""
    g = P1[len(P1) // 4: 3 * len(P1) // 4]
    ys = np.array([np.interp(z, l[:, 2], l[:, 1]) for l in g])
    o = np.argsort(g[:, g.shape[1] // 2, 0])
    return float(np.interp(x, g[o, g.shape[1] // 2, 0], ys[o]))


def raio_em(m, o, d):
    """onde a reta que sai de o na direção d encontra a superfície: (ponto, normal)"""
    V = m.P[m.T]
    v0, e1, e2 = V[:, 0], V[:, 1] - V[:, 0], V[:, 2] - V[:, 0]
    h = np.cross(d, e2)
    a = np.einsum('ij,ij->i', e1, h)
    a = np.where(np.abs(a) < 1e-12, 1e-12, a)
    s = o - v0
    u = np.einsum('ij,ij->i', s, h) / a
    q = np.cross(s, e1)
    v = q @ d / a
    t = np.einsum('ij,ij->i', e2, q) / a
    ok = np.flatnonzero((u > -1e-6) & (v > -1e-6) & (u + v < 1 + 1e-6))
    if not len(ok):
        return None
    i = ok[t[ok].argmin()]
    n = m.N[m.T[i]].T @ [1 - u[i] - v[i], u[i], v[i]]
    return o + d * t[i], n / np.linalg.norm(n)


def para_fora(m):
    """vira os triângulos se o volume fechado por eles der negativo"""
    a, b, c_ = (m.P[m.T[:, k]] for k in range(3))
    return m if np.einsum('ij,ij->i', a, np.cross(b, c_)).sum() > 0 else Malha(m.P, -m.N, m.S, m.T[:, ::-1])


def voltada(m, eixo, sinal):
    """vira os triângulos para o lado pedido"""
    return m if m.N[:, eixo].mean() * sinal > 0 else Malha(m.P, -m.N, m.S, m.T[:, ::-1])


grade_ = lambda P, ang=40, inverter=False: Malha.de_grade(np.asarray(P, float), np.zeros_like(np.asarray(P, float)), None, inverter).normais_por_face(ang)

# ---------- os vincos da lataria ----------
vinco = P1[:, -1]
meia.traco([vinco[(vinco[:, 0] < 1.50) & (vinco[:, 0] > -1.69) & (vinco[:, 1] > .7)]], 'vinco')
meia.traco(A0.riscar(LineString([(7.3, 2.75), (10, 2.9), (15.6, 2.9)]), 'st', lambda m: np.abs(m.P[:, 0]) < .96), 'vinco')
meia.traco(B0.riscar(LineString(curva([(2.03, .385), (1.80, .465), (1.50, .522), (1.19, .560)], 8)), 'xy', lambda m: m.P[:, 0] > .9), 'vinco')
meia.traco(B0.riscar(LineString([(27, 5.5), (27, 11)]), 'st'), 'vinco')
meia.traco(A0.riscar(LineString([(19.6, 6.45), (26, 6.45)]), 'st', atras), 'vinco')

# ---------- portas, capô, mala e para-choques ----------
porta = Polygon(curva(cont('porta_t', 'xz') + cont('porta_b', 'xz'), 6, True)).boundary
meio_portas = LineString(curva(cont('corte_b1', 'xz') + cont('corte_b2', 'xz'), 6))
do_teto = lambda m: (m.P[:, 1] > .5) & (m.S[:, 1] < 7.3)
for l in (porta, meio_portas):
    meia.traco(A0.riscar(l, 'xz', de_lado), 'forte')
    meia.traco(B0.riscar(l, 'xz', do_teto), 'medio')
for n in ('para_f', 'para_r'):
    meia.traco(A0.riscar(LineString(curva(cont(n, 'xz'), 6)), 'xz', de_lado))
meia.traco(A0.riscar(LineString(curva(cont('mala_lant', 'yz') + cont('mala_b', 'yz')[2:] + [(-.03, .645)], 6)), 'yz', atras), 'forte')
meia.traco(B0.riscar(LineString(curva([(-1.757, .583)] + [p[:2] for p in cont('mala_c', 'xy')[1:]] + [(-2.125, .556)], 6)), 'xy', lambda m: m.P[:, 0] < -1.6), 'forte')
meia.traco(B0.riscar(LineString(curva([(1.735, .722)] + [p[:2] for p in cont('capo_l', 'xy')[1:]], 6)), 'xy', lambda m: m.P[:, 0] > .6), 'forte')
meia.traco([P2[0][P2[0][:, 1] < .76]], 'forte')
tampa = Polygon(curva([p[:2] for p in cont('tanque_c', 'xz') + cont('tanque_b', 'xz')], 6, True)).boundary
meio.traco([p * (1, 1, 1) for m in (A0, B0) for p in m.riscar(tampa, 'xz', lambda q: (q.P[:, 1] > .6) & (q.P[:, 0] < -1))])

# ---------- caixas de roda ----------
RODA, CAIXA = (1.30, .298), .352
for sx in (1, -1):
    furo = Point(sx * RODA[0], RODA[1]).buffer(CAIXA, quad_segs=14)
    _, A = A.recortar(furo, 'xz', de_lado)
    ang = np.linspace(np.radians(-16), np.radians(196), 31)
    aro = np.stack([sx * RODA[0] + np.cos(ang) * CAIXA, RODA[1] + np.sin(ang) * CAIXA], 1)
    y = np.array([lado(*p) for p in aro])
    fita = [np.column_stack([aro[:, 0], v, aro[:, 1]]) for v in (y, np.full(len(y), .55))]
    meia.por('preto', grade_(np.stack(fita, 1), inverter=True))
    meia.traco([fita[0]], 'forte')
    leque = Point(sx * RODA[0], RODA[1]).buffer(CAIXA + .01, quad_segs=10).intersection(box(-9, .225, 9, 9))
    meia.por('preto', voltada(placa(leque, lambda q: np.column_stack([q[:, 0], np.full(len(q), .55), q[:, 1]])), 1, 1))


def peca(m, tinta, forma, eixos, onde=None, forca=None, fundo='lataria', em=None):
    """recorta a forma da malha, pinta de outra tinta e risca o contorno. Devolve o que sobrou da malha"""
    dentro, fora = m.recortar(forma, eixos, onde)
    (em or meia).por(tinta, dentro)
    if forca:
        (em or meia).traco(dentro_de(A0 if m is A or eixos in ('fz', 'rz', 'yz', 'st') else B0, forma, eixos, onde), forca, fundo)
    return fora


def dentro_de(m, forma, eixos, onde):
    """o contorno da forma em cima da superfície, sem a linha do meio do carro, que não existe"""
    r = []
    for p in m.riscar(forma.boundary, eixos, onde):
        fica = np.abs(p[:, 1]) > 1e-3
        cortes = np.flatnonzero(np.diff(np.r_[False, fica, False].astype(int)))
        r += [p[max(0, a - 1):b + 1] for a, b in zip(cortes[::2], cortes[1::2])]
    return [p for p in r if len(p) > 1]


# ---------- frente ----------
farol = area([(p, q + (.03 if i > 15 else 0), w) for i, (p, q, w) in enumerate(cont('farol', 'fz'))], 8)
sob = area([(p, q + (.03 if i < 5 else 0), w) for i, (p, q, w) in enumerate(cont('sobrancelha', 'fz'))], 8)
farol = farol.union(sob.intersection(farol.buffer(.02)))
F, A = A.recortar(farol, 'fz', na_frente)
meia.traco(dentro_de(A0, farol, 'fz', na_frente), 'forte')
F = peca(F, 'cromo', sob, 'fz', na_frente, 'fino', 'claro')
F = peca(F, 'drl', area(cont('drl', 'fz'), 8), 'fz', na_frente, 'fino', 'claro')
seta = Polygon([(.790, .770), (.690, .800), (.560, .84), (.55, .74), (.690, .725), (.780, .695)])
F = peca(F, 'pisca', seta.intersection(farol.buffer(-.006)), 'fz', na_frente, 'fino', 'claro')
for q in ([(1.150, .660, 1), (1.142, .708, 1), (1.012, .726, 1), (.992, .662, 1)], [(.972, .667, 1), (.992, .733, 1), (.826, .762, 1), (.806, .682, 1)]):
    F = peca(F, 'celula', area(q, 3).buffer(-.004).buffer(.004), 'fz', na_frente, 'fino', 'claro')
meia.por('farol', F)
for nome, r in (('projetor', .034), ('refletor_f1', .021), ('refletor_f2', .017)):
    x, y, z = C[nome][0][:3]
    roda_ = Point((x - y) / Q2, z).buffer(r, quad_segs=7)
    meia.traco(A0.riscar(roda_.boundary, 'fz', na_frente), 'fino', 'claro')
cromo = area([(-.02 if p < .03 else p, q + (.04 if i < 3 else 0), w) for i, (p, q, w) in enumerate(cont('cromo', 'yz'))], 8)
A = peca(A, 'cromo', cromo, 'yz', na_frente, 'medio')
do_meio = lambda nome: area([(p if p > .05 else -.02, q, w) for p, q, w in cont(nome, 'yz')], 8)
gr, gb = do_meio('grade'), do_meio('grade_baixo')
A = peca(A, 'preto', gr, 'yz', na_frente, 'medio')
for z in np.linspace(.580, .640, 4):
    meia.traco(A0.riscar(LineString([(0, z), (.2, z + .002), (.45, z + .012)]).intersection(gr), 'yz', na_frente), 'fino', 'escuro')
L, A = A.recortar(gb, 'yz', na_frente)
meia.traco(dentro_de(A0, gb, 'yz', na_frente), 'medio')
L = peca(L, 'cromo', LineString([(-.02, .291), (.224, .2905), (.44, .2945)]).buffer(.0065, cap_style='flat'), 'yz', na_frente)
meia.por('preto', L)
for z in (.322, .350, .378, .406):
    meia.traco(A0.riscar(LineString([(0, z), (.3, z), (.6, z)]).intersection(gb), 'yz', na_frente), 'fino', 'escuro')
meia.traco(A0.riscar(Point(.395, .352).buffer(.026, quad_segs=6).boundary, 'yz', na_frente), 'fino', 'escuro')
lab = Polygon([(-1, -1), (-1, 1.85), (.2, 1.82), (1.1, 1.8), (2.2, 1.88), (2.72, 1.82), (2.95, 1.6), (3.12, 1.1), (3.35, .4), (3.42, -1)])
A = peca(A, 'preto', lab, 'st')
V, A = A.recortar(area(cont('respiro', 'fz'), 8), 'fz', na_frente)
meia.traco(dentro_de(A0, area(cont('respiro', 'fz'), 8), 'fz', na_frente), 'medio')
lam = area(cont('respiro_lam', 'fz'), 6)
V = peca(V, 'preto', lam, 'fz', na_frente)
meia.por('lataria', V)
meia.traco(dentro_de(A0, lam, 'fz', na_frente), 'fino')
for z in (.365, .400, .435, .470):
    meia.traco(A0.riscar(LineString([(.6, z + .012), (1.0, z - .008)]).intersection(lam), 'fz', na_frente), 'fino', 'escuro')

# ---------- traseira ----------
lt = area([(p, q + (.03 if i < 5 else 0), w) for i, (p, q, w) in enumerate(cont('lanterna', 'rz'))], 8)
R, A = A.recortar(lt, 'rz', atras)
meia.traco(dentro_de(A0, lt, 'rz', atras), 'forte')
R = peca(R, 'pisca_tras', area(cont('jan_lant', 'rz'), 6), 'rz', atras, 'fino', 'escuro')
R = peca(R, 'clara', area(cont('jan_lant_i', 'rz'), 6), 'rz', atras, 'fino', 'escuro')
fio = shapely.union_all([LineString(curva([p[:2] for p in cont(n, 'rz')], 8)).buffer(.0085, cap_style='flat', join_style='round', quad_segs=3) for n in ('led', 'led_i')])
R = peca(R, 'led', fio, 'rz', atras)
pt = [p[:2] for p in cont('led_p', 'rz') + cont('led_p2', 'rz')]
R = peca(R, 'led', shapely.union_all([LineString(pt[:2]).buffer(.004), LineString(pt[2:]).buffer(.004)]), 'rz', atras)
meia.por('lanterna', R)
A = peca(A, 'refletor', area(cont('refletor', 'rz'), 5), 'rz', atras, 'medio')
nicho = Polygon([(-.4, .872), (.300, .872), (.338, .800), (.398, .712), (.372, .684), (.2, .679), (-.4, .679)])
meia.traco(dentro_de(A0, nicho, 'yz', atras), 'medio')
A = peca(A, 'preto', Polygon([(18.2, -1), (18.2, 1.8)] + [(p, q) for p, q, _ in cont('preto_t', 'st')] + [(27, 3.2), (27, -1)]), 'st', None, 'medio')

# ---------- vidros ----------
na_janela = lambda m: (m.P[:, 1] > .5) & (m.S[:, 1] < 6.6)
dlo = area(cont('dlo', 'xz'), 5)
D, B = B.recortar(dlo, 'xz', na_janela)
meia.traco(B0.riscar(dlo.boundary, 'xz', na_janela), 'forte')
for v in ('vidro1', 'vidro2', 'vidro3'):
    vidro = area(cont(v, 'xz'), 6)
    g, D = D.recortar(vidro, 'xz')
    meia.por('vidro', g)
    meia.traco(B0.riscar(vidro.boundary, 'xz', na_janela), 'medio', 'escuro')
meia.por('preto', D)
tr = lambda x, d: float(c.TRILHO(x)[0]) - d
pb = Polygon([(x, tr(x, .010)) for x in np.linspace(1.012, .262, 9)] + [(.262 + .098 * (1 - (y / .566) ** 2), y) for y in (.45, .3, .15, 0, -.05)] + [(1.128, -.05), (1.128, 0)] + [(1.128 - .108 * (y / .695) ** 2, y) for y in (.2, .4, .55, .66)])
cw = Polygon([(1.166, -.05), (1.166, 0), (1.158, .22), (1.122, .46), (1.07, .60), (1.018, .70), (1.005, .70), (1.0, .69), (1.03, .5), (1.08, .3), (1.10, 0), (1.10, -.05)])
vt = Polygon([(-1.842, -.05), (-1.842, 0), (-1.835, .2), (-1.815, .4), (-1.785, .51)] + [(x, tr(x, .012)) for x in np.linspace(-1.752, -1.152, 8)] + [(-1.114 - .036 * (y / .51) ** 2, y) for y in (.4, .25, .1, 0, -.05)])
B = peca(B, 'vidro', pb, 'xy', em_cima)
B = peca(B, 'preto', cw.difference(pb), 'xy', em_cima)
B = peca(B, 'vidro', vt, 'xy', em_cima)
for f, forca in ((pb, 'forte'), (cw, 'medio'), (vt, 'forte')):
    meia.traco(dentro_de(B0, f, 'xy', em_cima), forca)
for x in np.linspace(-1.225, -1.765, 8):         # os fios do desembaçador
    meia.traco(B0.riscar(LineString([(x, 0), (x + .004, .3), (x + .016, .7)]).intersection(vt.buffer(-.055)), 'xy', em_cima), 'fino', 'escuro')
meia.traco(B0.riscar(LineString([(x, tr(x, 0)) for x in np.linspace(.262, -1.148, 24)]), 'xy', lambda m: m.S[:, 1] > 5.2))
de_cima = lambda x, y: raio_em(B0, np.array([x, y, 3.]), np.array([0, 0, -1.]))
for (px, py), (qx, qy) in (((1.105, .52), (.985, -.10)), ((1.128, -.12), (1.035, -.62))):       # limpadores
    v = [(px + (qx - px) * t, py + (qy - py) * t) for t in np.linspace(0, 1, 12)]
    z = [de_cima(a, abs(b)) for a, b in v]
    meio.traco([[(a, b, h[0][2] + .012) for (a, b), h in zip(v, z) if h]], 'medio', 'escuro')

# ---------- maçanetas, retrovisor e barbatana ----------
for x, z in ((-.045, .822), (-1.024, .860)):
    copo = Polygon([(np.cos(a) * .066 * abs(np.cos(a)) ** .15, np.sin(a) * .047) for a in np.linspace(0, 2 * np.pi, 28, endpoint=False)])
    alca = Polygon([(np.cos(a) * .124, np.sin(a) * .0175 * abs(np.sin(a)) ** .2 - np.cos(a) * .004) for a in np.linspace(0, 2 * np.pi, 32, endpoint=False)])
    copo, alca = translate(copo, x + .022, z - .008), translate(alca, x - .008, z + .003)
    meia.traco(A0.riscar(copo.boundary.difference(alca), 'xz', de_lado), 'fino')
    meia.traco(A0.riscar(alca.boundary, 'xz', de_lado), 'medio')
# retrovisor: seções em D ao longo de y; medidas tiradas das fotos de frente e de trás
est = np.array([  # y, z de baixo, z de cima, x da nuca, x da ponta da frente
    (.802, 1.020, 1.075, .540, .600), (.810, .998, 1.098, .534, .632), (.830, .981, 1.115, .530, .656), (.870, .973, 1.127, .528, .668), (.915, .973, 1.127, .528, .664),
    (.955, .976, 1.119, .529, .648), (.988, .988, 1.106, .531, .620), (1.010, 1.004, 1.091, .534, .590), (1.026, 1.028, 1.070, .538, .560)])
ys = np.linspace(est[0, 0], est[-1, 0], 13)
sec = np.stack([c.suave(*[(e[0], e[k]) for e in est])(ys) for k in range(1, 5)], 1)
ang = np.linspace(-np.pi / 2, np.pi / 2, 9)
casca = voltada(grade_([[(xn + (xf - xn) * max(0, np.cos(a)) ** .75, y, (z0 + z1) / 2 + (z1 - z0) / 2 * np.sign(np.sin(a)) * abs(np.sin(a)) ** .9) for a in ang] for y, (z0, z1, xn, xf) in zip(ys, sec)], 70), 0, 1)
na_ponta = lambda m: m.P[:, 0] > .54
corte = [(.79, 1.030), (.93, 1.025), (1.04, 1.044)]
meia.traco(casca.riscar(LineString(corte), 'yz', na_ponta), 'medio')
baixo, cima = casca.recortar(Polygon([(.7, .8), (1.1, .8), (1.1, 1.05), *corte[::-1], (.7, 1.03)]), 'yz')
meia.por('lataria', cima)
meia.por('preto', baixo)
costas = Polygon([(y, s[0]) for y, s in zip(ys, sec)] + [(y, s[1]) for y, s in zip(ys[::-1], sec[::-1])])
xn = c.suave(*[(e[0], e[3]) for e in est])
na_nuca = lambda dx: lambda q: np.column_stack([xn(q[:, 0]) + dx, q[:, 0], q[:, 1]])
espelho = costas.buffer(-.023).buffer(.012)
meia.por('preto', voltada(placa(costas.difference(espelho), na_nuca(0)), 0, -1))
meia.por('espelho', voltada(placa(espelho, na_nuca(0)), 0, -1))
meia.traco([na_nuca(-.001)(np.array(espelho.exterior.coords))], 'fino', 'escuro')
pe_b = np.array([(.800, .950), (.705, .902), (.600, .915), (.580, .955), (.640, .985), (.750, .985), (.800, .950)])
pe_t = np.array([(.660, .860), (.630, .822), (.570, .822), (.548, .860), (.575, .905), (.640, .905), (.660, .860)])
base = np.array([(x, float(np.interp(z, [.90, .92, .96, .99], [.842, .840, .800, .775])) - .004, z) for x, z in pe_b])
topo = np.array([(x, y, .990) for x, y in pe_t])
meia.por('preto', para_fora(grade_([base * (1 - k) + topo * k + (0, .012 * np.sin(np.pi * k), 0) for k in (0, .5, 1)], 35)))
# a barbatana no teto
u = np.linspace(0, 1, 9)
fil = []
for h in np.linspace(0, 1, 6):
    x0, x1 = -.940 - .150 * (1 - (1 - h * h) ** .5), -1.150 + .022 * h
    x = x0 + (x1 - x0) * u
    zb = np.array([float(c.CENTRO(v)) for v in x]) - .004
    larg = (.034 * (1 - h ** 1.7) + .0035) * np.clip(np.sin(np.pi * np.clip(u * .5 + .02, 0, 1)), 0, 1) ** 1.1 * np.where(u > .97, .55, 1)
    fil.append(np.column_stack([x, larg, zb + (1.489 - zb) * h ** .95]))
fil = np.array(fil)
meia.por('lataria', voltada(grade_(fil, 60), 1, 1))
meia.por('preto', voltada(grade_(np.stack([fil[:, -1], fil[:, -1] * (1, 0, 1)], 1), 60), 0, -1))
meia.traco([fil[0]], 'fino')

# ---------- emblemas, nome na mala e placas ----------
LETRAS = {'C': [[(.86, .80), (.72, .92), (.30, .92), (.09, .72), (.09, .28), (.30, .08), (.72, .08), (.86, .20)]], 'I': [[(.1, 0), (.1, 1)]],
          'T': [[(0, .92), (.92, .92)], [(.46, 0), (.46, .92)]], 'Y': [[(.02, 1), (.48, .46), (.94, 1)], [(.48, 0), (.48, .46)]]}


def escrever(palavra, alt, espaco=.16):
    """os traços da palavra, com o começo em 0; devolve também a largura"""
    x, r = 0, []
    for ch in palavra:
        larg = max(p[0] for l in LETRAS[ch] for p in l)
        r += [np.array([((x + a) * alt * 1.55, b * alt) for a, b in l]) for l in LETRAS[ch]]
        x += larg + espaco
    return r, (x - espaco) * alt * 1.55


def emblema(alt):
    f = area([(-.50, .40), (-.44, .47), (0, .5), (.44, .47), (.50, .40), (.43, -.36), (.36, -.46), (0, -.49), (-.36, -.46), (-.43, -.36)], 4)
    h = Polygon([(-.335, .385), (-.215, .385), (-.170, .075), (.170, .075), (.215, .385), (.335, .385), (.262, -.375), (.150, -.375), (.165, -.075), (-.165, -.075), (-.150, -.375), (-.262, -.375)])
    return [scale(g, alt * 1.22, alt, origin=(0, 0)) for g in (shapely.union_all([f.difference(scale(f, .86, .84)), h]), f)]


for x, z, alt, sinal in ((2.176, .677, .100, 1), (-2.2365, .955, .072, -1)):
    h, f = emblema(alt)
    pousar = lambda dx: lambda q: np.column_stack([x + sinal * (dx - .02 * q[:, 1]), sinal * q[:, 0], z + q[:, 1]])
    meio.por('preto', voltada(placa(f, pousar(.004)), 0, sinal))
    meio.por('emblema', voltada(placa(h, pousar(.010)), 0, sinal))
    meio.traco([pousar(.010)(np.array(f.exterior.coords))], 'fino')
letras, larg = escrever('CITY', .030)
na_mala = lambda q: np.array([(r[0] + r[1] * .003) for y, z in q for r in [raio_em(B0, np.array([-3., y, z]), np.array([1., 0, 0]))] if r])
for l in letras:
    fina = np.vstack([np.linspace(a, b, 4) for a, b in zip(l[:-1], l[1:])])
    p = na_mala(np.column_stack([.535 - fina[:, 0], .961 + fina[:, 1]]))
    if len(p) > 1:
        meio.traco([p], 'medio')
for x, z, sinal, inclina in ((2.247, .46, 1, .02), (-2.216, .8, -1, .06)):
    na_placa = lambda q, dx=0: np.column_stack([x + sinal * dx - inclina * q[:, 1], sinal * q[:, 0], z + q[:, 1]])
    meio.por('placa', voltada(placa(box(-.2, -.065, .2, .037), na_placa), 0, sinal))
    meio.por('azul', voltada(placa(box(-.2, .037, .2, .065), na_placa), 0, sinal))
    meio.traco([na_placa(np.array(box(-.2, -.065, .2, .065).exterior.coords), .002)], 'medio')
    letras, larg = escrever('CITY', .062)
    meio.traco([na_placa(l - (larg / 2, .046), .003) for l in letras], 'fino', 'claro')

# ---------- fundo do carro ----------
anel = P1[:, 0]
fundo = Polygon([(p[0], p[1]) for p in anel] + [(anel[-1][0], 0), (anel[0][0], 0)]).buffer(0)
fundo = fundo.difference(box(1.30 - CAIXA, .545, 1.30 + CAIXA, 1)).difference(box(-1.30 - CAIXA, .545, -1.30 + CAIXA, 1)).simplify(.01)
o = np.argsort(anel[:, 0])
meia.por('preto', voltada(placa(fundo, lambda q: np.column_stack([q, np.interp(q[:, 0], anel[o, 0], anel[o, 2]) + .012])), 2, -1))
meia.por('lataria', A)
meia.por('lataria', B)

# ---------- roda (aro 15), com o eixo na origem e a face para +y ----------
n = 40
circulo = lambda r, y, k=n: np.array([(np.cos(a) * r, y, np.sin(a) * r) for a in np.linspace(0, 2 * np.pi, k + 1)])
roda.por('pneu', para_fora(torno([(.205, .076), (.232, .093), (.262, .098), (.2885, .084), (.298, .050), (.298, -.050), (.2885, -.084), (.262, -.098), (.205, -.080)], n).normais_por_face(35)))
prato = lambda dy=0: lambda q: np.column_stack([q[:, 0], .050 + dy + .022 * np.clip(np.hypot(q[:, 0], q[:, 1]) / .205, 0, 1) ** 2, q[:, 1]])
aro = Point(0, 0).buffer(.2055, quad_segs=10)
# o fundo acompanha a concha do aro, senão ele cobre os raios
roda.por('aro', voltada(torno([(r, float(prato(-.004)(np.array([[r, 0]]))[0, 1])) for r in (.2055, .160, .110, .055, 0)], 30).normais_por_face(40), 1, 1))
largos = []
rr = np.linspace(0, 1, 4)
for k in range(12):
    a = 2 * np.pi * k / 12 + .09
    gira = lambda p, a: [(u * np.cos(a) - v * np.sin(a), u * np.sin(a) + v * np.cos(a)) for u, v in p]
    r0, larg = .050 + .150 * rr, np.interp(rr, [0, .25, .6, 1], [.0060, .0095, .0125, .0160])
    onda = .0055 * np.sin(np.pi * rr) - .004 * rr
    largos.append(Polygon(gira([(r, o - w) for r, o, w in zip(r0, onda, larg)] + [(r, o + w) for r, o, w in zip(r0[::-1], onda[::-1], larg[::-1])], a)))
    roda.traco([prato(.004)(np.array(gira([(.060, 0), (.200, 0)], a + np.pi / 12)))], 'fino', 'escuro')
raios = shapely.union_all([*largos, Point(0, 0).buffer(.058, quad_segs=6), aro.difference(Point(0, 0).buffer(.1960, quad_segs=10))])
roda.por('raio', voltada(placa(raios, prato(.006)), 1, 1))
roda.traco([circulo(.2065, .078)], 'medio', 'escuro')
roda.traco([circulo(.268, .0985)], 'fino', 'escuro')
roda.traco([circulo(.028, .058, 14)], 'fino', 'claro')

# ---------- a silhueta: uma casca simples, que o app engorda um pouco e pinta por trás ----------
CA, CB, Q1, Q2_ = c.corpo(2)
borda_a, borda_b = Q1[:, -1], Q2_[:, 0]
for m, alvo in ((CA, CB), (CB, CA)):            # na emenda, a mesma normal dos dois lados: sem fresta no contorno
    seam = np.flatnonzero(m.S[:, 1] == (m.S[:, 1].max() if m is CA else m.S[:, 1].min()))
    outra = np.flatnonzero(alvo.S[:, 1] == (alvo.S[:, 1].max() if alvo is CA else alvo.S[:, 1].min()))
    d = np.linalg.norm(m.P[seam][:, None] - alvo.P[outra][None], axis=2)
    v = m.N[seam] + alvo.N[outra][d.argmin(1)]
    m.N = m.N.copy()
    m.N[seam] = v / np.linalg.norm(v, axis=1, keepdims=True)
silhueta = CA + CB + casca + voltada(grade_(fil, 60), 1, 1)


def gravar(arquivo):
    """para cada parte: quantos vértices e índices, os vértices (x, y, z em 1/8000 m e a tinta; a normal) e os índices;
    depois quantos pontos e traços, os pontos (x, y, z e o tipo do traço) e quantos pontos tem cada um"""
    gl = lambda v: np.stack([v[:, 1], v[:, 2], v[:, 0]], 1)     # no app: x para a esquerda do carro, y para cima, z para a frente
    d = bytearray()

    def por(a, tipo):
        d.extend(np.asarray(a).astype(tipo).tobytes())
        while len(d) % 4:
            d.append(0)

    resumo = []
    for parte in (meia, meio, roda, silhueta):
        faces = {'lataria': parte} if isinstance(parte, Malha) else parte.faces
        P, N, T, k = [], [], [], 0
        for tinta, m in faces.items():
            m = m.enxuta()
            P.append(np.column_stack([np.rint(gl(m.P) * 8000), np.full(len(m.P), TINTAS.index(tinta))]))
            N.append(np.column_stack([np.rint(gl(m.N) * 127), np.zeros(len(m.P))]))
            T.append(m.T + k)
            k += len(m.P)
        T = np.vstack(T)
        por([k, T.size], '<u4')
        por(np.vstack(P), '<i2')
        por(np.vstack(N), 'i1')
        por(T, '<u2')
        tr = [] if isinstance(parte, Malha) else parte.tracos
        por([sum(len(p) for p, _ in tr), len(tr)], '<u4')
        if tr:
            por(np.vstack([np.column_stack([np.rint(gl(p) * 8000), np.full(len(p), t)]) for p, t in tr]), '<i2')
            por([len(p) for p, _ in tr], '<u2')
        resumo.append((len(T), k, len(tr), sum(len(p) for p, _ in tr)))
        assert k < 65536
    open(arquivo, 'wb').write(d)
    print(f'{arquivo}: {len(d) / 1024:.0f} kB; triângulos, vértices, traços e pontos de cada parte: {resumo}')


gravar(sys.argv[1])
