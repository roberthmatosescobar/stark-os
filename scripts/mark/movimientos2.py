# MARK 0.64 (M4.1): calentamiento y estiramiento con movimiento, sobre el mismo esqueleto de 19 piezas.
# Uso (desde la raíz del repo): python3 scripts/mark/movimientos2.py [nombres...]  → /tmp/nuevas3.json y /tmp/<nombre>.png
# Cada movimiento lleva «p»: 'c' = cíclico (el último cuadro empalma con el primero) o 'e' = estiramiento (entra,
# sostiene y sale). Sin «p», el motor usa el ritmo de fuerza de siempre.
import os, sys, json
sys.path.insert(0, os.path.dirname(__file__))
import movimientos as M
from movimientos import np, unit, rot, sag, lat, SIDE, DOWN, UP, FWD, BK, J, L1, L2, JL, HIPC, Rb, ik, cuerpo, pierna, colgado, fro, SUP

Z = np.array([0, 0, 1.0])
X = np.array([1.0, 0, 0])


def alinear(a, b):
    """Rotación mínima que lleva la dirección a a la dirección b."""
    a, b = unit(a), unit(b)
    v = np.cross(a, b)
    c = a @ b
    if np.linalg.norm(v) < 1e-8:
        return np.eye(3) if c > 0 else rot(Z, np.pi)
    K = np.array([[0, -v[2], v[1]], [v[2], 0, -v[0]], [-v[1], v[0], 0]])
    return np.eye(3) + K + K @ K * (1 / (1 + c))


def pata(dt, ds):
    """Pierna dada por la dirección del muslo y de la pantorrilla, con la rodilla mirando adelante."""
    return unit(dt), alinear(DOWN, dt) @ FWD, unit(ds), alinear(DOWN, ds) @ FWD


def brazo(du, df=None, tw=0.0):
    df = du if df is None else df
    return unit(du), alinear(DOWN, du) @ BK, unit(df), alinear(DOWN, df) @ BK, tw


def hombro(s):  # hombro en el marco de pie (cadera en el origen), sin flexión de tronco
    return Rb @ J[s]['sh'] - Rb @ HIPC


def mezcla(a, b, k):
    return unit(a * (1 - k) + b * k)


def suave(k):
    return 0.5 - 0.5 * np.cos(np.pi * k)


# ── Calentamiento ───────────────────────────────────────────────────────────────────────────────────────────────────
def circ_brazos(k):
    th = 2 * np.pi * k
    a = {}
    for s in 'LR':
        base = fro(np.radians(88), s)
        d = unit(base + 0.13 * (np.cos(th) * FWD + np.sin(th) * UP))
        a[s] = brazo(d, d, SIDE[s] * np.radians(-80))
    return cuerpo(brazos=a)


def circ_tobillo(k):
    th = 2 * np.pi * k
    p = {'R': pierna(28, 34, 0.08, 'R')}
    fd = unit(FWD + DOWN * 0.7 + 0.45 * (np.cos(th) * -Z + np.sin(th) * UP))
    pie = {'R': (fd, UP)}
    return cuerpo(piernas=p, pie=pie)


def circ_cadera(k):
    th = 2 * np.pi * k
    c = unit(FWD + DOWN * 0.35 + -Z * 0.55)
    e1 = unit(np.cross(c, UP))
    e2 = unit(np.cross(e1, c))
    d = unit(c + 0.5 * (np.cos(th) * e1 + np.sin(th) * e2))
    ds = unit(DOWN + d * 0.25)
    p = {'R': pata(d, ds), 'L': pierna(0, 4, 0.05, 'L')}
    return cuerpo(piernas=p)


def _inclinado(tilt_deg, manos_w=None):
    Rg = rot(Z, np.radians(tilt_deg))
    an = Rb @ ((JL['L']['an'] + JL['R']['an']) / 2) - Rb @ HIPC
    tb = an - Rg @ an
    return Rg, tb


def flex_inclinada(k):
    # Manos en un mueble a la altura de la cadera; el cuerpo recto se acerca bajando el pecho.
    R0, t0 = _inclinado(42)
    manos = {s: R0 @ (hombro(s) + FWD * (L1[s] + L2[s]) * 0.98 + Z * SIDE[s] * 0.05) + t0 for s in 'LR'}
    Rg, tb = _inclinado(42 + 14 * k)
    a = {}
    for s in 'LR':
        S = hombro(s)
        H = Rg.T @ (manos[s] - tb)
        E, W = ik(S, H, L1[s], L2[s], unit(DOWN * 0.8 + Z * SIDE[s] * 0.7))
        a[s] = brazo(E - S, W - E)
    fd = Rg.T @ unit(FWD + DOWN * 0.45)
    return cuerpo(brazos=a, pie={s: (fd, Rg.T @ UP) for s in 'LR'}, Rg=Rg, tb=tb)


# ── Estiramientos (k = 0 posición neutra, k = 1 estiramiento sostenido) ─────────────────────────────────────────────
def est_pecho(k):
    ang = np.radians(20 + 170 * suave(k))
    a = {}
    for s in 'LR':
        du, _ = sag(ang)
        d = lat(du, SIDE[s], 0.75)
        a[s] = brazo(d, d, SIDE[s] * np.radians(-90))
    return cuerpo(brazos=a)


def est_hombro(k):
    q = suave(k)
    S = hombro('L')
    dL = mezcla(colgado('L')[0], unit(FWD * 0.55 + -Z * 0.85), q)
    codo = S + L1['L'] * dL
    a = {'L': brazo(dL, dL)}
    SR = hombro('R')
    H = codo + FWD * 0.06
    E, W = ik(SR, H, L1['R'], L2['R'], unit(DOWN + -Z * 0.4))
    a['R'] = brazo(mezcla(colgado('R')[0], E - SR, q), mezcla(colgado('R')[2], W - E, q))
    return cuerpo(brazos=a)


def est_triceps(k):
    q = suave(k)
    S = hombro('L')
    du = mezcla(colgado('L')[0], lat(sag(np.radians(172))[0], 1, 0.15), q)
    df = mezcla(colgado('L')[2], unit(DOWN * 0.9 + BK * 0.35 + -Z * 0.25), q)
    codo = S + L1['L'] * du
    a = {'L': brazo(du, df)}
    SR = hombro('R')
    E, W = ik(SR, codo + UP * 0.03, L1['R'], L2['R'], unit(FWD + -Z * 0.6 + DOWN * 0.3))
    a['R'] = brazo(mezcla(colgado('R')[0], E - SR, q), mezcla(colgado('R')[2], W - E, q))
    return cuerpo(brazos=a, hd=12 * q)


def est_biceps(k):
    q = suave(k)
    a = {}
    for s in 'LR':
        du, _ = sag(np.radians(-12 - 38 * q))
        d = lat(du, SIDE[s], -0.12)
        a[s] = brazo(d, d, SIDE[s] * np.radians(-90 * q))
    return cuerpo(brazos=a)


def postura_nino(k):
    q = suave(k)
    p = {s: pierna(68, 160, 0.12, s) for s in 'LR'}
    pie = {s: (unit(BK + DOWN * 0.05), DOWN) for s in 'LR'}
    lo = 104 * q
    a = {}
    for s in 'LR':
        d = mezcla(colgado(s)[0], lat(sag(np.radians(96))[0], SIDE[s], 0.12), q)
        a[s] = brazo(d, d, SIDE[s] * np.radians(-90 * q))
    return cuerpo(lo=lo * 0.7, hi=lo * 0.3, hd=12 * q, brazos=a, piernas=p, pie=pie)


def flexor_cadera(k):
    q = suave(k)
    p = {'L': pierna(78 + 16 * q, 78 - 8 * q, 0.08, 'L'), 'R': pierna(-18 - 22 * q, 72 - 22 * q, 0.08, 'R')}
    pie = {'L': (unit(FWD + DOWN * 0.45), UP), 'R': (unit(BK + DOWN * 0.05), DOWN)}
    a = {}
    for s in 'LR':
        S = hombro(s)
        H = Rb @ JL[s]['hip'] - Rb @ HIPC + UP * 0.12 + Z * SIDE[s] * 0.05 + FWD * 0.05
        E, W = ik(S, H, L1[s], L2[s], unit(Z * SIDE[s] + BK * 0.4))
        a[s] = brazo(E - S, W - E)
    return cuerpo(piernas=p, pie=pie, brazos=a, lo=-4 * q)


def cuadriceps_lado(k):
    q = suave(k)
    Rg = rot(X, np.radians(-90))  # de lado sobre el costado derecho
    p = {'R': pierna(80, 90, 0.04, 'R'), 'L': pierna(-6 - 12 * q, 10 + 135 * q, 0.04, 'L')}
    tob = None
    l = JL['L']
    # posición local del tobillo izquierdo para que la mano lo tome
    dt, _, ds, _ = p['L']
    H = Rb @ l['hip'] - Rb @ HIPC
    K = H + np.linalg.norm(l['kn'] - l['hip']) * dt
    tob = K + np.linalg.norm(l['an'] - l['kn']) * ds
    S = hombro('L')
    E, W = ik(S, tob + BK * 0.04, L1['L'], L2['L'], unit(BK + Z * 0.3))
    a = {'L': brazo(mezcla(colgado('L')[0], E - S, q), mezcla(colgado('L')[2], W - E, q)),
         'R': brazo(lat(sag(np.radians(165))[0], -1, 0.1))}
    return cuerpo(piernas=p, brazos=a, pie={'L': (unit(UP * 0.4 + BK), BK), 'R': (unit(FWD * 0.3 + DOWN), FWD)}, Rg=Rg)


def isquios_sentado(k):
    q = suave(k)
    p = {'R': pierna(90, 4, 0.05, 'R'), 'L': pata(unit(FWD * 0.75 + Z * 0.75 + DOWN * 0.15), unit(BK * 0.3 + -Z * 0.95))}
    lo = 52 * q
    a = {}
    for s in 'LR':
        d = mezcla(lat(sag(np.radians(40))[0], SIDE[s], 0.1), unit(FWD + DOWN * 0.35 + -Z * 0.12), q)
        a[s] = brazo(d, d)
    return cuerpo(lo=lo * 0.75, hi=lo * 0.25, hd=-8 * q, brazos=a, piernas=p,
                  pie={'R': (unit(UP * 0.9 + FWD * 0.3), BK), 'L': (unit(-Z + FWD * 0.2), UP)})


def pantorrilla_pared(k):
    q = suave(k)
    tilt = 14 + 12 * q
    Rg = rot(Z, np.radians(tilt))
    an = Rb @ JL['R']['an'] - Rb @ HIPC
    tb = an - Rg @ an
    p = {'R': pierna(-2, 0, 0.06, 'R'), 'L': pierna(tilt + 22, 34 + 8 * q, 0.06, 'L')}
    pie = {s: (Rg.T @ unit(FWD + DOWN * 0.45), Rg.T @ UP) for s in 'LR'}
    a = {}
    for s in 'LR':
        d = Rg.T @ lat(unit(FWD + UP * 0.12), SIDE[s], 0.12)
        a[s] = brazo(d, unit(d + Rg.T @ UP * 0.15))
    return cuerpo(brazos=a, piernas=p, pie=pie, Rg=Rg, tb=tb)


def rodilla_cruza(k):
    q = suave(k)
    ang = np.radians(62 * q)
    dt = unit(FWD * np.cos(ang) + -Z * np.sin(ang) * 0.9 + BK * 0.0)
    dt = unit(mezcla(sag(np.radians(0))[0], dt, min(1, q * 1.6)) if q < 0.6 else dt)
    dt = unit(FWD * np.cos(ang) + -Z * np.sin(ang)) if q >= 0.6 else dt
    ds = unit(DOWN * 0.9 + -Z * 0.3 * q + dt * 0.05)
    p = {'L': pata(mezcla(DOWN, dt, min(1, q * 1.4)), mezcla(DOWN, ds, min(1, q * 1.4))), 'R': pierna(0, 0, 0.05, 'R')}
    l = JL['L']
    dtt = p['L'][0]
    rod = Rb @ l['hip'] - Rb @ HIPC + np.linalg.norm(l['kn'] - l['hip']) * dtt
    SR = hombro('R')
    E, W = ik(SR, rod + Z * 0.02, L1['R'], L2['R'], unit(DOWN + -Z * 0.5))
    a = {'L': brazo(fro(np.radians(85), 'L')), 'R': brazo(mezcla(colgado('R')[0], E - SR, q), mezcla(colgado('R')[2], W - E, q))}
    return cuerpo(piernas=p, brazos=a, pie={s: (unit(DOWN + FWD * 0.6), UP) for s in 'LR'}, Rg=SUP)


EX2 = {
    'circ_brazos': (circ_brazos, 'c'), 'circ_tobillo': (circ_tobillo, 'c'), 'circ_cadera': (circ_cadera, 'c'),
    'flex_inclinada': (flex_inclinada, None),
    'est_pecho': (est_pecho, 'e'), 'est_hombro': (est_hombro, 'e'), 'est_triceps': (est_triceps, 'e'), 'est_biceps': (est_biceps, 'e'),
    'postura_nino': (postura_nino, 'e'), 'flexor_cadera': (flexor_cadera, 'e'), 'cuadriceps_lado': (cuadriceps_lado, 'e'),
    'isquios_sentado': (isquios_sentado, 'e'), 'pantorrilla_pared': (pantorrilla_pared, 'e'), 'rodilla_cruza': (rodilla_cruza, 'e'),
}


def construir(name):
    fn, perfil = EX2[name]
    nk = 13 if perfil == 'c' else 9
    frs, vs = [], []
    for i in range(nk):
        T = fn(i / (nk - 1))
        frs.append(T)
        vs.append(M.skin(T))
    a = np.array(vs)
    dy = -a[..., 1].min()
    mn = a.min((0, 1)); mx = a.max((0, 1))
    off = np.array([-(mn[0] + mx[0]) / 2, dy, -(mn[2] + mx[2]) / 2])
    frs = [[(R, t + off) for R, t in T] for T in frs]
    a = a + off
    d = dict(f=nk, w=round(float(mx[0] - mn[0]), 3), h=round(float(a[..., 1].max()), 3), hl={}, m=M.encode(frs))
    if perfil:
        d['p'] = perfil
    return d, a


if __name__ == '__main__':
    nombres = sys.argv[1:] or list(EX2)
    out = {}
    for n in nombres:
        d, a = construir(n)
        out[n] = d
        M.dibujar(a, f'/tmp/{n}.png')
        print(n, d['w'], d['h'], len(d['m']) // 1024, 'KB')
    json.dump(out, open('/tmp/nuevas3.json', 'w'))
