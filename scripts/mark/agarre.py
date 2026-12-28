# MARK 0.70.1 · Manos que agarran. La malla tiene la mano como una sola pieza (sin huesos de dedos), así que se precalcula
# una versión de la piel en reposo con los cuatro dedos envueltos alrededor del mango; el pulgar queda por delante del
# mango (agarre cerrado). El motor usa esta piel cuando el ejercicio lleva mancuerna o barra. También da el nuevo centro
# del mango en cada mano (MANOS del motor), que queda en el pliegue entre la palma y los dedos.
import json, base64, numpy as np
from lib import PIEL, SEGS, wseg, joint, R, D

MANOS = {'L': ([0.5172, 0.1547, 0.3014], [-0.6237, 0.4368, 0.6482]), 'R': ([-0.5172, 0.1547, 0.3014], [-0.6237, -0.4368, -0.6482])}
RADIO = 0.017  # mango 0.016 + un poco de holgura

def rot(v, eje, ang):
    eje = eje / np.linalg.norm(eje)
    return v * np.cos(ang) + np.cross(eje, v) * np.sin(ang) + eje * (eje @ v) * (1 - np.cos(ang))

def mano(lado):
    c0, a = map(np.array, MANOS[lado]); a = a / np.linalg.norm(a)
    w = wseg(SEGS.index('ha' + lado)); V = np.where(w > 0.5)[0]; P = PIEL[V]
    W = joint('fb' + lado, 'ha' + lado)
    dist = np.linalg.norm(P - W, axis=1)
    d = P[dist > np.quantile(dist, 0.97)].mean(0) - W; d -= (d @ a) * a; d /= np.linalg.norm(d)
    e1 = np.cross(a, d)
    if (P.mean(0) - c0) @ e1 < 0: e1 = -e1          # e1: del mango hacia el dorso de la mano
    x = (P - W) @ d; l = (P - W) @ a; y = (P - W) @ e1
    # El lado del pulgar: donde está el dedo corto que sale a un costado.
    pulgar_signo = 1 if l[(x > 0.05) & (x < 0.115)].mean() > 0 else -1
    lp = l * pulgar_signo                               # lp > 0: lado del índice y del pulgar
    pulgar = (lp > 0.05) & (x < 0.125)
    nudillo = np.where(lp < 0, 0.137 + 0.4 * lp, 0.135)  # el meñique arranca antes que el medio
    dedo = (x > nudillo) & ~pulgar
    nuevo = PIEL.copy()
    # Cada dedo envuelve un cilindro del radio del mango que nace en su nudillo, pegado a la cara de la palma.
    bins = np.round(lp / 0.012).astype(int)
    centros = []
    for bnum in np.unique(bins[dedo]):
        en = dedo & (bins == bnum)
        cerca = en & (x < nudillo + 0.02)
        if cerca.sum() < 3: cerca = en
        y_in = np.quantile(y[cerca], 0.05)
        yc = y_in - RADIO
        for k in np.where(en)[0]:
            xk = nudillo[k]
            centro = W + xk * d + l[k] * a + yc * e1
            rho = y[k] - yc
            phi = min((x[k] - xk) / (RADIO + 0.009), 3.6)
            nuevo[V[k]] = centro + rho * (np.cos(phi) * e1 + np.sin(phi) * d)
        centros.append((np.median(nudillo[en]), yc))
    xq = float(np.mean([c[0] for c in centros])); yq = float(np.mean([c[1] for c in centros]))
    Q = W + xq * d + yq * e1
    # Pulgar: gira sobre su base hasta cerrarse por delante de los dedos, encima del mango (agarre cerrado).
    base_p = W + 0.05 * d + pulgar_signo * 0.035 * a
    iP = np.where(pulgar)[0]
    rel = P[iP] - base_p
    punta_i = np.argmax((P[iP] - W) @ (pulgar_signo * a) + (P[iP] - W) @ d)
    meta = W + (xq - 0.005) * d + (yq - 0.026) * e1 + pulgar_signo * 0.012 * a
    mejor = None
    angs = np.linspace(-1.8, 1.8, 19)
    for g1 in angs:
        for g2 in angs:
            for g3 in np.linspace(-0.9, 0.9, 7):
                pr = rel
                pr = np.array([rot(v, e1, g1) for v in pr[[punta_i]]])
                pr = np.array([rot(v, d, g2) for v in pr])
                pr = np.array([rot(v, a, g3) for v in pr])
                c = np.linalg.norm(base_p + pr[0] - meta)
                if mejor is None or c < mejor[0]: mejor = (c, g1, g2, g3)
    _, g1, g2, g3 = mejor
    for k in iP:
        v = rot(rot(rot(P[k] - base_p, e1, g1), d, g2), a, g3)
        nuevo[V[k]] = base_p + v
    print(lado, 'pulgar: error de la punta', round(float(mejor[0]), 4), 'giros', round(float(g1),2), round(float(g2),2), round(float(g3),2))
    return V, nuevo[V], Q, a

salida = {}
idx, pos = [], []
for lado in 'LR':
    V, Pn, Q, a = mano(lado)
    idx.append(V); pos.append(Pn)
    salida[lado] = np.round(Q, 4).tolist()
    print(lado, 'centro del mango', salida[lado], 'vértices', len(V))
D['gn'] = int(len(idx[0]))  # los primeros son de la mano izquierda
idx = np.concatenate(idx).astype('<u2'); pos = np.concatenate(pos)
D['gi'] = base64.b64encode(idx.tobytes()).decode()
D['gs'] = base64.b64encode(np.round(pos * 10000).astype('<i2').tobytes()).decode()
json.dump(D, open(R + 'mark-malla.json', 'w'), separators=(',', ':'))
json.dump(salida, open('/tmp/manos-centro.json', 'w'))
