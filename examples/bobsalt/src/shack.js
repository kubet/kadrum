import * as T from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { paint } from './paint.js';

// One sheet for the whole building. Rectangles are in canvas pixels, top left first.
const floor = [0,0,1024,1024], enamel = [1536,0,384,384], plain = [1920,0,128,128];
const shadow = [1920,128,128,128], patina = [1920,256,128,128], label = [1536,384,512,128];
const radio = [1024,512,512,256], aquarium = [1536,512,512,256], net = [1024,768,256,256];
const glass = [1280,768,256,256], shop = [1536,768,512,256];
const grain = Array.from({length:4}, (_,i) => [1024+i*128,0,128,512]);
const cream = '#fff1be', ink = '#163f46', rust = '#cd4e31';

function paintShack() {
  const {canvas,ctx:c,rand,line,poly,dot,fade} = paint(2048,1024);
  function tile([x,y,w,h],draw) {
    c.save(); c.translate(x,y); c.beginPath(); c.rect(0,0,w,h); c.clip();
    draw(w,h); c.restore();
  }
  function rect(color,x,y,w,h) { c.fillStyle=color; c.fillRect(x,y,w,h) }
  function text(s,x,y,size,color) {
    c.fillStyle=color; c.font=`900 ${size}px Georgia,serif`; c.textAlign='center'; c.fillText(s,x,y);
  }
  function wear(w,h,n) {
    for (let i=0;i<n;i++) {
      const x=rand()*w,y=rand()*h;
      line(i%4?'#38282522':'#fff7e950',rand()*2+.4,x,y,x+2+rand()**4*30,y+rand()*2);
    }
  }
  function board(x,w,h,base) {
    rect(base,x,0,w,h);
    const k=x+w*(.23+rand()*.54), j=h*(.12+rand()*.76), r=Math.min(w*.14,8);
    for (let i=0;i<w*3;i++) {
      const u=x+rand()*w,v=rand()*h, length=h*(.02+.52*rand()**2);
      c.beginPath(); c.moveTo(u,v);
      for (let p=1;p<=8;p++) {
        const y=v+length*p/8,swirl=Math.exp(-(((u-k)/(r*1.6))**2+((y-j)/(r*5))**2));
        c.lineTo(u+Math.sin(y*.037+x)*1.1+Math.sign(u-k)*swirl*r,y);
      }
      c.lineWidth=.4+rand()**3*3; c.strokeStyle=i%3?'#3f283024':'#fff4c044'; c.stroke();
    }
    dot('#4e312233',k,j,r,r*2.7,.04); dot('#f8dfaf77',k,j+2,r*.81,r*1.95);
    dot('#47271c54',k,j,r*.56,r*1.6,.1); dot('#341f1b66',k,j,r*.25,r*1.1,.15);
    rect(fade(x,0,x+w,0,'#2d1f244d','#ffffff00','#ffdc9b0a','#482c242b'),x,0,w,h);
    rect('#392327a8',x,0,1.8,h); rect('#fff4ca99',x+2,0,1.6,h);
  }
  tile(floor,(w,h)=>{
    const width=w/24;
    for (let i=0;i<24;i++) {
      const x=i*width;
      board(x,width,h,['#efbc84','#ffd498','#e6af79','#f6c68b','#f4bd87'][i%5]);
      const seam=i%3===0?322:680;
      line('#412e2aae',1.8,x,seam,x+width,seam+1);
      line('#ffeabc',1,x,seam+2,x+width,seam+3);
      for (const y of [28,seam-10,seam+12,993]) for (const u of [x+8,x+width-9]) {
        dot('#62322c66',u,y,3.8,5); dot('#ffe3af',u,y+1,2.4); dot('#443334',u,y,2.2); dot('#bd9c7a',u-.5,y-.7,.93);
      }
    }
    // Long broken patches of sun at the threshold and through the side windows.
    rect(fade(0,0,0,h,'#60352b00','#463238a8','#362c3cb8','#49353c92','#75463b11'),0,0,w,h);
    c.shadowBlur=15; c.shadowColor='#ffda7890';
    poly('#fff4be47',258,0,750,0,815,182,511,390,409,230);
    for (let i=0;i<3;i++) {
      const y=380+i*107;
      poly('#ffce7844',0,y,0,y+92,678,y+350,670,y+262);
    }
    c.shadowBlur=0;
    for (let i=0;i<150;i++) {
      const y=rand()*340;
      dot('#fffad12e',312+rand()*424+y*.22,y,rand()*25+4,rand()*9+2,-.4);
    }
    for (let i=0;i<2;i++) {
      c.shadowColor='#1b172a'; c.shadowBlur=33;
      poly('#292234af',0,0,299,0,326,128,316,320,127,366,0,338);
      rect('#3927359a',0,0,80,1024); rect('#2e2635ad',0,942,245,82);
      c.shadowBlur=0; c.translate(w,0); c.scale(-1,1);
    }
  });
  for (const strip of grain) tile(strip,(w,h)=>board(0,w,h,'#fff7e9'));
  tile(plain,(w,h)=>rect('white',0,0,w,h));
  tile(patina,(w,h)=>{rect('#fffaf3',0,0,w,h); wear(w,h,340)});
  tile(shadow,()=>{
    const shade=c.createRadialGradient(64,64,2,64,64,62);
    shade.addColorStop(0,'#1e1721e6'); shade.addColorStop(.63,'#20192980'); shade.addColorStop(1,'#291c2000');
    rect(shade,0,0,128,128);
  });
  function fish(x,y,s) {
    c.save(); c.translate(x,y); c.scale(s,s); c.rotate(-.16);
    poly(cream,-57,0,-107,-31,-98,1,-107,30); poly(cream,-24,-21,-4,-44,27,-24);
    dot(cream,5,0,73,28); dot(ink,49,-6,5.5); dot(cream,50,-7,1.7);
    line(ink,3,33,-16,27,0,33,16); line('#df833f',3,-45,7,0,10,19,7);
    c.restore();
  }
  tile(enamel,(w,h)=>{
    rect('#ab422d',0,0,w,h); rect(rust,10,10,364,364);
    for (const [r,color] of [[181,cream],[171,'#185c5c'],[160,'#dda463'],[157,'#156365']]) dot(color,192,192,r);
    text('LIVE',192,124,62,cream); fish(197,184,1.13); text('BAIT',192,297,79,cream);
    for (const x of [30,354]) for (const y of [30,354]) {dot('#993f2e',x,y,9);dot(cream,x,y,6);dot('#613125',x,y,4)}
    wear(w,h,1430);
  });
  tile(shop,(w,h)=>{
    rect(rust,0,0,w,h); rect(cream,14,14,484,228); rect(ink,21,21,470,214);
    fish(105,75,.69); line('#e9b879',4,193,78,221,78); line('#e9b879',4,416,78,454,78);
    text('LIVE',319,98,61,cream); text('BAIT',256,214,138,cream); wear(w,h,1250);
  });
  tile(label,(w,h)=>{
    rect('#be7945',0,0,w,h); rect(cream,12,12,488,104); text('MINNOWS',256,88,77,ink);
    for (const x of [27,485]) dot('#53332c',x,64,6); wear(w,h,510);
  });
  tile(radio,(w,h)=>{
    rect(fade(0,0,0,h,'#ffeebc','#d2a678'),0,0,w,h);
    dot('#af7652',121,128,109); dot('#392d2b',121,128,104);
    for (let i=-8;i<=8;i++) {
      const d=Math.sqrt(102**2-(i*12)**2);
      line('#d3b282',5,121-d,128+i*12,121+d,128+i*12);
    }
    rect('#ab714e',240,24,248,81); rect(ink,246,29,235,70);
    for (let i=0;i<35;i++) line(cream,2,259+i*6.2,38,259+i*6.2,i%5?51:65);
    line('#ff7148',6,387,34,387,97); text('FM',279,90,19,cream);
    for (const x of [300,425]) dot('#6d4031',x,176,49); wear(w,h,630);
  });
  tile(aquarium,(w,h)=>{
    rect(fade(0,0,0,h,'#b4ffff','#42cdea','#147cc0','#154974','#163e4f'),0,0,w,h);
    for (let i=0;i<13;i++) {
      const x=rand()*w;
      poly('#a7fffe14',x,0,x+rand()*47,0,x-89,h,x-104,h);
    }
    for (let i=0;i<105;i++) {const x=rand()*w,y=rand()*36; line('#eeffff77',rand()*3,x,y,x+rand()*40,y-3)}
    for (let i=0;i<250;i++) dot(['#dba364','#ba9776','#394e57','#99817a'][i%4],rand()*w,256-rand()*27,rand()*7+3,4);
  });
  tile(glass,(w,h)=>{
    rect(fade(0,0,0,h,'#dcffff99','#25d9ff22','#3bd0ff11','#188ace55'),0,0,w,h);
    for (const x of [76,98,213]) poly('#c6ffff29',x,0,x+14,0,x-52,h,x-66,h);
    for (let i=0;i<30;i++) {
      const x=188+rand()*33,y=rand()*232,r=rand()*2.2+1;
      dot('#d8ffff9e',x,y,r); dot('#207abc80',x+.6,y+.6,r*.73);
    }
    line('#e5ffffce',3,0,19,256,19);
  });
  tile(net,()=>{
    dot('#17313855',128,128,123,123); c.clip();
    for (let i=-15;i<=15;i++) for (const sign of [-1,1]) {
      const x=128+i*18;
      line('#341f20bf',3,x-128*sign,0,x+128*sign,256);
      line('#f4d293c4',1.3,x-128*sign,0,x+128*sign,256);
    }
  });
  const map=new T.CanvasTexture(canvas); map.colorSpace=T.SRGBColorSpace;
  map.anisotropy=4;
  return {map,rand};
}

// Bake parts into indexed meshes once. Local frames keep all the hardware on a
// prop aligned when it turns; the same painter's sheet wraps every primitive.
function workshop(rand) {
  const cube=new T.BoxGeometry(), plane=new T.PlaneGeometry(), ball=new T.SphereGeometry(1,8,5);
  const drum=new T.CylinderGeometry(1,1,1,12), frame=new T.Matrix4(), matrix=new T.Matrix4();
  const normals=new T.Matrix3(), v=new T.Vector3(), color=new T.Color(), euler=new T.Euler();
  const pos=[], norm=[], uv=[], rgb=[], indices=[];
  function transform(x,y,z,rx,ry,rz) {
    return matrix.makeRotationFromEuler(euler.set(rx,ry,rz)).setPosition(x,y,z).premultiply(frame);
  }
  function place(x,y,z,ry,draw,rx=0,rz=0) {
    const parent=frame.clone(); frame.copy(transform(x,y,z,rx,ry,rz)); draw(); frame.copy(parent);
  }
  function part(geo,tint,x,y,z,w,h,d,tex=plain,rx=0,ry=0,rz=0) {
    const start=pos.length/3, a=geo.attributes;
    transform(x,y,z,rx,ry,rz).scale(v.set(w,h,d)); normals.getNormalMatrix(matrix); color.set(tint);
    const [u0,v0,tw,th]=tex, wood=th===512;
    for (let i=0;i<a.position.count;i++) {
      v.fromBufferAttribute(a.position,i).applyMatrix4(matrix); pos.push(v.x,v.y,v.z);
      v.fromBufferAttribute(a.normal,i).applyNormalMatrix(normals); norm.push(v.x,v.y,v.z);
      rgb.push(color.r,color.g,color.b);
      let s=a.uv.getX(i), t=a.uv.getY(i);
      if (wood && geo===cube && (i<8?d>h:i<16?w>d:w>h)) {const tmp=s; s=t; t=1-tmp}
      uv.push((u0+5+s*(tw-10))/2048,1-(v0+5+(1-t)*(th-10))/1024);
    }
    if (geo.index) for (const i of geo.index.array) indices.push(start+i);
    else for (let i=0;i<a.position.count;i++) indices.push(start+i);
  }
  function box(t,x,y,z,w,h,d,tex=plain,rx=0,ry=0,rz=0) {part(cube,t,x,y,z,w,h,d,tex,rx,ry,rz)}
  function plank(t,x,y,z,w,h,d,rx=0,ry=0,rz=0) {box(t,x,y,z,w,h,d,grain[Math.floor(rand()*4)],rx,ry,rz)}
  function round(t,x,y,z,w,h,d,r) {part(new RoundedBoxGeometry(w,h,d,1,r),t,x,y,z,1,1,1,patina)}
  function panel(tex,x,y,z,w,h,ry=0,rx=0) {part(plane,'white',x,y,z,w,h,1,tex,rx,ry)}
  function oval(t,x,y,z,w,h,d) {part(ball,t,x,y,z,w,h,d)}
  function cyl(t,x,y,z,r,h,rx=0,rz=0) {part(drum,t,x,y,z,r,h,r,plain,rx,0,rz)}
  function geometry() {
    const geo=new T.BufferGeometry();
    for (const [name,data,size] of [['position',pos,3],['normal',norm,3],['color',rgb,3],['uv',uv,2]]) {
      geo.setAttribute(name,new T.Float32BufferAttribute(data,size)); data.length=0;
    }
    geo.setIndex(indices); indices.length=0; return geo;
  }
  return {part,place,box,plank,round,panel,oval,cyl,geometry};
}

export function shack(scene) {
  // Local origin is the centre of the deck, front lip at -3.
  const room=new T.Group(); room.position.set(0,.95,-23); scene.add(room);
  const {map,rand}=paintShack();
  const {part,place,box,plank,round,panel,oval,cyl,geometry}=workshop(rand);
  const solid=new T.MeshLambertMaterial({map,vertexColors:true});
  const flat=new T.MeshBasicMaterial({map,vertexColors:true});
  const glaze=new T.MeshBasicMaterial({map,transparent:true,side:T.DoubleSide,depthWrite:false,forceSinglePass:true});
  const half=Math.PI/2, gold='#edb45e', bronze='#8d5633', iron='#302e35', oak='#aa7045', dark='#664437';
  const wood=['#946342','#b98254','#a16e51','#bc8759','#996348'];
  const siding=['#77998c','#607f76','#93ab92','#658f8a','#829d83'];
  const shade=(x,y,z,w,d)=>panel(shadow,x,y,z,w,d,0,-half);

  box('#624034',0,-.076,0,6.4,.15,6);
  panel(floor,0,0,0,6.4,6,0,-half);
  for (const z of [-2.79,0,2.79]) {
    plank(dark,0,-.246,z,6.37,.19,.23);
    for (const side of [-1,1]) {
      const x=side*2.81;
      plank('#704639',x,-.96,z,.29,1.29,.29);
      plank('#395345',x,-1.23,z,.302,.67,.302);
      plank(dark,x-side*.43,-.62,z,.135,1.07,.15,0,0,-side*.84);
      for (const y of [-.38,-.47]) box(iron,x,y,z,.31,.043,.31);
    }
  }
  // Board-and-batten walls, broad side windows and an open truss above each door.
  for (const s of [-1,1]) {
    const x=s*3.06;
    for (let i=0;i<24;i++) {
      const z=-2.875+i*.25, window=i>4 && i<19;
      const h=window?.97:2.68;
      plank(siding[i%5],x,h/2,z,.085,h,.247);
      if (window) plank(wood[i%5],x,2.516,z,.085,.328,.247);
      if (i%2===0) plank(dark,x-s*.05,h/2,z-.11,.038,h,.037);
    }
    for (const z of [-2.85,-1.76,1.76,2.85]) plank(dark,x-s*.055,1.33,z,.185,2.66,.19);
    for (const y of [.13,.98,2.34,2.62]) plank(y===.98?oak:dark,x-s*.06,y,0,.224,.108,6);
    for (const z of [-2.9,2.9]) {
      const extent=z>0?1.27:.66;
      for (let i=0;i<(z>0?6:3);i++) {
        const width=extent/(z>0?6:3);
        plank(z>0?siding[i%5]:wood[i%5],s*(3.1-width*(i+.5)),1.28,z,.997*width,2.56,.09);
      }
      const post=s*(3.1-extent);
      plank('#734a35',post,1.32,z,.197,2.64,.19);
      plank('#dda76b',post-s*.083,1.32,z-.008,.034,2.64,.204);
      plank(dark,post-s*.335,2.288,z,.152,.97,.135,0,0,s*.866);
      for (const y of [.29,1.17,2.08,2.19]) cyl(iron,post,y,z,.021,.205,half);
    }
    // Deep eaves, lighter drip edge and ribs along the faded tin.
    const slope=.285;
    place(s*1.705,3.115,0,0,()=>{
      plank('#654435',0,0,0,3.563,.115,6.61);
      box('#599097',0,.073,0,3.57,.045,6.63,patina);
      for (let i=-12;i<=12;i++) box('#87b4a9',0,.107,i*.264,3.565,.034,.036);
      for (let i=-3;i<=3;i++) plank('#54392e',0,-.11,i*.99,3.55,.125,.11);
      for (const z of [-3.293,3.293]) plank('#bb7951',0,-.03,z,3.59,.208,.094);
      plank('#e9b170',s*1.754,-.058,0,.106,.219,6.71);
    },0,-s*slope);
  }
  for (const z of [-2.9,2.9]) {
    plank('#603d30',0,2.593,z,6.31,.231,.21);
    plank('#c2844d',0,2.49,z,6.31,.033,.228);
    plank(dark,0,3.061,z,.152,.831,.153);
    for (const s of [-1,1]) plank(dark,s*1.09,2.907,z,.125,1.02,.108,0,0,-s*.98);
  }
  plank(dark,0,3.423,0,.17,.163,6.6);
  box('#629590',0,3.709,0,.215,.082,6.67,patina);
  plank('#8c482e',0,2.895,3.045,1.76,.873,.094);
  panel(shop,0,2.895,3.094,1.743,.857);

  // Sign and tackle counter. The sign leans out from the post towards the aisle.
  place(-2.234,2.007,-2.677,.225,()=>{
    round('#b7422f',0,0,0,.865,.865,.083,.026); panel(enamel,0,0,.043,.839,.839);
    for (const x of [-.263,.263]) cyl(iron,x,.498,-.123,.012,.334,-.93);
  },0,.043);
  for (const s of [-1,1]) {
    const x=s*2.218;
    plank('#453231',x,.497,-2.89,1.295,.994,.065);
    for (const u of [-.645,.645]) plank(oak,x+u,.50,-2.633,.07,1,.50);
    for (const y of [.085,.511]) plank('#976346',x,y,-2.627,1.24,.058,.493);
    plank('#734631',x,.94,-2.402,1.25,.126,.055);
    plank('#eabc80',x,1.015,-2.645,1.45,.086,.588);
    box('#ffdea0',x,1.046,-2.349,1.443,.019,.012);
    for (const u of [-.655,.655]) cyl(iron,x+u,1.012,-2.345,.012,.018,half);
    if (s>0) for (let i=0;i<7;i++) plank(wood[i%5],x+.174*(i-3),.454,-2.391,.171,.887,.031);
  }
  for (let i=0;i<4;i++) {
    const x=-1.795-(i%2)*.34, y=i<2?.54:.114, r=i===2?.138:.096, h=i===2?.29:.203;
    cyl('#c49a60',x,y+h/2,-2.578,r,h);
    cyl([rust,'#d7ac44','#47949e',ink][i],x,y+h/2,-2.578,r+.002,h*.81);
    cyl(cream,x,y+h,-2.578,r*.98,.009);
    for (const v of [-1,1]) cyl('#ede4bf',x,y+h*.5+v*h*.27,-2.578,r+.004,.01);
  }
  place(-1.961,1.058,-2.599,.253,()=>{
    round('#ca4728',0,.17,0,.601,.34,.189,.033);
    panel(radio,0,.17,.096,.544,.274);
    for (const x of [-.174,.174]) box(iron,x,.374,-.033,.022,.09,.033);
    round('#523b31',0,.418,-.033,.371,.038,.045,.009);
    cyl('#baaa8c',.321,.537,-.049,.008,.453,0,-.383);
    oval(iron,.406,.746,-.049,.015,.015,.015);
    for (const x of [.047,.18]) {
      cyl(iron,x,.118,.106,.047,.03,half); cyl('#edcf98',x,.118,.127,.039,.023,half);
      box('#a27348',x,.139,.14,.006,.02,.004);
    }
  });

  // Landing nets with wrapped grips and a rack of three cane rods.
  const nets=[[2.483,1.927,-2.67,.831,.162],[2.062,2.049,-2.623,.797,-.091]];
  for (const [x,y,z,size,tilt] of nets) {
    place(x,y,z,-.237,()=>{
      const r=size*.35, length=(y-1.058)/Math.cos(tilt), rim=r*1.285;
      cyl('#d4954d',0,-(length+rim)/2,0,.018,length-rim);
      cyl(iron,0,-rim-.091,0,.024,.195);
      part(new T.TorusGeometry(r,.018,5,32),gold,0,0,0,1,1.285,1);
    },0,tilt);
  }
  plank('#814b2e',2.088,1.098,-2.488,.95,.077,.131);
  for (let i=0;i<3;i++) {
    place(1.717+i*.167,1.083,-2.489,-.386,()=>{
      const h=.68+.12*i;
      cyl(iron,0,h/2,0,.012,h); cyl('#d4904e',0,.129,0,.026,.26);
      for (const y of [.222,.264,h-.032]) cyl(gold,0,y,0,.016,.026);
      cyl(iron,0,.285,.044,.061,.061,half); cyl('#c3a17b',0,.285,.084,.048,.024,half);
      cyl(iron,0,.285,.102,.017,.024,half);
    },0,-.042-i*.018);
  }

  // Ice chest with a recessed blue panel, rubber seal and cream carrying handles.
  place(1.953,0,-1.759,0,()=>{
    round('#137caf',0,.321,0,.78,.642,1.056,.059);
    round('#075680',-.389,.303,0,.029,.394,.907,.014);
    round('#1894bf',-.4,.303,0,.019,.362,.87,.008);
    round('#173e53',0,.60,0,.8,.084,1.061,.026);
    round('#fff0cb',0,.698,0,.826,.149,1.10,.046);
    round('#f1dab0',0,.774,0,.65,.025,.942,.012);
    round(iron,-.419,.612,0,.034,.171,.174,.015);
    round('#fbdfa4',-.438,.62,0,.033,.143,.134,.014);
    box('#977758',-.457,.585,0,.013,.027,.077);
    for (const s of [-1,1]) {
      for (const x of [-.16,.16]) box('#ddcbab',x,.41,s*.55,.039,.198,.052);
      round('#fff1d2',0,.319,s*.55,.356,.049,.048,.016);
    }
  });

  // The two visible sides of the tank are clear; the other two are painted water.
  const tankX=-1.971, tankZ=-1.74;
  place(tankX,0,tankZ,0,()=>{
    box(dark,0,.203,0,.792,.406,1.037);
    for (let i=0;i<6;i++) plank(wood[i%5],.401,.2,(i-2.5)*.171,.047,.4,.166);
    plank('#dba66a',0,.418,0,.875,.072,1.122);
    plank('#ba8958',.429,.228,0,.032,.201,.741);
    panel(label,.449,.228,0,.721,.18,half);
    for (const y of [.478,.971]) {
      for (const s of [-1,1]) {
        box(iron,s*.377,y,0,.038,.047,1.039); box(iron,0,y,s*.501,.727,.047,.038);
        box('#dfc495',s*.395,y+.012,0,.007,.011,1.044);
      }
    }
    for (const x of [-.377,.377]) for (const z of [-.501,.501]) {
      box('#35515a',x,.723,z,.033,.454,.033);
      box('#99dad5',x+.016,.723,z,.004,.454,.012);
    }
    box('#977e63',0,.473,0,.721,.038,.973);
    for (let i=0;i<76;i++) {
      const x=i<52?.31+rand()*.024:rand()*.61-.31, z=i<52?rand()*.91-.455:.442;
      oval(['#ffcc7b','#848075','#6b5650','#e6b692'][i%4],x,.508,z,.03,.015+rand()*.019,.035);
    }
  });

  // Ceiling fan: fixed motor, hanging pull and one independently rotating batch.
  const axleY=2.27, axleZ=-2.19;
  cyl('#674631',0,2.883,axleZ,.031,1.005);
  cyl(bronze,0,3.331,axleZ,.123,.065);
  for (const [y,r,h,t] of [[.135,.098,.086,iron],[.095,.148,.053,bronze],[.057,.162,.026,gold],[-.045,.136,.047,bronze],[-.076,.103,.029,gold]]) {
    cyl(t,0,axleY+y,axleZ,r,h);
  }
  oval('#432d27',0,axleY-.097,axleZ,.094,.061,.094);
  cyl(gold,.052,axleY-.267,axleZ,.004,.26);
  oval('#452f27',.052,axleY-.405,axleZ,.018,.032,.018);
  // Paired porch lamps: the lit doorway is visible all the way across the pool.
  for(const side of [-1,1]) {
    const x=side*1.72;
    cyl(bronze,x,2.35,3.04,.018,.31);
    cyl(iron,x,2.21,3.04,.157,.055);
    cyl(bronze,x,1.88,3.04,.118,.043);
    for(const s of [-1,1])cyl(iron,x+s*.107,2.045,3.04,.009,.29);
  }
  room.add(new T.Mesh(geometry(),solid));

  cyl(iron,0,0,0,.135,.066);
  for (let i=0;i<4;i++) place(0,0,0,i*half,()=>{
    box(bronze,.166,0,0,.169,.028,.054);
    place(.486,0,0,0,()=>{
      round('#c18547',0,0,0,.557,.035,.157,.017);
      plank('#e4aa60',0,-.018,0,.519,.006,.133);
      box('#ffdb91',0,-.019,.063,.505,.007,.009);
      for (const z of [-.033,.033]) cyl(bronze,-.235,-.023,z,.012,.007);
    },.136);
  });
  const fan=new T.Mesh(geometry(),solid); fan.position.set(0,axleY,axleZ); room.add(fan);

  panel(aquarium,tankX-.378,.726,tankZ,1.01,.473,half);
  panel(aquarium,tankX,.726,tankZ-.502,.76,.473);
  for(const side of [-1,1])oval('#ffdf8a',side*1.72,2.05,3.04,.118,.177,.118);
  room.add(new T.Mesh(geometry(),flat));
  panel(glass,tankX+.378,.726,tankZ,1,.469,half);
  panel(glass,tankX,.726,tankZ+.5,.753,.469);
  panel(glass,tankX,.924,tankZ,.751,1,0,-half);
  for (const [x,y,z,size,tilt] of nets) {
    place(x,y,z,-.237,()=>panel(net,0,0,0,size*.708,size*.909),0,tilt);
  }
  shade(-1.961,1.059,-2.584,.887,.416); shade(2.126,1.059,-2.503,1.19,.283);
  shade(tankX,.003,tankZ,1.54,1.79); shade(1.953,.003,-1.759,1.551,1.875);
  room.add(new T.Mesh(geometry(),glaze));

  // All shiners share a single draw. Turn along the tangent of an ellipse instead
  // of flipping at the ends, so they also read correctly from above the tank.
  oval('#b3e9ee',0,0,0,.017,.021,.072);
  oval('#ffe8a0',0,-.008,0,.016,.015,.062);
  oval('#4ba4b5',0,.012,-.003,.014,.011,.059);
  for (const s of [-1,1]) {
    oval('#f5b858',0,s*.009,-.071,.006,.012,.021);
    oval('#172a3d',s*.013,.002,.037,.005,.006,.006);
  }
  const school=new T.InstancedMesh(geometry(),flat,11), pose=new T.Matrix4();
  school.instanceMatrix.setUsage(T.DynamicDrawUsage);
  school.position.set(tankX,.719,tankZ); school.boundingSphere=new T.Sphere(new T.Vector3(),.68);
  room.add(school);
  return (time,warm)=>{
    fan.rotation.y=time*2.71;
    flat.color.setRGB(1,1-.16*warm,1-.21*warm);
    for (let i=0;i<school.count;i++) {
      const a=i*3.71+time*(.54+i%3*.118), x=Math.cos(a), z=Math.sin(a);
      const yaw=Math.atan2(-.18*z,.343*x)+.091*Math.sin(time*8+i*4);
      pose.makeRotationY(yaw).setPosition(.18*x+(i%3-1)*.067,(i-5)*.028+.017*Math.sin(a*3),.343*z);
      school.setMatrixAt(i,pose);
    }
    school.instanceMatrix.needsUpdate=true;
  };
}
