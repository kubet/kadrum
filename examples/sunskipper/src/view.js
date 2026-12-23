import { CircleGeometry, Mesh, MeshBasicMaterial, PerspectiveCamera, Scene, Vector3, WebGLRenderer, MathUtils } from 'three';
import { palette } from './paint.js';
import { coast } from './coast.js';
import { seaplane } from './plane.js';
import { gates, sparks, trails } from './effects.js';
import { TAU } from './shapes.js';

const {lerp,smoothstep,clamp}=MathUtils;
export function view(canvas) {
  const renderer=new WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance'});
  const scene=new Scene(), camera=new PerspectiveCamera(52,1,.12,340);
  const paint=palette(scene);
  const {plane,prop}=seaplane(paint.surface('PLANE'));
  const shadow=new Mesh(new CircleGeometry(1,24),new MeshBasicMaterial({color:0x053753,transparent:true,opacity:.29,depthWrite:false}));
  shadow.rotation.x=-Math.PI/2;shadow.scale.set(3.3,1.42,1);
  scene.add(plane,shadow);
  const islands=coast(scene,paint.surface('LAND'),paint.surface('CLOUD'));
  const rings=gates(scene,paint.surface('GLOW'));
  const dust=sparks(scene),wake=trails(scene);
  const bearing=document.getElementById('bearing'), projected=new Vector3();
  function guide(g){
    const gate=g.state==='play'&&g.route[g.next];
    let side='';
    if(gate){
      camera.updateMatrixWorld();
      projected.set(gate.x,gate.y,g.distance-gate.z).project(camera);
      if(Math.abs(projected.x)>.92){
        side=projected.x<0?'left':'right';
        bearing.style.top=`${clamp(50-50*projected.y,32,78)}%`;
      }
    }
    if(bearing.classList.value!==side)bearing.setAttribute('class',side);
  }
  let sightScale,baseFov=54,quality=1,frames=0,elapsed=0;
  function resize(){
    const width=canvas.clientWidth,height=canvas.clientHeight;
    const pixel=Math.min(devicePixelRatio,2,Math.sqrt(1600000/(width*height)))*quality;
    renderer.setSize(Math.round(width*pixel),Math.round(height*pixel),false);
    camera.aspect=width/height;
    baseFov=clamp(54/camera.aspect,53,79);
    camera.fov=baseFov;
    camera.updateProjectionMatrix();
    sightScale=Math.tan(camera.fov*Math.PI/360)*clamp(Math.min(height*.074,width*.14),38,62)/height;
  }
  let time=0,oldD=0,fireworks=0;
  function draw(g,dt){
    time+=dt;
    if(dt>0){
      frames++;elapsed+=dt;
      if(elapsed>3){
        const fps=frames/elapsed;
        const next=fps<45?Math.max(.7,quality-.15):fps>56?Math.min(1,quality+.05):quality;
        if(next!==quality){quality=next;resize();}
        frames=elapsed=0;
      }
    }
    const title=g.state==='title',playing=g.state==='play',aspect=camera.aspect,portrait=aspect<.9;
    const launch=title?0:smoothstep(g.time,0,1.32),finale=smoothstep(g.finale,0,5.5);
    const distance=title?time*4:g.distance,dz=distance-oldD;
    oldD=distance;
    const boostFov=playing&&(g.boost>0||g.roll>0)?Math.min(7,(g.boost>0?Math.min(5.5,g.boost*4):0)+(g.roll>0?3.5:0)):0;
    if(Math.abs(camera.fov-(baseFov+boostFov))>.05){
      camera.fov=baseFov+boostFov;
      camera.updateProjectionMatrix();
    }
    const dusk=g.sky?g.sky.dusk*(1-.46*finale):smoothstep(g.time,32,58)*(1-.46*finale);
    const night=g.sky?g.sky.night*(1-finale):smoothstep(g.time,78,103)*(1-finale);
    const f=Math.tan(camera.fov*Math.PI/360),halfWidth=f*aspect;
    const bank=-.58*g.vx/16,zoom=clamp(.92/halfWidth,.98,1.54);
    // Keep a full wingspan and lift the eye above low stars on narrow screens.
    const narrow=1-smoothstep(aspect,.5,1.05);
    const chaseZ=Math.max(11.6*zoom,6.6/halfWidth);
    const startX=portrait?0:Math.min(halfWidth,.99)*3.72,startY=portrait?6.2-2.23*f:6.15;
    const size=portrait?Math.min(halfWidth*2.54,1.65):Math.min(halfWidth*1.49,1.56),lift=finale*11;
    plane.position.set(lerp(startX,g.x,launch),lerp(startY+Math.sin(time*1.34)*.15,g.y+lift,launch),0);
    plane.scale.setScalar(lerp(size,.87+finale*.45,launch));
    const rollSpin=playing&&g.roll>0?TAU*(1-g.roll/g.rollDur)*(g.rollDir||1):0;
    plane.rotation.set(lerp(.34+Math.sin(time*.87)*.025,.024+g.vy*.016+.16*Math.sin(finale*Math.PI),launch),
      lerp(2.17+.08*Math.sin(time*.51),-.012*g.vx,launch)-finale*1.65,
      lerp(-.08+.105*Math.sin(time*.93),bank,launch)+rollSpin+TAU*smoothstep(g.finale,.4,3.4),'ZXY');
    plane.updateMatrixWorld();prop.rotation.z=time*49;
    shadow.position.set(g.x,.1,g.y*.24);shadow.visible=playing&&launch===1;
    camera.position.set(lerp(0,g.x*(.81+.09*narrow),launch),lerp(8,g.y*.87+3.18+2.55*narrow+lift*.87,launch),lerp(11,chaseZ,launch)+finale*3);
    camera.rotation.set(lerp(portrait?-.07:-.105,-.089-.04*narrow+.003*g.vy+.203*finale,launch),0,bank*.069,'ZXY');
    guide(g);
    const sunX=lerp((portrait?.46:.51)*halfWidth,.22*Math.sin(g.time*.043+1.23),launch)*(1-finale);
    paint.update(camera,time,dusk,night,g.flash+.23*Math.sin(finale*Math.PI),sunX,lerp(portrait?.12:.194,.23-.095*dusk+finale*.105,launch),distance);
    const finishZ=g.mode==='endless'?1e9:(g.route.at(-1)?.z??0)-distance+12;
    islands(distance,time,title,aspect,finishZ);
    rings(g,time,sightScale,camera.position.z,launch===1);
    if(dt>0)wake(plane,dz,playing&&launch===1);
    if(dt>0&&playing&&g.boost>0&&launch===1)dust.burst(g.x,g.y-.2,1.6,2,0xffcf21,.55);
    if(dt>0&&playing&&g.roll>0&&launch===1)dust.burst(g.x,g.y,1.4,4,0xfff4aa,.72);
    if(dt>0&&!playing&&!title){
      fireworks-=dt;
      if(fireworks<=0){
        fireworks=g.state==='end'?.9:.26;
        dust.burst(g.x+(Math.random()-.5)*47*halfWidth,g.y+lift+Math.random()*12,-12-Math.random()*18,110,Math.random()>.5?0xffad32:0x62fff6,1.72);
      }
    }
    if(dt>0&&playing&&g.y<2.4&&launch===1)dust.burst(g.x,0,1,3,0x99faff,.48);
    if(dt>0)dust.update(dt,playing&&launch===1?dz:0,canvas.height/(2*f));
    renderer.render(scene,camera);
  }
  function reset(){
    dust.reset();
    oldD=fireworks=0;
  }
  return {resize,draw,reset,burst:dust.burst};
}
