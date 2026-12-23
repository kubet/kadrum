import { kadrum } from './kadrum.min.js';
import { Fishing, LURES, TACKLE_UPGRADES, tackleCost, kg, species, clamp, starTier, starText } from './fishing.js';
import { view } from './view.js';
import { hud } from './hud.js';
import { soundscape } from './audio.js';
import { controls, firstPerson, preferences, progress, pauseState, adaptiveQuality } from './mechanics.min.js';
import { spots, floor, walk } from './island.js';

const $=id=>document.getElementById(id);
const turn=angle=>Math.atan2(Math.sin(angle),Math.cos(angle));
const k=kadrum({id:'bobsalt', optional:['storage']});
const sound=soundscape();
const prefs=preferences('bobsalt',get=>{
  const bob=get('bob');
  return {volume:get('muted')==='true'?0:1,sensitivity:clamp(Number(get('speed'))||1,.5,1.8),
    reducedMotion:bob===null?undefined:bob!=='true'};
});
const {settings}=prefs;
const slot=progress('bobsalt',k,'book',old=>Array.isArray(old?.best)?old:undefined);
const book={best:species.map(()=>0),stamps:spots.map(()=>false),visits:spots.map(()=>false),orders:0,tides:1,bestStreak:0,catches:0,trophies:0,coins:0,up:{line:1,reel:1,magnet:1},boughtLures:[],cork:false,lure:'cork'};
function collect(book,other) {
  for(const key of ['best','stamps','visits']) {
    if(!Array.isArray(other?.[key]))continue;
    const len=Math.min(book[key].length,other[key].length);
    for(let i=0;i<len;i++) {
      const value=other[key][i];
      if(key==='best') {
        if(Number.isSafeInteger(value))book.best[i]=Math.max(book.best[i],value);
      } else if(value===true)book[key][i]=true;
    }
  }
  for(const numKey of ['orders','tides','bestStreak','catches','trophies','coins']) {
    if(Number.isSafeInteger(other?.[numKey]))book[numKey]=Math.max(book[numKey],other[numKey]);
  }
  if(other?.up && typeof other.up==='object') {
    for(const id of ['line','reel','magnet']) {
      if(Number.isSafeInteger(other.up[id])) book.up[id]=Math.max(book.up[id]||1,other.up[id]);
    }
  }
  if(Array.isArray(other?.boughtLures)) {
    for(const id of other.boughtLures) if(typeof id==='string'&&!book.boughtLures.includes(id)) book.boughtLures.push(id);
  }
  if(other?.cork===true)book.cork=true;
  if(typeof other?.lure==='string')book.lure=other.lure;
  return book;
}
collect(book,slot.load()?.value);
function updateBadges() {
  const coins=book.coins||0;
  $('stamps').textContent=`${game.speciesCount}/${species.length} · ${coins} sh`;
  const canBuyLure=LURES.some(l=>!l.unlock(game)&&l.cost>0&&coins>=l.cost);
  const canBuyTackle=TACKLE_UPGRADES.some(t=>{const lv=book.up?.[t.id]||1;return coins>=tackleCost(t,lv);});
  $('book').classList.toggle('can-upgrade',canBuyLure||canBuyTackle);
  const spec=LURES.find(l=>l.id===game.lure)||LURES[0];
  const unlockedCount=LURES.filter(l=>l.unlock(game)).length;
  $('lurebtn').hidden=!started||unlockedCount<=1;
  $('lurebtn').textContent=`⚓ ${spec.name}`;
}
function save() {
  slot.save(book);
  updateBadges();
}
slot.remote((_,hosted)=>collect(book,hosted)).then(snapshot=>{
  collect(book,snapshot?.value);
  updateBadges();
  if(rest.has('player'))journal();
});
const game=new Fishing(book,sound.cue,won=>{
  save();
  if(won)k.complete({score:Math.max(book.best[6],book.best[12])/10});
});
const poses=spots.map(s=>({...s,y:floor(s.x,s.z)}));
const bob=.018;
const rig=firstPerson({height:1.62,run:3.25,ease:{start:.095,stop:.065},groundFollow:15,
  stride:6.5/1.7,bob:settings.reducedMotion?0:bob,pitchLimit:Math.PI*.4,collide:walk});
const quality=adaptiveQuality({frames:80,min:.61,slow:29,fast:19});
const world=view($('game'),game,rig);
rig.place(poses[0]);game.enter(0);
let hostMuted=false,started=false,clock=0,last=performance.now(),aimDelta=0;
const rest=pauseState(k,onPause);
let suspended=rest.paused;
function volume() {
  const silent=!settings.volume||hostMuted;
  $('sound').setAttribute('aria-pressed',silent);
  $('sound').setAttribute('aria-label',silent?'Unmute':'Mute');
  $('music').checked=!silent;$('music').disabled=hostMuted;
  sound.set(!silent&&!rest.paused);
}
function mute() {
  if(hostMuted)return;
  prefs.set({volume:settings.volume?0:1});volume();
  if(settings.volume)sound.unlock();
}
function journal() {
  const total=game.stamps,ord=game.order,coins=book.coins||0;
  $('goal').textContent=`${ord.title}: ${ord.desc}${ord.reward?' · '+ord.reward:''}`;
  $('daylight').textContent=`${coins} shells · Tide ${book.tides} · ${game.dusk?'Last light':`Dusk ${Math.ceil((300-game.time)/60)}m`}`;
  $('line').textContent=`Orders ${book.orders} · Streak ${book.bestStreak} · Trophies ${book.trophies||0}`;
  $('guide').textContent=input.touch&&input.device!=='pad'?
    'Left thumb walks · right looks. Hold Cast & slide over fish. Quick hook = Perfect Set! Ease on Jump, tap to Counter, steer opposite tugs.':
    'WASD walk · mouse/arrows look · Space/click cast & reel · Q swaps lure. Quick hook = Perfect Set! Release on Jump & tap Counter; steer against tugs.';
  const lureRow=$('lures');
  lureRow.replaceChildren();
  for(const l of LURES) {
    const unlocked=l.unlock(game);
    const canBuy=!unlocked&&l.cost>0&&coins>=l.cost;
    const btn=document.createElement('button');
    btn.type='button';
    btn.className='lure-chip'+(game.lure===l.id?' active':'')+(unlocked?'':canBuy?' buyable':' locked');
    btn.disabled=!unlocked&&!canBuy;
    btn.innerHTML=`<strong>${l.name}</strong><span>${unlocked?l.desc:`Trade ${l.cost} shells`}</span>`;
    btn.onclick=()=>{
      if(!unlocked) {
        if(!canBuy) return;
        book.coins-=l.cost;
        if(!book.boughtLures.includes(l.id)) book.boughtLures.push(l.id);
        game.setLure(l.id);
        sound.cue('win');
        save(); journal();
        return;
      }
      if(game.setLure(l.id)) { save(); journal(); }
    };
    lureRow.append(btn);
  }
  const tackleRow=$('tackle');
  tackleRow.replaceChildren();
  for(const t of TACKLE_UPGRADES) {
    const lv=book.up?.[t.id]||1;
    const cost=tackleCost(t,lv);
    const can=coins>=cost;
    const btn=document.createElement('button');
    btn.type='button';
    btn.className='tackle-btn'+(can?' can':'');
    btn.disabled=!can;
    btn.innerHTML=`${t.svg}<strong>${t.name} <em>Lv.${lv}</em></strong><span>${t.desc}</span><b>${cost} shells</b>`;
    btn.onclick=()=>{
      if(!can) return;
      book.coins-=cost;
      book.up[t.id]=lv+1;
      sound.cue('win');
      save(); journal();
    };
    tackleRow.append(btn);
  }
  $('records').replaceChildren();
  for(const [i,f] of species.entries()) {
    const row=document.createElement('div');row.className='entry';
    const mark=document.createElement('span'),name=document.createElement('span'),result=document.createElement('b');
    const caught=book.best[i]>0;
    const spotIdx=i<5?i:(i>=7&&i<=11)?i-7:-1;
    mark.textContent=caught?'✓':(spotIdx>=0&&book.visits[spotIdx])?'◉':'○';
    name.textContent=i<5?`${spots[i].name} · ${f.name}`:(i>=7&&i<=11)?`${spots[i-7].name} (Deep)`:f.name;
    const stars=caught?` ${starText(starTier(i,book.best[i])).split(' ')[0]}`:'';
    result.textContent=caught?`${(i>=7&&i<=11)?f.name+' · ':''}${kg(book.best[i])}${stars}`
      :i===12?'Dusk · after Moon koi'
      :i===5?'Gold shadow'
      :i===6?'Still pool · Dusk'
      :(i>=7&&i<=11)?'Far teal shadow'
      :(book.visits[i]?'Resident':'Unvisited');
    row.append(mark,name,result);$('records').append(row);
  }
  $('bob').checked=!settings.reducedMotion;$('speed').value=settings.sensitivity;
  $('newday').disabled=!game.idle;
  $('duskbtn').hidden=!(total===5&&!game.dusk);
  $('duskbtn').disabled=!game.idle;
}
function onPause(paused) {
  $('sheet').hidden=!rest.has('player');
  if(suspended===paused)return;
  suspended=paused;
  input.reset();aimDelta=0;game.cancel();
  if(rig.aligning&&!game.idle)rig.place(poses[game.station]);
  rig.stop();volume();last=performance.now();
  if(paused)input.unlock();
  if(started) {if(paused)k.gameplayStop();else k.gameplayStart();}
  draw(0);
}
function pause() {
  if(!started)return;
  if(rest.has('player')) {rest.set('player',false);return;}
  if(rest.paused)return;
  rest.set('player',true);journal();
}
function discover() {
  let i=-1;
  for(let n=0;n<spots.length;n++) {
    const s=spots[n];
    if(Math.hypot(s.x-rig.x,s.z-rig.z)<s.radius) {i=n;break;}
  }
  game.enter(i);
  if(i>=0&&!book.visits[i]) {book.visits[i]=true;save();}
}
function start() {
  started=true;
  $('pause').hidden=$('book').hidden=false;
  updateBadges();
  discover();k.gameplayStart();
}
function press() {
  if(game.station<0)return;
  if(game.idle) {
    const station=poses[game.station];
    const ease=!settings.reducedMotion&&Math.abs(turn(station.yaw-rig.yaw))<1.34;
    rig.align(station,ease?.32:0);
  }
  game.press();
}
const input=controls({
  surface:$('surface'),settings,radius:50,mouseScale:.00227,touchSpan:Math.PI,turnRate:{x:2,y:1.5},
  buttons:{fish:$('cast')},mouse:{fish:[0]},pad:{fish:[0],pause:[9],lure:[2,4,5],back:[1]},
  keys:{forward:['KeyW'],back:['KeyS'],left:['KeyA'],right:['KeyD'],
    lookLeft:['ArrowLeft'],lookRight:['ArrowRight'],lookUp:['ArrowUp'],lookDown:['ArrowDown'],
    fish:['Space','Enter'],mute:['KeyM'],pause:['Escape','KeyP','KeyB'],lock:['KeyL']},
  mouseHold:button=>button===0&&(!started||game.station>=0),
  onGesture(action) {
    if(settings.volume&&!hostMuted)sound.unlock();
    if(!rest.paused&&(action==='lock'||
      (action==='pointer'&&input.device==='mouse'&&(!started||game.station<0))))input.lock();
  },
  onDrag(action,dx,dy,type) {
    if(action==='fish')aimDelta+=dx/(shortSide*(type==='mouse'?.56:.33));
  }
});
let hoverLookX=0, hoverLookY=0, lastMouseX=null, lastMouseY=null;
$('surface').addEventListener('pointermove',e=>{
  if(e.pointerType!=='mouse'||!started||rest.paused||document.pointerLockElement||e.buttons!==0) {
    lastMouseX=lastMouseY=null;
    return;
  }
  const dx=lastMouseX===null?0:e.clientX-lastMouseX;
  const dy=lastMouseY===null?0:e.clientY-lastMouseY;
  lastMouseX=e.clientX; lastMouseY=e.clientY;
  if(Math.abs(dx)>120||Math.abs(dy)>120)return;
  if(game.idle) {
    const scale=.00227*settings.sensitivity;
    hoverLookX+=dx*scale;
    hoverLookY+=dy*scale*(settings.invertY?-1:1);
  } else if(game.mode==='aim'||game.mode==='fight') {
    aimDelta+=dx/(shortSide*.56);
  }
});
$('surface').addEventListener('pointerleave',()=>{lastMouseX=lastMouseY=null;});
const overlay=hud($('surface'),$('cast'),game,rig,input);
for(const id of ['book','pause','resume'])$(id).onclick=e=>{e.currentTarget.blur();pause();};
$('lurebtn').onclick=e=>{
  e.currentTarget.blur();
  if(!game.idle)return;
  game.cycleLure();save();
  sound.cue('set');
};
addEventListener('keydown',e=>{
  if(e.code==='KeyQ'&&!e.repeat&&started&&!rest.paused&&game.idle) {
    game.cycleLure();save();sound.cue('set');
  }
});
$('sound').onclick=e=>{e.currentTarget.blur();mute();};
$('music').onchange=mute;
$('bob').onchange=e=>{
  prefs.set({reducedMotion:!e.target.checked});
  rig.bob=settings.reducedMotion?0:bob;
};
$('speed').oninput=e=>prefs.set({sensitivity:+e.target.value});
$('newday').onclick=e=>{
  e.currentTarget.blur();
  book.tides=(book.tides||1)+1;save();
  game.time=0;game.enter(-1);rig.place(poses[0]);discover();pause();
};
$('duskbtn').onclick=e=>{
  e.currentTarget.blur();
  game.time=302;pause();
};
k.on('mute',()=>{hostMuted=true;volume();});k.on('unmute',()=>{hostMuted=false;volume();});
addEventListener('blur',()=>rest.set('blur',true));addEventListener('focus',()=>rest.set('blur',false));

const nav={};
function bearing() {
  // Prioritize active Boiling Frenzy so players feel pulled to explore the island!
  let isFrenzy=false;
  let index=game.frenzySpot>=0&&game.frenzyTime>0&&game.frenzySpot!==game.station?game.frenzySpot:-1;
  if(index>=0) isFrenzy=true;
  else {
    index=book.stamps.indexOf(false);
    if(index<0)index=book.best[6]?(book.best[12]?-1:1):4;
  }
  if(index<0||index===game.station)return null;
  const dest=spots[index];
  let {x,z}=dest;
  if(rig.z< -19.3 && Math.abs(rig.x)<3.5 && index!==0) {x=0;z=-17;}
  else if(rig.x>19 && index!==1) {x=16;z=0;}
  else if(rig.z>19 && index!==2) {x=0;z=16;}
  else if(rig.x< -21 && index!==3) {x=-18;z=0;}
  else if(index!==4) {
    const along=dest.x?rig.x*Math.sign(dest.x):rig.z*Math.sign(dest.z);
    const side=dest.x?Math.abs(rig.z):Math.abs(rig.x);
    if(along<16.5 || side>1.3) {x=Math.sign(dest.x)*17;z=Math.sign(dest.z)*17;}
  }
  const dx=x-rig.x,dz=z-rig.z;
  const p=clamp(-(dx*rig.x+dz*rig.z)/(dx*dx+dz*dz||1));
  if(Math.hypot(rig.x+p*dx,rig.z+p*dz)<7.5) {
    const angle=Math.atan2(rig.z,rig.x),direction=Math.sign(turn(Math.atan2(z,x)-angle));
    x=11*Math.cos(angle+direction*.9);z=11*Math.sin(angle+direction*.9);
  }
  nav.name=(isFrenzy?'✦ Frenzy · ':'')+dest.name;
  nav.frenzy=isFrenzy;
  nav.distance=Math.ceil(Math.hypot(dest.x-rig.x,dest.z-rig.z));
  nav.bearing=turn(Math.atan2(x-rig.x,rig.z-z)-rig.yaw);
  return nav;
}
let sheetPadCool=0, sheetSelIdx=0;
function pollSheetPad(dt) {
  if(!rest.has('player'))return;
  sheetPadCool=Math.max(0,sheetPadCool-dt);
  let p=null;
  try{for(const gp of navigator.getGamepads?.()||[])if(gp?.connected){p=gp;break;}}catch{/* Sandboxed */}
  if(!p)return;
  const btns=[...$('sheet').querySelectorAll('button:not([hidden]):not([disabled])')];
  if(!btns.length)return;
  const setSel=(i)=>{
    for(const b of $('sheet').querySelectorAll('.pad-sel'))b.classList.remove('pad-sel');
    sheetSelIdx=((i%btns.length)+btns.length)%btns.length;
    btns[sheetSelIdx].classList.add('pad-sel');
    btns[sheetSelIdx].focus({preventScroll:true});
    btns[sheetSelIdx].scrollIntoView({block:'nearest'});
  };
  if(!$('sheet').querySelector('.pad-sel'))setSel(sheetSelIdx);
  const ax=Math.abs(p.axes[0]||0)>.42?p.axes[0]:0, ay=Math.abs(p.axes[1]||0)>.42?p.axes[1]:0;
  const dir=(p.buttons[15]?.pressed||p.buttons[13]?.pressed||ax>.42||ay>.42)?1
    :(p.buttons[14]?.pressed||p.buttons[12]?.pressed||ax<-.42||ay<-.42)?-1:0;
  if(dir&&sheetPadCool<=0) {
    const cur=btns.findIndex(b=>b.classList.contains('pad-sel'));
    setSel((cur<0?0:cur)+dir);
    sheetPadCool=.17;
  }
  if(input.pressed('fish')) {
    const sel=$('sheet').querySelector('.pad-sel');
    if(sel&&!sel.disabled)sel.click();
  }
}
function actions() {
  if(input.pressed('mute'))mute();
  if(input.pressed('pause'))pause();
  if(rest.has('player')) {
    if(input.pressed('back'))pause();
    return;
  }
  if(rest.paused)return;
  if(!started) {
    if(input.pressed('pointer')||input.pressed('fish'))start();
  } else if(input.cancelled('fish')) {
    game.cancel();rig.stop();
  } else {
    if(input.pressed('back')&&game.mode==='aim') { game.cancel(); rig.stop(); }
    if(input.pressed('lure')&&game.idle) { game.cycleLure(); save(); sound.cue('set'); }
    if(input.pressed('fish'))press();
    if(aimDelta&&(game.mode==='aim'||game.mode==='fight'))game.steer(aimDelta);
    if(input.released('fish')&&!input.held('fish'))game.release();
  }
  aimDelta=0;
}
function step(dt,look) {
  if(game.idle) {rig.step(dt,input.move,look);discover();}
  else if(rig.aligning)rig.step(dt);
  game.step(dt,clamp(input.turn.x+input.move.x,-1,1));
}
function draw(dt) {
  const point=world.draw(clock,quality.update(dt*1000,settings.quality));
  overlay.draw(point,clock,dt,started,rest.paused,started&&game.idle?bearing():null);
}
let shortSide;
function resize() {
  const {clientWidth:w,clientHeight:h}=$('surface');
  shortSide=Math.min(w,h);
  overlay.resize();world.resize(w,h);draw(0);
}
const look={x:0,y:0};
function frame(now) {
  const dt=clamp((now-last)/1000,0,.25);
  input.update(dt);actions();pollSheetPad(dt);
  if(!rest.paused) {
    clock+=dt;
    if(started) {
      const steps=Math.ceil(dt*30);
      if(steps) {
        look.x=(input.look.x+hoverLookX)/steps;look.y=(input.look.y+hoverLookY)/steps;
        hoverLookX=0;hoverLookY=0;
        for(let i=0;i<steps;i++)step(dt/steps,look);
      }
      sound.update(rig,clock);
    }
    draw(dt);
  }
  last=now;requestAnimationFrame(frame);
}
addEventListener('resize',resize);
volume();resize();requestAnimationFrame(frame);k.ready();
