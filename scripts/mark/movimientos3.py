# MARK 0.64.1: correcciones de manos y pies, y datos para los implementos (mesa).
# Plancha y flexión rehechas con el cuerpo completo: puntas de pie apoyadas (talones arriba) y palmas planas.
# Bicho muerto con los pies en posición natural. Flexiones inclinadas con las palmas sobre la mesa.
# Uso (desde la raíz del repo): python3 scripts/mark/movimientos3.py → /tmp/nuevas4.json y /tmp/<nombre>.png
import os, sys, json
sys.path.insert(0, os.path.dirname(__file__))
import movimientos as M
import movimientos2 as M2
from movimientos import np, unit, rot, sag, lat, SIDE, DOWN, UP, FWD, BK, J, L1, L2, JL, HIPC, Rb, ik, cuerpo, pierna, colgado, SUP, PIEL, WI, WW, SEGS, frame, fdir, BACK
from movimientos2 import brazo, hombro, alinear, pata

Z = np.array([0, 0, 1.0])

# Palma y dedos de cada mano en la figura en reposo (para orientar la mano y colocar implementos).
MANO = {}
for s in 'LR':
    i = SEGS.index('ha' + s)
    m = (WW * (WI == i)).sum(1) > 0.95
    P = PIEL[m]
    c = P.mean(0)
    _, _, Vt = np.linalg.svd(P - c)
    wr = M.joint('fb' + s, 'ha' + s)
    dedos = unit(c - wr)
    normal = Vt[2] - dedos * (Vt[2] @ dedos)
    MANO[s] = dict(c=c, dedos=dedos, dorso=unit(normal))  # el signo del dorso se verifica en las capturas


def rot_mano(s, du, df, tw):
    """Rotación de la mano en el marco de pie, igual que en cuerpo()."""
    pf = alinear(DOWN, df) @ BK
    Rf = frame(df, pf) @ frame(fdir[s], BACK).T
    return rot(df, tw) @ Rf


def giro_palma(s, du, df, palma_hacia):
    """Giro del antebrazo que deja la palma mirando hacia la dirección dada (marco de pie)."""
    mejor, tw0 = -9, 0.0
    for tw in np.radians(np.arange(-180, 181, 3)):
        Rh = rot_mano(s, du, df, tw)
        v = -(Rh @ MANO[s]['dorso']) @ unit(palma_hacia)
        if v > mejor:
            mejor, tw0 = v, tw
    return tw0


def _apoyo(Rg, s, S, H):
    E, W = ik(S, H, L1[s], L2[s], unit(BK * 0.6 + Z * SIDE[s] * 0.8))
    return E - S, W - E


def _tumbado(tilt, pivote):
    Rg = rot(Z, np.radians(tilt))
    return Rg, pivote - Rg @ pivote


PUNTAS = None


def _puntas(Rg):
    # Puntas de pie en el suelo y talones arriba: el pie baja casi vertical y el empeine mira hacia atrás.
    return {s: (Rg.T @ unit(DOWN + BK * 0.35), Rg.T @ BK) for s in 'LR'}


def plancha(k):
    q = 0.5 - 0.5 * np.cos(2 * np.pi * k)
    toe = Rb @ ((JL['L']['toe'] + JL['R']['toe']) / 2) - Rb @ HIPC
    Rg, tb = _tumbado(86.5 - 1.5 * q, toe)
    a = {}
    for s in 'LR':
        S = hombro(s)
        du = Rg.T @ unit(DOWN + Z * SIDE[s] * 0.02)
        df = Rg.T @ unit(FWD + Z * -SIDE[s] * 0.12)
        a[s] = (du, alinear(DOWN, du) @ BK, df, alinear(DOWN, df) @ BK, giro_palma(s, du, df, Rg.T @ DOWN))
    return cuerpo(brazos=a, pie=_puntas(Rg), Rg=Rg, tb=tb)


def flexion(k):
    toe = Rb @ ((JL['L']['toe'] + JL['R']['toe']) / 2) - Rb @ HIPC
    R0, t0 = _tumbado(72, toe)
    manos = {s: R0 @ (hombro(s) + R0.T @ DOWN * (L1[s] + L2[s]) * 0.98 + Z * SIDE[s] * 0.06) + t0 for s in 'LR'}
    Rg, tb = _tumbado(72 + 14 * k, toe)
    a = {}
    for s in 'LR':
        S = hombro(s)
        H = Rg.T @ (manos[s] - tb)
        du, df = _apoyo(Rg, s, S, H)
        a[s] = (unit(du), alinear(DOWN, du) @ BK, unit(df), alinear(DOWN, df) @ BK, giro_palma(s, du, df, Rg.T @ DOWN))
    return cuerpo(brazos=a, pie=_puntas(Rg), Rg=Rg, tb=tb)


def flex_inclinada(k):
    R0, t0 = M2._inclinado(42)
    manos = {s: R0 @ (hombro(s) + FWD * (L1[s] + L2[s]) * 0.98 + Z * SIDE[s] * 0.05) + t0 for s in 'LR'}
    Rg, tb = M2._inclinado(42 + 14 * k)
    a = {}
    for s in 'LR':
        S = hombro(s)
        H = Rg.T @ (manos[s] - tb)
        du, df = _apoyo(Rg, s, S, H)
        a[s] = (unit(du), alinear(DOWN, du) @ BK, unit(df), alinear(DOWN, df) @ BK, giro_palma(s, du, df, Rg.T @ DOWN))
    fd = Rg.T @ unit(FWD + DOWN * 0.45)
    return cuerpo(brazos=a, pie={s: (fd, Rg.T @ UP) for s in 'LR'}, Rg=Rg, tb=tb)


def bicho(k):
    a = {'L': (*sag(np.radians(90 + 75 * k)), *sag(np.radians(90 + 75 * k)), 0.), 'R': (*sag(np.radians(90)), *sag(np.radians(90)), 0.)}
    a = {s: (lat(v[0], SIDE[s], .12), v[1], lat(v[2], SIDE[s], .12), v[3], 0.) for s, v in a.items()}
    p = {'L': pierna(90, 90, .1, 'L'), 'R': pierna(90 - 78 * k, 90 - 88 * k, .1, 'R')}
    # Pies naturales: los mismos que de pie (talón abajo y puntas al techo, ya boca arriba).
    return cuerpo(brazos=a, piernas=p, Rg=SUP)


def aplanar(T, s, dedos_hacia, palma_hacia):
    """Dobla la muñeca para dejar la mano plana: dedos y palma hacia donde se pide (marco final), girando sobre la muñeca."""
    i = SEGS.index('ha' + s)
    R, t = T[i]
    wr = M.joint('fb' + s, 'ha' + s)
    W = R @ wr + t
    a = MANO[s]['dedos']; b = -MANO[s]['dorso']; b = unit(b - a * (a @ b)); c = np.cross(a, b)
    a2 = unit(dedos_hacia); b2 = unit(palma_hacia - a2 * (palma_hacia @ a2)); c2 = np.cross(a2, b2)
    Rn = np.stack([a2, b2, c2], 1) @ np.stack([a, b, c], 1).T
    T = list(T)
    T[i] = (Rn, W - Rn @ wr)
    return T


PLANAS = {'plancha', 'flexion', 'flex_inclinada'}

EX3 = {'plancha': plancha, 'flexion': flexion, 'flex_inclinada': flex_inclinada, 'bicho': bicho}
PERFIL = {'flex_inclinada': None}


def construir(name):
    fn = EX3[name]
    nk = 9
    frs, vs = [], []
    for i in range(nk):
        T = fn(i / (nk - 1))
        if name in PLANAS:
            for sd in 'LR':
                T = aplanar(T, sd, FWD + Z * SIDE[sd] * 0.08, DOWN)
        frs.append(T)
        vs.append(M.skin(T))
    a = np.array(vs)
    dy = -a[..., 1].min()
    mn = a.min((0, 1)); mx = a.max((0, 1))
    off = np.array([-(mn[0] + mx[0]) / 2, dy, -(mn[2] + mx[2]) / 2])
    frs = [[(R, t + off) for R, t in T] for T in frs]
    a = a + off
    d = dict(f=nk, w=round(float(mx[0] - mn[0]), 3), h=round(float(a[..., 1].max()), 3), hl={}, m=M.encode(frs))
    if name == 'flex_inclinada':
        # Mesa bajo las manos: centro de las palmas en el primer cuadro, a la altura de su cara inferior.
        hs = []
        for s in 'LR':
            i = SEGS.index('ha' + s)
            R, t = frs[0][i]
            hs.append(R @ MANO[s]['c'] + t)
        hs = np.array(hs)
        d['mesa'] = [round(float(hs[:, 0].mean()), 3), round(float(hs[:, 2].mean()), 3), round(float(hs[:, 1].min() - 0.03), 3)]
    return d, a


if __name__ == '__main__' and sys.argv[1:2] != ['piernas']:
    out = {}
    for n in sys.argv[1:] or list(EX3):
        d, a = construir(n)
        out[n] = d
        M.dibujar(a, f'/tmp/{n}.png')
        print(n, d['w'], d['h'], d.get('mesa'))
    json.dump(out, open('/tmp/nuevas4.json', 'w'))
    print('mano', {s: {k: np.round(v, 4).tolist() for k, v in MANO[s].items()} for s in 'LR'})


# ── Sentadilla y zancada rehechas (cuerpo completo; el pie de apoyo queda fijo en el suelo) ─────────────────────────
def _anclar(T, s='L', ref=None):
    """Traslada todo para que el tobillo del lado s quede en la posición ref (la del primer cuadro)."""
    i = SEGS.index('ft' + s)
    R, t = T[i]
    a = R @ JL[s]['an'] + t
    if ref is None:
        return T, a
    d = ref - a
    return [(Rr, tt + d) for Rr, tt in T], ref


def sentadilla(k):
    q = 0.5 - 0.5 * np.cos(np.pi * k)
    p = {s: pierna(88 * q, 108 * q, 0.1, s) for s in 'LR'}
    lo = 38 * q
    # Pies planos: el pie mantiene su dirección de pie aunque la pierna se doble.
    pie = {s: (unit(FWD + DOWN * 0.45), UP) for s in 'LR'}
    T = cuerpo(lo=lo * 0.8, hi=lo * 0.2, hd=-12 * q, piernas=p, pie=pie)
    return T


def zancada(k):
    q = 0.5 - 0.5 * np.cos(np.pi * k)
    p = {'L': pierna(28 + 58 * q, 4 + 86 * q, 0.07, 'L'), 'R': pierna(-24 + 10 * q, 8 + 92 * q, 0.07, 'R')}
    pie = {'L': (unit(FWD + DOWN * 0.45), UP), 'R': (unit(FWD * 0.6 + DOWN), UP)}
    return cuerpo(piernas=p, pie=pie, lo=-2 * q)


EX3.update({'sentadilla': sentadilla, 'zancada': zancada})
ANCLA = {'sentadilla': 'L', 'zancada': 'L'}
_construir_base = construir


def construir(name):
    if name not in ANCLA:
        return _construir_base(name)
    fn = EX3[name]
    nk = 9
    frs, vs, ref = [], [], None
    for i in range(nk):
        T = fn(i / (nk - 1))
        T, r = _anclar(T, ANCLA[name], ref)
        ref = r if ref is None else ref
        frs.append(T)
        vs.append(M.skin(T))
    a = np.array(vs)
    dy = -a[..., 1].min()
    mn = a.min((0, 1)); mx = a.max((0, 1))
    off = np.array([-(mn[0] + mx[0]) / 2, dy, -(mn[2] + mx[2]) / 2])
    frs = [[(R, t + off) for R, t in T] for T in frs]
    a = a + off
    return dict(f=nk, w=round(float(mx[0] - mn[0]), 3), h=round(float(a[..., 1].max()), 3), hl={}, m=M.encode(frs)), a


if __name__ == '__main__' and sys.argv[1:2] == ['piernas']:
    out = json.load(open('/tmp/nuevas4.json'))
    for n in ('sentadilla', 'zancada'):
        d, a = construir(n)
        out[n] = d
        M.dibujar(a, f'/tmp/{n}.png')
        print(n, d['w'], d['h'])
    json.dump(out, open('/tmp/nuevas4.json', 'w'))
