# MARK 0.67: correcciones de la auditoría de posturas.
# Dominadas colgando (supinas y pronas), flexiones cerradas con codos pegados, sentadilla goblet con la mancuerna en el
# pecho, sentadilla búlgara con el pie de atrás sobre una silla y peso muerto con la cadera hacia atrás.
# Uso (desde la raíz del repo): python3 scripts/mark/movimientos5.py [nombres...] → /tmp/nuevas6.json y /tmp/<nombre>.png
import os, sys, json
sys.path.insert(0, os.path.dirname(__file__))
import movimientos as M
import movimientos3 as M3
import movimientos4 as M4
from movimientos import np, unit, rot, sag, lat, SIDE, DOWN, UP, FWD, BK, J, L1, L2, JL, HIPC, Rb, pierna, colgado, SEGS
from movimientos2 import brazo, alinear, mezcla, suave
from movimientos3 import aplanar, giro_palma, MANO
from movimientos4 import cuerpo2, brazo_a, hombro_t, cadera_t, tobillo, palma, mover, PIE0, LT, LS

Z = np.array([0, 0, 1.0])
COLGADO = 0.15  # los pies quedan a esta altura del suelo al colgar


# ── Dominadas colgando de la barra ─────────────────────────────────────────────────────────────────────────────────
def _dominada(supino, subida=0.42):
    """Como M.dominada, con más recorrido: arriba la barbilla pasa la barra."""
    def f(k):
        tb = np.array([0, subida * k, 0]); a = {}
        for s in 'LR':
            S = Rb @ J[s]['sh'] + tb
            H = np.array([-.12, (Rb @ J[s]['sh'])[1] + L1[s] + L2[s] - 0.03, SIDE[s] * (.30 if supino else .42)])
            E, Wt = M.ik(S, H, L1[s], L2[s], FWD * (1 if supino else .3) + np.array([0, -.6, SIDE[s] * (0 if supino else 1)]))
            du = E - S; df = Wt - E
            a[s] = (du, unit(np.cross(du, np.array([0, 0, SIDE[s]]))) * SIDE[s] * -1, df, unit(np.cross(df, np.array([0, 0, SIDE[s]]))) * -SIDE[s], 0.)
        return M.pose(a, tb)
    return f


def dominada_datos(supino):
    fn = _dominada(supino)
    frs = [fn(i / (M.NK - 1)) for i in range(M.NK)]
    a = np.array([M.skin(T) for T in frs])
    mn = a.min((0, 1)); mx = a.max((0, 1))
    off = np.array([-(mn[0] + mx[0]) / 2, COLGADO - a[0][:, 1].min(), -(mn[2] + mx[2]) / 2])
    frs = [mover(T, off) for T in frs]
    a = a + off
    hs = np.array([palma(frs[0], s) for s in 'LR'])
    d = dict(f=M.NK, w=round(float(mx[0] - mn[0]), 3), h=round(float(a[..., 1].max()), 3), hl=M.EX['dominada'][1], m=M.encode(frs))
    d['barra'] = [round(float(hs[:, 0].mean()), 3), round(float(hs[:, 1].mean() + 0.04), 3), round(float(hs[:, 2].mean()), 3), 1.1]
    return d, a


# ── Flexiones cerradas: manos bajo los hombros, juntas, codos pegados al cuerpo ─────────────────────────────────────
TOE = Rb @ ((JL['L']['toe'] + JL['R']['toe']) / 2) - Rb @ HIPC


def flex_cerrada(k):
    R0, t0 = M3._tumbado(72, TOE)
    manos = {s: R0 @ (M3.hombro(s) + R0.T @ DOWN * (L1[s] + L2[s]) * 0.98 - Z * SIDE[s] * 0.07) + t0 for s in 'LR'}
    Rg, tb = M3._tumbado(72 + 14 * k, TOE)
    a = {}
    for s in 'LR':
        H = Rg.T @ (manos[s] - tb)
        a[s] = brazo_a(M3.hombro(s), H, unit(BK + Z * SIDE[s] * 0.15), s, Rg.T @ DOWN)
    return M4.cuerpo2(brazos=a, pie=M3._puntas(Rg), Rg=Rg, tb=tb)


# ── Sentadilla goblet: mancuerna vertical contra el pecho, codos abajo ──────────────────────────────────────────────
def goblet(k):
    q = 0.5 - 0.5 * np.cos(np.pi * k)
    p = {s: pierna(88 * q, 108 * q, 0.12, s) for s in 'LR'}
    lo, hi = 30 * q, 6 * q
    pecho = (hombro_t('L', lo * 0.8, lo * 0.2 + hi) + hombro_t('R', lo * 0.8, lo * 0.2 + hi)) / 2
    eje = M.flexion_tronco(lo + hi) @ (M.NECK - M.WAIST)
    eje = unit(eje)
    frente = unit(np.cross(eje, Z)) * -1
    if frente @ FWD < 0:
        frente = -frente
    centro = pecho - eje * 0.16 + frente * 0.17
    a = {}
    for s in 'LR':
        H = centro + Z * SIDE[s] * 0.045
        a[s] = brazo_a(hombro_t(s, lo * 0.8, lo * 0.2 + hi), H, unit(DOWN + Z * SIDE[s] * 0.25), s, -Z * SIDE[s])
    pie = {s: (unit(FWD + DOWN * 0.45), UP) for s in 'LR'}
    return cuerpo2(lo=lo * 0.8, hi=lo * 0.2 + hi, hd=-10 * q, brazos=a, piernas=p, pie=pie)


# ── Sentadilla búlgara: pie de atrás sobre una silla ────────────────────────────────────────────────────────────────
SILLA = 0.45


def bulgara(k):
    q = 0.5 - 0.5 * np.cos(np.pi * k)
    pL = pierna(18 + 62 * q, 4 + 84 * q, 0.07, 'L')
    T0 = cuerpo2(piernas={'L': pL}, lo=6 * q)
    # Pie derecho atrás, con el empeine sobre la silla: el tobillo a la altura de la silla y detrás.
    aL = tobillo(T0, 'L')
    A = np.array([aL[0] + 0.72, aL[1] + SILLA + 0.02, -0.11])
    pR = M4.pierna_a(cadera_t('R', 6 * q), A, unit(DOWN + FWD * 0.6), 'R')
    pie = {'L': PIE0, 'R': (unit(BK + DOWN * 0.15), DOWN)}
    a = {s: brazo(lat(DOWN, SIDE[s], 0.06), lat(DOWN, SIDE[s], 0.06), SIDE[s] * np.radians(-80)) for s in 'LR'}
    return cuerpo2(piernas={'L': pL, 'R': pR}, pie=pie, brazos=a, lo=6 * q, hd=-5 * q)


# ── Peso muerto con piernas rígidas: cadera atrás, espinillas verticales ────────────────────────────────────────────
def peso_muerto(k):
    q = suave(k)
    lo = 70 * q
    a = {}
    for s in 'LR':
        d = unit(DOWN + Z * SIDE[s] * 0.08)
        a[s] = brazo(d, d, SIDE[s] * np.radians(-80))
    p = {s: pierna(20 * q, 20 * q, 0.07, s) for s in 'LR'}
    return cuerpo2(lo=lo * 0.85, hi=lo * 0.15, hd=-15 * q, brazos=a, piernas=p)


EX5 = {'flex_cerrada': (flex_cerrada, None), 'goblet': (goblet, None), 'bulgara': (bulgara, 'L'), 'peso_muerto': (peso_muerto, 'L')}


def construir(name):
    if name in ('dominada', 'dominada_prono'):
        return dominada_datos(name == 'dominada')
    fn, ancla = EX5[name]
    frs, vs, ref = [], [], None
    for i in range(9):
        T = fn(i / 8)
        if name == 'flex_cerrada':
            for sd in 'LR':
                T = aplanar(T, sd, FWD + Z * SIDE[sd] * 0.05, DOWN)
        if ancla:
            T, r = M3._anclar(T, ancla, ref)
            ref = r if ref is None else ref
        frs.append(T)
        vs.append(M.skin(T))
    a = np.array(vs)
    if name == 'bulgara':  # el pie de apoyo en el suelo (no el de la silla)
        dy = -tobillo(frs[0], 'L')[1] + 0.075
    else:
        dy = -a[..., 1].min()
    mn = a.min((0, 1)); mx = a.max((0, 1))
    off = np.array([-(mn[0] + mx[0]) / 2, dy, -(mn[2] + mx[2]) / 2])
    frs = [mover(T, off) for T in frs]
    a = a + off
    d = dict(f=9, w=round(float(mx[0] - mn[0]), 3), h=round(float(a[..., 1].max()), 3), hl={}, m=M.encode(frs))
    if name == 'bulgara':
        pr = tobillo(frs[0], 'R')
        d['caja'] = [round(float(pr[0] + 0.05), 3), round(float(pr[2]), 3), SILLA, 0.42, 0.42]
    return d, a


if __name__ == '__main__':
    out = {}
    for n in sys.argv[1:] or ['dominada', 'dominada_prono', 'flex_cerrada', 'goblet', 'bulgara', 'peso_muerto']:
        d, a = construir(n)
        out[n] = d
        M.dibujar(a, f'/tmp/{n}.png')
        print(n, d['w'], d['h'], d.get('barra'), d.get('caja'), round(float(a[..., 1].min()), 3))
    json.dump(out, open('/tmp/nuevas6.json', 'w'))
