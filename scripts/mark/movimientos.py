# Genera los movimientos de MARK sobre el esqueleto de 19 piezas de la figura (python3, numpy; matplotlib solo para revisar). Uso (desde la raíz del repo): python3 scripts/mark/movimientos.py curl martillo ...
import sys,json
import os,sys; sys.path.insert(0, os.path.dirname(__file__)); from lib import *
IDX=b(D['i'],'<u2').reshape(-1,3)
def unit(v): return v/np.linalg.norm(v)
def frame(a,p):
    x=unit(a); z=unit(np.cross(a,p)); y=np.cross(z,x); return np.stack([x,y,z],1)
def rot(ax,a):
    ax=unit(ax); K=np.array([[0,-ax[2],ax[1]],[ax[2],0,-ax[0]],[-ax[1],ax[0],0]]); return np.eye(3)+np.sin(a)*K+(1-np.cos(a))*K@K
Rb=np.array([[0,0,-1.],[0,1,0],[1,0,0]])
J={}
for s in 'LR':
    J[s]=dict(sh=joint('hi','up'+s),el=joint('up'+s,'fa'+s),wr=joint('fb'+s,'ha'+s))
# polo de reposo: perpendicular al segmento hacia atrás (reposo: -z es atrás)
BACK=np.array([0,0,-1.])
fdir={s:J[s]['wr']-J[s]['el'] for s in 'LR'}
L1={s:np.linalg.norm(J[s]['el']-J[s]['sh']) for s in 'LR'}; L2={s:np.linalg.norm(fdir[s]) for s in 'LR'}
DOWN=np.array([0,-1.,0]); FWD=np.array([-1.,0,0]); BK=-FWD; UP=-DOWN
def pose(arms, tb=np.zeros(3), Rbody=Rb):
    """arms[s]=(du,pu,df,pf,twist) en mundo. Devuelve transformaciones por segmento."""
    T=[(Rbody,tb)]*NS; T=list(T)
    for s in 'LR':
        du,pu,df,pf,tw=arms[s]; j=J[s]
        S=Rbody@j['sh']+tb
        Ru=frame(du,pu)@frame(j['el']-j['sh'],BACK).T
        E=S+L1[s]*unit(du)
        Rf=frame(df,pf)@frame(fdir[s],BACK).T
        W=E+L2[s]*unit(df)
        Rt=rot(df,tw)
        i=lambda k:SEGS.index(k+s)
        T[i('up')]=(Ru,S-Ru@j['sh'])
        Rfa=rot(df,tw*.3)@Rf; Rfb=rot(df,tw*.7)@Rf; Rh=Rt@Rf
        T[i('fa')]=(Rfa,E-Rfa@j['el']); T[i('fb')]=(Rfb,E-Rfb@j['el']); T[i('ha')]=(Rh,W-Rh@j['wr'])
    return T
def sag(a):  # dirección en el plano sagital: 0 = abajo, + hacia adelante
    r=rot(np.array([0,0,1.]),-a); return r@DOWN, r@BK
def lat(v,side,k): v=v+np.array([0,0,side*k]); return unit(v)
SIDE={'L':1,'R':-1}
def colgado(s,abd=.12):
    du,pu=sag(np.radians(3)); return (lat(du,SIDE[s],abd),pu,lat(du,SIDE[s],abd),pu,0.)
def curl(tw):
    def f(k):
        th=np.radians(8+132*k); a={}
        for s in 'LR':
            du,pu=sag(np.radians(4)); df,pf=sag(np.radians(4)+th)
            a[s]=(lat(du,SIDE[s],.1),pu,lat(df,SIDE[s],.06),pf,tw*SIDE[s])
        return pose(a)
    return f
def triceps(dos=True):
    def f(k):
        al=np.radians(168); th=np.radians(10+125*k); a={}
        for s in 'LR':
            if not dos and s=='R': a[s]=colgado(s); continue
            du,pu=sag(al); df,pf=sag(al+th)
            a[s]=(lat(du,SIDE[s],.18 if dos else .08),pu,lat(df,SIDE[s],-.32 if dos else -.15),pf,0.)
        return pose(a)
    return f
def ik(S,H,l1,l2,pole):
    u=H-S; d=min(np.linalg.norm(u),(l1+l2)*.999); u=unit(u)
    x=(l1*l1-l2*l2+d*d)/(2*d); h=np.sqrt(max(l1*l1-x*x,0)); n=unit(pole-u*(pole@u))
    return S+u*x+n*h, S+u*d
def dominada(supino=True):
    def f(k):
        T0=pose({s:colgado(s) for s in 'LR'})
        lift=0.42*k
        tb=np.array([0,lift,0]); a={}
        for s in 'LR':
            j=J[s]; S=Rb@j['sh']+tb
            H=np.array([-.12, (Rb@j['sh'])[1]+L1[s]+L2[s]-0.03, SIDE[s]*(.30 if supino else .42)])
            E,Wt=ik(S,H,L1[s],L2[s],FWD*(1 if supino else .3)+np.array([0,-.6,SIDE[s]*(0 if supino else 1)]))
            du=E-S; df=Wt-E
            a[s]=(du,unit(np.cross(du,np.array([0,0,SIDE[s]])))*SIDE[s]*-1+BK*0, df, unit(np.cross(df,np.array([0,0,SIDE[s]])))*-SIDE[s], 0.)
        return pose(a,tb)
    return f
EX={
 'curl':(curl(np.radians(0)),{4:1,30:2,31:2,32:2}),
 'martillo':(curl(np.radians(-80)),{4:1,30:2,31:2,32:2}),
 'triceps2':(triceps(True),{2:1,3:2}),
 'triceps1':(triceps(False),{2:1,3:2}),
 'dominada':(dominada(True),{21:1,4:1,20:2,30:2}),
}
NK=9
def construir(name):
    fn,hl=EX[name]; frs=[];vs=[]
    for i in range(NK):
        T=fn(i/(NK-1)); p=skin(T); frs.append(T); vs.append(p)
    a=np.array(vs); dy=-a[...,1].min() if name!='dominada' else -a[0][:,1].min()
    mn=a.min((0,1)); mx=a.max((0,1)); off=np.array([-(mn[0]+mx[0])/2,dy,-(mn[2]+mx[2])/2])
    frs=[[(R,t+off) for R,t in T] for T in frs]; a=a+off
    return dict(f=NK,w=round(float(mx[0]-mn[0]),3),h=round(float(a[...,1].max()),3),hl=hl,m=encode(frs)), a
def dibujar(a,path,vistas=((0,'lado'),(1,'frente'))):
    import matplotlib; matplotlib.use('Agg'); import matplotlib.pyplot as plt
    from matplotlib.collections import PolyCollection
    ks=[0,len(a)//2,len(a)-1]
    fig,ax=plt.subplots(len(vistas),3,figsize=(9,3.3*len(vistas)))
    for r,(v,nm) in enumerate(vistas):
        for c,k in enumerate(ks):
            P=a[k]; X=P[:,0] if v==0 else P[:,2]; Z=P[:,2] if v==0 else -P[:,0]
            tri=IDX; depth=Z[tri].mean(1); o=np.argsort(depth)
            pts=np.stack([X,P[:,1]],1)[tri[o]]
            n=np.cross(P[tri[o]][:,1]-P[tri[o]][:,0],P[tri[o]][:,2]-P[tri[o]][:,0]); n/= np.linalg.norm(n,axis=1)[:,None]+1e-9
            sh=np.clip(np.abs(n[:,2 if v==0 else 0]),0.15,1)
            A=ax[r][c] if len(vistas)>1 else ax[c]
            A.add_collection(PolyCollection(pts,facecolors=np.stack([sh*.85,sh*.8,sh*.75],1),edgecolors='none'))
            A.set_xlim(-1.1,1.1);A.set_ylim(-.05,2.4);A.set_aspect('equal');A.set_title(f'{nm} k={k/(len(a)-1):.1f}',fontsize=8);A.axis('off')
    plt.tight_layout();plt.savefig(path,dpi=70)
if __name__=='__main__' and sys.argv[1]!='mas':
    out={}
    for n in sys.argv[1:]:
        d,a=construir(n); out[n]=d; dibujar(a,f'/tmp/{n}.png'); print(n,d['w'],d['h'],len(d['m'])//1024,'KB')
    json.dump(out,open('/tmp/nuevas.json','w'))
def fro(a,s):
    return rot(FWD,-SIDE[s]*a)@DOWN
def lateral(k):
    a={}
    for s in 'LR':
        du=fro(np.radians(16+72*k),s); df=unit(fro(np.radians(18+66*k),s)+FWD*.12)
        a[s]=(du,BK,df,BK,0.)
    return pose(a)
def escapular(k):
    a={}
    for s in 'LR':
        ang=np.radians(8+82*k); lat_=np.array([0,0,SIDE[s]])
        dirp=unit(lat_*np.cos(np.radians(30))+FWD*np.sin(np.radians(30)))
        du=unit(np.cos(ang)*DOWN+np.sin(ang)*dirp)
        pu=unit(np.cross(dirp,UP))*SIDE[s]
        a[s]=(du,pu,unit(du+FWD*.05),pu,SIDE[s]*np.radians(-70))
    return pose(a)
def press(k):
    a={}
    for s in 'LR':
        j=J[s]; S=Rb@j['sh']
        H=np.array([-.03, S[1]+lerp_(.10,L1[s]+L2[s]-.03,k), SIDE[s]*lerp_(.46,.22,k)])
        E,Wt=ik(S,H,L1[s],L2[s],np.array([0,-1.,SIDE[s]*1.2]))
        a[s]=(E-S,BK,Wt-E,BK,0.)
    return pose(a)
def lerp_(a,b_,k): return a+(b_-a)*k
EX.update({'lateral':(lateral,{3:1,20:2}),'escapular':(escapular,{3:1,20:2}),'press':(press,{3:1,2:2,20:2})})
if __name__=='__main__' and len(sys.argv)>1 and sys.argv[1]=='mas':
    out=json.load(open('/tmp/nuevas.json'))
    for n in sys.argv[2:]:
        d,a=construir(n); out[n]=d; dibujar(a,f'/tmp/{n}.png'); print(n,d['w'],d['h'])
    json.dump(out,open('/tmp/nuevas.json','w'))
