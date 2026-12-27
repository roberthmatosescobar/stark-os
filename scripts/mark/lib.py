import json,base64,numpy as np
import os
R=os.path.join(os.path.dirname(__file__),'..','..','src','mark','datos')+'/'
D=json.load(open(R+'mark-malla.json')); A=json.load(open(R+'mark-anim.json'))
b=lambda s,t:np.frombuffer(base64.b64decode(s),t)
PIEL=b(D['s'],'<i2').astype(float).reshape(-1,3)/10000
WI=b(D['wi'],np.uint8).reshape(-1,4); WW=b(D['ww'],np.uint8).reshape(-1,4)/255
NS=D['ns']
SEGS=['lo','hd','hi']+[k+s for s in 'LR' for k in ('th','sh','ft','toe','up','fa','fb','ha')]
def frames(name):
    a=A[name]; m=b(a['m'],'<i2').astype(float).reshape(a['f'],NS,12)
    return [[(f[j,:9].reshape(3,3)/30000, f[j,9:]/10000) for j in range(NS)] for f in m]
def skin(T):
    p=np.zeros_like(PIEL)
    for c in range(4):
        Rs=np.stack([T[i][0] for i in WI[:,c]]); ts=np.stack([T[i][1] for i in WI[:,c]])
        p+=(np.einsum('nij,nj->ni',Rs,PIEL)+ts)*WW[:,c:c+1]
    return p
def wseg(i): return (WW*(WI==i)).sum(1)
def joint(a,b_):
    wa,wb=wseg(SEGS.index(a)),wseg(SEGS.index(b_)); m=np.minimum(wa,wb)
    return (PIEL*m[:,None]).sum(0)/m.sum()
def encode(fr):
    buf=np.array([[np.concatenate([R.ravel()*30000,t*10000]) for R,t in T] for T in fr])
    assert np.abs(buf).max()<32767, np.abs(buf).max()
    return base64.b64encode(np.round(buf).astype('<i2').tobytes()).decode()
