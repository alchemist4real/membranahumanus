"""Builds public/models/*.bin: MakeHuman CC0 base mesh -> level-1 surface, 4-influence skin, sparse morphs."""
import sys,json,struct
from fit import *
OUT='public/models/'
k=sys.argv[1];sx=k;U='macrodetails/universal-'
base={'macrodetails/caucasian-male-young':1,U+'male-young-averagemuscle-averageweight':.5,U+'male-young-maxmuscle-averageweight':.3,U+'male-young-averagemuscle-minweight':.2,'macrodetails/proportions/male-young-averagemuscle-averageweight-idealproportions':1} if k=='male' else {'macrodetails/caucasian-female-young':1,U+'female-young-averagemuscle-averageweight':.3,U+'female-young-averagemuscle-minweight':.7,'macrodetails/proportions/female-young-averagemuscle-averageweight-idealproportions':1,'breast/nipple-size-decr':1,'breast/nipple-point-decr':1}
_c={}
def T(p):
    if p not in _c:_c[p]=target(p)
    return _c[p]
def mix(d): return sum(w*T(p) for p,w in d.items())
v=V+mix(base)
both=lambda n:{n.replace('*','l'):1,n.replace('*','r'):1}
def scale(d,s): return {a:b*s for a,b in d.items()}
X=lambda n:{'expr/'+n:1}
u=lambda m,w:f'{U}{sx}-young-{m}muscle-{w}weight'
diff=lambda a,b:{a:1,b:-1}
M={ # expressions
'eye_left_close':X('eye-left-closure'),'eye_right_close':X('eye-right-closure'),'eye_left_wide':X('eye-left-opened-up'),'eye_right_wide':X('eye-right-opened-up'),
'eyes_squint':{**X('eye-left-slit'),**X('eye-right-slit')},
'brows_down':{**X('eyebrows-left-down'),**X('eyebrows-right-down')},'brows_up':{**X('eyebrows-left-up'),**X('eyebrows-right-up')},'brows_inner_up':{**X('eyebrows-left-inner-up'),**X('eyebrows-right-inner-up')},'brows_outer_up':{**X('eyebrows-left-extern-up'),**X('eyebrows-right-extern-up')},
'mouth_open':X('mouth-open'),'lips_smile':X('mouth-corner-puller'),'lips_frown':X('mouth-depression'),'lips_grimace':X('mouth-retraction'),'upper_lip_raise':X('mouth-elevation'),'lips_pout':X('mouth-protusion'),'lips_kiss':X('mouth-pursing'),'lips_press':X('mouth-compression'),'lips_part':X('mouth-parling'),'lips_flare':X('mouth-eversion'),
'nose_wrinkle':{**X('nose-left-elevation'),**X('nose-right-elevation')},'nose_flare':{**X('nose-left-dilatation'),**X('nose-right-dilatation')},'neck_tense':X('neck-platysma'),
# body
'long_fingers':{**both('armslegs/*-hand-fingers-length-incr'),**scale(both('armslegs/*-hand-fingers-diameter-decr'),.7)},
'big_head':{'head/head-scale-vert-incr':1,'head/head-scale-horiz-incr':1,'head/head-scale-depth-incr':1},
# creatures
'alien':{'head/head-invertedtriangular':1.3,'forehead/forehead-scale-vert-incr':1.5,'head/head-back-scale-depth-incr':1.5,'head/head-scale-vert-incr':.7,'forehead/forehead-temple-incr':1,**scale(both('eyes/*-eye-scale-incr'),2.2),**scale(both('eyes/*-eye-height2-incr'),1),**scale(both('eyes/*-eye-trans-out'),.8),'nose/nose-scale-depth-decr':1.4,'nose/nose-scale-horiz-decr':1.2,'nose/nose-volume-decr':1,'mouth/mouth-scale-horiz-decr':1.4,'mouth/mouth-lowerlip-volume-decr':1,'mouth/mouth-upperlip-volume-decr':1,**scale(both('ears/*-ear-scale-decr'),1.6),**scale(both('cheek/*-cheek-inner-decr'),1),'chin/chin-width-decr':1.2,'neck/neck-scale-horiz-decr':1,'neck/neck-scale-depth-decr':.8,**scale(both('armslegs/*-hand-fingers-length-incr'),1.2)},
'demon':{**scale(both('ears/*-ear-shape-pointed'),1.4),**scale(both('ears/*-ear-scale-vert-incr'),1.3),**scale(both('cheek/*-cheek-bones-incr'),1.5),**scale(both('cheek/*-cheek-inner-decr'),1.4),'chin/chin-prominent-incr':1.3,'chin/chin-height-incr':.7,'chin/chin-width-decr':1,'nose/nose-hump-incr':1.2,'nose/nose-point-down':1,'nose/nose-flaring-incr':1.3,'eyebrows/eyebrows-angle-up':1.6,'eyebrows/eyebrows-trans-forward':1.6,'eyebrows/eyebrows-trans-down':.6,**scale(both('eyes/*-eye-corner2-up'),1.3),'head/head-triangular':.5,'head/head-age-incr':.6,'mouth/mouth-scale-horiz-incr':1},
}
# --- bones: fold face-only bones into head
def anc(b):
    r=[]
    while b:r.append(b);b=SK['bones'][b]['parent']
    return r
keep=[b for b in ORD if ('head' not in anc(b)) or b in('head','jaw','eye.L','eye.R')]
par={b:next((a for a in anc(b)[1:] if a in keep),None) for b in keep}
print(len(keep),'bones')
Wk=np.zeros((len(V),len(keep)))
for i,b in enumerate(BN):
    t=next(a for a in anc(b) if a in keep);t='head' if t in('eye.L','eye.R') else t
    Wk[:,keep.index(t)]+=W[:,i]
from anatomy import anatomy,spread,PARTS,SEGS,part_of
# the chest must not travel with the arm: sharpen the arm's share where the two meet, then soften the seam below
def firm(W,A,B,lo,wd):
    a=np.array([b.startswith(A) for b in keep]);t=np.array([b.startswith(B) for b in keep]);wa=W[:,a].sum(1,keepdims=True);wt=W[:,t].sum(1,keepdims=True);f=wa/np.maximum(wa+wt,1e-9);x=np.clip((f-lo)/wd,0,1);n=x*x*(3-2*x);mv=np.where((wa>1e-6)&(wt>1e-6),np.maximum(f-n,0)*(wa+wt),0)
    return np.where(a[None],W*(1-mv/np.maximum(wa,1e-9)),np.where(t[None],W*(1+mv/np.maximum(wt,1e-9)),W))
Wk=firm(Wk,('clavicle','shoulder','upperarm'),('spine',),.35,.6);Wk=firm(Wk,('upperarm',),('clavicle','shoulder','spine'),.3,.6)
un=Wk.sum(1)==0;Wide=np.where(un[:,None],Wk,spread(v,BODY,Wk,keep,3));Wk=np.where(un[:,None],Wk,spread(v,BODY,Wk,keep))
# --- surface
S,F1=catmull(BODY,len(V));nb=len(V)
TE=np.vstack([sub('helper-upper-teeth'),sub('helper-lower-teeth')]);TG=sub('helper-tongue')
P1=np.asarray(S@v);W1=np.asarray(S@Wk)
used=np.zeros(len(P1),bool);used[np.unique(BODY)]=1;ne0=nb;used[np.unique(F1)]=1
nBody=used.sum()
order_=np.r_[np.flatnonzero(used[:nb]),nb+np.flatnonzero(used[nb:])]
mp=-np.ones(len(P1),int);mp[order_]=np.arange(len(order_))
ext=np.unique(np.r_[TE.ravel(),TG.ravel()]);mx=-np.ones(len(V),int);mx[ext]=len(order_)+np.arange(len(ext))
def lift(a): return np.vstack([np.asarray(S@a)[order_],a[ext]])
P=lift(v);WW=np.vstack([W1[order_],Wk[ext]])
g=P[:,1].min();off=np.array([0,-g,0]);P=P+off
quad_hi=np.vstack([mp[F1],mx[TE],mx[TG]]);quad_lo=np.vstack([mp[BODY],mx[TE],mx[TG]])
lt=np.isin(np.arange(len(V)),TE);reg=np.zeros(len(P),np.uint8)
reg[mx[np.unique(TE)]]=2;reg[mx[np.unique(TG)]]=3
# lips weight 0..255
lw=np.linalg.norm(T('mouth/mouth-upperlip-volume-incr'),axis=1)+np.linalg.norm(T('mouth/mouth-lowerlip-volume-incr'),axis=1);lw=np.clip(lift(lw[:,None])[:,0]/ (np.percentile(lw[lw>0],80)),0,1)
# bodysuit signed field (dm, + = covered)
hd=lambda b,vv=v:head(vv,b)+off
x,y,z=P.T;crx=abs(x);cro=P[:nBody][(crx[:nBody]<.05)&(y[:nBody]>5)&(y[:nBody]<11)][:,1].min()
shy=hd('upperarm01.L')[1];shx=abs(hd('upperarm01.L')[0]);arm=np.zeros(len(P))
for i,b in enumerate(keep):
    if isarm(b): arm+=WW[:,i]
front=z>hd('spine01')[2]
ss=lambda t:(lambda t:t*t*(3-2*t))(np.clip(t,0,1))
neckl=shy-np.where(front,.34,.55)+1.6*ss((crx/shx-.12)/.62)
f1=neckl-y                                   # below the scoop
leg=y-(cro+.05+np.where(front,.95,.62)*np.maximum(crx-.22,0))  # above the leg line
f2=np.minimum((.62-arm)*1.6,shx*(.74+.5*ss((shy-.15-y)/.9))-crx)  # armhole
body=np.minimum(np.minimum(f1,leg),f2)
suit=body;suit[reg>0]=-1
suit8=np.clip(suit/.5*127,-127,127).astype(np.int8)
# skin
def top(a,k):
    """keep k entries without a jump: the first one left out is subtracted from the rest"""
    I=np.argsort(-a,1)[:,:k+1];w=np.take_along_axis(a,I,1);w=(w-w[:,-1:])[:,:k];I=I[:,:k];w/=np.maximum(w.sum(1,keepdims=True),1e-12);w=np.round(w*65535).astype(int);w[:,0]+=65535-w.sum(1);return I.astype(np.uint8),w.astype(np.uint16)
idx,w8=top(WW,4)
# anatomy: cage arrays share the first rows of the lifted mesh
an_e=[(v[np.unique(sub(q))].max(0)+v[np.unique(sub(q))].min(0))/2+off for q in('helper-l-eye','helper-r-eye')]
AN=anatomy(v+off,BODY,Wk,keep,np.array([hd(b) for b in keep]),mix(diff(u('max','average'),u('average','average'))),mix(diff(u('average','max'),u('average','average'))),None,an_e)
ca=order_[:int(used[:nb].sum())]                 # smooth fields are stored on the cage only, the app lifts them
pI,pW=top(AN['pw'][ca],3);bI,bW=top(AN['broad'][ca],6);wI,wW=top(Wide[ca],6);u16=lambda a:np.round(np.clip(a,0,1)*65535).astype(np.uint16)
# eyes
E_={'L':np.unique(sub('helper-l-eye')),'R':np.unique(sub('helper-r-eye'))}
def eye(vv): return {s:((vv[e].max(0)+vv[e].min(0))/2,(vv[e].max(0)-vv[e].min(0)).max()/2) for s,e in E_.items()}
e0=eye(v)
heads=np.array([hd(b) for b in keep])
blobs=[];hdr=dict(name=k,units='dm',nv=len(P),nbase=int(used[:nb].sum()),bones=[dict(n=b,p=keep.index(par[b]) if par[b] else -1,h=heads[i].round(4).tolist()) for i,b in enumerate(keep)])
off_=0
def put(name,a,sc=None):
    global off_
    b=a.tobytes();b+=b'\0'*(-len(b)%4);hdr.setdefault('buf',{})[name]=dict(o=off_,n=int(a.size),t=str(a.dtype),**({'s':sc} if sc else {}));blobs.append(b);off_+=len(b)
s=float(abs(P).max()/32767);put('pos',np.round(P/s).astype(np.int16),s)
put('hi',quad_hi.astype(np.uint16) if len(P)<65536 else quad_hi.astype(np.uint32));put('lo',quad_lo.astype(np.uint16))
put('si',idx.astype(np.uint8));put('sw',w8);put('reg',reg);put('lip',(lw*255).astype(np.uint8));put('suit',suit8)
for nm,q in(('cor',AN['cor'][ca]),('mid',AN['mid'][ca])): z=float(abs(q).max()/32767);put(nm,np.round(q/z).astype(np.int16),z)
put('wi',wI);put('ww',wW);put('pi',pI);put('pw',pW);put('bi',bI);put('bw',bW);put('lay',u16(np.stack([AN[q][ca] for q in('m','f','flex')],1)));put('seg',AN['seg'][ca].astype(np.uint8));put('st',u16(AN['st'][ca]))
hdr['next']=len(ext)
hdr['parts']=PARTS;hdr['segs']=SEGS;hdr['partOf']=[PARTS.index(part_of(b)) for b in keep];hdr['axis']=AN['axis'];hdr['hc']=AN['hc'].round(4).tolist()
hdr['eyes']={a:[(c+off).round(4).tolist(),round(float(r),4)] for a,(c,r) in e0.items()}
hdr['morphs']={}
for n,d in M.items():
    dv=mix(d);D=lift(dv);m=np.linalg.norm(D,axis=1);sel=np.flatnonzero(m>.004)
    sc=float(max(abs(D).max(),1e-6)/32767)
    put('mi_'+n,sel.astype(np.uint16));put('md_'+n,np.round(D[sel]/sc).astype(np.int16),sc)
    v2=v+dv;h2=np.array([hd(b,v2) for b in keep])-heads;bi=[i for i in range(len(keep)) if np.linalg.norm(h2[i])>.003];e2=eye(v2)
    hdr['morphs'][n]=dict(b=bi,d=h2[bi].round(4).tolist(),e={a:[(e2[a][0]-e0[a][0]).round(4).tolist(),round(float(e2[a][1]-e0[a][1]),4)] for a in e2})
# finger flexion axes (rest space)
fl={}
for sd in('.L','.R'):
    for i in range(1,6):
        a=hd(f'finger{i}-1{sd}');b_=hd(f'finger{i}-2{sd}');c=tail(v,f'finger{i}-3{sd}')+off;ax=np.cross(b_-a,c-b_)
        fl[f'{i}{sd}']=(ax/np.linalg.norm(ax)).round(4).tolist()
hdr['flex']=fl
hj=json.dumps(hdr,separators=(',',':')).encode();hj+=b' '*(-len(hj)%4)
open(OUT+k+'.bin','wb').write(b'MHB1'+struct.pack('<I',len(hj))+hj+b''.join(blobs))
print(k,'verts',len(P),'quads',len(quad_hi),'size MB',(off_+len(hj))/1e6,'suit frac',(suit>0).mean().round(3),'crotch',cro,'lip',(lw>.5).sum())
