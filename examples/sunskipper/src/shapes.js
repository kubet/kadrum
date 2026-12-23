import { BufferGeometry, Float32BufferAttribute, Mesh } from 'three';

export const TAU = Math.PI * 2;
export function random(seed) {
  return () => ((seed = Math.imul(1664525, seed) + 1013904223 >>> 0) / 4294967296);
}

// Assemble flat facets into one draw per moving part. Colors are artist-space RGB.
export class Shapes {
  positions = [];
  colors = [];
  tri(a,b,c,color) {
    this.positions.push(...a,...b,...c);
    const r=(color>>16)/255, g=((color>>8)&255)/255, blue=(color&255)/255;
    this.colors.push(r,g,blue,r,g,blue,r,g,blue);
  }
  quad(a,b,c,d,color) {
    this.tri(a,b,c,color);
    this.tri(a,c,d,color);
  }
  loft(rows, sides, point, color) {
    let prev;
    rows.forEach((row,k) => {
      const next = Array.from({length:sides}, (_,j) => point(row,j*TAU/sides,j));
      if (prev) for (let i=0;i<sides;i++) {
        const j=(i+1)%sides;
        this.quad(prev[i],prev[j],next[j],next[i],typeof color==='function'?color(row,i,k):color);
      }
      prev=next;
    });
  }
  tower(x,y,z,rows,n,color) {
    this.loft(rows,n,([h,r],a)=>[x+r*Math.cos(a),y+h,z-r*Math.sin(a)],color);
  }
  oval(x,y,z,w,h,d,color,n=10) {
    const rows=[];
    for(let i=0;i<=n/2;i++)rows.push(Math.PI*(2*i/n-.5));
    this.loft(rows,n,(e,a)=>[x+w*Math.cos(e)*Math.cos(a),y+h*Math.sin(e),z-d*Math.cos(e)*Math.sin(a)],color);
  }
  rod(a,b,r,color,n=6) {
    const [x,y,z]=a, dx=b[0]-x, dy=b[1]-y, dz=b[2]-z;
    const l=Math.hypot(dx,dy,dz), h=Math.hypot(dx,dy);
    const u=h?dy/h:1, v=h?-dx/h:0;
    this.loft([a,b],n,([X,Y,Z],t)=>{
      const c=Math.cos(t)*r,s=Math.sin(t)*r/l;
      return [X+u*c-v*dz*s,Y+v*c+u*dz*s,Z+(dx*v-dy*u)*s];
    },color);
  }
  mesh(material) {
    const geo=new BufferGeometry();
    geo.setAttribute('position',new Float32BufferAttribute(this.positions,3));
    geo.setAttribute('color',new Float32BufferAttribute(this.colors,3));
    geo.computeVertexNormals();
    return new Mesh(geo,material);
  }
}
