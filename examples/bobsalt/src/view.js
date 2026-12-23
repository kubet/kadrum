import * as T from 'three';
import { lagoon } from './lagoon.js';
import { island, spots, floor } from './island.js';
import { paint } from './paint.js';
import { clamp, mix, species } from './fishing.js';

const v=(...p)=>new T.Vector3(...p);
const black=0x20243c,cream=0xfff9db;
function part(parent,geo,color,x=0,y=0,z=0) {
  const obj=new T.Mesh(geo,new T.MeshLambertMaterial({color,flatShading:true}));
  obj.position.set(x,y,z); parent.add(obj); return obj;
}
const egg=(root,w,h,d,c,x,y,z)=>{
  const obj=part(root,new T.SphereGeometry(1,14,9),c,x,y,z);
  obj.scale.set(w,h,d); return obj;
};
// Wrap a single painted flank around both sides, including the belly.
function scales(f) {
  const {canvas,ctx,fade,dot,line}=paint(256,256);
  const color='#'+f.paint.toString(16).padStart(6,'0');
  ctx.fillStyle=fade(0,0,0,206,f.type===5?'#ae4015':'#1c5162',color,color,'#fff5ce');
  ctx.fillRect(0,0,256,256);
  for(let i=0;i<4;i++) {
    dot(f.type===5?'#e4650b':'#165173',84+i*19,87,6.1,50-i*3,-.08);
    dot('#ffefbb',83+i*19,146,2.4);
  }
  line('#6c302579',2.4,164,103,158,121,161,139,170,148);
  line('#fff0bc99',2,166,103,160,121,163,138,171,147);
  line('#682f2bbd',3,212,130,227,135,256,133);
  if(f.type===6) {
    dot('#ff9586',187,90,25,33);
    dot('#fff8dc',124,119,20,45);
    dot('#ef867b',75,99,15,37);
  } else if(f.type===12) {
    dot('#fff8d6',160,96,30,36);
    dot('#f06428',105,112,22,42);
    dot('#fff8d6',66,94,16,32);
  }
  const texture=new T.CanvasTexture(canvas);
  texture.colorSpace=T.SRGBColorSpace;
  texture.wrapS=T.MirroredRepeatWrapping;
  texture.repeat.x=2;
  return texture;
}

function fishModel(f) {
  const root=new T.Group();
  const body=egg(root,.47,.19,.153,0xffffff,0,0,0);
  body.material.map=scales(f);
  const tail=part(root,new T.ConeGeometry(.193,.32,4),f.paint,-.51,0,0);
  tail.rotation.z=-Math.PI/2; tail.scale.z=.53;
  const fin=part(root,new T.ConeGeometry(.113,.24,4),f.paint,-.13,.185,0);
  fin.rotation.z=.55; fin.scale.z=.3;
  for(const s of [-1,1]) {
    const side=part(root,new T.ConeGeometry(.087,.245,4),f.paint,-.043,-.02,s*.179);
    side.rotation.set(s*.8,0,1.26); side.scale.z=.4;
    egg(root,.056,.056,.025,cream,.278,.047,s*.117);
    egg(root,.031,.034,.02,black,.285,.047,s*.135);
    egg(root,.011,.011,.006,0xffffff,.294,.06,s*.153);
  }
  return {root,tail};
}

export function view(canvas,game,rig) {
  const renderer=new T.WebGLRenderer({canvas,antialias:true,alpha:false});
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(63,1,.045,180);
  const sun=new T.DirectionalLight(0xfff1d2,2.15);
  sun.position.set(-6,10,-4);
  const sky=new T.HemisphereLight(0xfffaf3,0xb0daec,1.94);
  scene.add(sun,sky);
  scene.fog=new T.FogExp2(0xade9ee,.021);
  const land=island(scene);
  const fish=game.fish.map(()=>{
    const f=new T.Vector4(0,0,0,0);
    f.color=new T.Color();
    return f;
  });
  const sea=lagoon(scene,camera,fish,land.shore);
  const models=new Map();
  const projected=v(),point=v();
  let aspect,field,w,h,quality=1;
  function resolution() {
    const dpr=Math.min(devicePixelRatio,1.7,Math.sqrt(1120000/(w*h)))*quality;
    renderer.setSize(Math.round(w*dpr),Math.round(h*dpr),false);
  }
  function resize(width,height) {
    w=width; h=height;
    aspect=w/h;
    field=.6128+.337*clamp((1.06-aspect)/.6);
    camera.aspect=aspect;
    camera.fov=Math.atan(field)*360/Math.PI;
    camera.updateProjectionMatrix();resolution();
  }
  // Keep the entire fan over water and between the shack counters. Transform
  // both the lure and its shadows through the same station-space projection.
  function position(out,x,y) {
    const spot=spots[game.station];
    const eye=floor(spot.x,spot.z)+1.62;
    const pool=game.station===4;
    const slope=2*field*mix(game.station===0?.146:.17,pool?.009:game.station===0?.002:-.012,y);
    const c=Math.cos(spot.pitch),s=Math.sin(spot.pitch);
    const depth=eye/(s+c*slope);
    const range=depth*(c-s*slope);
    const right=(x*2-1)*Math.min(pool||game.station===0?.325:.37,field*aspect*.643)*depth;
    const cos=Math.cos(spot.yaw),sin=Math.sin(spot.yaw);
    out.set(spot.x+cos*right+sin*range,0,spot.z+sin*right-cos*range);
    return depth;
  }
  function shadows() {
    for(let i=0;i<fish.length;i++) {
      const uniform=fish[i],f=game.fish[i];
      if(game.station<0 || !f.visible) {uniform.w=0;continue;}
      const depth=position(point,f.x,f.y);
      const radius=depth*Math.min(.081,field*aspect*.14)*(i===3?1.27:.85+i*.061);
      const target=game.target;
      const space=target && f!==target && game.mode!=='catch'
        ?clamp((Math.hypot(f.x-target.x,f.y-target.y)-.12)/.12):1;
      uniform.set(point.x,point.z,radius*f.direction,space*.93);
      uniform.color.setHex(f.type===12?0xffe45e:f.type===5?0xffbe13:f.type===6?0xffefff:f.type>=7?0x1f6d73:0x073f54);
    }
  }
  function landing(t) {
    const type=game.mode==='catch'?game.target.type:-1;
    if(type!==-1 && !models.has(type)) {
      const model=fishModel({...species[type],type});
      scene.add(model.root);models.set(type,model);
    }
    for(const [id,{root,tail}] of models) {
      root.visible=id===type;
      if(!root.visible)continue;
      const rise=1-(1-clamp(game.age*2.7))**3;
      const y=mix(.69,.425,rise)+.016*Math.sin(t*7);
      root.position.set(0,(1-2*y)*field*1.72,-1.72).applyQuaternion(camera.quaternion).add(camera.position);
      root.scale.setScalar(field*1.72*Math.min(1.05,aspect*1.08)*(.43+.57*rise));
      root.rotation.set(.16,.18*Math.sin(t*6),.33+.14*Math.sin(t*9));
      root.quaternion.premultiply(camera.quaternion);
      tail.rotation.x=.44*Math.cos(t*9);
    }
  }
  function draw(t,scale) {
    if(scale!==quality) {quality=scale;resolution();}
    const warm=game.warm;
    camera.position.set(rig.x,rig.y,rig.z);
    camera.rotation.set(-rig.pitch,-rig.yaw,0,'YXZ');
    camera.updateMatrixWorld();
    sun.color.setRGB(1,.88-.48*warm,.644-.43*warm);
    sun.position.y=10-7*warm;
    sky.color.setRGB(1-.17*warm,.956-.36*warm,.897-.125*warm);
    scene.fog.color.setRGB(.416+.58*warm,.816-.42*warm,.855-.49*warm);
    shadows();landing(t);
    land.animate(t,warm);sea(t,warm);
    renderer.render(scene,camera);
    if(game.station>=0 && !game.idle) {
      position(projected,game.x,game.y);
      projected.project(camera);
      projected.x=(.5+projected.x*.5)*w;projected.y=(.5-projected.y*.5)*h;
    }
    return projected;
  }
  return {resize,draw};
}
