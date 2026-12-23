import { DataTexture, DoubleSide, LinearFilter, Mesh, PlaneGeometry, RepeatWrapping, ShaderMaterial, Vector2, Vector3 } from 'three';
import { random } from './shapes.js';

const vertexShader = `
attribute vec3 color;
varying vec3 paint;
uniform vec3 mist, sun, lightColor;
uniform float night;
void main(){
  vec4 world=modelMatrix*vec4(position,1.);
  vec4 view=viewMatrix*world;
  gl_Position=projectionMatrix*view;
  vec3 n=normalize(mat3(modelMatrix)*normal);
  vec3 eye=normalize(cameraPosition-world.xyz);
  #ifdef CLOUD
    float fade=smoothstep(-.38,.68,n.y-.32*n.x);
    vec3 shade=mix(vec3(.66,.81,.97),vec3(.65,.36,.64),night);
    paint=mix(mix(shade,mist,.35),lightColor,fade);
    paint=mix(paint,mist,.26);
  #elif defined(GLOW)
    paint=color;
  #else
    vec3 L=normalize(vec3(.45,.86,-.35));
    float lambert=max(0.,dot(n,L));
    float sky=n.y*.5+.5;
    vec3 shade=mix(vec3(.56,.56,.76),vec3(.85,.91,1.),sky);
    vec3 bounce=vec3(.025,.105,.13)*max(0.,-n.y);
    vec3 rim=lightColor*pow(1.-abs(dot(eye,n)),4.)*.14;
    paint=color*(shade+lightColor*lambert*.35)+bounce+rim;
    #ifdef PLANE
      paint+=lightColor*pow(max(0.,dot(reflect(-L,n),eye)),24.)*.55;
      paint*=mix(vec3(1.),vec3(.94,.82,.94),night);
    #else
      paint*=mix(vec3(1.),vec3(.48,.45,.71),night);
    #endif
    float glare=pow(max(0.,dot(-eye,sun)),12.);
    paint+=glare*.095*lightColor;
  #endif
  #ifndef CLOUD
    float d=max(0.,-view.z-12.);
    float fog=1.-exp(-d*.006);
    paint=mix(paint,mist,fog);
    paint=mix(paint,mist,smoothstep(185.,258.,d));
  #endif
}`;
const fragmentShader = "varying vec3 paint; void main(){gl_FragColor=vec4(paint,1.);}";
const sky = `
varying vec3 ray;
uniform sampler2D grain;
uniform float time, night, dusk, flash, travel;
uniform vec3 mist, topSky, lightColor, sun, water, deep;
float noise(vec2 uv){return texture2D(grain,uv/128.).r;}
void main(){
  vec3 v=normalize(ray);
  float y=max(0.,v.y);
  float d=distance(sun,v);
  vec3 c=mix(mist,topSky,1.-exp(-y*5.1));
  vec3 warm=mix(vec3(1.,.73,.34),vec3(1.,.31,.16),dusk);
  float halo=exp(-d*4.);
  c+=halo*warm*.65;
  if(v.y>=-.001){
    vec2 uv=v.xy/max(.1,-v.z);
    float streak=noise(uv*vec2(7.,180.)+time*.07)*.6+noise(uv*vec2(12.,62.))*.4;
    c+=smoothstep(.68,.9,streak)*.17*smoothstep(0.,.25,y);
    vec2 p=uv*125.;
    float star=noise(floor(p)+.5);
    c+=night*smoothstep(.976,.995,star)*(1.-smoothstep(.02,.21,length(fract(p)-.5)))*smoothstep(.05,.29,y);
    float radius=.109;
    c+=warm*(.1*exp(-abs(d-radius)*48.)+.14*step(d,radius*1.25)+.055*step(d,radius*1.64));
    c=mix(c,vec3(1.,1.,.86),1.-smoothstep(radius-.001,radius+.001,d));
  } else {
    float t=-cameraPosition.y/v.y;
    vec2 p=cameraPosition.xz+v.xz*t-vec2(0.,travel);
    vec2 q=p*vec2(.48,3.5);
    float wave=noise(q+vec2(time*.7,time))*.67+noise(q*2.7-vec2(time,time*.65))*.33;
    float wide=noise(q*.14+time*.17);
    float swell=noise(p*.075+wide*.36);
    c=mix(deep,water,smoothstep(.14,.94,swell*.73+wide*.27));
    c+=(wave-.52)*.105+step(.67,wide)*.035;
    float path=abs(v.x-sun.x+.064*(wide-.5));
    float glitter=exp(-path*path*38.);
    c+=warm*glitter*(.16+smoothstep(.5,.81,wave)*1.3);
    c+=lightColor*smoothstep(.737,.81,wave)*(.28+.75*glitter);
    c=mix(c,mist,1.-exp(-max(0.,t-10.)*.008));
    c+=halo*warm*.29;
  }
  c+=flash*vec3(1.,.78,.44);
  gl_FragColor=vec4(c,1.);
}`;

// Artist-space RGB: lagoon, sunset, starfall.
const colors={
  mist:[0xffeed1,0xffb183,0xe876aa], topSky:[0x0572d8,0x4539aa,0x0a0939],
  water:[0x39f5d3,0x79dbde,0x4e77bd], deep:[0x0068ad,0x12478d,0x111947],
  lightColor:[0xfffbe6,0xffc187,0xff96a0]
};
export function palette(scene) {
  const data=new Uint8Array(128*128*4), rand=random(7);
  for(let i=0;i<data.length;i+=4)data[i]=rand()*256;
  const grain=new DataTexture(data,128,128);
  grain.wrapS=grain.wrapT=RepeatWrapping;
  grain.minFilter=grain.magFilter=LinearFilter;
  grain.needsUpdate=true;
  const uniforms={grain:{value:grain},size:{value:new Vector2()},sun:{value:new Vector3()}};
  for(const name of ['night','dusk','time','flash','travel'])uniforms[name]={value:0};
  for(const name in colors)uniforms[name]={value:new Vector3()};
  const backdrop=new Mesh(new PlaneGeometry(2,2),new ShaderMaterial({uniforms,depthTest:false,depthWrite:false,
    vertexShader:'uniform vec2 size;varying vec3 ray;void main(){ray=vec3(position.xy*size,-1.)*mat3(viewMatrix);gl_Position=vec4(position.xy,1.,1.);}',
    fragmentShader:sky}));
  backdrop.frustumCulled=false;
  backdrop.renderOrder=-100;
  scene.add(backdrop);
  function surface(kind){
    return new ShaderMaterial({uniforms,defines:{[kind]:1},side:DoubleSide,vertexShader,fragmentShader});
  }
  function update(camera,time,dusk,night,flash,sunX,sunY,travel){
    uniforms.travel.value=travel;
    uniforms.time.value=time;
    uniforms.night.value=night;
    uniforms.dusk.value=dusk;
    uniforms.flash.value=flash;
    uniforms.sun.value.set(sunX,sunY,-1).normalize();
    const f=Math.tan(camera.fov*Math.PI/360);
    uniforms.size.value.set(f*camera.aspect,f);
    for(const name in colors){
      const [a,b,c]=colors[name];
      for(let i=0;i<3;i++){
        const shift=16-i*8;
        uniforms[name].value.setComponent(i,((a>>shift&255)*(1-dusk)+(b>>shift&255)*(dusk-night)+(c>>shift&255)*night)/255);
      }
    }
  }
  return {update,surface};
}
