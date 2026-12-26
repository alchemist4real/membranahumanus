import bpy,numpy as np,math
def render(objs,out,cams,res=(500,900),samples=24,bg=.8):
    """objs: (verts yup, faces, rgb, rough, subd)"""
    bpy.ops.wm.read_factory_settings(use_empty=True);sc=bpy.context.scene
    lo=np.min([o[0].min(0) for o in objs],0);hi=np.max([o[0].max(0) for o in objs],0);c=(lo+hi)/2;H=hi[1]-lo[1]
    for v,f,col,ro,sd in objs:
        u=np.unique(f);mp=-np.ones(len(v),int);mp[u]=np.arange(len(u));f=mp[f]
        P=(v[u]-c)/H*2;P=np.stack([P[:,0],-P[:,2],P[:,1]],1)
        m=bpy.data.meshes.new('m');m.from_pydata(P.tolist(),[],[list(dict.fromkeys(q)) for q in f.tolist()]);m.shade_smooth()
        o=bpy.data.objects.new('o',m);sc.collection.objects.link(o)
        if sd: s=o.modifiers.new('s','SUBSURF');s.render_levels=s.levels=sd
        mt=bpy.data.materials.new('a');mt.use_nodes=True;b=mt.node_tree.nodes['Principled BSDF'];b.inputs['Base Color'].default_value=(*col,1);b.inputs['Roughness'].default_value=ro;m.materials.append(mt)
    w=bpy.data.worlds.new('w');sc.world=w;w.use_nodes=True;w.node_tree.nodes['Background'].inputs[0].default_value=(bg,bg,bg,1);w.node_tree.nodes['Background'].inputs[1].default_value=.45
    for loc,e,sz in [((-3,-4,4),160,2),((4,-2,2),50,3),((2,4,3),90,2)]:
        L=bpy.data.lights.new('l','AREA');L.energy=e;L.size=sz;q=bpy.data.objects.new('l',L);q.location=loc;sc.collection.objects.link(q)
        import mathutils;q.rotation_euler=(-mathutils.Vector(loc)).to_track_quat('-Z','Y').to_euler()
    sc.render.engine='CYCLES';sc.cycles.samples=samples;sc.cycles.use_denoising=True;sc.view_settings.view_transform='Standard'
    sc.render.resolution_x,sc.render.resolution_y=res;fs=[]
    for i,(ang,scale,cy,cx) in enumerate(cams):
        cam=bpy.data.cameras.new('c');cam.type='ORTHO';cam.ortho_scale=scale;k=bpy.data.objects.new('c',cam);sc.collection.objects.link(k);sc.camera=k
        t=math.radians(ang);k.location=(math.sin(t)*6+cx,-math.cos(t)*6,cy);k.rotation_euler=(math.pi/2,0,t)
        sc.render.filepath=f'_r{__import__("os").getpid()}_{i}.png';bpy.ops.render.render(write_still=True);fs.append(sc.render.filepath)
    from PIL import Image
    I=[Image.open(q).convert('RGB') for q in fs];S=Image.new('RGB',(sum(q.width for q in I),I[0].height));x=0
    for q in I:S.paste(q,(x,0));x+=q.width
    S.save(out)
