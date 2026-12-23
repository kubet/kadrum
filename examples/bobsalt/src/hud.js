import {clamp,kg,mix,species} from './fishing.js';
import {spots} from './island.js';

const paper='#fff9de',gold='#ffd164',ink='#092f38',red='#ff472c';
const pi=Math.PI;
export function hud(canvas,cast,game,rig,input) {
  const c=canvas.getContext('2d');
  let w,h,unit,font,top,bottom,short,narrow,spin=0;
  function resize() {
    w=canvas.clientWidth;h=canvas.clientHeight;
    const scale=Math.min(devicePixelRatio,2);
    canvas.width=w*scale;canvas.height=h*scale;
    c.scale(scale,scale);c.textAlign='center';c.textBaseline='middle';c.lineJoin='round';c.lineCap='round';
    const safe=getComputedStyle(document.body);
    top=parseFloat(safe.paddingTop);bottom=parseFloat(safe.paddingBottom);
    short=Math.min(w,h);font=clamp(short*.037,15,23);unit=font/20;narrow=w<h;
  }
  function dot(x,y,r,fill,ratio=1) {
    c.fillStyle=fill;c.beginPath();c.ellipse(x,y,r,r*ratio,0,0,2*pi);c.fill();
  }
  function ring(x,y,r,color,width,ratio=1,fraction=1) {
    c.beginPath();c.ellipse(x,y,r,r*ratio,0,-pi/2,2*pi*fraction-pi/2);
    c.strokeStyle=color;c.lineWidth=width;c.stroke();
  }
  function stroke(x,y,x1,y1,color,width) {
    c.strokeStyle=color;c.lineWidth=width;c.beginPath();c.moveTo(x,y);c.lineTo(x1,y1);c.stroke();
  }
  function label(msg,x,y,size,limit,background='#082e37ee',color=paper) {
    c.font=`bold ${size}px Trebuchet MS, sans-serif`;
    const width=Math.min(c.measureText(msg).width+size*1.65,limit);
    c.beginPath();c.roundRect(x-width/2,y-size,width,size*2,size);
    c.fillStyle=background;c.fill();c.strokeStyle='#ffefbca8';c.lineWidth=1.3;c.stroke();
    c.fillStyle=color;c.fillText(msg,x,y+size*.035,width-size*1.65);
  }
  function title() {
    const size=Math.min(w*.201,h*.157);
    c.save();c.translate(w/2,h*.275);c.rotate(-.07);c.scale(size,size);
    c.beginPath();c.moveTo(-1.6,.59);c.quadraticCurveTo(-.45,.31,1.58,.51);c.quadraticCurveTo(-.74,.44,-1.6,.67);
    c.lineWidth=.066;c.strokeStyle=ink;c.stroke();c.fillStyle=gold;c.fill();
    c.font='italic 900 1px Georgia, serif';
    c.lineWidth=.112;c.strokeText('Bobsalt',0,.052);c.strokeText('Bobsalt',0,0);
    const sheen=c.createLinearGradient(0,-.35,0,.4);
    sheen.addColorStop(0,'#fffef3');sheen.addColorStop(1,'#ffde87');c.fillStyle=sheen;c.fillText('Bobsalt',0,0);
    c.restore();
    const y=h-bottom-Math.max(49,short*.133);
    label(input.device==='touch'?'TAP TO FISH':'PLAY',w/2,y,font*1.2,w*.65,gold,ink);
  }
  function rod(point,t,dt,touch) {
    const {mode,age,tension,held,warned}=game;
    if(mode==='catch'||mode==='miss')return;
    const flying=mode==='cast',fight=mode==='fight',aim=mode==='aim',bite=mode==='bite';
    const p=flying?clamp(age/game.travel):0,flick=Math.sin(pi*p);
    const wet=mode==='wait'||bite||fight;
    const touchWide=!narrow&&touch;
    const tx=w*((narrow?.804:touchWide?.674:.72)+(aim?.059:0)-flick*.084+(wet?(point.x/w-.5)*.11:0));
    const ty=h*(.293+Math.sin(t*1.6)*.008-(aim?.085:0)+flick*.16+(fight?.034+tension*.138:0));
    const bx=w*(narrow?.996:touchWide?.826:.925),by=h*(narrow?.94:1.045);
    if(narrow)stroke(bx,by,bx+(bx-tx)*.14,by+(by-ty)*.14,'#32222b',14*unit);
    const bend=(.009+.094*tension+.025*flick)*h;
    let lastX=bx,lastY=by;
    for(let i=1;i<=27;i++) {
      const a=i/27,x=mix(bx,tx,a),y=mix(by,ty,a)-Math.sin(a*pi)*bend,r=(.86+.47*(1-a)+6*(1-a)**3)*unit;
      const trim=i%5;
      stroke(lastX,lastY,x,y,'#2d1931',2*r+1.6*unit);
      stroke(lastX,lastY,x,y,i<5||!trim?'#252534':'#ed3a20',2*r);
      stroke(lastX-r*.41,lastY,x-r*.41,y,i<5?'#5c5962':'#ffb573',r*.44);
      if(!trim) {
        stroke(x,y,x+(lastX-x)*.24,y+(lastY-y)*.24,'#febb51',2*r);
        ring(x-r*1.22,y,r*.84,'#262638',1.45*unit,.68);
      }
      lastX=x;lastY=y;
    }
    if(held&&fight)spin+=dt*16;
    c.save();c.translate(mix(bx,tx,.152),mix(by,ty,.152)-bend*.46);c.scale(unit,unit);c.rotate(-.28);
    stroke(0,-24,0,27,'#272433',15);stroke(0,-21,0,-19,gold,15);
    dot(-10,1,16,'#222436');dot(-11,-1,12,'#4e4c59');dot(-11,-1,9,gold);dot(-11,-1,6,'#ae6430');
    stroke(-19,0,-19,-19,ink,8);stroke(-19,-20,-19,-31,'#d58e37',16);stroke(-19,-22,-19,-28,paper,14);
    stroke(-11,0,-28,Math.sin(spin)*13,'#c7c3ac',4);dot(-29,Math.sin(spin)*13,5,'#272433');
    c.restore();
    const breachLift=fight&&game.breaching>0?Math.sin((game.breaching/.72)*pi)*48*unit:0;
    const x=wet?point.x:flying?mix(tx,point.x,p):tx-Math.sin(t*2)*4*unit;
    const y=(wet?point.y:flying?mix(ty,point.y,p)-.24*flick*h:ty+h*.135)-breachLift;
    const r=unit*(wet?10:9),sink=bite?.94:game.nibble?.43+.23*Math.cos(age*35):.12+.09*Math.sin(t*6);
    const fy=y+(wet?r*(sink-.68):0);
    c.beginPath();c.moveTo(tx,ty);c.quadraticCurveTo((tx+x)/2,(ty+fy)/2+(fight?3:12)*unit,x,fy-1.6*r);
    c.strokeStyle='#1433409c';c.lineWidth=3*unit;c.stroke();c.lineWidth=1.3*unit;c.strokeStyle=fight&&warned?red:paper;c.stroke();
    // Lure visual distinction on the bobber!
    const bobColor=game.lure==='jig'?'#d89a2c':game.lure==='popper'?'#28947d':game.lure==='moon'?'#ffe58a':red;
    c.save();
    if(wet&&breachLift<2){c.beginPath();c.rect(x-r*2,fy-r*4,r*4,y-fy+r*4);c.clip();}
    stroke(x,fy,x,fy-r*1.6,ink,r*.27);dot(x,fy-r*1.75,r*.24,gold);
    dot(x,fy,r+1.1,'#172a39');dot(x,fy,r,bobColor);
    c.beginPath();c.arc(x,fy,r,0,pi);c.fillStyle=paper;c.fill();dot(x-.33*r,fy-.48*r,.2*r,'#ffdaa5');c.restore();
    if(aim && point.z<1) {
      ring(point.x,point.y,23*unit,ink,5*unit,.46);ring(point.x,point.y,23*unit,paper,2.4*unit,.46);
      dot(point.x,point.y,3.8*unit,bobColor);
    }
    if(!wet)return;
    // Popper splash pulse
    if(game.popFlash>0) {
      const pf=1-game.popFlash/.45;
      c.globalAlpha=1-pf;
      ring(point.x,point.y,(1+3.2*pf)*font,gold,2.5,.36);
      c.globalAlpha=1;
    }
    const splash=clamp(age*1.9);
    if(splash<1) {
      c.globalAlpha=1-splash;
      ring(point.x,point.y,(1+2.6*splash)*font,paper,2,.34);
      for(let i=0;i<11;i++)dot(point.x+Math.sin(i*2.4)*font*2.7*splash,point.y+font*(Math.cos(i)*splash-8*splash*(1-splash)),2*unit,paper,1.55);
      c.globalAlpha=1;
    }
    if(fight) {
      const col=game.breaching>0?red:game.stunned>0?'#48e3b2':warned?red:game.braced?'#5ee3b4':game.running?gold:paper;
      ring(x,y-5*unit,29*unit,ink,8*unit);
      ring(x,y-5*unit,29*unit,col,5*unit,1,tension);
      // Directional tug brace arrow right next to tension ring!
      if(game.pullDir!==0 && game.running && game.stunned<=0) {
        const dir=-game.pullDir;
        const ax=x+dir*44*unit, ay=y-5*unit;
        c.fillStyle=game.braced?'#5ee3b4':gold;
        c.strokeStyle=ink;c.lineWidth=2.5*unit;
        c.beginPath();c.moveTo(ax+dir*11*unit,ay);c.lineTo(ax-dir*5*unit,ay-9*unit);c.lineTo(ax-dir*5*unit,ay+9*unit);c.closePath();
        c.stroke();c.fill();
      }
    } else if(bite) {
      const size=font*(1.18+.16*Math.sin(age*20));
      ring(x,y,size,ink,6*unit,.5);ring(x,y,size,gold,3.6*unit,.5);
    } else ring(x,y,16*unit,'#fffdeecc',1.4*unit,.29);
  }
  function prompt(touch) {
    const hold=touch?'Hold Cast':input.device==='pad'?'Hold A':input.device==='mouse'?'Hold click':'Hold Space';
    switch(game.mode) {
      case 'ready':
        if(game.inFrenzy)return `✦ BOILING FRENZY · ${Math.ceil(game.frenzyTime)}s!`;
        if(game.fish[3].visible)return game.sovereignReady?'👑 Salt sovereign · golden crown shadow!':game.koi?'Moon koi · pale shadow':'Sun permit · gold shadow';
        return touch?'Hold Cast':hold+' to cast';
      case 'aim':return touch?'Slide · let go over fish':input.device==='mouse'?'Move · release over a fish':'Steer left or right · release over a fish';
      case 'cast':return '';
      case 'wait':
        if(game.lure==='popper'&&!game.nibble)return 'Wait for dip · or tap to Pop!';
        return game.nibble?'Nibble · wait…':'Wait for the dip';
      case 'bite':return 'Hold now! (Quick = Perfect Set)';
      case 'fight':
        if(game.breaching>0)return 'JUMP! Release line now!';
        if(game.counterWindow>0)return 'COUNTER PULL! Tap/Hold now!';
        if(game.stunned>0)return 'STUNNED · Reel fast!';
        if(game.warned)return game.held?'Release now!':'Ease off…';
        if(game.pullDir!==0&&game.running)return game.braced?'Braced · keep reeling!':game.pullDir>0?'Steer ← to brace!':'Steer → to brace!';
        return game.slack>2?'Reel now!':game.held?'Release on red':'Hold to reel';
      case 'miss':return game.hint;
      case 'catch':return `${species[game.target.type].name}  ·  ${kg(game.target.mass)}  ·  +${game.lastCoins} shells`;
    }
  }
  function draw(point,t,dt,started,paused,nav) {
    c.clearRect(0,0,w,h);
    const touch=input.touch&&input.device!=='pad',here=game.station>=0;
    const {mode,idle}=game;
    const show=started&&!paused&&here&&touch;
    if(cast.hidden===show)cast.hidden=!show;
    if(paused)return;
    if(!started)return title();
    const alert=mode==='bite'||mode==='fight'&&(game.warned||game.breaching>0||game.counterWindow>0||game.slack>2);
    if(show) {
      const caption=mode==='bite'?'Hook':mode==='fight'?(game.breaching>0||game.warned?'Ease':game.counterWindow>0?'Counter!':'Reel'):mode==='wait'?(game.lure==='popper'?'Pop':'Wait'):mode==='aim'?'Aim':'Cast';
      if(cast.textContent!==caption)cast.textContent=caption;
      cast.classList.toggle('hot',alert);
    }
    if(here && (!idle||Math.cos(rig.yaw-spots[game.station].yaw)>Math.cos(.75)))rod(point,t,dt,touch);
    const center=top+clamp(short*.021,10,22)+clamp(short*.066,44,56)/2;
    const available=w-245;
    if(here)label((game.inFrenzy?'✦ ':'')+spots[game.station].name,w/2,center,font,available,game.inFrenzy?'#175c54ee':undefined);
    if(idle&&nav) {
      const cy=here?center+font*2.36:center;
      const msg=nav.name+'  '+nav.distance+' m';
      const px=font*.88;
      c.font=`bold ${px}px Trebuchet MS, sans-serif`;
      const width=c.measureText(msg).width+px*3.4;
      label('      '+msg,w/2,cy,px,Math.max(available,width),nav.frenzy?'#9a3b18e6':'#083143cf');
      c.save();c.translate(w/2-width/2+px*1.24,cy);c.rotate(nav.bearing);
      c.fillStyle=gold;c.beginPath();c.moveTo(0,-px*.66);c.lineTo(px*.48,px*.52);c.lineTo(0,px*.25);c.lineTo(-px*.48,px*.52);c.fill();c.restore();
    }
    if(touch&&idle) {
      const s=input.stick;
      const x=s?.x??short*.183,y=s?.y??h-bottom-short*.183;
      dot(x,y,43,'#113a4a48');ring(x,y,43,'#fffde6aa',2);
      dot(x+(s?.dx||0)*35,y+(s?.dy||0)*35,18,'#fffce2ab');
    }
    const thumbs=touch&&narrow;
    const deck=h-bottom-(thumbs?short*.183:Math.max(32,font*2.05));
    const limit=thumbs?w-242:w*.78;
    if(here) {
      const msg=prompt(touch);
      if(msg)label(msg,w/2,deck,font,limit,alert?'#b93422':mode==='catch'?'#146756':game.inFrenzy&&mode==='ready'?'#9a3b18ee':undefined);
      if(mode==='fight') {
        const x=w/2-3*font,y=deck-font*1.46;
        stroke(x,y,x+6*font,y,ink,7*unit);stroke(x,y,x+6*font*(1-game.line),y,game.stunned>0?'#48e3b2':gold,4*unit);
      }
      if(game.fightCalloutAge>0&&game.fightCallout&&(mode==='fight'||mode==='wait')) {
        label(game.fightCallout,w/2,deck-(thumbs?72:2.65*font),font*.88,limit,ink,gold);
      }
      if(mode==='catch')label(game.hint,w/2,deck-(thumbs?65:2.27*font),font*.91,narrow?w*.78:w*.54,ink,gold);
    }
    if(!idle)return;
    const beforeDusk=game.stamps===5&&!game.dusk&&!game.book.best[6];
    let msg='';
    if(beforeDusk) {
      const goldAt=spots.findIndex((spot,i)=>game.permitAt(i));
      msg=!game.book.best[5]&&goldAt!==game.station&&goldAt>=0&&Math.floor(game.time/5)%2
        ?'Gold at '+spots[goldAt].name:`Koi at dusk · ${Math.ceil(300-game.time)}s (or Book → Wait for dusk)`;
    } else if(game.time<9) {
      msg=touch?'Left: walk · Right: look':input.device==='pad'?'Left stick to walk · right to look':'WASD to walk · mouse or arrows to look · Q swaps lure';
    } else if(game.station===0&&game.book.stamps[0]&&Math.cos(rig.yaw)>.6&&game.book.orders<2) {
      msg=touch?'Pull back to leave':'Walk back with S to explore other waters';
    } else {
      const ord=game.order;
      const streakTxt=game.streak>=2?` · ${game.streak}× Hot line`:'';
      msg=`${ord.title}: ${ord.desc}${streakTxt}`;
    }
    if(msg)label(msg,w/2,deck-(here?2.16*font:0),font*.83,limit,'#14333dbb');
  }
  return {resize,draw};
}
