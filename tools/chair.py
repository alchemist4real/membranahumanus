import bpy,numpy as np,json,struct,math
from scipy.interpolate import CubicSpline
from rend import render
def sheet(P,th,sub=2,cyc=False,mask=None,off=0):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    n,m=P.shape[:2];i=np.arange(n*m).reshape(n,m);F=np.stack([i[:-1,:-1],i[1:,:-1],i[1:,1:],i[:-1,1:]],-1)
    F=(F if mask is None else F[mask]).reshape(-1,4)
    u=np.unique(F);mp=np.zeros(n*m,int);mp[u]=np.arange(len(u))
    me=bpy.data.meshes.new('a');me.from_pydata(P.reshape(-1,3)[u].tolist(),[],mp[F].tolist());o=bpy.data.objects.new('a',me);bpy.context.scene.collection.objects.link(o)
    s=o.modifiers.new('s','SOLIDIFY');s.thickness=th;s.offset=off;s.use_even_offset=False
    b=o.modifiers.new('b','BEVEL');b.width=th*.32;b.segments=1;b.limit_method='ANGLE';b.angle_limit=.9
    if sub:q=o.modifiers.new('q','SUBSURF');q.levels=q.render_levels=sub
    d=o.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh();d.calc_loop_triangles()
    return np.array([v.co for v in d.vertices]),np.array([t.vertices for t in d.loop_triangles])
def ribbon(pts,wd,nor,n=14,w=3):
    pts=np.array(pts,float);t=np.r_[0,np.cumsum(np.linalg.norm(np.diff(pts,axis=0),axis=1))];t/=t[-1];k=np.linspace(0,1,n)
    c=CubicSpline(t,pts)(k);d=CubicSpline(t,pts)(k,1);d/=np.linalg.norm(d,axis=1,keepdims=True)
    W=np.interp(k,np.linspace(0,1,len(wd)),wd);N=CubicSpline(np.linspace(0,1,len(nor)),np.array(nor,float))(k) if len(nor)>2 else np.array([np.array(nor[0],float)*(1-a)+np.array(nor[-1],float)*a for a in k])
    s=np.cross(d,N);s/=np.linalg.norm(s,axis=1,keepdims=True);u=np.linspace(-.5,.5,w)
    return c[:,None]+s[:,None]*(W[:,None]*u)[...,None],c
parts=[]
# horseshoe rail: front arm -> back -> front arm
R=[(2.72,6.35,2.75),(2.82,6.62,2.0),(2.86,6.72,.9),(2.80,6.95,-.3),(2.52,7.45,-1.35),(1.75,8.0,-2.15),(0,8.3,-2.55)]
R=R+[(-x,y,z) for x,y,z in R[-2::-1]]
N=[(0,1,.15),(0,1,.1),(.15,1,.1),(.35,1,.35),(.55,.75,.6)[:3],(.35,.45,.9),(0,.3,1)];N=[(-a,b,-c) if 0 else (a,b,-c) for a,b,c in N]
N=[(a*1.,b,abs(c)*-1) for a,b,c in N];N=N+[(-a,b,c) for a,b,c in N[-2::-1]]
rail,rc=ribbon(R,[.62,.66,.62,.62,.72,.95,1.05,.95,.72,.62,.62,.66,.62],N,n=44,w=4);parts.append(sheet(rail,.17))
for q in(1,-1):
    # front leg, wide L section fused to the arm
    leg,_=ribbon([(q*2.72,6.5,2.72),(q*2.74,4.6,2.78),(q*2.80,2.2,2.92),(q*2.86,0,3.05)],[.62,.95,.70,.46],[(0,.0,1),(0,0,1)],n=14,w=4)
    parts.append(sheet(leg,.16));leg2,_=ribbon([(q*2.98,6.45,2.42),(q*3.02,4.6,2.38),(q*3.03,2.2,2.62),(q*3.05,0,2.86)],[.62,.95,.62,.40],[(1,0,0),(1,0,0)],n=14,w=4);parts.append(sheet(leg2,.16))
    r,_=ribbon([(q*2.25,4.45,-1.95),(q*2.36,2.4,-2.35),(q*2.52,0,-2.85)],[.95,.68,.42],[(q*.5,0,-1),(q*.5,0,-1)],n=10,w=4);parts.append(sheet(r,.17))
    r,_=ribbon([(q*2.55,4.35,-1.65),(q*2.68,2.4,-2.05),(q*2.8,0,-2.58)],[.7,.55,.36],[(1,0,.4*q),(1,0,.4*q)],n=10,w=3);parts.append(sheet(r,.17))
    # side skirt
    r,_=ribbon([(q*2.86,4.15,2.6),(q*2.80,4.05,.4),(q*2.45,4.2,-1.9)],[.75,.5,.7],[(1,0,0),(1,0,-.2*q)],n=12,w=3);parts.append(sheet(r,.15))
r,_=ribbon([(-2.75,4.12,2.78),(0,4.22,2.86),(2.75,4.12,2.78)],[.95,.5,.95],[(0,0,1),(0,0,1)],n=16,w=3);parts.append(sheet(r,.15))
r,_=ribbon([(-2.4,4.3,-1.95),(0,4.35,-2.15),(2.4,4.3,-1.95)],[.7,.6,.7],[(0,0,1),(0,0,1)],n=14,w=3);parts.append(sheet(r,.15))
# seat with slots
nx,nz=30,24;a=np.linspace(-1,1,nx+1);b=np.linspace(-1,1,nz+1);A,B=np.meshgrid(a,b,indexing='ij')
hw=2.38+.42*(B+1)/2;X=A*hw;Z=.38+B*2.42;Y=4.45-.22*(1-A**2)*(1-(B*.8)**2)-.10*np.clip((B-.72)/.28,0,1)**2
P=np.stack([X,Y,Z],-1);mask=np.ones((nx,nz),bool)
for c in(5,8,11,14,15,18,21,24)[0:3]+(18,21,24)+(14,):mask[c,5:19]=False
parts.append(sheet(P,.14,sub=1))if 0 else parts.append(sheet(P,.14,sub=1,mask=mask))
# back slats: from the rail down to the seat
for i,f in enumerate(np.linspace(-1,1,8)):
    j=int(round(21.5-f*12.2));t=rc[j];bx=f*2.02;bz=-1.98+.55*abs(f)**2.2
    m=(t+np.array([bx,4.4,bz]))/2+np.array([0,0,-.12*(1-abs(f))])
    nrm=(-f*1.05,0,1);r,_=ribbon([t+np.array([0,-.12,.03]),m,(bx,4.4,bz)],[.46,.36,.42],[nrm,nrm],n=9,w=3);parts.append(sheet(r,.13))
V=[];F=[];o=0
for v,f in parts:V.append(v);F.append(f+o);o+=len(v)
V=np.vstack(V);F=np.vstack(F)
s=float(abs(V).max()/32767);h=dict(name='chair',nv=len(V),buf=dict(pos=dict(o=0,n=V.size,t='int16',s=s)));p=np.round(V/s).astype(np.int16).tobytes();p+=b'\0'*(-len(p)%4)
h['buf']['hi']=dict(o=len(p),n=F.size,t='uint16' if len(V)<65536 else 'uint32');q=F.astype(h['buf']['hi']['t']).tobytes()
j=json.dumps(h).encode();j+=b' '*(-len(j)%4);open('public/models/chair.bin','wb').write(b'MHB1'+struct.pack('<I',len(j))+j+p+q)
print('OK',len(V),len(F),(len(p)+len(q))/1e6)
render([(V,np.c_[F],(.93,.13,.01),.4,0)],'chair.png',[(25,2.3,0,0),(-150,2.3,0,0),(0,2.3,0,0)],res=(420,460),samples=10)
