# MARK 0.66 (M4.3, entrega 1): los ejercicios de casa de la rutina que aún no tenían movimiento.
# Escaladores, burpees, gato-camello, puente a una pierna, el mejor estiramiento del mundo, peso muerto a una pierna,
# carrera en caminadora y retracción escapular colgado. Mismo esqueleto de 19 piezas.
# Uso (desde la raíz del repo): python3 scripts/mark/movimientos4.py [nombres...] → /tmp/nuevas5.json y /tmp/<nombre>.png
import os, sys, json
sys.path.insert(0, os.path.dirname(__file__))
import movimientos as M
import movimientos3 as M3
from movimientos import (np, unit, rot, sag, lat, SIDE, DOWN, UP, FWD, BK, J, L1, L2, JL, HIPC, WAIST, NECK, Rb, ik, pierna,
                         colgado, SUP, SEGS, frame, fdir, BACK, flexion_tronco, FWD_R, UP_R)
from movimientos2 import brazo, alinear, pata, mezcla, suave
from movimientos3 import aplanar, giro_palma, MANO

Z = np.array([0, 0, 1.0])
LT = {s: np.linalg.norm(JL[s]['kn'] - JL[s]['hip']) for s in 'LR'}
LS = {s: np.linalg.norm(JL[s]['an'] - JL[s]['kn']) for s in 'LR'}
PIE0 = (unit(FWD + DOWN * 0.45), UP)


def tronco(lo, hi, tw=0.0):
    """Marcos de pelvis y tórax (con giro del tórax sobre su eje) en el marco de pie, cadera en el origen."""
    Rlo = flexion_tronco(lo)
    tlo = -Rlo @ HIPC
    W = Rlo @ WAIST + tlo
    Rhi = flexion_tronco(lo + hi)
    if tw:
        eje = unit(Rhi @ (NECK - WAIST))
        Rhi = rot(eje, np.radians(tw)) @ Rhi
    thi = W - Rhi @ WAIST
    return Rlo, tlo, Rhi, thi


def hombro_t(s, lo=0, hi=0, tw=0.0):
    _, _, Rhi, thi = tronco(lo, hi, tw)
    return Rhi @ J[s]['sh'] + thi


def cadera_t(s, lo=0):
    Rlo, tlo, _, _ = tronco(lo, 0)
    return Rlo @ JL[s]['hip'] + tlo


def cuerpo2(lo=0, hi=0, hd=0, tw=0.0, brazos=None, piernas=None, pie=None, Rg=np.eye(3), tb=np.zeros(3)):
    """Igual que cuerpo() de movimientos.py, más el giro del tórax (tw, en grados)."""
    Rlo, tlo, Rhi, thi = tronco(lo, hi, tw)
    Rhd = flexion_tronco(lo + hi + hd)
    if tw:
        Rhd = rot(unit(Rhi @ (NECK - WAIST)), np.radians(tw)) @ Rhd
    T = [None] * M.NS
    I = SEGS.index
    T[I('lo')] = (Rlo, tlo)
    T[I('hi')] = (Rhi, thi)
    N = Rhi @ NECK + thi
    T[I('hd')] = (Rhd, N - Rhd @ NECK)
    for s in 'LR':
        j = J[s]
        S = Rhi @ j['sh'] + thi
        du, pu, df, pf, tw_ = (brazos or {}).get(s) or colgado(s)
        Ru = frame(du, pu) @ frame(j['el'] - j['sh'], BACK).T
        E = S + L1[s] * unit(du)
        Rf = frame(df, pf) @ frame(fdir[s], BACK).T
        Wr = E + L2[s] * unit(df)
        T[I('up' + s)] = (Ru, S - Ru @ j['sh'])
        Rfa = rot(df, tw_ * .3) @ Rf; Rfb = rot(df, tw_ * .7) @ Rf; Rh = rot(df, tw_) @ Rf
        T[I('fa' + s)] = (Rfa, E - Rfa @ j['el']); T[I('fb' + s)] = (Rfb, E - Rfb @ j['el']); T[I('ha' + s)] = (Rh, Wr - Rh @ j['wr'])
        l = JL[s]
        H = Rlo @ l['hip'] + tlo
        dt, pt, ds, ps = (piernas or {}).get(s) or pierna(0, 0, s=s)
        Rt = frame(dt, pt) @ frame(l['kn'] - l['hip'], FWD_R).T
        K = H + LT[s] * unit(dt)
        Rs = frame(ds, ps) @ frame(l['an'] - l['kn'], FWD_R).T
        A = K + LS[s] * unit(ds)
        fd, fp = (pie or {}).get(s) or PIE0
        Rp = frame(fd, fp) @ frame(l['toe'] - l['an'], UP_R).T
        T[I('th' + s)] = (Rt, H - Rt @ l['hip']); T[I('sh' + s)] = (Rs, K - Rs @ l['kn'])
        T[I('ft' + s)] = (Rp, A - Rp @ l['an']); T[I('toe' + s)] = (Rp, A - Rp @ l['an'])
    return [(Rg @ R, Rg @ t + tb) for R, t in T]


def brazo_a(S, H, pole, s, palma=None):
    """Brazo del hombro S a la mano H (marco local); con palma, gira el antebrazo para que la palma mire hacia ahí."""
    E, W = ik(S, H, L1[s], L2[s], unit(pole))
    du, df = E - S, W - E
    tw = giro_palma(s, du, df, palma) if palma is not None else 0.0
    return unit(du), alinear(DOWN, du) @ BK, unit(df), alinear(DOWN, df) @ BK, tw


def pierna_a(H, A, pole, s):
    """Pierna de la cadera H al tobillo A (marco local), con la rodilla hacia pole."""
    K, A2 = ik(H, A, LT[s], LS[s], unit(pole))
    dt, ds = unit(K - H), unit(A2 - K)
    return dt, unit(pole - dt * (pole @ dt)), ds, unit(pole - ds * (pole @ ds))


def punto(T, seg, p):
    R, t = T[SEGS.index(seg)]
    return R @ p + t


def tobillo(T, s):
    return punto(T, 'ft' + s, JL[s]['an'])


def palma(T, s):
    return punto(T, 'ha' + s, MANO[s]['c'])


def mover(T, d):
    return [(R, t + d) for R, t in T]


# ── 1. Escaladores (cíclico): plancha alta, rodillas al pecho alternadas ─────────────────────────────────────────────
TOE = Rb @ ((JL['L']['toe'] + JL['R']['toe']) / 2) - Rb @ HIPC
R_PL, t_PL = M3._tumbado(70, TOE)
MANOS_PL = {s: R_PL @ (M3.hombro(s) + R_PL.T @ DOWN * (L1[s] + L2[s]) * 0.985 + Z * SIDE[s] * 0.05) + t_PL for s in 'LR'}


def escaladores(k):
    Rg, tb = R_PL, t_PL
    f = np.sin(2 * np.pi * k)
    a, p, pie = {}, {}, {}
    for s in 'LR':
        H = Rg.T @ (MANOS_PL[s] - tb)
        a[s] = brazo_a(M3.hombro(s), H, BK * 0.6 + Z * SIDE[s] * 0.8, s, Rg.T @ DOWN)
        q = max(0.0, f if s == 'L' else -f)
        q = suave(min(1.0, q * 1.15))
        p[s] = pierna(92 * q, 118 * q, 0.07, s)
        pie[s] = (Rg.T @ unit(DOWN + BK * 0.35), Rg.T @ BK)
    return cuerpo2(brazos=a, piernas=p, pie=pie, Rg=Rg, tb=tb, hd=-8)


# ── 2. Gato-camello (cíclico): a cuatro apoyos, columna redonda y luego arqueada ─────────────────────────────────────
R4 = rot(Z, np.radians(90))


def _cuatro(lo, hi, hd):
    p = {s: pierna(90, 90, 0.1, s) for s in 'LR'}
    pie = {s: (R4.T @ unit(BK + UP * 0.15), R4.T @ UP) for s in 'LR'}
    return p, pie


H4 = {}
for _s in 'LR':
    _S = hombro_t(_s, 0, 0)
    H4[_s] = _S + R4.T @ DOWN * (L1[_s] + L2[_s]) * 0.97 + Z * SIDE[_s] * 0.03


def gato(k):
    q = np.sin(2 * np.pi * k)  # + gato (espalda redonda), - camello (espalda arqueada)
    # Pelvis y tórax giran en sentidos opuestos para que hombros y caderas no se muevan: solo se curva la columna.
    if q >= 0:
        lo, hi, hd = -20 * q, 35 * q, 26 * q
    else:
        lo, hi, hd = -10 * q, 17 * q, 30 * q
    p, pie = _cuatro(lo, hi, hd)
    a = {s: brazo_a(hombro_t(s, lo, hi), H4[s], R4.T @ (BK * 0.4 + Z * SIDE[s]), s, R4.T @ DOWN) for s in 'LR'}
    return cuerpo2(lo=lo, hi=hi, hd=hd, brazos=a, piernas=p, pie=pie, Rg=R4)


# ── 3. Puente de glúteo a una pierna: boca arriba, una pierna estirada, sube la cadera ──────────────────────────────
def puente1(k):
    q = suave(k)
    S0 = (Rb @ J['L']['sh'] + Rb @ J['R']['sh']) / 2 - Rb @ HIPC
    piv = SUP @ S0
    Rg = rot(Z, np.radians(-24 * q)) @ SUP
    tb = piv - Rg @ S0
    # Tobillo del pie de apoyo (derecho) fijo en el suelo: lo que daría la pierna doblada en el primer cuadro.
    d0 = pierna(52, 104, 0.07, 'R')
    H0 = cadera_t('R')
    A0w = SUP @ (H0 + LT['R'] * d0[0] + LS['R'] * d0[2])
    A = Rg.T @ (A0w - tb)
    p = {'R': pierna_a(cadera_t('R'), A, Rg.T @ UP, 'R'), 'L': pierna(52 - 24 * q * 0, 4, 0.05, 'L')}
    p['L'] = pata(p['R'][0], p['R'][0])  # pierna libre estirada en línea con el muslo de apoyo
    pie = {'R': (Rg.T @ unit(np.array([-1.0, -0.45, 0])), Rg.T @ UP), 'L': PIE0}
    # Brazos en el suelo junto al cuerpo, palmas abajo.
    a = {}
    for s in 'LR':
        d = Rg.T @ unit(np.array([-1.0, -0.06, SIDE[s] * 0.18]))
        a[s] = brazo(d, d, giro_palma(s, d, d, Rg.T @ DOWN))
    return cuerpo2(brazos=a, piernas=p, pie=pie, Rg=Rg, tb=tb)


# ── 4. Peso muerto a una pierna con mancuerna en la mano izquierda (apoyo en la pierna derecha) ─────────────────────
def pm_una(k):
    q = suave(k)
    lo = 72 * q
    p = {'R': pierna(6 * q, 16 * q, 0.06, 'R'), 'L': pierna(-lo * 0.95, 6, 0.06, 'L')}
    pie = {'R': PIE0, 'L': (mezcla(PIE0[0], unit(DOWN + BK * 0.25), q), mezcla(UP, BK, q))}
    a = {}
    for s in 'LR':
        d = lat(DOWN + FWD * 0.04, SIDE[s], 0.05)
        a[s] = brazo(d, d, SIDE[s] * np.radians(-80))
    return cuerpo2(lo=lo * 0.85, hi=lo * 0.15, hd=-18 * q, brazos=a, piernas=p, pie=pie)


# ── 5. Carrera en caminadora (cíclico) ──────────────────────────────────────────────────────────────────────────────
def carrera(k):
    p, a, pie = {}, {}, {}
    for s, fase in (('L', 0.0), ('R', np.pi)):
        ph = 2 * np.pi * k + fase
        h = 12 + 34 * np.sin(ph)
        kf = 28 + 62 * max(0.0, np.cos(ph)) + 12 * max(0.0, -np.sin(ph))
        p[s] = pierna(h, kf, 0.05, s)
        pie[s] = (unit(FWD + DOWN * (0.45 + 0.5 * max(0.0, -np.sin(ph)))), UP)
        b = -np.sin(ph)  # brazo contrario a la pierna
        du, _ = sag(np.radians(-8 + 38 * b))
        df, _ = sag(np.radians(-8 + 38 * b + 88))
        a[s] = brazo(lat(du, SIDE[s], 0.08), lat(df, SIDE[s], -0.1), SIDE[s] * np.radians(-15))
    return cuerpo2(lo=6, hi=4, hd=-8, brazos=a, piernas=p, pie=pie)


# ── 6. Retracción escapular colgado: brazos rectos, pecho afuera ────────────────────────────────────────────────────
H_BAR = {s: hombro_t(s) + UP * (L1[s] + L2[s]) * 0.995 + Z * SIDE[s] * 0.2 + FWD * 0.04 for s in 'LR'}


def escap_colgado(k):
    q = suave(k)
    lo, hi, hd = -3 * q, -11 * q, -6 * q
    a = {s: brazo_a(hombro_t(s, lo, hi), H_BAR[s], unit(BK + Z * SIDE[s] * 0.3), s, FWD) for s in 'LR'}
    pie = {s: (unit(FWD * 0.5 + DOWN), UP) for s in 'LR'}
    return cuerpo2(lo=lo, hi=hi, hd=hd, brazos=a, pie=pie, piernas={s: pierna(4, 10, 0.04, s) for s in 'LR'})


# ── 7. El mejor estiramiento del mundo (estiramiento): zancada, mano derecha al suelo, giro y brazo izquierdo arriba ──
def mejor_est(k):
    q = suave(k)
    lo, hi = 50, 18
    tw = -48 * q  # el tórax gira hacia la pierna de adelante (izquierda)
    p = {'L': pierna(88, 96, 0.12, 'L'), 'R': pierna(-34, 6, 0.08, 'R')}
    pie = {'L': PIE0, 'R': (unit(DOWN + BK * 0.35), BK)}
    # Mano derecha en el suelo por dentro del pie adelantado; brazo izquierdo de abajo hacia el techo.
    T0 = cuerpo2(lo=lo, hi=hi, piernas=p, pie=pie)
    y0 = min(tobillo(T0, 'L')[1], tobillo(T0, 'R')[1]) - 0.07
    pieL = tobillo(T0, 'L')
    Hd = np.array([pieL[0] - 0.02, y0 + 0.03, 0.02])
    SR = hombro_t('R', lo, hi, tw)
    aR = brazo_a(SR, Hd, unit(BK + UP * 0.2 - Z * 0.4), 'R', DOWN)
    SL = hombro_t('L', lo, hi, tw)
    abajo = unit(Hd + Z * 0.16 - SL)
    arriba = unit(UP * 1.0 + Z * 0.25 + BK * 0.1)
    d = mezcla(abajo, arriba, q)
    aL = brazo(d, d, np.radians(-90))
    return cuerpo2(lo=lo, hi=hi, hd=-20 + 10 * q, tw=tw, brazos={'L': aL, 'R': aR}, piernas=p, pie=pie)


# ── 8. Burpees (cíclico, 33 cuadros): de pie → manos al suelo → plancha → manos al suelo → salto ────────────────────
CLAVES = [  # (k, inclinación, lo, hi, cadera, rodilla, brazo: 'col' | 'suelo' | 'arriba', salto)
    (0.00, 0, 0, 0, 0, 0, 'col', 0),
    (0.16, 0, 58, 16, 100, 128, 'suelo', 0),
    (0.30, 70, 0, 0, 0, 0, 'suelo', 0),
    (0.44, 70, 0, 0, 0, 0, 'suelo', 0),
    (0.58, 0, 58, 16, 100, 128, 'suelo', 0),
    (0.70, 0, 22, 6, 44, 70, 'col', 0),
    (0.82, 0, 0, 0, 2, 6, 'arriba', 0.22),
    (0.92, 0, 8, 2, 22, 36, 'col', 0),
    (1.00, 0, 0, 0, 0, 0, 'col', 0),
]


def _claves(k):
    for i in range(len(CLAVES) - 1):
        a, b = CLAVES[i], CLAVES[i + 1]
        if a[0] <= k <= b[0]:
            u = suave((k - a[0]) / (b[0] - a[0]))
            return a, b, u
    return CLAVES[-2], CLAVES[-1], 1.0


def _brazo_burpee(tipo, s, Rg):
    if tipo == 'col':
        return colgado(s)[0]
    if tipo == 'suelo':
        return Rg.T @ unit(DOWN + Z * SIDE[s] * 0.06)
    return lat(sag(np.radians(170))[0], SIDE[s], 0.12)


def burpee(k):
    a_, b_, u = _claves(k)
    lerp = lambda i: a_[i] + (b_[i] - a_[i]) * u
    tilt, lo, hi, h, kf = (lerp(i) for i in range(1, 6))
    Rg = rot(Z, np.radians(tilt))
    br = {}
    for s in 'LR':
        d = mezcla(_brazo_burpee(a_[6], s, Rg), _brazo_burpee(b_[6], s, Rg), u)
        tw = giro_palma(s, d, d, Rg.T @ DOWN) if 'suelo' in (a_[6], b_[6]) else SIDE[s] * np.radians(-80)
        br[s] = brazo(d, d, tw)
    plancha = tilt / 70
    pie = {s: (mezcla(PIE0[0], Rg.T @ unit(DOWN + BK * 0.35), plancha), mezcla(UP, Rg.T @ BK, plancha)) for s in 'LR'}
    T = cuerpo2(lo=lo, hi=hi, hd=-10 * plancha, brazos=br, piernas={s: pierna(h, kf, 0.08, s) for s in 'LR'}, pie=pie, Rg=Rg)
    return T, (a_[7] + (b_[7] - a_[7]) * u)


def construir_burpee(nk=33):
    frs, vs = [], []
    xf = xh = None
    for i in range(nk):
        k = i / (nk - 1)
        T, salto = burpee(k)
        if 0.16 <= k <= 0.58 + 1e-9:  # palmas planas en el suelo
            for sd in 'LR':
                T = aplanar(T, sd, FWD + Z * SIDE[sd] * 0.08, DOWN)
        p = M.skin(T)
        manos = (palma(T, 'L') + palma(T, 'R')) / 2
        pies = (tobillo(T, 'L') + tobillo(T, 'R')) / 2
        if 0.16 <= k <= 0.58 + 1e-9:
            if xh is None:
                xh = manos[0]
            dx = xh - manos[0]
        else:
            if xf is None:
                xf = pies[0]
            dx = xf - pies[0]
        d = np.array([dx, -p[:, 1].min() + salto, 0])
        frs.append(mover(T, d))
        vs.append(p + d)
    return frs, np.array(vs)


# ── Armado ─────────────────────────────────────────────────────────────────────────────────────────────────────────
EX4 = {  # nombre: (función, perfil, cuadros, ancla de tobillo, duración del ciclo en s)
    'escaladores': (escaladores, 'c', 17, None, 1.6),
    'gato': (gato, 'c', 17, None, 6.0),
    'puente1': (puente1, None, 9, None, None),
    'pm_una': (pm_una, None, 9, 'R', None),
    'carrera': (carrera, 'c', 17, None, 0.8),
    'escap_colgado': (escap_colgado, None, 9, None, None),
    'mejor_est': (mejor_est, 'e', 9, 'L', None),
    'burpee': (None, 'c', 33, None, 4.8),
}
PLANAS = {'escaladores', 'gato'}
CINTA = 0.12  # altura de la cinta de la caminadora


def construir(name):
    fn, perfil, nk, ancla, dur = EX4[name]
    if name == 'burpee':
        frs, a = construir_burpee(nk)
    else:
        frs, vs, ref = [], [], None
        for i in range(nk):
            T = fn(i / (nk - 1))
            if name in PLANAS:
                for sd in 'LR':
                    T = aplanar(T, sd, FWD + Z * SIDE[sd] * 0.08, DOWN)
            if ancla:
                T, r = M3._anclar(T, ancla, ref)
                ref = r if ref is None else ref
            if name == 'carrera':  # cada cuadro apoyado en la cinta
                T = mover(T, np.array([0, -M.skin(T)[:, 1].min(), 0]))
            frs.append(T)
            vs.append(M.skin(T))
        a = np.array(vs)
    dy = -a[..., 1].min() + (CINTA if name == 'carrera' else 0)
    if name == 'escap_colgado':
        dy = 0.12 - a[..., 1].min()  # cuelga: los pies no tocan el suelo
    mn = a.min((0, 1)); mx = a.max((0, 1))
    off = np.array([-(mn[0] + mx[0]) / 2, dy, -(mn[2] + mx[2]) / 2])
    frs = [[(R, t + off) for R, t in T] for T in frs]
    a = a + off
    d = dict(f=nk, w=round(float(mx[0] - mn[0]), 3), h=round(float(a[..., 1].max()), 3), hl={}, m=M.encode(frs))
    if perfil:
        d['p'] = perfil
    if dur:
        d['d'] = dur
    if name == 'carrera':
        d['caja'] = [0.0, 0.0, CINTA, 1.5, 0.62]
    if name == 'escap_colgado':
        hs = np.array([palma(frs[0], s) for s in 'LR'])
        d['barra'] = [round(float(hs[:, 0].mean()), 3), round(float(hs[:, 1].mean() + 0.04), 3), round(float(hs[:, 2].mean()), 3), 1.1]
    return d, a


def barra_dominada():
    d, a = M.construir('dominada')
    frs = None
    fn, hl = M.EX['dominada']
    T = fn(0)
    p = M.skin(T)
    dy = -p[:, 1].min()
    allp = np.array([M.skin(fn(i / (M.NK - 1))) for i in range(M.NK)])
    mn = allp.min((0, 1)); mx = allp.max((0, 1))
    off = np.array([-(mn[0] + mx[0]) / 2, dy, -(mn[2] + mx[2]) / 2])
    hs = np.array([palma(T, s) + off for s in 'LR'])
    return [round(float(hs[:, 0].mean()), 3), round(float(hs[:, 1].mean() + 0.04), 3), round(float(hs[:, 2].mean()), 3), 1.1]


if __name__ == '__main__':
    out = {}
    for n in sys.argv[1:] or list(EX4):
        d, a = construir(n)
        out[n] = d
        M.dibujar(a, f'/tmp/{n}.png')
        print(n, d['f'], d['w'], d['h'], d.get('barra'), d.get('caja'))
    json.dump(out, open('/tmp/nuevas5.json', 'w'))
