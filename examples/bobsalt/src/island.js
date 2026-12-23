import * as T from 'three';
import { paint } from './paint.js';
import { coast } from './coast.js';
import { shack } from './shack.js';
import { groundPaint } from './ground.js';

const pi = Math.PI;
export const spots = [
  {name:'Bait shack', x:0, z:-23, yaw:0, pitch:.16, radius:2.55},
  {name:'Long pier', x:41, z:0, yaw:pi/2, pitch:.18, radius:2.45},
  {name:'Sea stairs', x:0, z:24.6, yaw:pi, pitch:.19, radius:2.28},
  {name:'Sandbar', x:-30.3, z:0, yaw:-pi/2, pitch:.17, radius:2.3},
  {name:'Still pool', x:0, z:7.85, yaw:0, pitch:.23, radius:2.1}
];
const smooth = x => x<=0 ? 0 : x>=1 ? 1 : x*x*(3-2*x);
function outer(x,z) {
  const a = Math.atan2(z,x);
  return Math.max(22.7+.64*Math.cos(5*a)+.43*Math.sin(8*a)-Math.hypot(x,z),
    (1-Math.hypot((x+21)/11,z/4.5))*5.5);
}
function shore(x,z) { return Math.min(outer(x,z), Math.hypot(x,z)-6.7); }
const doorX=-26.65,doorZ=-1.64;
function ground(x,z) {
  const d=shore(x,z);
  const bumps=.12*Math.sin(.53*x)*Math.sin(.57*z)+.08*Math.sin(z*.78+x*.21);
  if(d<0)return d*.42;
  const y=.18*Math.min(1,d)+.63*smooth(d/3.2)+smooth(d/4)*(bumps+.09);
  if(z>18.6&&z<20&&Math.abs(x)<2) {
    const level=smooth((z-18.6)/.62)*smooth((20-z)/.41)*smooth((2-Math.abs(x))/.28);
    return y+(.91-y)*level;
  }
  if(z>=20&&Math.abs(x)<2) return Math.min(y,.93);
  if(x>19.2&&Math.abs(z)<2) return Math.min(y,.95);
  // Grade a small footprint so both jambs meet the sloping sand.
  const pad=smooth((1.42-Math.max(Math.abs(x-doorX)*2,Math.abs(z-doorZ)))/.5);
  return y+(.48-y)*pad;
}
const stairs = z => 1.00-.12*Math.floor((z-19.5)/.9);
export function floor(x,z) {
  if (z<-19.99 && Math.abs(x)<1.5) return .95;
  if (x>19.5 && Math.abs(z)<1.68) return 1;
  if (z>19.5 && Math.abs(x)<1.75) return Math.max(ground(x,z),stairs(z));
  return ground(x,z);
}

// Eroded walkable union. The gradient of clearance gives a tangent at the
// shoreline as well as at round props, so a diagonal stride keeps sliding.
const obstacles=[];
function clearance(x,z) {
  const shackWall = Math.max(Math.abs(x)-3.53,z+19.65);
  const pierRail = Math.max(Math.abs(z)-2.08,19.18-x);
  const stairRail = Math.max(Math.abs(x)-2.08,19.18-z);
  let d=Math.max(Math.min(shore(x,z)-.48,shackWall,pierRail,stairRail),
    Math.min(1.11-Math.abs(x),z+25.62,-19-z),
    Math.min(1.36-Math.abs(z),42.74-x,x-18),
    Math.min(1.32-Math.abs(x),25.62-z,z-18));
  for(const p of obstacles) d=Math.min(d,Math.hypot(x-p.x,z-p.z)-p.r);
  return d;
}
export function walk(next,previous) {
  const {x,z}=next;
  if(x===previous.x&&z===previous.z)return;
  if(clearance(x,z)<0)slide(next,previous);
  next.y=floor(next.x,next.z);
}
function slide(next,p) {
  const {x,z}=next,dx=x-p.x,dz=z-p.z;
  const nx=clearance(x+.015,z)-clearance(x-.015,z);
  const nz=clearance(x,z+.015)-clearance(x,z-.015);
  const push=(nx*dx+nz*dz)/(nx*nx+nz*nz || 1);
  const tx=x-push*nx,tz=z-push*nz;
  if(clearance(tx,tz)>=0) {next.x=tx;next.z=tz;}
  else if(clearance(x,p.z)>=0)next.z=p.z;
  else {next.x=p.x;if(clearance(p.x,z)<0)next.z=p.z;}
}

function terrain(scene) {
  const size=1536,span=66;
  const {canvas,ctx,rand,dot}=paint(size,size);
  const g=new T.PlaneGeometry(span,span,200,200).rotateX(-pi/2);
  const pos=g.attributes.position;
  const colors=new Float32Array(pos.count*3);
  function path(x,z) {
    const r=Math.hypot(x,z),a=Math.atan2(z,x);
    return Math.min(Math.abs(x+.64*Math.sin(z*.4)),Math.abs(z+.69*Math.sin(x*.48)),Math.abs(r-13.3-.47*Math.sin(a*7)));
  }
  for(let i=0;i<pos.count;i++) {
    const x=pos.getX(i),z=pos.getZ(i),d=shore(x,z);
    const y=ground(x,z);
    pos.setY(i,y);
    const a=path(x,z)+rand()*.45;
    const green=smooth((d-1.82+Math.sin(z+x*.83)*.6+rand()*.75)/1.5)*smooth((a-.6)/1.25);
    colors[3*i]=green;
    colors[3*i+1]=.9+rand()*.09+Math.sin(x*.66+z)*.055+Math.sin(x*.93-z*.68)*.042;
    colors[3*i+2]=smooth(d/.93);
  }
  g.setAttribute('color',new T.BufferAttribute(colors,3));
  g.computeVertexNormals();
  ctx.fillStyle='#fffcf8';ctx.fillRect(0,0,size,size);
  ctx.translate(size/2,size/2);ctx.scale(size/span,size/span);
  for(let i=0;i<3300;i++) {
    const x=rand()*55-32,z=rand()*46-23;
    if(shore(x,z)<0)continue;
    dot(i%2?'#8f5a4620':'#497a6a17',x,z,.09+rand()*.56,.035+rand()*.15,rand()*3);
  }
  // Bake contact and cast shade into the sand, not into coplanar decals.
  function shade(x,z,rx,rz,a=0) {
    ctx.save();ctx.translate(x,z);ctx.rotate(a);ctx.scale(rx,rz);
    const fade=ctx.createRadialGradient(0,0,0,0,0,1);
    fade.addColorStop(0,'#563947b0');fade.addColorStop(1,'#76565a00');
    dot(fade,0,0,1);ctx.restore();
  }
  shade(doorX,doorZ,.54,1.51);
  shade(3.51,16.09,1.74,1.22);shade(4.15,16.58,1.72,.89,.52);
  shade(0,-20,4.7,1.29);shade(19.8,0,1.35,2.38);shade(0,19.7,2.43,.95);
  for(const [x,z] of [[-1.91,8.05],[-28.85,1.47],[1.69,-19.98],[-2.46,19.82]]) {
    shade(x,z,.49,.43);shade(x+.51,z+.27,.83,.14,.5);
  }
  ctx.fillStyle='#73435856';ctx.beginPath();
  ctx.moveTo(doorX,doorZ-.75);ctx.lineTo(doorX+2,doorZ+.21);
  ctx.lineTo(doorX+2,doorZ+1.71);ctx.lineTo(doorX,doorZ+.75);ctx.fill();
  scene.add(new T.Mesh(g,groundPaint(canvas,span)));
}

// Small solid details share one buffer, including the handrails and hardware.
function batch(parent) {
  const vertices=[],colors=[],normals=[];
  const transform=new T.Matrix4(),rotation=new T.Euler(),tint=new T.Color();
  function put(g,c,x,y,z,rx=0,ry=0,rz=0) {
    g.applyMatrix4(transform.makeRotationFromEuler(rotation.set(rx,ry,rz)).setPosition(x,y,z));
    const {position,normal}=g.attributes;
    tint.set(c);
    for(let i=0;i<(g.index?.count ?? position.count);i++) {
      const j=g.index ? g.index.getX(i) : i;
      vertices.push(position.getX(j),position.getY(j),position.getZ(j));
      normals.push(normal.getX(j),normal.getY(j),normal.getZ(j));
      colors.push(tint.r,tint.g,tint.b);
    }
  }
  function box(c,x,y,z,w,h,d,ry,rz) { put(new T.BoxGeometry(w,h,d),c,x,y,z,0,ry,rz); }
  function tube(c,x,y,z,r,h,rx,rz) { put(new T.CylinderGeometry(r,r,h,10),c,x,y,z,rx,0,rz); }
  function finish() {
    const geometry=new T.BufferGeometry();
    for(const [name,data] of [['position',vertices],['normal',normals],['color',colors]]) geometry.setAttribute(name,new T.Float32BufferAttribute(data,3));
    parent.add(new T.Mesh(geometry,new T.MeshLambertMaterial({vertexColors:true})));
  }
  return {put,box,tube,finish};
}
function panel(scene,canvas,x,y,z,w,h,yaw,lit=false) {
  const map=new T.CanvasTexture(canvas);map.colorSpace=T.SRGBColorSpace;
  const mat=lit?new T.MeshBasicMaterial({map}):new T.MeshLambertMaterial({map});
  const plane=new T.Mesh(new T.PlaneGeometry(w,h),mat);
  plane.position.set(x,y,z);plane.rotation.y=yaw;
  scene.add(plane);
  return plane;
}
function pier(scene,b) {
  const {box,tube}=b;
  const {canvas,ctx,line,rand,dot}=paint(512,2048);
  ctx.fillStyle='#624337';ctx.fillRect(0,0,512,2048);
  ctx.scale(1,.5);
  for(let i=0;i<64;i++) {
    const y=64*i;
    ctx.fillStyle=['#daaa75','#d8b27f','#be8f6e','#dab084','#cc9569'][Math.floor(rand()*5)];ctx.fillRect(0,y,512,61);
    // Chipped marine paint along the edges, worn through in the walking lane.
    for(const x of [0,464]) {
      ctx.fillStyle=i%4?'#518c86b8':'#94b6a4b8';ctx.fillRect(x,y,48,61);
      for(let j=0;j<16;j++)line('#fbcd91aa',rand()*3,x+rand()*30,y+j*3.7,x+36+rand()*12,y+j*3.7);
    }
    if(i%3===0) {
      const u=85+rand()*340;
      for(let j=3;j>0;j--)dot('#6e342c4d',u,y+31,8*j,2.7*j,.03);
      dot('#fff3bdbb',u-4,y+29,6,1);
    }
    for(let j=0;j<68;j++) {
      const x=rand()*560-100,v=y+rand()*59;
      line(j%3?'#74452a30':'#fffad344',1+rand()*3,x,v,x+rand()*90,v+rand()*3,x+150,v);
    }
    line('#ffefbb',2,0,y,512,y);
    for (const x of [30,482]) for(const i of [15,45])dot('#49363a',x,y+i,2.7);
  }
  ctx.scale(1,4);
  for(let i=0;i<9;i++) {
    const y=1024*(.6+i*2.85)/23.6;
    for(const x of [14,498]) {
      dot('#3d18334b',x,y,36,.009*1024);
      line('#41233146',12,x,y,x+62,y+29);
    }
  }
  const map=new T.CanvasTexture(canvas);map.colorSpace=T.SRGBColorSpace;
  map.anisotropy=8;
  const deck=new T.Mesh(new T.PlaneGeometry(3.55,23.6),new T.MeshLambertMaterial({map}));
  deck.rotation.order='YXZ';deck.rotation.set(-pi/2,pi/2,0);deck.position.set(31.3,1,0);scene.add(deck);
  box(0x704734,31.3,.87,0,23.6,.24,3.54);
  for(const side of [-1,1]) {
    const z=1.68*side;
    for(let i=0;i<9;i++) {
      const x=20.1+2.85*i, h=i===8?1.31:1.89;
      tube(0x70412b,x,(h-.8)/2,z,.135,h+.8);
      tube(0xffdcb3,x,h,z,.146,.069);
      for(let j=0;j<3;j++)tube(0xc39561,x,h-.14-j*.049,z,.147,.036);
      if(i<7)for(let k=0;k<8;k++) {
        const u=(k+.5)/8;
        box(0xa57552,x+2.85*u,1.72-.34*Math.sin(pi*u),z,.378,.037,.04,0,-.36*Math.cos(pi*u));
      }
    }
    box(0xfff0b3,31.3,.84,side*1.78,23.6,.068,.035);
  }
  // A single lateen sail gives the open reach a scale, clear of the casting fan.
  const x=62,z=-5.85;
  function sail(color,points,offset=0) {
    const shape=new T.Shape();
    shape.moveTo(...points[0]);
    for(let i=1;i<points.length;i++)shape.lineTo(...points[i]);
    b.put(new T.ShapeGeometry(shape),color,x-offset,0,z,0,-pi/2);
  }
  sail(0x2a4755,[[-2.2,.46],[-1.85,-.06],[1.68,-.06],[2.5,.57],[1.25,.44]]);
  sail(0xffdfac,[[-2.2,.57],[-2.15,.42],[1.82,.42],[2.42,.51],[2.55,.65],[1.75,.54]],.035);
  sail(0xc3472e,[[-2.15,.41],[-2.09,.32],[2.12,.32],[2.28,.41]],.035);
  box(0xe4b471,x,.64,z-.63,.5,.21,1.21);
  box(0xfff0cc,x,.77,z-.63,.6,.057,1.29);
  tube(0xb07c51,x,2.85,z+.27,.042,4.9);
  sail(0xfff5cc,[[-1.94,.87],[-1.2,2.82],[.19,5.08],[.17,.82]]);
  sail(0xf57759,[[.37,.79],[.37,4.76],[1.96,.68]]);
  sail(0xffefca,[[.37,1.52],[.37,1.81],[1.52,1.81],[1.63,1.52]],.02);
  sail(0xf94d41,[[.27,5.31],[-.65,5.14],[.27,5.02]]);
}
function steps(b) {
  const {box,tube}=b;
  const light=[0xfff6dc,0xfff2d8,0xfff8e6],rose=[0xf9bbad,0xffbead,0xf5ada2];
  box(0xc18073,0,.68,19.44,3.54,.50,.21);
  box(0xffdbb6,0,.934,19.44,3.54,.05,.21);
  for(let i=0;i<10;i++) {
    const z=19.95+i*.9,y=stairs(z);
    box(0xeea18f,0,y-.74,z,3.5,1.44,.899);
    for(let j=0;j<8;j++) for(let k=0;k<2;k++) {
      const tone=((i+j+k)%2?light:rose)[(i*5+j*7+k)%3];
      box(tone,(j-3.5)*.4375,y-.018,z+(k-.5)*.45,.43,.036,.442);
    }
    box(0xd47e72,0,y-.043,z+.448,3.5,.085,.018);
    box(0xffe2aa,0,y+.001,z+.439,3.5,.008,.036);
    for(const side of [-1,1]) {
      box(0x6daaa9,1.71*side,y+.002,z,.046,.006,.84);
      box(0xffedc4,1.71*side,y+.006,z,.087,.004,.087,pi/4);
    }
  }
  for(const side of [-1,1]) {
    const x=1.57*side;
    for(let j=0;j<5;j++) {
      tube(0xb7d1d1,x,1.42-.24*j,19.86+j*1.8,.047,.98);
      tube(0xf7a06c,x,1.01-.24*j,19.86+j*1.8,.116,.13);
    }
    tube(0xffedce,x,1.36,23.98,.081,8.48,pi/2+.133);
    tube(0x8db8c1,x,1.04,23.98,.034,8.48,pi/2+.133);
  }
}
function door(b,obstacle) {
  const x=doorX,z=doorZ,y=ground(x,z),pink=0xeb7d89,cream=0xffecd4;
  obstacle(x,z,.68);
  const {box,tube}=b;
  for(const side of [-1,1])box(cream,x,y+1.23,z+side*.69,.23,2.68,.145);
  box(cream,x,y+2.55,z,.23,.17,1.525);
  box(pink,x,y+1.23,z,.115,2.45,1.27);
  box(0xffdf8d,x,y+.015,z,.14,.035,1.27);
  for(const s of [-1,1]) {
    for(const h of [.59,1.78]) for(const side of [-1,1]) {
      box(0xc45d6c,x+s*.064,y+h,z+side*.276,.025,.94,.442);
      box(0xf799a0,x+s*.082,y+h,z+side*.276,.016,.86,.37);
      box(0xffc7aa,x+s*.096,y+h-.431,z+side*.276,.016,.018,.39);
    }
    tube(0xbd7a32,x+s*.1,y+1.1,z+.492,.041,.14,0,pi/2);
    b.put(new T.SphereGeometry(.077,10,7),0xffcf65,x+s*.168,y+1.1,z+.492);
    box(0x9c533a,x+s*.073,y+1.193,z,.04,.122,.46);
    box(0xe9a957,x+s*.099,y+1.194,z,.025,.096,.433);
    box(0xffe1a3,x+s*.116,y+1.223,z,.01,.025,.421);
    box(0x744235,x+s*.117,y+1.177,z,.014,.026,.376);
  }
}
function vending(scene,b,obstacle) {
  const x=3.51,z=16.09,y=ground(x,z);
  obstacle(x,z,.82);
  const {box}=b;
  box(0x33394d,x,y+.05,z,1.27,.26,.78);box(0xe35450,x,y+1.2,z,1.42,2.17,.92);
  box(0xffefcc,x,y+2.23,z,1.46,.125,.95);
  const {canvas,ctx,fade,dot,line}=paint(256,416);
  ctx.fillStyle='#eb5048';ctx.fillRect(0,0,256,416);
  ctx.fillStyle=fade(0,0,0,233,'#ffffdf','#ffc896','#fff7cc');ctx.fillRect(8,10,240,201);
  for(let row=0;row<3;row++) {
    const y=18+row*65;
    for(let i=0;i<7;i++) {
      const u=22+i*31;
      ctx.fillStyle=fade(u,0,u+21,0,'#fcfff0',['#e55347','#ff9c24','#70c1ae','#f3788f'][i*row%4],'#73342e');ctx.fillRect(u,y,21,36);
      line('#fff0c7',4,u,y+22,u+21,y+12);dot('#ab5848',u+10,y+47,8,4);
    }
    line('#ba4f35',5,9,y+54,247,y+54);
  }
  ctx.fillStyle='#fff4c4';ctx.font='italic bold 48px Georgia';ctx.fillText('Fizz',24,283);
  ctx.fillStyle='#37364a';ctx.fillRect(165,226,68,76);ctx.fillRect(34,334,185,48);
  ctx.fillStyle='#6b4c58';ctx.fillRect(37,338,179,25);ctx.fillStyle='#a5ffd5';ctx.fillRect(176,243,40,9);
  dot('#ffd16b',201,275,11);
  const fascia=panel(scene,canvas,x,y+1.17,z-.463,1.34,2,pi,true);
  const glow=paint(64,64),radial=glow.ctx.createRadialGradient(32,32,0,32,32,32);
  radial.addColorStop(0,'#ffb56e60');radial.addColorStop(1,'#ff826000');
  glow.ctx.fillStyle=radial;glow.ctx.fillRect(0,0,64,64);
  const halo=new T.Sprite(new T.SpriteMaterial({map:new T.CanvasTexture(glow.canvas),blending:T.AdditiveBlending,depthWrite:false}));
  halo.position.set(x,y+1.61,z-.52);halo.scale.set(3.2,3.2,1);scene.add(halo);
  const spill=new T.PlaneGeometry(3.3,1.9,10,6).rotateX(-pi/2).translate(x,0,z-.79);
  const p=spill.attributes.position;
  for(let i=0;i<p.count;i++)p.setY(i,ground(p.getX(i),p.getZ(i))+.018);
  const pool=new T.MeshBasicMaterial({map:halo.material.map,blending:T.AdditiveBlending,transparent:true,depthWrite:false});
  scene.add(new T.Mesh(spill,pool));
  return warm=>{
    halo.material.opacity=warm*.65;pool.opacity=warm;
    fascia.material.color.setScalar(.78+warm*.32);
  };
}
function fan(scene) {
  const group=new T.Group();scene.add(group);group.position.set(0,4.55,4.55);
  const b=batch(group);
  b.tube(0xffe6c6,0,.39,0,.044,.76);b.tube(0x794342,0,.8,0,.235,.12);
  b.tube(0xffb363,0,0,0,.279,.22);b.tube(0xa55d49,0,-.09,0,.29,.041);
  b.put(new T.SphereGeometry(.17,16,10),0xfff5dc,0,-.095,0);
  for(let i=0;i<5;i++) {
    const a=i*pi*.4,c=Math.cos(a),s=Math.sin(a);
    b.box(0xa76541,c*.35,0,-s*.35,.27,.078,.115,a);
    b.box(0xffede0,c*.992,0,-s*.992,1.14,.074,.295,a);
    b.box(0xf88474,c*1.48,-.002,-s*1.48,.083,.08,.298,a);
  }
  b.finish();return group;
}
function markers(b,obstacle) {
  for(const [x,z,y,yaw] of [[1.69,-19.98,.92,0],[39.34,1.61,1,-pi/2],[-2.46,19.82,ground(-2.46,19.82),pi],[-28.85,1.47,ground(-28.85,1.47),pi/2],[-1.91,8.05,ground(-1.91,8.05),.28]]) {
    obstacle(x,z,.16);
    b.tube(0x784832,x,y+.44,z,.093,1.05);
    b.tube(0xffefc6,x,y+1.01,z,.109,.13);
    for(let i=0;i<8;i++) {
      const a=i*pi/4;
      const ring=new T.TorusGeometry(.298,.086,7,5,pi/4);ring.rotateZ(a);ring.rotateY(yaw);
      b.put(ring,i%2?0xffecd0:0xf75b38,x,y+1.38,z);
    }
  }
}
export function island(scene) {
  const obstacle=(x,z,r)=>obstacles.push({x,z,r:r+.32});
  terrain(scene);
  const b=batch(scene);
  pier(scene,b);steps(b);door(b,obstacle);markers(b,obstacle);
  const light=vending(scene,b,obstacle);b.finish();
  const motor=fan(scene),room=shack(scene),trees=coast(scene,ground,shore,obstacle);
  return {shore,animate(t,warm){
    motor.rotation.y=t*1.39;room(t,warm);light(warm);trees?.(t,warm);
  }};
}
