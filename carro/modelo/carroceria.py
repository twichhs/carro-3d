"""A lataria do Honda City sedã 2024: pontos medidos em fotos (metros; x para a frente, y para a esquerda, z para cima,
zero no chão, no meio do entre-eixos) e as duas superfícies lisas que passam por eles."""
import numpy as np

from superficie import Malha, _spline, superficie


def suave(*pares):
    """função lisa que passa pelos pares (x, valor), sem ondular entre eles"""
    p = np.array(sorted(pares), float)
    x, v = p[:, 0], p[:, 1:]
    d = np.diff(v, axis=0) / np.diff(x)[:, None]
    m = np.zeros_like(v)
    m[0], m[-1] = d[0], d[-1]
    h = np.diff(x)
    for i in range(1, len(x) - 1):
        a, b, w1, w2 = d[i - 1], d[i], 2 * h[i] + h[i - 1], h[i] + 2 * h[i - 1]
        with np.errstate(divide='ignore', invalid='ignore'):
            m[i] = np.where(a * b > 0, (w1 + w2) / (w1 / a + w2 / b), 0)

    def f(q):
        q = np.asarray(q, float)
        i = np.clip(np.searchsorted(x, q) - 1, 0, len(x) - 2)
        t = ((q - x[i]) / h[i])[..., None]
        H = h[i][..., None]
        r = (2 * t**3 - 3 * t**2 + 1) * v[i] + (t**3 - 2 * t**2 + t) * H * m[i] + (-2 * t**3 + 3 * t**2) * v[i + 1] + (t**3 - t**2) * H * m[i + 1]
        fora_e, fora_d = q < x[0], q > x[-1]
        r = np.where(fora_e[..., None], v[0] + m[0] * (q - x[0])[..., None], np.where(fora_d[..., None], v[-1] + m[-1] * (q - x[-1])[..., None], r))
        return r[..., 0] if v.shape[1] == 1 else r
    return f


# ---------- linhas que correm ao longo do carro ----------
VINCO = suave((1.558, .788, .855), (1.42, .803, .853), (1.30, .812, .855), (1.175, .822, .861), (.888, .836, .876), (.656, .842, .885), (.30, .846, .897), (0, .848, .908),
              (-.227, .848, .916), (-.6, .846, .925), (-1.0, .840, .932), (-1.258, .828, .935), (-1.5, .806, .931), (-1.704, .778, .928))
CINTURA = suave((.95, .772, .952), (.90, .772, .958), (.526, .776, .978), (.147, .778, .992), (-.16, .777, 1.001), (-.57, .773, 1.010), (-.98, .759, 1.018), (-1.25, .744, 1.021),
                (-1.40, .734, 1.017), (-1.54, .722, 1.008), (-1.66, .711, .996), (-1.70, .707, .990), (-1.76, .703, .981), (-1.80, .702, .972), (-1.82, .703, .966), (-1.845, .708, .957))
MOLDURA = suave((.985, .735, .985), (.94, .727, 1.005), (.84, .713, 1.052), (.775, .703, 1.085), (.674, .686, 1.143), (.561, .667, 1.212), (.464, .648, 1.262), (.361, .628, 1.306), (.259, .611, 1.342),
                (.156, .599, 1.369), (.052, .592, 1.387), (-.10, .588, 1.401), (-.301, .587, 1.406), (-.467, .588, 1.404), (-.674, .592, 1.395), (-.881, .601, 1.370), (-1.03, .614, 1.328), (-1.10, .622, 1.300),
                (-1.26, .640, 1.215), (-1.42, .653, 1.140), (-1.57, .660, 1.083), (-1.70, .660, 1.040), (-1.75, .659, 1.026), (-1.84, .656, 1.004), (-1.91, .653, .985), (-1.93, .653, .975), (-1.97, .655, .957))
TRILHO = suave((1.015, .705, 1.011), (.985, .700, 1.026), (.848, .677, 1.096), (.679, .648, 1.186), (.487, .616, 1.279), (.259, .576, 1.378), (.05, .556, 1.420), (-.2, .549, 1.434), (-.45, .547, 1.436), (-.7, .543, 1.427),
               (-.93, .534, 1.402), (-1.148, .523, 1.346), (-1.326, .543, 1.276), (-1.478, .556, 1.209), (-1.631, .570, 1.146), (-1.757, .578, 1.092), (-1.80, .581, 1.080), (-1.92, .588, 1.054), (-2.045, .592, 1.024), (-2.078, .584, .998), (-2.10, .572, .955))
CENTRO = suave((1.163, 1.030), (1.125, 1.052), (1.013, 1.114), (.905, 1.171), (.798, 1.220), (.690, 1.264), (.602, 1.299), (.499, 1.344), (.391, 1.385), (.284, 1.419), (.176, 1.443), (.068, 1.458), (-.039, 1.468), (-.147, 1.474),
               (-.362, 1.477), (-.578, 1.472), (-.793, 1.458), (-1.008, 1.432), (-1.114, 1.405), (-1.221, 1.371), (-1.318, 1.334), (-1.404, 1.299), (-1.490, 1.261), (-1.598, 1.214), (-1.706, 1.165), (-1.813, 1.116),
               (-1.845, 1.101), (-1.90, 1.092), (-2.05, 1.074), (-2.185, 1.060))
CAPO = suave((2.135, .772), (2.122, .781), (2.069, .817), (2.015, .849), (1.961, .877), (1.907, .899), (1.843, .921), (1.778, .938), (1.692, .956), (1.584, .973), (1.476, .988), (1.368, 1.003), (1.303, 1.012), (1.163, 1.030))

# borda da frente do capô e linha de cima das lanternas, do centro para a lateral
BORDA_F = np.array([(2.135, 0, .772), (2.122, .2, .776), (2.078, .392, .785), (1.93, .545, .804), (1.81, .655, .824), (1.69, .735, .841), (1.558, .788, .855)])
BORDA_T = np.array([(-2.235, 0, .897), (-2.230, .21, .899), (-2.200, .41, .906), (-2.107, .58, .921), (-2.02, .690, .937), (-1.845, .757, .936), (-1.704, .778, .928)])


def _pela_largura(borda, y):
    b = borda[np.argsort(borda[:, 1])]
    return suave(*[(p[1], p[0], p[2]) for p in b])(y)


# ---------- superfície de cima: capô, para-brisa, teto, laterais dos vidros, mala ----------
# cada estação é uma volta por cima do carro: x no vinco, na cintura, na moldura da porta, no trilho do teto e no centro
ESTACOES = [(.93, .95, .985, 1.015, 1.163), (.90, .915, .94, .985, 1.125), (.80, .80, .80, .848, 1.0), (.66, .66, .66, .679, .82), (.48, .48, .48, .487, .60), (.27, .27, .27, .259, .36), (.05, .05, .05, .05, .10),
            (-.2,) * 5, (-.45,) * 5, (-.7,) * 5, (-.93, -.93, -.93, -.93, -1.0), (-1.10, -1.10, -1.10, -1.148, -1.225), (-1.25, -1.25, -1.26, -1.326, -1.42), (-1.40, -1.40, -1.42, -1.478, -1.57),
            (-1.53, -1.54, -1.57, -1.631, -1.72), (-1.64, -1.66, -1.70, -1.757, -1.845), (-1.665, -1.70, -1.75, -1.80, -1.90), (-1.685, -1.76, -1.84, -1.92, -2.05), (-1.697, -1.80, -1.91, -2.045, -2.170)]
LARG = np.array([.985, .80, .55, .28, 0])   # do trilho ao centro


def _estacao(xe, xb, xm, xr, xc, zc=None):
    e, b, m, r = (np.array([x, *f(x)]) for x, f in ((xe, VINCO), (xb, CINTURA), (xm, MOLDURA), (xr, TRILHO)))
    zc = float(CENTRO(xc)) if zc is None else zc
    linhas = [e, e + (b - e) * .45 + (0, .004, 0), b, b + (m - b) * .36 + (0, .012, 0), b + (m - b) * .70 + (0, .012, 0), m]
    linhas += [m + (r - m) * .72 + (0, .002, .003)]
    for q in LARG:
        linhas.append(np.array([xc + (xr - xc) * q**2, r[1] * q, zc - (zc - r[2]) * q**2.3]))
    return np.array(linhas)


def malha_de_cima():
    """pontos de controle [estação][linha], do vinco esquerdo ao centro"""
    est = [_estacao(*s) for s in ESTACOES]
    n = est[0].shape[0]
    # capô: remendo entre a borda da frente e o pé do para-brisa, seguindo o perfil do centro e o vinco
    pe = est[0]
    y0 = np.array([.788, .765, .738, .705, .665, .618, .565, .500, .405, .285, .145, 0])
    f = np.column_stack([_pela_largura(BORDA_F, y0)[:, 0], y0, _pela_largura(BORDA_F, y0)[:, 1]])
    pe0 = pe.copy()
    pe0[1:, 1] = pe[1:, 1]
    lam = 1 - y0 / y0[0]
    capo = []
    for w in (0, .055, .17, .33, .50, .67, .83, .945):
        xe = 1.558 + (pe[0, 0] - 1.558) * w
        xc = 2.135 + (pe[-1, 0] - 2.135) * w
        E, C = np.array([xe, *VINCO(xe)]), np.array([xc, 0, float(CAPO(xc))])
        p = (1 - w) * f + w * pe0 + (1 - lam)[:, None] * (E - ((1 - w) * f[0] + w * pe0[0])) + lam[:, None] * (C - ((1 - w) * f[-1] + w * pe0[-1]))
        # as laterais do capô são um pouco mais altas que o meio
        p[:, 2] += .012 * np.sin(np.pi * np.clip(w * 1.05, 0, 1)) * np.exp(-((y0 - .47) / .14) ** 2)
        capo.append(p)
    # fundo da mala: lábio, face da placa e a linha de cima das lanternas
    lab = _estacao(-1.700, -1.82, -1.93, -2.075, -2.196, 1.046)
    y1 = np.array([.778, .768, .745, .720, .690, .655, .625, .575, .465, .32, .16, 0])
    t = np.column_stack([_pela_largura(BORDA_T, y1)[:, 0], y1, _pela_largura(BORDA_T, y1)[:, 1]])
    mei = lab * .42 + t * .58
    mei[7:, 0] = np.minimum(mei[7:, 0], lab[7:, 0] + .004)
    mei[7:, 2] = lab[7:, 2] * .40 + t[7:, 2] * .60
    sob = lab * .85 + t * .15
    sob[7:, 0] = lab[7:, 0] + .010
    sob[7:, 2] = lab[7:, 2] - .022
    return np.array(capo + est + [lab, sob, mei, t])


# ---------- cinta de baixo: para-choque da frente, portas, para-choque de trás ----------
FRENTE = np.array([  # [linha de baixo para cima][do centro para o lado]
    [(2.12, 0, .205), (2.11, .2, .205), (2.065, .41, .207), (1.985, .57, .21), (1.885, .70, .212), (1.78, .785, .205), (1.685, .825, .195)],
    [(2.185, 0, .222), (2.175, .2, .222), (2.125, .42, .225), (2.04, .59, .228), (1.935, .72, .23), (1.81, .812, .225), (1.69, .85, .215)],
    [(2.205, 0, .297), (2.195, .2, .297), (2.145, .425, .298), (2.06, .60, .298), (1.955, .735, .30), (1.82, .83, .30), (1.69, .864, .29)],
    [(2.208, 0, .38), (2.198, .2, .38), (2.15, .425, .38), (2.07, .60, .38), (1.965, .74, .38), (1.825, .838, .375), (1.69, .872, .36)],
    [(2.230, 0, .455), (2.218, .2, .455), (2.168, .425, .455), (2.075, .605, .455), (1.963, .738, .455), (1.828, .834, .455), (1.685, .873, .45)],
    [(2.234, 0, .528), (2.22, .2, .53), (2.162, .42, .532), (2.055, .59, .535), (1.945, .722, .54), (1.825, .820, .55), (1.675, .869, .56)],
    [(2.198, 0, .558), (2.184, .2, .562), (2.128, .40, .585), (2.022, .566, .597), (1.915, .70, .60), (1.812, .803, .62), (1.66, .858, .665)],
    [(2.165, 0, .60), (2.15, .2, .604), (2.098, .385, .622), (1.992, .545, .632), (1.885, .68, .64), (1.792, .787, .665), (1.64, .846, .745)],
    [(2.172, 0, .655), (2.158, .2, .658), (2.092, .375, .662), (1.972, .53, .655), (1.862, .665, .668), (1.772, .770, .70), (1.61, .822, .79)],
    [(2.180, 0, .733), (2.166, .2, .736), (2.11, .386, .742), (1.965, .54, .735), (1.85, .66, .75), (1.742, .755, .775), (1.585, .802, .825)],
    BORDA_F.tolist()])
TRAS = np.array([
    [(-2.15, 0, .262), (-2.14, .21, .262), (-2.10, .41, .262), (-2.03, .56, .262), (-1.945, .68, .26), (-1.81, .77, .25), (-1.66, .82, .235)],
    [(-2.215, 0, .285), (-2.205, .21, .285), (-2.16, .41, .285), (-2.085, .575, .287), (-1.985, .70, .287), (-1.835, .795, .275), (-1.67, .845, .26)],
    [(-2.255, 0, .335), (-2.245, .21, .335), (-2.20, .415, .335), (-2.12, .585, .337), (-2.01, .715, .337), (-1.85, .812, .325), (-1.68, .860, .31)],
    [(-2.285, 0, .39), (-2.275, .21, .39), (-2.23, .42, .39), (-2.145, .592, .39), (-2.03, .725, .39), (-1.86, .822, .385), (-1.685, .870, .375)],
    [(-2.303, 0, .455), (-2.293, .21, .455), (-2.248, .42, .455), (-2.16, .595, .455), (-2.04, .73, .455), (-1.865, .827, .455), (-1.69, .872, .455)],
    [(-2.303, 0, .53), (-2.293, .21, .53), (-2.248, .42, .53), (-2.158, .592, .53), (-2.04, .728, .53), (-1.865, .824, .54), (-1.69, .870, .55)],
    [(-2.275, 0, .60), (-2.265, .21, .60), (-2.22, .415, .603), (-2.138, .585, .60), (-2.03, .72, .60), (-1.86, .812, .62), (-1.69, .860, .65)],
    [(-2.215, 0, .634), (-2.207, .21, .636), (-2.18, .41, .65), (-2.118, .578, .665), (-2.022, .71, .67), (-1.855, .797, .70), (-1.69, .842, .745)],
    [(-2.192, 0, .71), (-2.185, .21, .71), (-2.166, .41, .72), (-2.107, .570, .73), (-2.018, .70, .735), (-1.85, .782, .775), (-1.695, .818, .82)],
    [(-2.197, 0, .80), (-2.190, .21, .80), (-2.170, .41, .80), (-2.100, .565, .80), (-2.015, .695, .80), (-1.848, .765, .85), (-1.70, .790, .88)],
    BORDA_T.tolist()])
SOLEIRA_VINCO = suave((1.0, .322), (.65, .330), (.242, .337), (-.2, .348), (-.57, .366), (-.776, .388), (-.98, .405), (-1.2, .41))


def _lado(x):
    ye, ze = VINCO(x)
    arco = max(0, 1 - abs(abs(x) - 1.30) / .42)
    porta = np.clip(min((1.42 - x) / .4, (x + 1.62) / .35), 0, 1)       # onde o vinco tem a reentrância embaixo
    zs = float(SOLEIRA_VINCO(x))
    p = [(.186, .800 + .02 * arco), (.212, .842 + .008 * arco), (zs - .062, .856 + .01 * arco), (zs, .872 + .002 * arco), (.45, .8635 + .0115 * arco), (.56, .8625 + .0125 * arco), (.67, .866 + .006 * arco)]
    p += [(ze - .150, ye + .020 + .012 * arco), (ze - .078, ye + .013 * porta + .020 * (1 - porta)), (ze - .032, ye - .010 * porta + .006 * (1 - porta)), (ze, ye)]
    return [(x, y, z) for z, y in p]


LADOS = [1.48, 1.30, 1.12, .95, .70, .35, 0, -.35, -.70, -.95, -1.12, -1.30, -1.48]


def malha_da_cinta():
    """pontos de controle [estação][linha], do centro da frente ao centro de trás, pelo lado esquerdo"""
    f = FRENTE.transpose(1, 0, 2)
    t = TRAS.transpose(1, 0, 2)[::-1]
    return np.concatenate([f, np.array([_lado(x) for x in LADOS]), t])


def cinta(det=(5, 4)):
    """anel fechado em volta do carro; devolve só a metade esquerda. S = (estação, linha)"""
    C = malha_da_cinta()
    m = len(C)
    anel = np.concatenate([C, (C[1:-1] * (1, -1, 1))[::-1]])
    M = len(anel)
    t = np.linspace(0, m - 1, (m - 1) * det[0] + 1)
    i = np.floor(t).astype(int)
    u = t - i
    b = np.stack([(1 - u)**3, 3 * u**3 - 6 * u**2 + 4, -3 * u**3 + 3 * u**2 + 3 * u + 1, u**3], 1) / 6
    d = np.stack([-(1 - u)**2, 3 * u**2 - 4 * u, -3 * u**2 + 2 * u + 1, u**2], 1) / 2
    A = np.zeros((len(t), M))
    D = np.zeros((len(t), M))
    for k in range(4):
        np.add.at(A, (np.arange(len(t)), (i + k - 1) % M), b[:, k])
        np.add.at(D, (np.arange(len(t)), (i + k - 1) % M), d[:, k])
    n = anel.shape[1]
    nos = np.concatenate([np.zeros(3), np.linspace(0, 1, n - 2), np.ones(3)])
    g = np.array([nos[j + 1:j + 4].mean() for j in range(n)])
    v = np.concatenate([np.linspace(a, c, det[1], endpoint=False) for a, c in zip(g[:-1], g[1:])] + [[1.0]])
    Bv = _spline(nos, 3, v)
    e = 1e-4
    Dv = (_spline(nos, 3, np.clip(v + e, 0, 1)) - _spline(nos, 3, np.clip(v - e, 0, 1))) / (np.clip(v + e, 0, 1) - np.clip(v - e, 0, 1))[:, None]
    P = np.einsum('ij,kl,jlc->ikc', A, Bv, anel)
    N = np.cross(np.einsum('ij,kl,jlc->ikc', D, Bv, anel), np.einsum('ij,kl,jlc->ikc', A, Dv, anel))
    N /= np.linalg.norm(N, axis=2, keepdims=True)
    P[np.abs(P[:, :, 1]) < 1e-9, 1] = 0
    s = np.stack(np.meshgrid(t, np.linspace(0, n - 1, len(v)), indexing='ij'), 2)
    if N[len(t) // 2, len(v) // 2, 1] < 0:
        N = -N
        return P, N, s, True
    return P, N, s, False


def cima(det=(5, 4)):
    """metade esquerda da superfície de cima. S = (estação, linha)"""
    C = malha_de_cima()
    todo = np.concatenate([C, (C[:, :-1] * (1, -1, 1))[:, ::-1]], 1)
    P, N = superficie(todo, det, solto=1.0)
    n = (C.shape[1] - 1) * det[1] + 1
    P, N = P[:, :n], N[:, :n]
    P[:, -1, 1] = 0
    s = np.stack(np.meshgrid(np.linspace(0, len(C) - 1, P.shape[0]), np.linspace(0, C.shape[1] - 1, n), indexing='ij'), 2)
    if N[len(P) // 2, -1, 2] < 0:
        N = -N
        return P, N, s, True
    return P, N, s, False


def costurar(cimaP, cintaP):
    """encosta a borda da superfície de cima na borda da cinta, para não sobrar fresta"""
    b = cintaP[:, -1]
    alvo = []
    for p in cimaP[:, 0]:                       # vinco: mesmo x
        i = np.argmin(np.abs(b[:, 0] - p[0]) + 9 * (np.abs(b[:, 1]) < .7))
        lado = b[(b[:, 1] > .7)]
        o = np.argsort(lado[:, 0])
        alvo.append([p[0], np.interp(p[0], lado[o, 0], lado[o, 1]), np.interp(p[0], lado[o, 0], lado[o, 2])])
    alvo = np.array(alvo)
    peso = np.linspace(1, 0, 9)[None, :, None] ** 1.5
    cimaP[:, :9] += (alvo - cimaP[:, 0])[:, None] * peso
    for k, sinal in ((0, 1), (-1, -1)):         # frente e trás: mesmo y
        q = b[b[:, 0] * sinal > 1.2]
        o = np.argsort(q[:, 1])
        a = np.column_stack([np.interp(cimaP[k, :, 1], q[o, 1], q[o, 0]), cimaP[k, :, 1], np.interp(cimaP[k, :, 1], q[o, 1], q[o, 2])])
        d = a - cimaP[k]
        for j in range(7):
            cimaP[j if k == 0 else -1 - j] += d * (1 - j / 7) ** 1.5
    return cimaP


def corpo(det=5):
    """as duas superfícies prontas, lado esquerdo"""
    P1, N1, s1, i1 = cinta((det, det))
    P2, N2, s2, i2 = cima((det, max(3, det - 1)))
    P2 = costurar(P2, P1)
    return Malha.de_grade(P1, N1 if not i1 else -N1, s1, i1), Malha.de_grade(P2, N2 if not i2 else -N2, s2, i2), P1, P2
