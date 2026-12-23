import { Shapes, random, TAU } from './shapes.js';

const shore=[0,0x30cfbb,0x96ffeb,0xfffbde,0xffdb91,0xbe855e,0x263f61,0x4f4d71,0x756179,0x417c57,0x7fb63a,0xb7d749];
function island(body,x,z,r,h,rand,beacon=false){
  const edge=Array.from({length:11},()=>.82+rand()*.32);
  const layers=[[-.5,1.35],[.06,1.32],[.14,1.21],[.22,1.18],[.44,1.07],[.62,.97],
    [h*.46,.9],[h*.78,.84],[h*.94,.71],[h,.68],[h+.1,.54],[h+.27,0]];
  body.loft(layers,11,([y,w],a,i)=>[x+r*w*edge[i]*Math.cos(a)+y*.065,y,z-r*w*edge[i]*Math.sin(a)],
    (_,i,k)=>k===7&&i%3===0?0x3d4769:k===8&&i%3===1?0x515480:shore[k]);
  x+=h*.065;
  for(let i=0;i<9;i++){
    const a=rand()*TAU,d=(.18+rand()*.32)*r,tx=x+Math.cos(a)*d,tz=z+Math.sin(a)*d,size=(.18+rand()*.46)*Math.min(r,9);
    body.tower(tx,h,tz,[[0,.09*size],[.56*size,.07*size]],5,0x593f44);
    body.tower(tx,h,tz,[[.24*size,0],[.35*size,.27*size],[.78*size,.21*size],[size,0]],6,i%2?0x11725a:0x279658);
  }
  if(!beacon)return;
  const bands=[0,0xfff3d6,0xf04728,0xfff3d6,0xf04728,0x192e4a,0x152d4d,0x223548,0xffdc66,0x203655,0xe83628,0xf9f3d7];
  body.tower(x,h,z,[[0,1.65],[2.4,1.48],[4.7,1.28],[7,1.1],[9,1],[9.2,1.6],[9.55,1.6],[9.56,.98],[11,.98],[11.05,1.45],[12.23,.1],[13.4,.04]],12,
    (_,i,k)=>k===8&&i%3===0?0x2a3752:bands[k]);
  const rail=a=>[x+1.51*Math.cos(a),h+10.4,z+1.51*Math.sin(a)];
  for(let i=0;i<12;i++){
    const a=i*TAU/12;
    body.tower(x+1.51*Math.cos(a),h+9.55,z+1.51*Math.sin(a),[[0,.045],[.85,.045]],4,0x172d4b);
    body.rod(rail(a),rail(a+TAU/12),.04,0x172d4b);
  }
}
function boat(body,x,z,r){
  body.oval(x,.27,z,r*1.6,.48,r*.56,0xfff9d6,8);
  body.rod([x,.6,z],[x,r*4.3,z],.045,0x533749);
  body.tri([x,r*4.3,z],[x-r*1.6,1,z],[x,1,z+.21],0xff4b29);
  body.tri([x+.15,r*3.52,z],[x+.17,1,z],[x+r*1.3,1,z+.1],0xfff6d4);
  body.tri([x,.06,z-.4],[x,.06,z+.42],[x+r*5,.06,z],0xc5fffb);
}
function balloon(index,material){
  const b=new Shapes(),color=[0xff4d2c,0x1a8cbc,0xffab0f][index%3];
  b.tower(0,0,0,[[0,1],[1,1.2],[3,2.8],[5,3.48],[6.7,3.55],[8,3],[9,2],[9.5,0]],16,(_,i,k)=>k===1||k===7?0xf27424:i%2?color:0xfff4ce);
  b.tower(0,0,0,[[-2,0],[-2,.72],[-.95,.86],[-.86,.9],[-.86,0]],8,(_,i,k)=>k===3?0xffcf36:0x78413e);
  for(const s of [-1,1])b.rod([.63*s,-1,0],[.92*s,.1,0],.05,0x4c2b40);
  return b.mesh(material);
}
function banner(material){
  const b=new Shapes();
  for(const s of [-1,1]){
    b.tower(17*s,0,0,[[0,1.3],[1.5,1],[2,.36],[20,.24],[20.4,0]],8,(_,i,k)=>k===3?0xffcb30:0xe83c24);
    b.tri([17*s,20,0],[22*s,19,0],[17*s,18,0],0xff5a13);
  }
  for(let i=-22;i<22;i++){
    const x=i*17/22,end=(i+1)*17/22;
    for(let row=0;row<3;row++){
      const y=16+row*.77;
      b.quad([x,y,0],[end,y,0],[end,y+.77,0],[x,y+.77,0],(i+row)%2?0x103456:0xfffbde);
    }
    if(i%2===0)b.tri([x,16,0],[end,16,0],[(x+end)/2,15,0],i%4?0xffbe21:0xff5924);
  }
  return b.mesh(material);
}
export function coast(scene,material,cloudMaterial){
  const rand=random(781),spacing=65;
  const sections=Array.from({length:8},(_,i)=>{
    const land=new Shapes();
    for(const s of [-1,1]){
      const z=-rand()*34,x=s*(29+rand()*12);
      island(land,x,z,7+rand()*4,4+rand()*14,rand,(i+(s===1?0:2))%4===0);
      island(land,x+s*6,z-16,7,5+rand()*10,rand);
      island(land,s*(20+rand()*4),-45,3+rand()*2,2+rand()*3,rand);
      for(let j=0;j<3;j++)island(land,s*(67+rand()*45),-19*j,16+16*rand(),9+rand()*35,rand);
      if(rand()>.36)boat(land,s*(17+rand()*2),-14-rand()*31,1.3);
    }
    return land.mesh(material);
  });
  const sky=new Shapes();
  for(let i=-7;i<=7;i++){
    const x=i*42,y=rand()*13+8,size=10+rand()*16;
    for(let j=0;j<11;j++){
      const r=size*(.28+rand()*.52);
      sky.oval(x+(rand()-.5)*57,y+r*.5,-208+rand()*20,r*1.45,r,r,0xffffff);
    }
    sky.oval(x,y-1,-191,39,3,15,0xffffff);
    if(i%3!==0)sky.oval(x+14,y+32+rand()*35,-184,13+rand()*24,.65,8,0xffffff,8);
  }
  const clouds=sky.mesh(cloudMaterial),balloons=Array.from({length:9},(_,i)=>balloon(i,material)),finish=banner(material);
  const harbor=new Shapes();
  island(harbor,0,0,8,6.4,rand,true);island(harbor,-7,4,4,3.3,rand);boat(harbor,-15,8,1.45);
  const home=harbor.mesh(material),bird=new Shapes();
  for(const s of [-1,1]){
    bird.tri([0,0,0],[s*.66,.32,0],[0,.03,.31],0xfaffec);
    bird.tri([s*.66,.32,0],[0,.03,.31],[s*1.03,.18,.19],0x243650);
  }
  const gull=bird.mesh(material),flock=Array.from({length:17},()=>{
    const mesh=gull.clone();
    mesh.position.set(rand()*84-42,12+rand()*10,-rand()*78);
    return mesh;
  });
  scene.add(...sections,clouds,finish,...balloons,home,...flock);
  const loop=sections.length*spacing;
  return (distance,time,title,aspect,remaining)=>{
    finish.visible=!title&&remaining<235&&remaining>-18;
    finish.position.z=-remaining;
    for(let i=0;i<balloons.length;i++){
      const z=distance-1070-i*119,b=balloons[i];
      b.visible=!title&&z>-245&&z<18;
      if(b.visible)b.position.set((i%2?1:-1)*(12+Math.sin(time*.31+i)*6),18+Math.sin(time*.45+i)*2,z);
    }
    for(let i=0;i<sections.length;i++){
      const mesh=sections[i];
      mesh.position.z=((distance-i*spacing-70)%loop+loop)%loop-loop+70;
      mesh.visible=mesh.position.z>=-255;
    }
    home.visible=title;home.position.set(aspect<.9?14:Math.min(42,24*aspect),0,-51);
    clouds.position.x=14*Math.sin(time*.025);
    for(let i=0;i<flock.length;i++){
      const mesh=flock[i];
      mesh.position.z=(distance+time*3+i*23)%91-83;
      mesh.position.x=Math.sin(i*5+time*.15)*31;
      mesh.rotation.z=.31*Math.sin(time*2.3+i*5);
      mesh.scale.y=.6+Math.sin(time*5+i)*.61;
    }
  };
}
