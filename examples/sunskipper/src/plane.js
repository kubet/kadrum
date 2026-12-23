import { Group, Mesh, CircleGeometry, MeshBasicMaterial, DoubleSide } from 'three';
import { Shapes } from './shapes.js';

const yellow=0xffbc12, bright=0xffd129, tip=0xf33922, cream=0xfff6df, dark=0x192a42, metal=0x8194a7;
const glass=[0x0d2942,0x123b60,0x296796,0x8bd8e6,0x418bb3,0x18466b,0x0f2d52,0x112237];
export function seaplane(material) {
  const plane=new Group(), body=new Shapes();
  const barrel=([z,r,y=0,h=r],a)=>[Math.cos(a)*r,y+h*Math.sin(a),z];
  body.loft([[-1.88,.01],[-1.84,.22],[-1.68,.31],[-1.59,.31],[-1.57,.17],[-1.49,.17],[-1.49,.43],[-1.41,.49],[-1.23,.5],[-1.16,.5],[-1.04,.5],[-.92,.5],[-.8,.5],[-.68,.5],[-.39,.49],[.38,.41,.012,.46],[.62,.37,.04,.42],[1.66,.18,.16,.21],[1.83,.16,.17,.18],[1.98,.14,.18,.16],[2.35,.095,.21],[2.46,0,.21]],24,barrel,
    (_,i,k)=>{
      if(k<9)return k===5||k===6?dark:tip;
      if(k===9||k===18)return cream;
      if(k<=13)return (i+k)%2?dark:cream;
      if(k>18)return tip;
      return i===0||i===11?dark:i===23||i===12?cream:i>=14&&i<=21?0xe45c20:yellow;
    });
  body.loft([[-.83,0,.31],[-.54,.3,.31,.34],[-.28,.355,.31,.48],[-.23,.356,.31,.48],[.14,.35,.31,.46],[.2,.35,.31,.45],[.47,.29,.31,.32],[.74,0,.26]],16,barrel,
    (_,i,k)=>k===3||k===5?bright:i>7?dark:glass[i]);
  const top=x=>.09+.045*x;
  for(const side of [-1,1]) {
    const s=side;
    body.rod([s*.39,.307,-.64],[s*.33,.32,.48],.032,dark);
    const chord=x=>.79-.071*x;
    body.loft([0,1.1,2.24,2.36,2.64,2.76,3.13,3.32,3.45,3.49],16,(x,a)=>{
      const f=x>3.13?Math.sqrt(Math.max(0,1-((x-3.13)/.36)**2)):1;
      return [s*x,.045*x+.09*Math.cos(a)*f,-.29+.086*x+s*Math.sin(a)*chord(x)*f];
    },x=>x>2.76||x===2.64?tip:x>2.24?cream:bright);
    body.rod([1.25*s,top(1.25)-.023,.33],[3.18*s,top(3.18)-.023,.365],.009,0xb56327);
    body.oval(3.39*s,.16,-.01,.08,.06,.085,s===1?0x5fffe2:0xff9980,8);
    // Twin pontoons, rigid V-struts and cross-braces.
    for(const z of [-.83,.6]){
      body.rod([.29*s,-.2,z],[.79*s,-.92,z],.046,dark);
      body.rod([1.58*s,.04,-.25],[.79*s,-.92,z],.036,metal);
      body.rod([.79*s,-.92,z],[.32*s,-.21,-z],.013,dark);
    }
    body.loft([[-1.83,0,-.89],[-1.56,.14,-.97,.11],[-1.24,.18,-1.02,.17],[-1.14,.19,-1.03,.18],[.25,.19,-1.075,.215],[.3,.19,-1.04,.16],[1.18,.11,-1.01,.105],[1.41,0,-.97]],12,
      (row,a)=>{const p=barrel(row,a);p[0]+=.79*s;return p},(_,i,k)=>i>=6?dark:k<=2?tip:k===3?cream:yellow);
    body.loft([0,.68,.79,1.04,1.19],12,(x,a)=>[s*x,.24+.055*x+.047*Math.cos(a),1.89+.21*x+s*Math.sin(a)*(x===1.19?0:.43-.14*x)],
      x=>x===.79?cream:x>.79?tip:bright);
  }
  body.loft([[.21,1.3,2.39],[.5,1.55,2.4],[.68,1.67,2.4],[.82,1.77,2.4],[1,1.93,2.36],[1.07,2.12,2.23],[1.08,2.2,2.2]],12,
    ([y,a,b],t)=>[.055*Math.cos(t),y,(a+b)/2-Math.sin(t)*(b-a)/2],([y])=>y===.82?cream:y>.82?tip:yellow);
  const wing=(x,z)=>[x,top(x)+.013-.115*(z+.14)**2,z];
  const stripe=(x,z,w,h)=>body.quad(wing(x,z),wing(x,z+h),wing(x+w,z+h),wing(x+w,z),dark);
  for(const x of [1.27,1.56,1.99])stripe(x,-.47,.094,.57);
  for(const x of [1.27,1.7])stripe(x,-.47,.38,.1);
  stripe(1.27,.002,.38,.098);
  const rotor=new Shapes();
  for(const s of [-1,1]) {
    rotor.oval(0,.61*s,-1.54,.075,.54,.025,dark,8);
    rotor.oval(0,1.1*s,-1.54,.05,.09,.026,bright,8);
  }
  const prop=rotor.mesh(material);
  const blur=new Mesh(new CircleGeometry(1.18,48),new MeshBasicMaterial({color:0xfff6e2,transparent:true,opacity:.105,side:DoubleSide,depthWrite:false}));
  blur.position.z=-1.54;
  plane.add(body.mesh(material),prop,blur);
  return {plane,prop};
}
