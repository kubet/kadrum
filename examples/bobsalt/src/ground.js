import * as T from 'three';
import { paint } from './paint.js';

// Paint across the seam, including the corners. Only the small stamps near
// the edge need a second impression on the opposite side of the sheet.
function detail(grass) {
  const size=1024;
  const {canvas,ctx,rand,dot,line,poly}=paint(size,size);
  ctx.fillStyle=grass?'#83c35a':'#ffe1ac';ctx.fillRect(0,0,size,size);
  function scatter(count,r,stamp) {
    for(let i=0;i<count;i++) {
      const x=rand()*size,y=rand()*size,a=rand(),b=rand(),c=rand();
      const u=x<r?size:x>size-r?-size:0,v=y<r?size:y>size-r?-size:0;
      stamp(x,y,a,b,c);
      if(u)stamp(x+u,y,a,b,c);
      if(v)stamp(x,y+v,a,b,c);
      if(u&&v)stamp(x+u,y+v,a,b,c);
    }
  }
  // Wet washes first; broken, dry marks pick up the light on top.
  scatter(850,85,(x,y,a,b,c)=>{
    const ink=grass?(a<.52?'#307d6928':'#d6ec6f38'):(a<.5?'#e98c6219':'#fffad631');
    dot(ink,x,y,24+b*60,5+c*25,grass?a*3:.12+Math.sin(y*.025)*.3);
  });
  if(grass) {
    scatter(5700,37,(x,y,a,b,c)=>{
      const angle=Math.sin((x+y)*Math.PI/256)*.65+c*1.6-.8;
      dot(a<.5?'#1964512e':'#e0ee7b42',x,y,4+20*b,1+c*5,angle);
      if(b>.5)dot(a<.5?'#265f5428':'#f4fc8d3c',x+5,y+7,2+9*a,1.5,angle);
    });
    scatter(810,50,(x,y,a,b,c)=>{
      const h=10+24*b,lean=(a-.42)*h;
      dot('#28694748',x+2,y,h*.64,h*.13,-.17);
      // Small, forked groups rather than a uniform field of upright strokes.
      poly('#2977519f',x-3,y+1,x-h*.59+lean*.7,y-h*.55,x-3+lean*.27,y-h*.34,x+2,y);
      poly('#467d41ce',x-2,y,x+lean*.22-3,y-h*.57,x+lean,y-h,x+4,y-2);
      poly(c<.5?'#dcf576c4':'#b9e767de',x,y,x+lean*.41,y-h*.52,x+lean+2,y-h+1,x+5,y-3);
      poly('#edfa939e',x+3,y,x+h*.34+lean*.44,y-h*.42,x+h*.64+lean*.39,y-h*.49,x+7,y-1);
    });
    scatter(640,9,(x,y,a,b,c)=>dot(c>.94?'#fff5b9':'#dbf482ab',x,y,1+a*4,1+b*1.8,a*3));
  } else {
    scatter(810,80,(x,y,a,b,c)=>{
      const w=5+29*b*b,dy=(a-.5)*w*1.72;
      const bend=4*Math.sin(y*.046);
      line('#c0775533',1+c*3,x-w,y-dy,x-w*.26,y+bend,x+w*.44,y+dy*.39+bend,x+w,y+dy);
      line('#fff6cf87',1+2*b,x-w*.26,y+bend-3,x+w*.44,y+dy*.39+bend-3,x+w,y+dy-2);
    });
    scatter(14100,8,(x,y,a,b,c)=>{
      const r=.7+3.4*b**4;
      dot(a<.4?'#b7695059':a<.63?'#dd9b5770':'#fff8d4c9',x,y,r,r*.66,c*3);
      if(r>2.4)dot('#fff4cecd',x-1,y-2,r*.76,r*.36,c*3);
    });
    scatter(76,17,(x,y,a,b,c)=>{
      const r=3+8*b;
      dot('#ac66495c',x+1,y+2,r*1.16,r*.75,c*3);
      dot(a<.42?'#f8b18b':'#ffedca',x,y,r,r*.7,c*3);
      dot('#fff8dd',x-r*.17,y-r*.21,r*.69,r*.34,c*3);
    });
  }
  const map=new T.CanvasTexture(canvas);
  map.colorSpace=T.SRGBColorSpace;
  map.wrapS=map.wrapT=T.RepeatWrapping;
  map.minFilter=T.LinearMipmapLinearFilter;map.anisotropy=8;
  return map;
}

// One lit surface and one draw. Keep the island-sized contact shadows in
// the light wash; sample the two much finer brush sheets in metres.
export function groundPaint(canvas,span) {
  const map=new T.CanvasTexture(canvas);
  map.colorSpace=T.SRGBColorSpace;map.anisotropy=4;
  const meadow=detail(true),beach=detail(false);
  const material=new T.MeshLambertMaterial({vertexColors:true,map});
  material.onBeforeCompile=shader=>{
    shader.uniforms.meadow={value:meadow};shader.uniforms.beach={value:beach};
    shader.fragmentShader=`uniform sampler2D meadow, beach;\n`+shader.fragmentShader.replace('#include <color_fragment>',`
      vec2 p=vMapUv*${span.toFixed(1)};
      vec3 grass=texture2D(meadow,p/3.2).rgb;
      vec3 sand=texture2D(beach,mat2(.54,.842,-.842,.54)*p/3.75).rgb;
      float fringe=(grass.g-.53)*1.25+(sand.g-.74)*.56;
      float cover=smoothstep(.18,.82,vColor.r+fringe*(1.-abs(2.*vColor.r-1.)));
      vec3 earth=mix(sand,grass,cover);
      earth*=mix(vec3(.78,.65,.63),vec3(1.),vColor.b);
      diffuseColor.rgb*=earth*vColor.g;
    `);
  };
  return material;
}
