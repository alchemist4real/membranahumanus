import numpy as np, json, os
R=os.environ.get('MH_DATA','mh')+'/'
V=[];F=[];UV=[];grp=None;G=[]
for l in open(R+'base.obj'):
    p=l.split()
    if not p: continue
    if p[0]=='v': V.append([float(q) for q in p[1:4]])
    elif p[0]=='g': grp=p[1]
    elif p[0]=='f': F.append([int(q.split('/')[0])-1 for q in p[1:]]);G.append(grp)
V=np.array(V);G=np.array(G)
def sub(*names): return np.array([f if len(f)==4 else f+[f[-1]] for f,g in zip(F,G) if g in names])
BODY=sub('body');EYES=sub('helper-l-eye','helper-r-eye')
def target(p):
    d=np.zeros_like(V)
    for l in open(R+'t/'+p+'.target'):
        q=l.split()
        if len(q)==4 and q[0][0]!='#': d[int(q[0])]=[float(z) for z in q[1:]]
    return d
def morph(ws):
    v=V.copy()
    for p,w in ws.items():
        if w: v+=w*target(p)
    return v
SK=json.load(open(R+'default.mhskel'));WT=json.load(open(R+'default_weights.mhw'))['weights']
BN=list(SK['bones']);
def order():
    o=[]
    def rec(n):
        o.append(n)
        for b in BN:
            if SK['bones'][b]['parent']==n: rec(b)
    for b in BN:
        if not SK['bones'][b]['parent']: rec(b)
    return o
ORD=order()
W=np.zeros((len(V),len(BN)))
for b in WT:
    if b in BN:
        a=np.array(WT[b]); 
        if len(a): W[a[:,0].astype(int),BN.index(b)]=a[:,1]
s=W.sum(1,keepdims=True);W=np.where(s>0,W/np.where(s==0,1,s),0)
def joint(v,n): return v[SK['joints'][n]].mean(0)
def head(v,b): return joint(v,SK['bones'][b]['head'])
def tail(v,b): return joint(v,SK['bones'][b]['tail'])
def rot(axis,deg):
    a=np.array(axis,float);a/=np.linalg.norm(a);t=np.radians(deg)
    K=np.array([[0,-a[2],a[1]],[a[2],0,-a[0]],[-a[1],a[0],0]]);return np.eye(3)+np.sin(t)*K+(1-np.cos(t))*K@K
def between(a,b):
    a=a/np.linalg.norm(a);b=b/np.linalg.norm(b);c=np.cross(a,b)
    if np.linalg.norm(c)<1e-9:return np.eye(3)
    return rot(c,np.degrees(np.arctan2(np.linalg.norm(c),a@b)))
def pose(v,rots):
    """rots: bone-> world-space delta rotation applied after the parent's"""
    M={}
    for b in ORD:
        p=SK['bones'][b]['parent'];P=M[p] if p else np.eye(4)
        L=np.eye(4)
        if b in rots:
            h=head(v,b);L[:3,:3]=rots[b];L[:3,3]=h-rots[b]@h
        M[b]=P@L
    A=np.stack([M[b] for b in BN]);T=np.einsum('vb,bij->vij',W,A)
    un=W.sum(1)==0;T[un]=np.eye(4)
    return np.einsum('vij,vj->vi',T[:,:3,:3],v)+T[:,:3,3]
