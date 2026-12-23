import { BufferAttribute, BufferGeometry, Group, Mesh, MeshBasicMaterial, DoubleSide, Points, ShaderMaterial, DynamicDrawUsage } from 'three';
import { Shapes, TAU } from './shapes.js';

function ringModel(material) {
  const core=new Shapes(), trim=new Shapes(), star=new Shapes();
  const point=(a,r,z=0)=>[Math.cos(a)*r,Math.sin(a)*r,z];
  function band(mesh,r,width,z,color,dashed=false){
    for(let i=0;i<96;i++){
      if(dashed&&i%24>15)continue;
      const a=i*TAU/96,b=(i+1)*TAU/96;
      mesh.quad(point(a,r,z),point(a,r+width,z),point(b,r+width,z),point(b,r,z),color);
    }
  }
  band(core,3.10,.61,-.015,0x713720);
  band(core,3.18,.46,0,0xd74a12);
  band(core,3.24,.33,.015,0xffb007);
  band(core,3.27,.145,.03,0xffffaf);
  band(trim,3.74,.081,.04,0xfffead,true);
  band(trim,3.05,.051,.04,0xffd433,true);
  for(let i=0;i<4;i++){
    const a=i*TAU/4;
    trim.quad(point(a-.106,3.44,.05),point(a,3.95,.05),point(a+.106,3.44,.05),point(a,2.76,.05),0xff7d00);
    trim.quad(point(a-.078,3.44,.06),point(a,3.72,.06),point(a+.078,3.44,.06),point(a,2.96,.06),0xffffb0);
  }
  for(let i=0;i<8;i++){
    const a=i*TAU/8,b=(i+1)*TAU/8;
    for(const [r,z,color] of [[1.24,-.02,0x68351b],[1,0,0xe86206],[.86,.021,i%2?0xffc423:0xfff581],[.46,.042,0xffffff]]){
      star.tri([0,0,z],point(a,r*(i%2?.36:1.15),z),point(b,r*(i%2?1.15:.36),z),color);
    }
  }
  const ring=new Group();
  ring.add(core.mesh(material),trim.mesh(material),star.mesh(material));
  return ring;
}

export function gates(scene,material) {
  const model=ringModel(material);
  const pool=Array.from({length:6},()=>{
    const ring=model.clone();
    scene.add(ring);
    return ring;
  });
  const acePool=Array.from({length:4},()=>{
    const ring=model.clone();
    ring.scale.setScalar(.62);
    scene.add(ring);
    return ring;
  });
  // Project the current flight path on the next gate's plane to remove chase-camera parallax.
  const guide=new Shapes();
  for(const s of [-1,1]){
    guide.quad([s*.29,-.12,0],[s,0,0],[s,.17,0],[s*.29,.14,0],0x010817);
    guide.quad([s*.36,-.04,0],[s*.94,.045,0],[s*.94,.11,0],[s*.36,.073,0],0xffffff);
    guide.tri([s*.18,0,0],[s*.36,-.2,0],[s*.36,.2,0],0x010817);
    guide.tri([s*.27,0,0],[s*.36,-.09,0],[s*.36,.09,0],0xffffff);
  }
  const marker=guide.mesh(new MeshBasicMaterial({vertexColors:true,side:DoubleSide,depthTest:false,depthWrite:false}));
  marker.renderOrder=1;
  scene.add(marker);
  return (g,time,scale,cameraZ,ready)=>{
    const {route,next:index,distance,x,y}=g, playing=g.state==='play';
    const next=route[index];
    marker.visible=playing&&ready&&!!next;
    if(marker.visible){
      const depth=next.z-distance;
      marker.position.set(x,y,-depth);
      marker.scale.setScalar((depth+cameraZ)*scale);
      marker.material.color.setHex(g.aim===3?0xff7a2f:g.aim===2?0xffd031:g.aim===1?0x48fff4:0xffffff);
    }
    let aceUsed=0;
    for(let i=0;i<pool.length;i++){
      const gate=route[index+i-1], ring=pool[i];
      ring.visible=playing&&!!gate&&gate.z-distance<192&&gate.z-distance>-12;
      if(!ring.visible)continue;
      ring.position.set(gate.x,gate.y,distance-gate.z);
      ring.scale.setScalar(gate.boost?1.08:1);
      ring.children[1].rotation.z=time*(gate.boost?2.3:.5);
      ring.children[2].visible=i===1||!!gate.boost;
      if(ring.children[2].visible){
        const pulse=gate.boost?1.2+.15*Math.sin(time*10):1+.08*Math.sin(time*5);
        ring.children[2].scale.setScalar(pulse);
      }
      if(gate.ace&&aceUsed<acePool.length){
        const ar=acePool[aceUsed++];
        ar.visible=true;
        ar.position.set(gate.aceX,gate.aceY,distance-gate.z);
        ar.children[1].rotation.z=-time*2.6;
        ar.children[2].visible=true;
        ar.children[2].scale.setScalar(1.18+.14*Math.sin(time*9));
      }
    }
    for(let j=aceUsed;j<acePool.length;j++)acePool[j].visible=false;
  };
}

export function sparks(scene){
  const count=960, data=new Float32Array(count*3), colors=new Float32Array(count*3),
    speed=new Float32Array(count*3), size=new Float32Array(count), life=new Float32Array(count);
  const geo=new BufferGeometry();
  for(const [name,buf,n] of [['position',data,3],['tint',colors,3],['radius',size,1]])geo.setAttribute(name,new BufferAttribute(buf,n).setUsage(DynamicDrawUsage));
  const points=new Points(geo,new ShaderMaterial({transparent:true,depthWrite:false,uniforms:{zoom:{value:1}},
    vertexShader:`attribute float radius;attribute vec3 tint;uniform float zoom;varying vec3 v;
    void main(){v=tint;vec4 p=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*p;gl_PointSize=clamp(radius*zoom/-p.z,0.,64.);if(radius==0.)gl_Position.w=-1.;}`,
    fragmentShader:`varying vec3 v;void main(){vec2 a=abs(gl_PointCoord-.5);float d=(a.x+a.y)*2.;gl_FragColor=vec4(v,1.-smoothstep(.4,1.,d));}`}));
  points.frustumCulled=false;
  scene.add(points);
  let cursor=0, dirty=false;
  points.visible=false;
  function reset(){
    life.fill(0);size.fill(0);
    points.visible=dirty=false;
    cursor=0;
  }
  function burst(x,y,z,n,color,scale=1){
    for(let j=0;j<n;j++){
      const i=cursor++%count, k=i*3;
      data[k]=x; data[k+1]=y; data[k+2]=z;
      const a=Math.random()*TAU, r=(2+Math.random()*7)*scale;
      speed[k]=Math.cos(a)*r; speed[k+1]=Math.sin(a)*r+scale*1.2; speed[k+2]=(Math.random()-.5)*r;
      life[i]=(.45+Math.random()*.54)*Math.sqrt(scale);
      const c=j%3?color:0xfffdea;
      colors[k]=(c>>16)/255;colors[k+1]=((c>>8)&255)/255;colors[k+2]=(c&255)/255;
    }
    dirty=true;
  }
  function update(dt,dz,zoom){
    if(!points.visible&&!dirty)return;
    points.material.uniforms.zoom.value=zoom;
    let active=false;
    for(let i=0;i<count;i++){
      if(life[i]<=0)continue;
      active=true;
      life[i]-=dt;
      const k=i*3;
      speed[k+1]-=dt*7;
      data[k]+=speed[k]*dt;data[k+1]+=speed[k+1]*dt;data[k+2]+=speed[k+2]*dt+dz;
      size[i]=Math.max(0,life[i])*(dz===0?.52:.23);
    }
    points.visible=active;
    if(!active)return;
    geo.attributes.position.needsUpdate=geo.attributes.radius.needsUpdate=true;
    geo.attributes.tint.needsUpdate=dirty;
    dirty=false;
  }
  return {burst,update,reset};
}


export function trails(scene){
  const strips=[-1,1].map(side=>{
    const geo=new BufferGeometry(), data=new Float32Array(32*6), indices=[];
    geo.setAttribute('position',new BufferAttribute(data,3).setUsage(DynamicDrawUsage));
    for(let i=0;i<62;i+=2)indices.push(i,i+1,i+2,i+1,i+2,i+3);
    geo.setIndex(indices);
    const mesh=new Mesh(geo,new MeshBasicMaterial({color:0xfffbe6,transparent:true,opacity:.46,side:DoubleSide,depthWrite:false}));
    mesh.frustumCulled=false;
    scene.add(mesh);
    return {side,mesh,data};
  });
  let length=0;
  return (plane,dz,active)=>{
    length=active?Math.min(32,length+1):0;
    for(const {mesh,side,data} of strips){
      mesh.visible=length>1;
      if(!active)continue;
      const m=plane.matrixWorld.elements;
      for(let j=length-1;j>0;j--){
        const k=j*6,w=(1-j/32)*.064,x=(data[k-6]+data[k-3])*.5;
        data[k]=x-w;data[k+3]=x+w;
        data[k+1]=data[k+4]=data[k-5];data[k+2]=data[k+5]=data[k-4]+dz;
      }
      for(let k=0;k<3;k++)data[k]=data[k+3]=m[12+k]+side*3.39*m[k]+.16*m[4+k];
      data[0]-=.03;data[3]+=.03;
      mesh.geometry.setDrawRange(0,6*(length-1));
      mesh.geometry.attributes.position.needsUpdate=true;
    }
  };
}
