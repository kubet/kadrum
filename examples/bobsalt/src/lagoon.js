import * as T from 'three';

function texture(data, w, h, format = T.RGBAFormat) {
  const map = new T.DataTexture(data, w, h, format);
  map.magFilter = map.minFilter = T.LinearFilter;
  map.needsUpdate = true;
  return map;
}

// One seamless wave tile: caustic ridge, wave height, two smooth currents.
function ripples(rand) {
  const n = 256, data = new Uint8Array(n*n*4);
  const cells = Float32Array.from({ length: 10*10*4 }, rand);
  const cell = (x,y) => 4*((y+10)%10*10+(x+10)%10);
  for (let y=0, i=0; y<n; y++) for (let x=0; x<n; x++) {
    const u=x*10/n, v=y*10/n, ix=Math.floor(u), iy=Math.floor(v);
    let a=4, b=4;
    for (let j=iy-1; j<=iy+1; j++) for (let k=ix-1; k<=ix+1; k++) {
      const p=cell(k,j), d=(u-k-cells[p])**2+(v-j-cells[p+1])**2;
      if (d<a) { b=a; a=d; } else if (d<b) b=d;
    }
    data[i++]=255*Math.exp(-10*(b-a));
    data[i++]=Math.min(255,320*Math.sqrt(a));
    const s=(u-ix)**2*(3-2*(u-ix)), t=(v-iy)**2*(3-2*(v-iy));
    for (let k=2; k<4; k++) {
      const lo=cells[cell(ix,iy)+k]*(1-s)+cells[cell(ix+1,iy)+k]*s;
      const hi=cells[cell(ix,iy+1)+k]*(1-s)+cells[cell(ix+1,iy+1)+k]*s;
      data[i++]=255*(lo*(1-t)+hi*t);
    }
  }
  const map=texture(data,n,n);
  map.wrapS=map.wrapT=T.RepeatWrapping;
  map.generateMipmaps=true;
  map.minFilter=T.LinearMipmapLinearFilter;
  return map;
}

// Sculpt the cloud banks just once. The panorama stores the surface normals
// rather than a painting of noon, so all the turrets can catch the last light.
function clouds(rand) {
  const w=1536, h=w/4, deg=w/360;
  const relief=new Float32Array(w*h), data=new Uint8Array(w*h*4);
  function puff(x,y,rx,ry,z,floor,levels) {
    const r=Math.min(rx,1.5*ry);
    for (let j=Math.ceil(Math.max(y-ry,floor)); j<=Math.min(h-1,y+ry); j++) {
      const row=1-((j-y)/ry)**2, fade=Math.min(1,(j-floor)*.21);
      for (let i=Math.ceil(x-rx); i<=x+rx; i++) {
        const d=row-((i-x)/rx)**2;
        if (d<=0) continue;
        const p=j*w+(i+w)%w;
        relief[p]=Math.max(relief[p],z+r*Math.sqrt(d));
        data[p*4+3]=Math.max(data[p*4+3],255*fade*Math.min(1,d*r*.21));
      }
    }
    if (!levels || r<4) return;
    for (let k=0; k<9; k++) {
      const a=(k+rand())*.698, reach=.64+rand()*.32, size=.21+rand()*.24;
      puff(x+rx*reach*Math.cos(a),y+ry*reach*Math.sin(a),rx*size,ry*size,
        z+r*(.26+rand()*.25),floor,levels-1);
    }
  }
  // Azimuth (north = 0), altitude of the flat base, breadth, tower height.
  // Leave an opening in the west between the two tall banks.
  for (const [az,base,width,height] of [
    [-176,7,49,20],[-126,4,43,35],[-62,6,36,13],[-22,4,38,19],
    [28,5,55,34],[78,8,31,16],[125,3,61,24],[158,16,24,10],
    [-144,45,43,14],[-7,39,35,13],[94,32,49,23]
  ]) {
    const x=(180+az)*deg, y=base*deg, r=width*deg, tall=height*deg;
    puff(x,y+.12*tall,r*.49,tall*.14,0,y,2);
    const peak=rand()*.28-.14;
    for (let i=-3; i<=3; i++) {
      const dx=i*.126, scale=(1-Math.abs(dx-peak)*1.58)*(.68+.32*rand());
      const size=r*(.085+.15*scale);
      puff(x+dx*r,y+tall*(.14+.32*scale),size,tall*(.08+.36*scale),rand()*6,y,3);
    }
    puff(x+peak*r,y+tall*.68,Math.min(r*.16,tall*.4),tall*.27,4,y,3);
  }
  for (let i=0; i<92; i++) {
    const y=rand()**2*deg*12, size=deg*(1+rand()*5);
    puff(rand()*w,y+size*.24,size,size*(.12+rand()*.3),0,y,1);
  }
  for (let j=2; j<h-2; j++) for (let x=0; x<w; x++) {
    const p=j*w+x;
    if (!relief[p]) continue;
    const dx=relief[j*w+(x+w-2)%w]-relief[j*w+(x+2)%w];
    const dy=relief[p-2*w]-relief[p+2*w];
    const scale=127/Math.sqrt(26+dx*dx+dy*dy);
    data[p*4]=128+scale*dx;
    data[p*4+1]=128+scale*dy;
    data[p*4+2]=Math.min(255,relief[p]*8);
  }
  const map=texture(data,w,h);
  map.wrapS=T.RepeatWrapping;
  return map;
}

// Store metres out from the beach, with a metre of headroom inside the sand.
function coastDistance(shore) {
  const n=320, data=new Uint8Array(n*n);
  for (let j=0; j<n; j++) for (let i=0; i<n; i++) {
    const d=-shore(((i+.5)/n-.5)*88,((j+.5)/n-.5)*88);
    data[j*n+i]=Math.min(255,Math.max(0,(d+1)*255/16));
  }
  return texture(data,n,n,T.RedFormat);
}

// The palette is painted in display space, like the original lagoon.
const atmosphere=`
  varying vec3 ray;
  uniform float time, warm;
  uniform vec3 sun;
  uniform sampler2D cloud, waves;

  vec3 sunlight(){ return mix(vec3(1.,1.,.98),vec3(1.,.77,.42),warm); }

  // The moon clears the treetops over the pool as the pale visitor arrives.
  float moon(vec3 d){
    float r=distance(d,normalize(vec3(-.092,.179,-1.)));
    return smoothstep(.48,.79,warm)*(.26*exp(-r*17.)+1.-smoothstep(.032,.036,r));
  }
  vec2 dome(vec3 d){
    return vec2(.5+atan(d.x,-d.z)*.15915494-time*.000034,asin(clamp(d.y,0.,1.))*.63661977);
  }
  vec3 sky(vec2 uv, float height, float side, float west){
    vec3 noon=mix(vec3(.78,.97,1.),vec3(.27,.72,1.),smoothstep(-.03,.22,height));
    noon=mix(noon,vec3(.115,.36,.995),smoothstep(.085,.49,height));
    noon=mix(noon,vec3(.115,.16,.78),smoothstep(.44,1.,height));
    vec3 sunset=mix(vec3(1.,.68,.74),vec3(1.,.82,.52),west);
    sunset=mix(sunset,vec3(.99,.53,.69),smoothstep(.015,.23,height));
    sunset=mix(sunset,vec3(.43,.39,.82),smoothstep(.1,.57,height));
    sunset=mix(sunset,vec3(.18,.22,.59),smoothstep(.5,.97,height));
    vec3 air=mix(noon,sunset,warm);
    vec4 cl=texture2D(cloud,uv);
    vec2 normal=cl.rg*2.-1.;
    float l=cl.b*.24+dot(normal,vec2(.34*side,.56-.21*warm));
    float light=smoothstep(-.39,.42,l);
    vec3 shade=mix(vec3(.54,.71,1.),vec3(.66,.44,.74),warm);
    vec3 bright=mix(vec3(1.,1.,1.035),vec3(1.,.77,.68)+vec3(.08,.14,.01)*west,warm);
    vec3 puff=mix(shade,bright,light)+.065*max(l,0.);
    float opacity=cl.a*(.78+.22*cl.b)*smoothstep(.005,.15,height);
    return mix(air,puff,opacity);
  }
  vec3 horizon(float facing){
    float flare=exp((facing-1.)*36.);
    return mix(vec3(.48,.842,.963),vec3(.968,.675,.72),warm)+sunlight()*flare*(.09+.52*warm);
  }
`;

const heavens=atmosphere+`
  void main(){
    vec3 d=normalize(ray);
    vec2 bearing=normalize(d.xz);
    float facing=dot(bearing,normalize(sun.xz));
    if(d.y<0.){
      gl_FragColor=vec4(horizon(facing),1.);
      return;
    }
    vec2 uv=dome(d);
    vec2 wisp=texture2D(waves,uv*vec2(12.,3.)+time*.001).ba-.5;
    vec2 detail=texture2D(waves,uv*vec2(47.,12.)-time*.003).ba-.5;
    uv+=vec2(.003,.012)*(wisp+.35*detail);
    float side=dot(vec2(-bearing.y,bearing.x),sun.xz);
    vec3 color=sky(uv,d.y,side,max(facing,0.));
    float r=length(d-sun);
    vec3 bloom=mix(vec3(.7,.95,1.),vec3(1.,.61,.26),warm);
    color+=bloom*(.36*exp(-5.*r)+.77*exp(-20.*r));
    color+=sunlight()*(.56*exp(-45.*r)+1.-smoothstep(.029,.044,r));
    color+=moon(d)*vec3(.76,.91,1.);
    gl_FragColor=vec4(mix(horizon(facing),color,smoothstep(-.012,.03,d.y)),1.);
  }
`;

const ocean=atmosphere+`
  uniform sampler2D coast;
  uniform vec4 fish[4];
  uniform vec3 tint[4];
  uniform float mist;

  float swimmer(vec2 p,float beat){
    p.y+=sin(beat+2.6*p.x)*.102*max(0.,.49-p.x);
    float body=length((p-vec2(.135,0.))*vec2(1.19,4.12));
    float tail=max(abs(p.x+.79)*4.65,abs(p.y)/max(.015,-.63*p.x-.36));
    float fin=length((vec2(p.x,abs(p.y))-vec2(-.095,.168))*vec2(5.5,8.6));
    return min(body,min(tail,fin));
  }
  void main(){
    vec2 q=cameraPosition.xz+ray.xz;
    vec3 d=normalize(ray);
    vec2 bearing=normalize(ray.xz);
    float facing=dot(bearing,normalize(sun.xz));
    float side=dot(vec2(-bearing.y,bearing.x),sun.xz);
    float view=-d.y;
    float range=length(ray);
    float pool=1.-smoothstep(7.,10.,length(q));
    float beach=16.*texture2D(coast,q/88.+.5).r-1.;
    float t=time*(1.-.78*pool);
    vec2 longWave=texture2D(waves,q*.056+t*vec2(.011,-.008)).ba-.5;
    vec2 chop=texture2D(waves,q.yx*.121+t*vec2(-.014,.016)).ba-.5;
    vec2 bend=longWave+.65*chop;
    vec2 p=q+.24*bend;
    vec4 a=texture2D(waves,p*.168+vec2(.013*t,0.));
    vec4 b=texture2D(waves,p.yx*.225-t*.016);
    vec4 ripple=texture2D(waves,p*vec2(.349,.532)+t*vec2(-.02,.049));
    float crest=ripple.g+.18*b.g+.105*a.b-.138;
    float path=exp((facing-1.)*(24.+65.*(1.-view)));
    float depth=beach+.7*bend.x;
    float shallow=1.-smoothstep(2.,11.,depth);
    vec3 c=mix(vec3(.025,.61,.795),vec3(.035,.826,.849),shallow);
    c=mix(c,vec3(.044,.54,.56),pool*.81);
    c=mix(c,vec3(.44,.983,.84),1.-smoothstep(0.,2.8,depth));
    float bank=pool*(1.-smoothstep(.1,2.25,depth));
    c=mix(c,vec3(.05,.4,.35),bank*.86);
    c=mix(c,c*vec3(.84,.68,.88)+vec3(.127,.055,.092),warm);
    float caustic=.28*(a.r+b.r)+.16*(a.g+b.g-1.);
    c+=vec3(.42,.55,.44)*caustic*(.27+.73*shallow)*(1.-bank*.64)*(1.-.68*pool);
    c+=.053*(a.b+b.a-1.)+.039*bend.x;

    // Broken cloud reflections over a longer swell; the sun scatters into
    // individual points on the short cross-ripples rather than a second disc.
    vec3 reflected=vec3(d.x,view,d.z);
    vec2 slope=(.52*bend+.29*(a.gb-.5)+.39*(ripple.ga-.5))*(1.-.78*pool);
    vec2 uv=dome(reflected)+vec2(.035,.166)*slope;
    vec3 mirror=sky(uv,max(.0,view+.22*slope.y),side,max(facing,0.));
    float grazing=1.-view;
    float reflectivity=.068+grazing*grazing*(.49+.12*warm);
    c=mix(c,mirror,(reflectivity+.15*pool)*(1.-.48*bank));
    c+=(.075+.05*(1.-pool))*vec3(.63,1.,1.1)*(crest-.46)*(1.-.6*pool);
    float glint=smoothstep(.807,.995,crest+.132*path);
    float streak=path*(.09+.31*warm)*(.6+crest)*exp(-2.*abs(view-sun.y));
    c+=sunlight()*(streak+glint*(.48+path)+.082*smoothstep(.66,.99,crest))*(1.-.79*pool);
    if(pool>.0){
      // Quiet water beneath the fan, with a slow outward pulse and a broken reflection.
      float ring=length(q-vec2(0.,4.55)+.05*bend);
      float cycle=fract(ring*.77-time*.21);
      float rim=1.-smoothstep(.0,.046,abs(cycle-.5));
      c+=vec3(.14,.16,.13)*rim*(1.-smoothstep(.1,2.1,ring));
      c+=vec3(.39,.34,.29)*moon(reflected+vec3(slope.x,slope.y,0.)*.47)*(.22+.53*crest);
    }
    // The last checks continue below the surface.
    if(q.y>27.55 && q.y<34. && abs(q.x)<2.){
      vec2 uv=q+.09*bend;
      float row=(uv.y-27.6)/.45;
      float check=mod(floor(uv.x/.4375)+floor(row)+floor(row*.5),2.);
      vec3 tile=mix(vec3(.94,.68,.59),vec3(1.,.96,.79),check);
      float edge=1.-smoothstep(1.7,1.77,abs(uv.x));
      float fade=1.-smoothstep(27.5,33.2,uv.y);
      c=mix(c,tile*vec3(.63,.91,.94)+caustic*.25,edge*fade*.59);
    }
    if(q.x>44. && q.x<63.){
      float track=abs(q.y+5.85+.9*bend.x+.5*ripple.y);
      float wake=(1.-smoothstep(1.6,2.7,track))*smoothstep(44.,61.,q.x);
      c=mix(c,vec3(.98,.68,.52),wake*.56*smoothstep(.35,.8,crest));
      c*=1.-.39*wake*smoothstep(58.,62.,q.x);
    }

    float swash=beach-.17*bend.x-.09*chop.y;
    float tide=.39+.195*sin(t*1.36+1.6*longWave.y);
    float lip=1.-smoothstep(.012,.119,abs(swash-tide));
    float froth=(.5*a.r+.72*b.r+.44*ripple.r)*(1.-smoothstep(0.,tide+.22,swash));
    float foam=clamp(froth+lip*(.37+.7*b.b),0.,1.)*(1.-.88*pool);
    c=mix(c,mix(vec3(.91,1.,1.),vec3(1.,.88,.84),warm),foam);

    // Swimmers live in the water plane. Face broadside to the observer and
    // correct for foreshortening without turning when the camera pans.
    for(int i=0;i<4;i++){
      vec4 f=fish[i];
      vec2 off=q-f.xy;
      float size=abs(f.z);
      if(f.w>0. && dot(off,off)<size*size*2.56){
        vec2 axis=f.xy-cameraPosition.xz;
        float elevation=cameraPosition.y*inversesqrt(dot(axis,axis)+cameraPosition.y*cameraPosition.y);
        axis=normalize(axis);
        vec2 right=vec2(-axis.y,axis.x);
        off+=.022*bend;
        vec2 local=vec2(dot(off,right)/f.z,dot(off,axis)*clamp(1.16*elevation,.34,1.)/size);
        float field=swimmer(local,time*5.+float(i)*1.83);
        float cover=f.w*(1.-smoothstep(.82,1.16,field));
        vec3 pigment=linearToOutputTexel(vec4(tint[i],1.)).rgb;
        c=mix(c,vec3(.005,.163,.24),f.w*.67*(1.-smoothstep(.94,1.47,field)));
        c=mix(c,pigment*(.99+.12*local.y)+.118*caustic+.038*(crest-.5),cover);
      }
    }
    c=mix(c,horizon(facing),smoothstep(.46*mist,mist,range));
    gl_FragColor=vec4(c,1.);
  }
`;

export function lagoon(scene, camera, fish, shore) {
  let seed=976;
  const rand=()=> (seed=seed*16807%2147483647)/2147483647;
  const sun=new T.Vector3(), tint=fish.map(f=>f.color);
  const uniforms={
    waves:{value:ripples(rand)}, cloud:{value:clouds(rand)}, coast:{value:coastDistance(shore)},
    sun:{value:sun}, time:{value:0}, warm:{value:0}, fish:{value:fish}, tint:{value:tint},
    inverseProjection:{value:camera.projectionMatrixInverse}, mist:{value:Math.min(82,camera.far*.94)}
  };
  // Draw after opaque scenery for early depth rejection. Only the water writes
  // depth, using the real projection at y=0, so steps disappear under the tide.
  const plane=new T.PlaneGeometry(2,2);
  const water=new T.Mesh(plane,new T.ShaderMaterial({uniforms,fragmentShader:ocean,
    vertexShader:`varying vec3 ray;
      uniform float mist;
      void main(){
        ray=vec3(position.x*mist*2.,-cameraPosition.y,-position.y*mist*2.);
        gl_Position=projectionMatrix*vec4(mat3(viewMatrix)*ray,1.);
      }`}));
  const sky=new T.Mesh(plane,new T.ShaderMaterial({uniforms,fragmentShader:heavens,depthWrite:false,
    vertexShader:`varying vec3 ray;
      uniform mat4 inverseProjection;
      void main(){
        gl_Position=vec4(position.xy,1.,1.);
        ray=(inverseProjection*gl_Position).xyz*mat3(viewMatrix);
      }`}));
  water.frustumCulled=sky.frustumCulled=false;
  water.renderOrder=1000;
  sky.renderOrder=1001;
  scene.add(water,sky);
  return function update(time,warm) {
    uniforms.time.value=time;
    uniforms.warm.value=warm;
    const bearing=.61+.96*warm, height=.407-.33*warm;
    sun.set(-Math.sin(bearing)*Math.cos(height),Math.sin(height),-Math.cos(bearing)*Math.cos(height));
  };
}
