from fit import *
import json
from scipy.spatial.transform import Rotation as Ro
U='macrodetails/universal-'
v=morph({'macrodetails/caucasian-male-young':1,U+'male-young-averagemuscle-averageweight':.5,U+'male-young-maxmuscle-averageweight':.3,U+'male-young-averagemuscle-minweight':.2,'macrodetails/proportions/male-young-averagemuscle-averageweight-idealproportions':1})
v[:,1]-=v[np.unique(BODY),1].min();bd=np.unique(BODY);Wb=W[bd]
nrm=lambda a:np.array(a,float)/np.linalg.norm(a)
def frame(f,p):
    f=nrm(f);p=nrm(p-f*(p@f));return np.stack([f,p,np.cross(f,p)],1)
FX={}
for s in('.L','.R'):
    for i in range(1,6):
        a=head(v,f'finger{i}-1{s}');b=head(v,f'finger{i}-2{s}');c=tail(v,f'finger{i}-3{s}');FX[i,s]=nrm(np.cross(b-a,c-b))
def solve(d):
    RW={};LOC={}
    m=lambda a,q:np.array(a,float)*[q,1,1]
    for s,q in(('.L',1),('.R',-1)):
        A=d.get('L' if q>0 else 'R') or d.get('L');h_=lambda b:head(v,b+s)
        if A and 'u' in A:
            uu,ll=m(A['u'],q),m(A['l'],q)
            RU=between(h_('lowerarm01')-h_('upperarm01'),uu);RL=between(RU@(h_('wrist')-h_('lowerarm01')),ll)@RU
            f0=h_('finger3-1')-h_('wrist');pn=tail(v,'finger3-3'+s)-h_('finger3-1');pn=pn-nrm(f0)*(pn@nrm(f0))
            Rh=frame(m(A.get('h',A['l']),q),m(A.get('p',(0,0,1)),q))@frame(f0,pn).T
            ax=nrm(ll);D=Rh@RL.T;x=nrm(np.cross(ax,[.1,.2,1]));y=D@x;y=y-ax*(y@ax);tw=np.degrees(np.arctan2(np.cross(x,y)@ax,x@y))
            RW['upperarm01'+s]=RU;RW['lowerarm01'+s]=rot(ax,tw*.3)@RL;RW['lowerarm02'+s]=rot(ax,tw*.7)@RL;RW['wrist'+s]=Rh
        if A and 'c' in A:
            c=A['c'];c=[c*.5]+[c]*4 if not isinstance(c,(list,tuple)) else c
            for i in range(1,6):
                for j,k in((1,.75),(2,1),(3,.7)):LOC[f'finger{i}-{j}{s}']=rot(FX[i,s],c[i-1]*k)
        if A and 'sp' in A:
            for i,t in((2,5),(4,-5),(5,-10)):LOC[f'finger{i}-1{s}']=rot([0,0,1],-q*t*A['sp'])@LOC.get(f'finger{i}-1{s}',np.eye(3))
        B=d.get('lL' if q>0 else 'lR') or d.get('lL')
        if B:
            RU=between(h_('lowerleg01')-h_('upperleg01'),m(B['t'],q));RL=between(RU@(h_('foot')-h_('lowerleg01')),m(B['s'],q))@RU
            RW['upperleg01'+s]=RU;RW['lowerleg01'+s]=RL
            if B.get('flat',1): RW['foot'+s]=rot([0,1,0],q*B.get('o',8))
        if 'cl' in d: LOC['clavicle'+s]=rot([0,0,1],q*d['cl'][0])@rot([0,1,0],-q*d['cl'][1])
    for b,e in d.get('rot',{}).items(): LOC[b]=rot([0,1,0],e[1])@rot([1,0,0],e[0])@rot([0,0,1],e[2])
    M={};out={};rr=d.get('rr')
    for b in ORD:
        p=SK['bones'][b]['parent'];P=M[p] if p else np.eye(4);R=LOC.get(b,np.eye(3))
        if b in RW:R=P[:3,:3].T@RW[b]
        if b in LOC or b in RW: out[b]=Ro.from_matrix(R).as_quat().round(4).tolist()
        L=np.eye(4);h=head(v,b);L[:3,:3]=R;L[:3,3]=h-R@h;M[b]=P@L
    T=np.einsum('vb,bij->vij',Wb,np.stack([M[b] for b in BN]));y=np.einsum('vij,vj->vi',T[:,:3,:3],v[bd])+T[:,:3,3]
    if rr: # whole-body rotation about the hips
        RR=rot([0,1,0],rr[1])@rot([1,0,0],rr[0])@rot([0,0,1],rr[2]);h=head(v,'root');y=(y-h)@RR.T+h;out['root']=Ro.from_matrix(RR).as_quat().round(4).tolist()
    r=np.array(d.get('at',(0,0,0)),float)
    if 'seat' in d:
        th=(W[bd][:,[BN.index(b) for b in BN if b.startswith(('upperleg01','pelvis'))]].sum(1)>.5);r[1]=d['seat']-y[th][:,1].min()
    elif not d.get('air'): r[1]=-y[:,1].min()
    return dict(q=out,p=r.round(3).tolist())
dn=dict(t=(.05,-1,.02),s=(.0,-1,-.05));bend=dict(t=(.10,-1,.25),s=(.02,-1,-.25))
lean=lambda a:{'spine04':(a,0,0),'spine03':(a,0,0),'spine01':(a,0,0),'neck01':(a*.6,0,0),'head':(-a*2,0,0)}
fist=dict(c=78);op=dict(c=4,sp=1.2);claw=dict(c=[20,42,46,46,40],sp=1.6)
up=(.05,.95,.3)
P={
'rest':{},
'neutral':dict(L=dict(u=(.10,-1,-.03),l=(.06,-1,.14),h=(-.02,-1,.10),p=(-1,0,-.1),c=16),lL=dn),
'push':dict(L=dict(u=(.28,-.72,.63),l=(-.06,.66,.75),h=(.10,.93,.36),**op),R=dict(u=(.34,-.52,.78),l=(0,.82,.57),h=(.14,.94,.32),**op),lL=dn,lR=dict(t=(.12,-.42,.90),s=(0,-.95,-.3),flat=0),cl=(7,10),rot={**lean(10),'neck02':(6,0,0),'head':(-34,0,4)}),
'push_left':dict(L=dict(u=(.15,-.25,.95),l=(-.05,.25,.95),h=(.05,.9,.45),**op),R=dict(u=(.35,-.9,-.1),l=(.1,-.3,.9),h=(.1,.5,.8),**op),lL=bend,lR=dn,cl=(4,14),rot={**lean(7),'spine03':(8,-14,0),'head':(-16,-10,-6)}),
'push_right':dict(R=dict(u=(.15,-.25,.95),l=(-.05,.25,.95),h=(.05,.9,.45),**op),L=dict(u=(.35,-.9,-.1),l=(.1,-.3,.9),h=(.1,.5,.8),**op),lR=bend,lL=dn,cl=(4,14),rot={**lean(7),'spine03':(8,14,0),'head':(-16,10,6)}),
'push_up':dict(L=dict(u=(.28,.62,.7),l=(.05,.85,.5),h=(.12,.95,.25),**op),lL=dn,cl=(20,8),rot={**lean(8),'head':(-34,0,-8)}),
'claw':dict(L=dict(u=(.62,-.35,.7),l=(-.05,.75,.65),h=(.05,.85,.5),**claw),lL=dict(t=(.22,-1,.35),s=(.05,-1,-.35)),cl=(12,12),rot={**lean(12),'head':(-26,0,14)}),
'face_press':dict(L=dict(u=(.75,-.55,.3),l=(.0,.55,.83),h=(.2,.9,.35),**op),lL=dn,cl=(8,10),rot={'spine04':(13,0,0),'spine03':(13,0,0),'spine01':(12,0,0),'neck01':(14,0,0),'neck02':(8,0,0),'head':(-42,0,8)}),
'scream':dict(L=dict(u=(.5,-.62,.35),l=(-.35,.92,.2),h=(-.3,.95,.05),p=(-1,0,-.1),c=10),lL=bend,cl=(12,4),rot={**lean(6),'head':(-22,0,0)}),
'curl_up':dict(L=dict(u=(.15,-.75,.65),l=(-.45,.35,.82),h=(-.4,.7,.5),p=(-.3,0,-1),c=30),lL=dict(t=(.12,.28,.95),s=(-.05,-.95,-.32),flat=0),air=1,at=(0,1.5,0),rot={'spine04':(16,0,0),'spine03':(16,0,0),'spine01':(16,0,0),'neck01':(14,0,0),'head':(14,0,0)}),
'cross':dict(L=dict(u=(1,.02,.02),l=(1,.05,.08),h=(1,.0,.05),p=(0,0,1),c=8),lL=dict(t=(-.03,-1,.05),s=(-.03,-1,-.08)),rot={'head':(16,0,8)}),
'pray':dict(L=dict(u=(.2,-.9,.4),l=(-.62,.5,.65),h=(-.12,.9,.42),p=(-1,0,0),c=3),lL=dn,rot={**lean(4),'head':(18,0,0)}),
'sit':dict(L=dict(u=(.35,-.92,.05),l=(.0,-.22,.97),h=(-.05,-.1,1),p=(0,-1,0),c=14),lL=dict(t=(.12,-.06,1),s=(.02,-1,.0)),seat=4.32,at=(0,0,.35),rot={'head':(4,0,0)}),
'sit_hunched':dict(L=dict(u=(.12,-.75,.65),l=(-.2,.1,.97),h=(-.35,.1,.9),p=(-1,-.2,0),c=35),lL=dict(t=(.3,-.04,1),s=(.05,-1,-.05)),seat=4.32,at=(0,0,.5),rot={'spine04':(12,0,0),'spine03':(14,0,0),'spine01':(12,0,0),'head':(18,0,0)}),
'punch_left':dict(L=dict(u=(.05,-.15,1),l=(-.12,.12,1),h=(-.1,.05,1),p=(0,-1,0),**fist),R=dict(u=(.35,-.9,-.3),l=(-.15,.55,.8),h=(-.1,.7,.7),p=(-1,0,0),**fist),lL=bend,lR=dn,cl=(5,16),rot={**lean(6),'spine03':(6,-22,0),'head':(-10,12,0)}),
'punch_right':dict(R=dict(u=(.05,-.15,1),l=(-.12,.12,1),h=(-.1,.05,1),p=(0,-1,0),**fist),L=dict(u=(.35,-.9,-.3),l=(-.15,.55,.8),h=(-.1,.7,.7),p=(-1,0,0),**fist),lR=bend,lL=dn,cl=(5,16),rot={**lean(6),'spine03':(6,22,0),'head':(-10,-12,0)}),
'kick':dict(L=dict(u=(.6,-.75,.2),l=(.1,-.1,1),h=(.1,.2,1),p=(0,-1,0),c=60),lR=dict(t=(.05,.05,1),s=(.0,.02,1),flat=0),lL=dict(t=(.08,-1,.1),s=(0,-1,-.15)),rot={'spine04':(-8,0,0),'spine03':(-8,0,0),'head':(12,0,0)}),
'dance_1':dict(L=dict(u=(.7,.5,.3),l=(.1,.95,.2),h=(.2,.95,.1),p=(-.3,0,1),c=25),R=dict(u=(.55,-.8,.1),l=(-.5,-.3,.8),h=(-.6,-.2,.7),p=(0,-1,0),c=40),lL=dict(t=(.3,-1,.2),s=(.0,-1,-.2)),lR=dict(t=(.1,-.9,.45),s=(.05,-1,-.45)),rot={'spine05':(0,0,8),'spine03':(0,-10,-10),'spine01':(0,-8,-8),'head':(-6,12,12)}),
'dance_2':dict(R=dict(u=(.7,.5,.3),l=(.1,.95,.2),h=(.2,.95,.1),p=(-.3,0,1),c=25),L=dict(u=(.55,-.8,.1),l=(-.5,-.3,.8),h=(-.6,-.2,.7),p=(0,-1,0),c=40),lR=dict(t=(.3,-1,.2),s=(.0,-1,-.2)),lL=dict(t=(.1,-.9,.45),s=(.05,-1,-.45)),rot={'spine05':(0,0,-8),'spine03':(0,10,10),'spine01':(0,8,8),'head':(-6,-12,-12)}),
'dance_3':dict(L=dict(u=(.6,.75,.2),l=(-.3,.95,.1),h=(-.4,.9,0),p=(0,0,1),c=20),lL=dict(t=(.35,-.9,.45),s=(.02,-1,-.4)),cl=(18,0),rot={**lean(5),'head':(-20,0,0)}),
'wave':dict(L=dict(u=(.75,.35,.3),l=(.15,.97,.15),h=(.2,.97,0),**op),R=dict(u=(.10,-1,-.03),l=(.06,-1,.14),h=(-.02,-1,.10),p=(-1,0,-.1),c=16),lL=dn,rot={'spine03':(0,0,4),'head':(0,0,-8)}),
'run':dict(L=dict(u=(.15,-.75,.65),l=(-.15,.5,.85),p=(-1,0,0),c=60),R=dict(u=(.2,-.75,-.65),l=(.0,-.75,.65),p=(-1,0,0),c=60),lR=dict(t=(.02,-.45,.9),s=(0,-1,-.25),flat=0),lL=dict(t=(.02,-1,-.35),s=(0,-.75,-.75),flat=0),rot=lean(8)),
'hang':dict(L=dict(u=(.22,1,.0),l=(.02,1,.02),h=(.0,1,-.05),p=(0,0,1),c=50),lL=dict(t=(.02,-1,.08),s=(0,-1,-.12),flat=0),air=1,at=(0,1.2,0),cl=(28,0),rot={'head':(26,0,12)}),
'float':dict(L=dict(u=(.85,-.35,-.1),l=(.7,-.55,.3),h=(.6,-.7,.2),p=(0,-1,.2),c=22),lL=dict(t=(.15,-1,.2),s=(.05,-1,-.5),flat=0),lR=dict(t=(.1,-.9,.5),s=(.02,-1,-.6),flat=0),air=1,at=(0,1.6,0),rot={'spine04':(-6,0,0),'spine03':(-8,0,0),'spine01':(-8,0,0),'head':(-20,0,0)}),
'wall_crawl':dict(L=dict(u=(.75,.45,.5),l=(.25,.85,.4),h=(.2,.95,.1),**claw),R=dict(u=(.85,-.3,.4),l=(.35,.7,.6),h=(.3,.9,.2),**claw),lL=dict(t=(.75,-.45,.6),s=(-.1,-.95,-.3),flat=0),lR=dict(t=(.45,-.85,.35),s=(.0,-1,-.2),flat=0),air=1,at=(0,.8,0),cl=(16,6),rot={**lean(8),'head':(-30,0,-16)}),
}
O={n:solve(d) for n,d in P.items()}
json.dump(O,open('public/models/poses.json','w'),separators=(',',':'));print('OK',len(O))
