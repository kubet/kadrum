export const clamp=(n,min=0,max=1)=>Math.max(min,Math.min(max,n));
export const mix=(a,b,t)=>a+(b-a)*t;
export const kg=n=>(n/10).toFixed(1)+' kg';

// 0..4: residents; 5: Sun permit; 6: Moon koi; 7..11: deep-water rares; 12: Salt sovereign (Boss)
// style: 'dart' (classic sprint), 'breach' (leaps mid-fight -> release & counter!), 'tug' (pulls sideways -> steer opposite!)
export const species=[
  {name:'Spring bream',   weight:8,   effort:1.55, run:.52, rest:1.9,  load:.38, paint:0x45bcbc, window:1.4,  style:'dart'},
  {name:'Blue jack',      weight:35,  effort:3.25, run:1.25,rest:1.55, load:.76, paint:0x2585c6, window:1.18, style:'breach'},
  {name:'Red snapper',    weight:19,  effort:2.35, run:.67, rest:1.25, load:.76, paint:0xfc6246, window:1.24, style:'dart'},
  {name:'Glass mullet',   weight:14,  effort:2.05, run:.92, rest:1.7,  load:.56, paint:0x85d7ad, window:1.32, style:'dart'},
  {name:'Lily carp',      weight:28,  effort:2.95, run:1.12,rest:1.45, load:.69, paint:0xdb7394, window:1.2,  style:'tug'},
  {name:'Sun permit',     weight:71,  effort:4.15, run:.82, rest:.9,   load:1.08,paint:0xffae0d, window:1.02, style:'breach'},
  {name:'Moon koi',       weight:96,  effort:4.75, run:.92, rest:1.45, load:1.02,paint:0xe9b7ff, window:.94,  style:'breach'},
  {name:'Harbor eel',     weight:26,  effort:2.55, run:.58, rest:.94,  load:.82, paint:0x3e9b7e, window:1.16, style:'tug',    deep:true},
  {name:'Pier amberjack', weight:64,  effort:3.8,  run:1.2, rest:1.15, load:.95, paint:0x3b8ed6, window:1.08, style:'dart',   deep:true},
  {name:'Reef grouper',   weight:48,  effort:3.3,  run:.76, rest:1.04, load:.90, paint:0xe86b3a, window:1.12, style:'breach', deep:true},
  {name:'Spotted ray',    weight:42,  effort:3.1,  run:1.18,rest:1.35, load:.80, paint:0x5fb8a4, window:1.14, style:'tug',    deep:true},
  {name:'Golden tench',   weight:55,  effort:3.55, run:1.05,rest:1.18, load:.86, paint:0xe8a848, window:1.08, style:'tug',    deep:true},
  {name:'Salt sovereign', weight:145, effort:5.8,  run:1.05,rest:1.12, load:1.15,paint:0xffd447, window:.92,  style:'boss',   boss:true},
];

export const SPOT_NAMES=['Bait shack','Long pier','Sea stairs','Sandbar','Still pool'];

export const LURES=[
  {id:'cork',   name:'Cork',   cost:0,  desc:'Balanced · wide hookset window',            unlock:()=>true},
  {id:'popper', name:'Popper', cost:12, desc:'Tap during Wait to pop & lure fish in',     unlock:g=>(g.book.boughtLures||[]).includes('popper')||(g.book.catches||0)>=1||g.stamps>=1},
  {id:'jig',    name:'Deep jig',cost:30,desc:'Reaches deep rares · +12% Trophy weight',  unlock:g=>(g.book.boughtLures||[]).includes('jig')||g.stamps>=2},
  {id:'moon',   name:'Lantern',cost:70, desc:'Attracts Frenzies, Moon koi & Sovereign',   unlock:g=>(g.book.boughtLures||[]).includes('moon')||g.stamps>=5},
];

export const TACKLE_UPGRADES=[
  {id:'line',   name:'Braided line', base:18, rate:1.55, desc:'Resists heavy snaps', svg:'<svg viewBox="0 0 22 22" aria-hidden="true"><circle cx="11" cy="11" r="7" fill="none" stroke="#186962" stroke-width="2.4"/><circle cx="11" cy="11" r="2.6" fill="#ab5337"/><path d="M16 16l4 3" stroke="#186962" stroke-width="2" stroke-linecap="round"/></svg>'},
  {id:'reel',   name:'Brass crank',  base:18, rate:1.55, desc:'Faster, smoother pull', svg:'<svg viewBox="0 0 22 22" aria-hidden="true"><circle cx="10" cy="11" r="6" fill="#ffd164" stroke="#103d47" stroke-width="2"/><path d="M10 11l7-4v5" fill="none" stroke="#103d47" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>'},
  {id:'magnet', name:'Sweet bait',   base:20, rate:1.58, desc:'Draws shy fish & holds bites', svg:'<svg viewBox="0 0 22 22" aria-hidden="true"><path d="M5 12c3-5 8-5 11 0-3 5-8 5-11 0Zm11 0 3-3v6Z" fill="#fc6246" stroke="#103d47" stroke-width="1.8" stroke-linejoin="round"/><circle cx="9" cy="11" r="1.2" fill="#fff8db"/></svg>'},
];
export const tackleCost=(t,lv)=>Math.round(t.base*(t.rate**(lv-1)));

export function starTier(type,mass,frenzyBoost=false) {
  const ratio=mass/species[type].weight;
  const base=ratio>=1.2?3:ratio>=1.1?2:1;
  return frenzyBoost?Math.min(3,base+1):base;
}
export const starText=tier=>tier===3?'★★★ Trophy':tier===2?'★★ Heavy':'★';

const weigh=(type,streak=0,precise=false,perfectSet=false,jigBonus=false,tide=1)=>{
  const tideBoost=Math.min(.65,(Math.max(1,tide)-1)*.08);
  const boost=Math.min(.24,streak*.05)+(precise?.06:0)+(perfectSet?.07:0)+(jigBonus?.12:0)+tideBoost;
  return Math.round(species[type].weight*(.92+Math.random()*.31+boost));
};

export function orderInfo(index) {
  switch(index) {
    case 0: return {title:'First catch',  desc:'Land any fish at Bait shack', reward:'Opens island orders'};
    case 1: return {title:'Quick hook',   desc:'Land a fish with a bullseye cast or Perfect Set', reward:'Unlocks Cork boost'};
    case 2: return {title:'Two waters',   desc:'Stamp 2 different fishing waters', reward:'Unlocks Deep jig lure'};
    case 3: return {title:'Deep shadow',  desc:'Catch a deep rare (far teal shadow) or visit a Frenzy', reward:'Unlocks Popper lure'};
    case 4: return {title:'Five waters',  desc:'Stamp all 5 waters around the island', reward:'Unlocks Moon lantern & Wait for dusk'};
    case 5: return {title:'Last light',   desc:'Catch the pale Moon koi at Still pool at dusk', reward:'Summons the Salt sovereign'};
    case 6: return {title:'Crown tide',   desc:'Catch the Salt sovereign at dusk (Long pier or Still pool)', reward:'Opens Endless Tide contracts'};
  }
  const cycle=(index-7)%6;
  const spot=(index*2)%5;
  switch(cycle) {
    case 0: return {title:`Tide contract #${index-6}`, desc:`Land a fish at ${SPOT_NAMES[spot]}`, spot};
    case 1: return {title:`Tide contract #${index-6}`, desc:'Land a ★★ Heavy or ★★★ Trophy catch', minStar:2};
    case 2: return {title:`Tide contract #${index-6}`, desc:'Catch a deep-water rare in the far lane', deepOnly:true};
    case 3: return {title:`Tide contract #${index-6}`, desc:'Reach a 3-fish clean catch streak', streakNeed:3};
    case 4: return {title:`Tide contract #${index-6}`, desc:'Catch any fish during a Boiling Frenzy', frenzyOnly:true};
    default: return {title:`Tide contract #${index-6}`, desc:'Catch a Sun permit, Moon koi, or Salt sovereign', visitorOnly:true};
  }
}

export class Fishing {
  constructor(book,sound,land) {
    this.book=book; this.sound=sound; this.onLand=land;
    this.fish=[.12,.38,.63,.89].map((lane,i)=>({lane,phase:[-.55,1.87,3.8,.22][i],speed:.48+i*.09}));
    this.time=0; this.age=0; this.mode='ready'; this.station=-1;
    this.held=false; this.tension=0; this.target=null;
    this.streak=0; this.lastStar=1; this.lastCoins=0; this.orderJustDone='';
    this.lure=book.lure||'cork';
    // Active fight mechanics
    this.perfectSet=false; this.breaching=0; this.counterWindow=0; this.stunned=0;
    this.pullDir=0; this.braced=false; this.pops=0; this.popFlash=0; this.fightCallout=''; this.fightCalloutAge=0;
    // Dynamic island world event: Boiling Frenzy (first spawns fast at 22s so the island comes alive!)
    this.frenzySpot=-1; this.frenzyTime=0; this.nextFrenzy=22;
  }
  get warm() {return clamp(this.time/360)**1.85;}
  get dusk() {return this.time>=300;}
  get stamps() {return this.book.stamps.reduce((n,stamp)=>n+stamp,0);}
  get speciesCount() {return this.book.best.reduce((n,w)=>n+(w>0?1:0),0);}
  get hasBraided() {return this.stamps>=3;}
  get hasCork() {return this.book.cork===true || (this.book.orders||0)>=2;}
  get hasBrass() {return (this.book.orders||0)>=3;}
  get hasMoonLure() {return this.stamps>=5;}
  get order() {return orderInfo(this.book.orders||0);}
  get inFrenzy() {return this.frenzySpot>=0 && this.frenzySpot===this.station && this.frenzyTime>0;}
  get sovereignReady() {
    return this.dusk && this.book.best[6]>0 && (this.station===1 || this.station===4);
  }
  get koi() {return this.dusk && this.stamps===5 && this.station===4 && !this.sovereignReady;}
  permitAt(index) {
    const windowSec=(this.dusk?30:16)*(this.lure==='moon'||this.hasMoonLure?1.5:1);
    return (this.time+index*13+25)%60 < windowSec;
  }
  get visitor() {return this.sovereignReady || this.koi || this.permitAt(this.station) || this.inFrenzy;}
  get idle() {return this.mode==='ready';}
  get nibble() {return this.mode==='wait' && this.target && this.delay-this.age<.42;}

  setLure(id) {
    const spec=LURES.find(l=>l.id===id);
    if(!spec || !spec.unlock(this)) return false;
    this.lure=id;
    this.book.lure=id;
    return true;
  }
  cycleLure() {
    const unlocked=LURES.filter(l=>l.unlock(this));
    if(unlocked.length<=1) return this.lure;
    const idx=unlocked.findIndex(l=>l.id===this.lure);
    const next=unlocked[(idx+1)%unlocked.length];
    this.setLure(next.id);
    return this.lure;
  }
  enter(index) {
    if(this.station===index) return;
    this.station=index;
    if(index<0) return;
    for(const f of this.fish) { f.until=0; f.type=-1; }
    this.swim(0);
  }
  reset(mode) {this.mode=mode; this.age=0; this.hint='';}
  steer(delta) {this.x=clamp(this.x+delta);}
  callout(msg) {this.fightCallout=msg; this.fightCalloutAge=1.1;}
  press() {
    if(this.station<0)return;
    switch(this.mode) {
      case 'ready':
        this.reset('aim'); this.held=true; this.x=.5; this.y=this.lure==='jig'?.42:0;
        this.pops=0; this.sound('wind'); break;
      case 'wait':
        if(this.lure==='popper') {
          this.pops++;
          this.popFlash=.45;
          if(this.pops>2) { this.miss('Popped too hard · scared them!'); return; }
          this.sound('splash');
          // Popper pulls the closest visible fish from twice the normal radius!
          if(!this.target) {
            let best=.46;
            for(const f of this.fish) {
              if(!f.visible) continue;
              const d=Math.hypot(this.x-f.x,this.y-f.y);
              if(d<best) { this.target=f; best=d; }
            }
          }
          if(this.target) {
            this.delay=Math.min(this.delay,this.age+.52);
            this.callout('POP · LURED!');
          }
        } else {
          this.miss('Too soon · wait for the dip');
        }
        break;
      case 'bite': {
        this.perfectSet=this.age<=.36;
        this.reset('fight');
        const startLine=(this.precise?.82:1)-(this.perfectSet?.18:0);
        this.line=clamp(startLine,.2,1);
        this.tension=.1; this.origin=this.y;
        this.running=false; this.warned=false; this.nextRun=.82; this.held=true; this.slack=0; this.runs=0;
        this.breaching=0; this.counterWindow=0; this.stunned=0; this.pullDir=0; this.braced=false;
        if(this.perfectSet) this.callout('PERFECT SET!');
        this.sound('set'); break;
      }
      case 'fight':
        this.held=true;
        if(this.counterWindow>0) {
          this.counterWindow=0;
          this.stunned=1.8;
          this.tension=Math.max(0,this.tension-.22);
          this.callout('COUNTER PULL! 2×');
          this.sound('win');
        }
        break;
    }
  }
  release() {
    this.held=false;
    if(this.mode!=='aim')return;
    this.reset('cast'); this.sound('cast'); this.travel=.42+.26*this.y;
    const magBoost=Math.min(.24,((this.book.up?.magnet||1)-1)*.03);
    let best=(this.lure==='jig'?.26:.23)+magBoost;
    for(const f of this.fish) {
      if(!f.visible)continue;
      const d=Math.hypot(this.x-f.x,this.y-f.y);
      const reach=this.lure==='jig'&&f.type>=7?best*1.32:best;
      if(d<reach) { this.target=f; best=d; }
    }
    this.precise=best<.23*.46;
  }
  cancel() {
    this.held=false;
    if(this.mode==='aim')this.reset('ready');
  }
  miss(text) {
    this.reset('miss'); this.hint=text; this.sound('miss'); this.tension=0; this.held=false;
    this.streak=0; this.breaching=0; this.pullDir=0;
    if(this.target)this.target.until=this.time+2.5;
    this.target=null;
  }
  checkOrder(type,mass,tier) {
    const idx=this.book.orders||0;
    const o=orderInfo(idx);
    let done=false;
    if(idx===0) done=true;
    else if(idx===1) done=this.precise || this.perfectSet;
    else if(idx===2) done=this.stamps>=2;
    else if(idx===3) done=type>=7 || this.inFrenzy;
    else if(idx===4) done=this.stamps>=5;
    else if(idx===5) done=type===6;
    else if(idx===6) done=type===12;
    else {
      if(o.spot!==undefined) done=this.station===o.spot;
      else if(o.minStar) done=tier>=o.minStar;
      else if(o.deepOnly) done=type>=7 && type<=11;
      else if(o.streakNeed) done=this.streak>=o.streakNeed;
      else if(o.frenzyOnly) done=this.inFrenzy;
      else if(o.visitorOnly) done=type===5||type===6||type===12;
    }
    if(done) { this.book.orders=idx+1; return o.title; }
    return '';
  }
  land() {
    const {type}=this.target;
    const mass=weigh(type,this.streak,this.precise,this.perfectSet,this.lure==='jig',this.book.tides||1);
    this.target.mass=mass;
    this.streak++;
    this.book.bestStreak=Math.max(this.book.bestStreak||0,this.streak);
    this.book.catches=(this.book.catches||0)+1;
    if(this.precise||this.perfectSet) this.book.cork=true;
    const tier=starTier(type,mass,this.inFrenzy);
    this.lastStar=tier;
    const coinPay=Math.max(4,Math.round(mass*(.45+tier*.25)*(this.inFrenzy?1.5:1)+(type===12?60:0)));
    this.lastCoins=coinPay;
    this.book.coins=(this.book.coins||0)+coinPay;
    if(tier===3) this.book.trophies=(this.book.trophies||0)+1;
    const fresh=!this.book.stamps[this.station],record=mass>this.book.best[type];
    const won=(type===6||type===12)&&!this.book.best[type];
    this.book.best[type]=Math.max(mass,this.book.best[type]);
    this.book.stamps[this.station]=true;
    this.orderJustDone=this.checkOrder(type,mass,tier);
    this.held=false; this.tension=0; this.breaching=0; this.pullDir=0; this.stunned=0;
    this.reset('catch');
    this.hint=type===12?'👑 SALT SOVEREIGN LANDED!'
      :won?'Last light · Moon koi landed!'
      :this.orderJustDone?`Order done · ${this.orderJustDone}`
      :fresh?(this.stamps===2?'Deep jig unlocked!':this.stamps===3?'Braided line · stronger':`New stamp · ${this.stamps} / 5`)
      :this.inFrenzy?`Frenzy haul · ${starText(tier)}`
      :tier===3?'★★★ Trophy catch!'
      :record?'New record'
      :this.streak>=3?`${this.streak}× Hot line · ${starText(tier)}`
      :starText(tier);
    this.sound(won||this.orderJustDone?'end':'win');
    this.onLand(won);
  }
  stepFrenzy(dt) {
    if(this.frenzyTime>0) {
      this.frenzyTime=Math.max(0,this.frenzyTime-dt);
      if(this.frenzyTime===0) {
        this.frenzySpot=-1;
        this.nextFrenzy=this.lure==='moon'?28:this.streak>=3?34:48;
      }
    } else {
      this.nextFrenzy-=dt;
      if(this.nextFrenzy<=0) {
        // Spawn frenzy at a spot (preferring a spot the player isn't already standing at to encourage exploring!)
        const others=[0,1,2,3,4].filter(i=>i!==this.station);
        this.frenzySpot=others[Math.floor(Math.random()*others.length)];
        this.frenzyTime=45;
      }
    }
  }
  swim(dt) {
    for(let i=0;i<this.fish.length;i++) {
      const f=this.fish[i];
      if(f===this.target) {
        f.visible=this.mode!=='catch';
        if(this.mode==='cast'||this.mode==='wait') {
          const blend=1-Math.exp(-dt*(this.mode==='cast'?1.1:4.8));
          f.direction=this.x>f.x?1:-1;
          f.x=mix(f.x,this.x,blend); f.y=mix(f.y,this.y,blend);
        } else {f.x=this.x;f.y=this.y;}
        continue;
      }
      const type=i<2?this.station:i===2?7+this.station:this.sovereignReady?12:this.koi?6:5;
      if(f.type!==type) {f.type=type;f.mass=weigh(type,0,false);}
      const deepShown=i!==2 || this.inFrenzy || this.lure==='jig' || this.hasMoonLure || ((this.time+this.station*17)%36 < 26);
      f.visible=f.until<=this.time && (i<2 || (i===2 && deepShown) || (i===3 && this.visitor));
      const angle=f.phase+this.time*f.speed*(this.inFrenzy?1.22:1);
      f.x=.5+(.39-i*.031)*Math.sin(angle);
      f.y=f.lane+.028*Math.sin(this.time*.91+f.phase);
      f.direction=Math.cos(angle)>0?1:-1;
    }
  }
  fight(dt,axis) {
    const f=species[this.target.type];
    this.slack=this.held?0:this.slack+dt;
    if(this.slack>=4.2)return this.miss('Line went slack');

    if(this.stunned>0) this.stunned=Math.max(0,this.stunned-dt);
    if(this.counterWindow>0) this.counterWindow=Math.max(0,this.counterWindow-dt);

    // Active Breach jump phase (for Breachers & Boss)
    if(this.breaching>0) {
      this.breaching=Math.max(0,this.breaching-dt);
      if(this.breaching===0) {
        this.counterWindow=.55;
        this.callout('TAP TO COUNTER!');
        this.sound('splash');
      }
    }

    if(this.age>=this.nextRun && this.stunned<=0) {
      this.running=!this.running;
      if(this.running) {
        this.runs++;
        this.nextRun+=f.run;
        this.sound('run');
        if((f.style==='breach' || (f.style==='boss'&&this.runs%2===1)) && this.runs>=1) {
          this.breaching=.72;
          this.pullDir=0;
          this.callout('JUMP · RELEASE!');
        } else if(f.style==='tug' || (f.style==='boss'&&this.runs%2===0)) {
          this.pullDir=this.runs%2?1:-1;
          this.callout(this.pullDir>0?'PULLING RIGHT · STEER ←':'PULLING LEFT · STEER →');
        } else {
          this.pullDir=0;
        }
      } else {
        this.pullDir=0;
        this.nextRun+=this.target.type===6&&this.runs%2?.36:f.rest;
      }
    }

    // Check directional bracing against Deep Tuggers
    this.braced=this.running && this.pullDir!==0 && Math.sign(axis)===-this.pullDir && Math.abs(axis)>.18;

    const tideHard=1+Math.min(.5,(Math.max(1,this.book.tides||1)-1)*.07);
    let load=this.running&&this.stunned<=0?f.load*tideHard:0;
    if(this.breaching>0) load*=1.55;
    if(this.braced) load*=.48;

    const upLine=1+((this.book.up?.line||1)-1)*.1;
    const upReel=1+((this.book.up?.reel||1)-1)*.12;
    const strength=(this.hasBraided?1.2:1)*upLine;
    const reelSpeed=(this.hasBrass?1.22:1)*upReel*(this.stunned>0?2.05:1)*(this.braced?1.35:1);

    this.tension=clamp(this.tension+dt*(this.held?(.24+load)/strength:-1.05));
    if(this.tension>=.55&&!this.warned) {this.warned=true;this.sound('strain');}
    else if(this.tension<.23)this.warned=false;
    if(this.tension>=1)return this.miss('Line snapped · ease on red');

    if(this.held) this.line-=dt*reelSpeed*(this.running&&this.stunned<=0?.3:1)/f.effort;
    else this.line=Math.min(1,this.line+dt*(this.running&&this.breaching<=0?.068:.02));

    this.y=mix(.035,this.origin,this.line)+.018*Math.sin(this.age*13);
    const tugShift=this.pullDir?(this.pullDir*.38):0;
    this.steer(dt*((.5-this.x)*.65+tugShift+Math.sin(this.age*4.4)*(this.running?.55:.12)+axis*.45));
    if(this.line<=0)this.land();
  }
  step(dt,axis) {
    this.age+=dt; this.time+=dt;
    if(this.popFlash>0) this.popFlash=Math.max(0,this.popFlash-dt);
    if(this.fightCalloutAge>0) this.fightCalloutAge=Math.max(0,this.fightCalloutAge-dt);
    this.stepFrenzy(dt);
    if(this.station<0)return;
    const f=this.target;
    switch(this.mode) {
      case 'aim':
        this.steer(axis*dt/1.32);
        this.y=1-Math.abs(1-this.age/1.53%2);break;
      case 'cast':
        if(this.age>=this.travel) {
          this.reset('wait'); this.sound('splash');
          const baseDelay=this.inFrenzy?.55:(this.precise?.85:1.48);
          this.delay=baseDelay+Math.random()*.42;
        }
        break;
      case 'wait':
        if(!f && this.age>(this.lure==='popper'?2.4:1.3))this.miss('Cast closer to a shadow');
        else if(f && this.age>=this.delay) {this.reset('bite');this.sound('bite');}
        break;
      case 'bite': {
        const upMag=1+Math.min(.85,((this.book.up?.magnet||1)-1)*.08);
        const win=species[f.type].window*(this.lure==='cork'?1.18:1)*(this.hasCork?1.2:1)*upMag;
        if(this.age>win)this.miss('Got away · hold on the dip');
        break;
      }
      case 'fight': this.fight(dt,axis);break;
      case 'catch':
        if(this.age>2.4) {
          f.until=this.time+2.6;f.mass=weigh(f.type,0,false);
          this.target=null;this.reset('ready');
        }
        break;
      case 'miss': if(this.age>1.15)this.reset('ready');break;
    }
    this.swim(dt);
  }
}
