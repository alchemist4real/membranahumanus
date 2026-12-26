from core import *
import scipy.sparse as sp, pickle
from scipy.ndimage import gaussian_filter1d as g1
from PIL import Image, ImageDraw
def catmull(F,n):
    """sparse Catmull-Clark; quads or degenerate quads(tri)"""
    Q=[list(dict.fromkeys(f)) for f in F.tolist()];nf=len(Q);E={};EF=[]
    for i,q in enumerate(Q):
        for a,b in zip(q,q[1:]+q[:1]):
            k=(min(a,b),max(a,b))
            if k not in E:E[k]=len(E);EF.append([])
            EF[E[k]].append(i)
    ne=len(E);r=[];c=[];d=[]
    for i,q in enumerate(Q):
        for a in q:r.append(i);c.append(a);d.append(1/len(q))
    FP=sp.csr_matrix((d,(r,c)),(nf,n));ed=np.array(list(E))
    M=sp.csr_matrix((np.full(2*ne,.5),(np.repeat(np.arange(ne),2),ed.ravel())),(ne,n))
    bd=np.array([len(x)!=2 for x in EF])
    A=sp.csr_matrix((np.concatenate([[1/len(x)]*len(x) for x in EF]),(np.repeat(np.arange(ne),[len(x) for x in EF]),np.concatenate(EF))),(ne,nf))
    EP=sp.diags(np.where(bd,1,.5))@M+sp.diags(np.where(bd,0,.5))@(A@FP)
    inc=sp.csr_matrix((np.ones(2*ne),(ed.ravel(),np.repeat(np.arange(ne),2))),(n,ne));val=np.asarray(inc.sum(1)).ravel()
    vf=(FP.T>0).astype(float).tocsr();nv=np.asarray(vf.sum(1)).ravel()
    bi=inc@sp.diags(bd.astype(float));isb=np.asarray(bi.sum(1)).ravel()>0
    iv=1/np.maximum(val,1)
    VP=sp.diags(iv/np.maximum(nv,1))@vf@FP+sp.diags(2*iv*iv)@inc@M+sp.diags(1-3*iv)
    VB=sp.diags(np.full(n,.5))+.25*(bi@M)
    VP=sp.diags((~isb).astype(float))@VP+sp.diags(isb.astype(float))@VB
    un=val==0;VP=sp.diags((~un).astype(float))@VP+sp.diags(un.astype(float))
    S=sp.vstack([VP,EP,FP]).tocsr();N=[]
    for i,q in enumerate(Q):
        m=len(q)
        for j in range(m):
            a,b,z=q[j],q[(j+1)%m],q[j-1];N.append([a,n+E[(min(a,b),max(a,b))],n+ne+i,n+E[(min(a,z),max(a,z))]])
    return S,np.array(N)
def pose2(v,goals,extra):
    """goals: bone->(joint a bone-head, joint b bone-head, world dir); extra: bone->world rot applied after aiming"""
    M={}
    for b in ORD:
        p=SK['bones'][b]['parent'];P=M[p] if p else np.eye(4);L=np.eye(4);h=head(v,b);R=np.eye(3)
        if b in goals:
            a,c,d=goals[b];R=between(head(v,c)-head(v,a),P[:3,:3].T@np.array(d,float))
        if b in extra: R=P[:3,:3].T@extra[b]@P[:3,:3]@R
        L[:3,:3]=R;L[:3,3]=h-R@h;M[b]=P@L
    A=np.stack([M[b] for b in BN]);T=np.einsum('vb,bij->vij',W,A);T[W.sum(1)==0]=np.eye(4)
    J={b:((M[b]@np.r_[head(v,b),1])[:3],(M[b]@np.r_[tail(v,b),1])[:3]) for b in BN}
    return np.einsum('vij,vj->vi',T[:,:3,:3],v)+T[:,:3,3],J
isarm=lambda b:any(b.startswith(q) for q in('upperarm','lowerarm','wrist','finger','metacarpal'))
AI={s:[i for i,b in enumerate(BN) if isarm(b) and b.endswith(s)] for s in('.L','.R')}
WA={s:W[:,AI[s]].sum(1) for s in AI}
HI=[i for i,b in enumerate(BN) if isarm(b) and not b.startswith(('upper','lower'))]
