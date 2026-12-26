"""Per-vertex anatomy for the runtime rig, computed on the base cage and lifted to the smooth surface.
 cor  optimized center of rotation (Le and Hodgins 2016): where each skin point pivots, so joints keep their volume
 mid  center line of the body part: bone, muscle and fat grow outward from it, so a positive scale can never fold the skin
 part soft membership in 19 body parts, lay = muscle share, fat share, flex bulge, seg/st = collision segment and position on it"""
import numpy as np, scipy.sparse as sp
from scipy.sparse.linalg import splu
SIDE=('.L','.R')
PARTS=['head','neck','chest','belly','hips']+[p+s for p in('shoulder','upperarm','forearm','hand','thigh','calf','foot') for s in SIDE]
SEGS=['head','neck','chest','belly','hips']+[p+s for p in('upperarm','forearm','hand','thigh','calf','foot') for s in SIDE]
#          muscle fat  share of the radius; the rest is bone
SHARE=dict(head=(.05,.10),neck=(.38,.17),chest=(.30,.20),belly=(.27,.36),hips=(.34,.34),shoulder=(.48,.17),upperarm=(.46,.24),forearm=(.44,.16),hand=(.16,.12),thigh=(.50,.27),calf=(.47,.18),foot=(.12,.10))
def part_of(b):
    s=b[-2:] if b[-2:] in SIDE else '';n=b[:-2] if s else b
    if n in('head','jaw','eye'):return 'head'
    if n.startswith('neck'):return 'neck'
    if n in('spine01','spine02','breast'):return 'chest'
    if n in('spine03','spine04'):return 'belly'
    if n in('root','pelvis','spine05'):return 'hips'
    if n in('clavicle','shoulder01'):return 'shoulder'+s
    if n.startswith('upperarm'):return 'upperarm'+s
    if n.startswith('lowerarm'):return 'forearm'+s
    if n.startswith('upperleg'):return 'thigh'+s
    if n.startswith('lowerleg'):return 'calf'+s
    if n.startswith(('foot','toe')):return 'foot'+s
    return 'hand'+s
def ss(a,b,x): t=np.clip((x-a)/(b-a),0,1);return t*t*(3-2*t)
def closest(p,a,b): d=b-a;t=np.clip(((p-a)@d)/(d@d),0,1);return a+t[:,None]*d,t
def diffuse(P,Q,sig,X,used):
    """heat flow over the skin (cotangent weights); sig: reach in dm for every vertex"""
    T=np.vstack([Q[:,[0,1,2]],Q[:,[0,2,3]]]);T=T[(T[:,1]!=T[:,2])&(T[:,0]!=T[:,2])];n=len(P);s2=(sig**2)[T].mean(1);r=[];c=[];d=[];ar=np.linalg.norm(np.cross(P[T[:,1]]-P[T[:,0]],P[T[:,2]]-P[T[:,0]]),axis=1)/2
    for a,b,o in((0,1,2),(1,2,0),(2,0,1)):
        u,w=P[T[:,a]]-P[T[:,o]],P[T[:,b]]-P[T[:,o]];ct=np.clip((u*w).sum(1)/np.maximum(np.linalg.norm(np.cross(u,w),axis=1),1e-9),.02,8)*.5*s2
        r+=[T[:,a],T[:,b],T[:,a],T[:,b]];c+=[T[:,b],T[:,a],T[:,a],T[:,b]];d+=[-ct,-ct,ct,ct]
    K=sp.csc_matrix((np.concatenate(d),(np.concatenate(r),np.concatenate(c))),(n,n));m=np.bincount(T.ravel(),np.repeat(ar/3,3),n)+1e-9
    L=splu((sp.diags(m)+K).tocsc());Y=X
    for _ in range(2):Y=L.solve(m[:,None]*Y)
    Y=Y.copy();Y[~used]=X[~used];return Y
def cor(P,Q,W,sig=.1):
    T=np.vstack([Q[:,[0,1,2]],Q[:,[0,2,3]]]);T=T[(T[:,1]!=T[:,2])&(T[:,0]!=T[:,2])]
    ar=np.linalg.norm(np.cross(P[T[:,1]]-P[T[:,0]],P[T[:,2]]-P[T[:,0]]),axis=1)/2;cen=P[T].mean(1);wt=W[T].mean(1)
    num=np.zeros((len(P),3));den=np.zeros(len(P));nb=W.shape[1];V=W>1e-3;TT=wt>1e-3
    for j in range(nb):
        for k in range(j+1,nb):
            v=np.flatnonzero(V[:,j]&V[:,k]);t=np.flatnonzero(TT[:,j]&TT[:,k])
            if not len(v) or not len(t):continue
            pj,pk=W[v,j][:,None],W[v,k][:,None];vj,vk=wt[t,j],wt[t,k]
            s=pj*pk*vj*vk*np.exp(-((pj*vk-pk*vj)**2)/sig**2)*ar[t];num[v]+=s@cen[t];den[v]+=s.sum(1)
    return num,den
def spread(P,Q,W,bones,k=1):
    """soften skin weights around shoulders and hips so a raised limb pulls on a wide patch of skin, as real skin does"""
    n=len(P);used=np.zeros(n,bool);used[np.unique(Q)]=True;pw=np.zeros((n,len(PARTS)))
    for i,b in enumerate(bones):pw[:,PARTS.index(part_of(b))]+=W[:,i]
    w=lambda *k:pw[:,[i for i,p in enumerate(PARTS) if p.startswith(k)]].sum(1);fine=w('head','hand','foot');root=np.clip(4*w('shoulder','upperarm')*w('chest','shoulder')+4*w('hips','belly')*w('thigh'),0,1)
    root=diffuse(P,Q,np.full(n,.35),root[:,None],used)[:,0];reach=.02+(1-np.clip(fine*1.5,0,1))*(.07+.12*np.clip(root*1.6,0,1))*k;X=diffuse(P,Q,reach,W,used);X=np.clip(X,0,None);return X/np.maximum(X.sum(1,keepdims=True),1e-9)
def anatomy(P,Q,W,bones,heads,Dm,Df,reg_free,eyes):
    """P cage vertices, Q quads, W weights, heads joint positions, Dm/Df muscle and fat displacement fields"""
    n=len(P);H={b:heads[i] for i,b in enumerate(bones)};pid=np.array([PARTS.index(part_of(b)) for b in bones])
    pw=np.zeros((n,len(PARTS)))
    for i in range(len(bones)):pw[:,pid[i]]+=W[:,i]
    e=np.vstack([Q[:,[0,1]],Q[:,[1,2]],Q[:,[2,3]],Q[:,[3,0]]]);e=e[e[:,0]!=e[:,1]]
    A=sp.csr_matrix((np.ones(2*len(e)),(np.r_[e[:,0],e[:,1]],np.r_[e[:,1],e[:,0]])),(n,n));A.data[:]=1;d=np.asarray(A.sum(1)).ravel()
    L=sp.diags(1/np.maximum(d,1))@A;L=L+sp.diags((d==0).astype(float))
    def smooth(x,k):
        for _ in range(k):x=.5*x+.5*(L@x)
        return x
    used=d>0;mid=np.zeros((n,len(PARTS),3));axis={};T={}
    hc=P[used&(pw[:,0]>.9)];hc=np.array([0,(hc[:,1].min()+hc[:,1].max())/2+.1,(hc[:,2].min()+hc[:,2].max())/2])
    def curve(name,a,b,bins=14):
        i=PARTS.index(name);ax=b-a;t=((P-a)@ax)/(ax@ax);m=used&(pw[:,i]>.6);cs=[]
        for k in range(bins+1):
            q=P[m&(abs(t-k/bins)<.09)]
            cs.append((q.min(0)+q.max(0))/2 if len(q)>8 else a+ax*k/bins)
        cs=np.array(cs);tt=((cs-a)@ax)/(ax@ax);cs+=((np.arange(bins+1)/bins-tt)[:,None])*ax
        for _ in range(3):cs[1:-1]=.25*cs[:-2]+.5*cs[1:-1]+.25*cs[2:]
        if name in('neck','chest','belly','hips'):cs[:,0]=0
        x=np.clip(t,0,1)*bins;j=np.minimum(x.astype(int),bins-1);f=(x-j)[:,None];mid[:,i]=cs[j]*(1-f)+cs[j+1]*f;axis[name]=(cs[0],cs[-1]);T[name]=np.clip(t,0,1)
    curve('hips',np.array([0,H['upperleg01.L'][1]-1.1,0]),H['spine04']);curve('belly',H['spine04'],H['spine02']);curve('chest',H['spine02'],H['neck01']);curve('neck',H['neck01'],H['head'])
    mid[:,0]=hc;axis['head']=(hc-[0,1.5,0],hc+[0,1.5,0]);T['head']=np.clip((P[:,1]-hc[1]+1.5)/3,0,1)
    for s in SIDE:
        u,f,w=H['upperarm01'+s],H['lowerarm01'+s],H['wrist'+s];g,k,a=H['upperleg01'+s],H['lowerleg01'+s],H['foot'+s]
        curve('upperarm'+s,u,f);curve('forearm'+s,f,w);curve('thigh'+s,g,k);curve('calf'+s,k,a)
        q=P[used&(pw[:,PARTS.index('foot'+s)]>.8)];heel=np.array([a[0],q[:,1].min()+.35,q[:,2].min()+.25]);toe=np.array([q[:,0].mean(),q[:,1].min()+.15,q[:,2].max()]);curve('foot'+s,heel,toe,6)
        mid[:,PARTS.index('shoulder'+s)],_=closest(P,H['clavicle'+s]*[2.6,1,1]+[0,-.15,0],u+[0,-.05,0])
        # fingers follow their own bones, the palm follows the middle finger
        i=PARTS.index('hand'+s);best=np.full(n,1e9);m=np.zeros((n,3));K=H['finger3-1'+s];tip=H['finger3-3'+s]+(H['finger3-3'+s]-H['finger3-2'+s])
        for fi in range(1,6):
            c=[H[f'finger{fi}-{j}{s}'] for j in(1,2,3)];c.append(c[2]+(c[2]-c[1])*.9)
            for x,y in zip(c,c[1:]):
                q_,_=closest(P,x,y);dd=np.linalg.norm(P-q_,axis=1);b=dd<best;best[b]=dd[b];m[b]=q_[b]
        q_,tt=closest(P,w,K);palm=ss(.15,-.15,((P-K)@(K-w))/((K-w)@(K-w)))[:,None];mid[:,i]=m*(1-palm)+q_*palm;ax=tip-w;axis['hand'+s]=(w,tip);T['hand'+s]=np.clip(((P-w)@ax)/(ax@ax),0,1)
    pw=smooth(pw,6);pw/=np.maximum(pw.sum(1,keepdims=True),1e-9);M=np.einsum('vp,vpk->vk',pw,mid);fine=pw@np.array([1. if p[:4] in('head','hand','foot') else 0 for p in PARTS]);limb=pw@np.array([1. if p[:4] in('uppe','fore','thig','calf') else 0 for p in PARTS]);core=np.clip(1-fine-limb,0,1);reach=.12*fine+.5*limb+.95*core
    M=diffuse(P,Q,reach,M,used);broad=np.clip(diffuse(P,Q,.1*fine+.62*limb+.85*core,pw,used),0,None);broad/=np.maximum(broad.sum(1,keepdims=True),1e-9)
    num,den=cor(P,Q,W);C=np.where(den[:,None]>1e-7,num/np.maximum(den,1e-12)[:,None],M);C=smooth(C,3)
    # shares: anatomy priors shaped by where MakeHuman bodies really gain muscle and fat
    r=P-M;R=np.maximum(np.linalg.norm(r,axis=1),1e-3);u=r/R[:,None];sh=np.array([SHARE[p.split('.')[0]] for p in PARTS]);S=pw@sh;out=[]
    for a,(D,gain) in enumerate(((Dm,.5),(Df,.35))):
        x=smooth(np.clip((D*u).sum(1)/R,0,None),3);avg=(pw.T@(x*used))/np.maximum(pw.T@used,1e-9);rel=np.clip(x/np.maximum(pw@avg,1e-4),0,2.2);out.append(S[:,a]*(1-gain+gain*rel))
    m,f=out;tot=m+f;k=np.where(tot>.85,.85/np.maximum(tot,1e-9),1);m,f=m*k,f*k
    face=np.ones(n)
    for c in eyes:face*=ss(.32,.75,np.linalg.norm(P-c,axis=1))
    lip=(H['jaw']*[0,1,0]+[0,.02,eyes[0][2]+.1]);face*=ss(.3,.8,np.linalg.norm((P-lip)*[1,1.2,1],axis=1));hw=pw[:,0];face=1-hw*(1-face);m,f=m*face,f*face
    m[~used]=f[~used]=0;m=diffuse(P,Q,.05+.13*(1-fine),m[:,None],used)[:,0];f=diffuse(P,Q,.05+.45*(1-fine),f[:,None],used)[:,0]
    # flex: biceps, hamstrings and calves thicken when their joint bends
    fl=np.zeros(n)
    for s in SIDE:
        for part,far,sgn,c,wd,amp in(('upperarm','forearm',1,.52,.3,1),('thigh','calf',0,.55,.33,.7),('calf','foot',0,.3,.25,.6)):
            i=PARTS.index(part+s);a,b=axis[part+s];ax=(b-a)/np.linalg.norm(b-a);d_=(axis[far+s][1]-axis[far+s][0]) if sgn else np.array([0,0,-1.]);d_=d_-(d_@ax)*ax;d_/=np.linalg.norm(d_)
            fl=np.maximum(fl,amp*ss(.5,.95,pw[:,i])*np.exp(-((T[part+s]-c)/wd)**2*2)*ss(-.1,.8,u@d_))
    fl=smooth(fl,3)
    segw=np.zeros((n,len(SEGS)))
    for i,p in enumerate(PARTS):segw[:,SEGS.index('chest' if p.startswith('shoulder') else p)]+=pw[:,i]
    seg=segw.argmax(1);st=np.array([T[SEGS[k]][i] for i,k in enumerate(seg)]);st[~used]=.5
    return dict(cor=C,mid=M,pw=pw,broad=broad,m=m,f=f,flex=fl,seg=seg,st=st,axis={k:[a.round(4).tolist(),b.round(4).tolist()] for k,(a,b) in axis.items()},hc=hc)
