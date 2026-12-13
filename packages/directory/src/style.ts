import { ochre, rock } from './brand.js';

export const CSS = `
@font-face{
  font-family:Spectral;font-style:normal;font-weight:600;font-display:swap;
  src:url(/assets/spectral.woff2) format('woff2')
}
:root{
  color-scheme:dark;--ground:${rock};--sand:#fff1d9;--muted:#decbba;--ochre:${ochre};--sun:#ffda90;
  --line:#ffcf9536;--serif:Spectral,Georgia,serif;--gap:clamp(20px,5vw,86px);
  font:16px/1.5 system-ui,sans-serif;color:var(--sand);background:#110e10;scroll-padding:18px
}
*{box-sizing:border-box}
[hidden]{display:none!important}
body,h1,h2,p,ul,figure,dl,dd{margin:0}
body{overflow-wrap:anywhere;isolation:isolate;min-height:100vh;overflow-x:clip}
ul{list-style:none;padding:0}
a{color:inherit;text-decoration:none}
a:hover,button:hover{color:white}
button,input,kbd{color:inherit;font:inherit}
button,input{border:0;background:none;padding:0}
button{cursor:pointer}
svg{width:1.3em;height:1.3em;flex:none;display:block}
img{display:block;object-fit:cover;width:100%;height:100%}
:focus-visible{outline:2px solid var(--sun);outline-offset:5px}
.sr,.skip:not(:focus){position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
.skip:focus{position:fixed;z-index:5;top:8px;left:8px;background:var(--ground);padding:12px}
h1,h2{font:600 clamp(28px,2.7vw,39px)/1.12 var(--serif);letter-spacing:-.032em;text-wrap:balance}
h1,#results h2{font-size:clamp(40px,4.6vw,72px)}
p{color:var(--muted);text-wrap:pretty}
strong{color:var(--sand);font-weight:600}

/* The wall and the older paintings share coordinates. */
.wall,body::before{position:absolute;inset:0 0 auto;z-index:-1;pointer-events:none}
body::before{content:'';height:100%;background:url(/assets/grain.webp);opacity:.054}
.wall{height:clamp(736px,58vw,950px);max-width:1800px;margin:auto;background:radial-gradient(ellipse 42% 26% at 50% 70%,#1d100eeb,#1d100eb0 40%,transparent),url(/assets/wall.webp) center/100% 100%}
.wall::before,.torch{content:'';position:absolute;inset:0;background:url(/assets/traces.webp) center/100% 100%;mix-blend-mode:screen;opacity:.34}
.torch{opacity:.9;mask-image:radial-gradient(circle 230px at var(--x,50%) var(--y,50%),black,transparent);background-color:#fc801214}
body:not(:has(.feature-media)) .wall{opacity:.54}
header,main{width:min(calc(100% - var(--gap) * 2),1350px);margin:auto}
header{display:grid;grid-template-columns:1fr auto 1fr;align-items:center;min-height:94px;gap:14px;padding-top:env(safe-area-inset-top)}
.brand,nav a,.button,.search,.more,.row h2 a,.crumb,.actions,.app,.player-bar button,.install h2,.heading h1,.tags{display:flex;align-items:center;gap:10px}
.brand{width:fit-content}
.brand svg:first-child{color:var(--ochre);width:48px;height:48px}
.brand svg+svg{width:120px;height:auto}
nav{display:flex;gap:clamp(18px,2.6vw,54px);align-items:center}
nav a{font-size:16px;font-weight:550;min-height:46px;color:var(--muted);position:relative;gap:9px;white-space:nowrap}
nav svg{width:23px;height:23px}
nav a:hover,.categories a:hover,nav [aria-current]{color:var(--sun)}
nav [aria-current]::after{content:'';position:absolute;bottom:1px;height:3px;left:6%;right:5%;background:var(--ochre);clip-path:polygon(0 41%,76% 0,100% 44%,47% 100%,8% 87%)}
.search{justify-self:end;position:relative;color:var(--muted);width:min(17vw,224px);height:44px;border-bottom:1px solid #ffdc976b;font-size:15px;cursor:text}
.search:hover,.search:focus-within{color:var(--sun);border-color:currentColor}
.search input{outline:none;min-width:0;width:100%;height:100%;color:var(--sand)}
.search input::placeholder{color:var(--muted)}
kbd{font:14px/20px system-ui;color:var(--muted);text-align:center;min-width:21px}
.search:focus-within kbd{display:none}
main{padding-bottom:max(84px,env(safe-area-inset-bottom))}
.heading:not(:empty,:has(.sr)),#results h2{text-align:center;margin:clamp(24px,4vw,70px) auto 34px}
.heading h1{justify-content:center;gap:18px}
.heading h1 svg,.install svg,.row h2 svg{color:var(--ochre);width:1em;height:1em}
.heading .crumb{margin:0 auto 12px}
main:has(#results:not([hidden])) .heading{display:none}
.crumb,.more,.app,.tags{font-weight:580;font-size:15px;color:var(--ochre)}
.crumb,.more,.app{min-height:44px;width:fit-content;gap:8px}
.button{display:inline-flex;justify-content:center;min-height:46px;font-weight:620;padding:0 18px;border-bottom:1px solid var(--ochre)}
.primary{
  position:relative;isolation:isolate;min-width:158px;min-height:55px;padding:4px 30px;
  color:#2d160b;font-size:19px;font-weight:740;border:0;gap:12px;filter:drop-shadow(0 5px 8px #17080499)
}
.primary::before,.primary::after{content:'';position:absolute;inset:0;z-index:-1;clip-path:polygon(1% 43%,9% 9%,37% 1%,81% 3%,92% 9%,100% 49%,93% 86%,80% 97%,21% 100%,7% 90%,0 60%)}
.primary::before{background:#a6571d;transform:translateY(3px)}
.primary::after{background:linear-gradient(165deg,#ffe4a0,#ffb555 64%,#ed9146);border-block:3px solid #ffdb86}
.primary svg{width:18px;height:18px}
.primary:hover{color:#1b100d;filter:brightness(1.13) drop-shadow(0 0 16px #fc822661)}
.primary:active{transform:translateY(2px)}
.portal{display:block;position:relative}
.cover{display:grid;place-items:center;position:relative;overflow:hidden;aspect-ratio:16/9;width:100%;color:var(--ochre)}
.cover>span{display:grid;place-items:center;width:100%;height:100%;font:600 clamp(32px,5vw,80px)/1 var(--serif);background:radial-gradient(ellipse,#783c22,#281811)}
.cover img{position:absolute;inset:0}
.cover [data-game-icon]{object-fit:contain;padding:8%;background:#241c18}
.cover:has(img:not([hidden]))>span{visibility:hidden}

/* One skylight, on both sides of the detail link. */
.feature,.game{text-align:center;position:relative}
.feature-media{display:block;position:relative;margin:-18px auto 0;width:min(74vw,1050px);aspect-ratio:2.33}
.feature-media .portal{height:100%;background:url(/assets/threshold.webp) center/100% 100%}
.feature-media .cover{height:100%;aspect-ratio:auto;mask:url(/assets/opening.webp) center/100% 100%}
.feature-media .cover::after{content:'';position:absolute;inset:0;background:linear-gradient(transparent 46%,#170d0a8c 70%,#1b0d0bfa 94%)}
.feature-body,.game-head{position:relative;margin:max(-130px,-9.6vw) auto 0;text-shadow:0 2px 6px #100906,0 1px 14px #100906;pointer-events:none}
.feature-body a,.game-head :is(a,button){pointer-events:auto}
.label,.tags{text-transform:uppercase;letter-spacing:.2em;font-weight:750;font-size:12px;color:var(--sun);justify-content:center}
.label,.tags,.row-head{display:flex;align-items:center;gap:14px}
.label::before,.label::after{content:'';height:3px;width:60px;background:currentColor;clip-path:polygon(0 58%,80% 0,100% 35%,93% 100%)}
.label::after{transform:scaleX(-1)}
.feature h2,.game-head h1{font-size:clamp(48px,5.7vw,84px);line-height:1.04;letter-spacing:-.048em;margin:4px 0 10px}
.feature h2+p,.game-desc{font-size:clamp(16px,1.3vw,19px);color:#fff1da;max-width:62ch;margin:auto;text-wrap:balance}
.feature .primary,.actions [data-launch]{
  min-width:0;width:104px;height:104px;background:url(/assets/seal.webp) center/contain no-repeat;
  flex-direction:column;gap:1px;padding:0 0 1px;text-shadow:none;border-radius:50%;font:600 19px/1.1 var(--serif)
}
.feature .primary{margin-top:12px}
.feature .primary::before,.feature .primary::after,[data-launch]::before,[data-launch]::after{display:none}
.primary svg{width:24px;height:24px}
.warning{color:#ffcca2}

/* Gait and travel are independent: hold each drawing, move the group. */
.crossing{position:relative;overflow:hidden;pointer-events:none;margin:-116px auto 0;mask-image:linear-gradient(90deg,transparent,#000 5% 95%,transparent);z-index:-1}
.procession{position:relative;aspect-ratio:7.8;min-height:132px}
.herd{position:absolute;inset:0}
.herd+.herd{left:100%;right:-100%}
.herd i{
  position:absolute;display:block;aspect-ratio:134/112;width:var(--size);background:linear-gradient(145deg,#ffc170,#e86b29);
  mask:url(/assets/herd.webp) calc(var(--pose) * 100% / 7) var(--y,0%) / 800% 200% repeat-x luminance
}
.herd i:nth-child(1){--size:13%;--y:100%;--pose:7;left:1%;bottom:10%}
.herd i:nth-child(2){--size:9%;--pose:2;left:17%;bottom:35%;opacity:.65}
.herd i:nth-child(3){--size:13%;--pose:0;left:23%;bottom:3%}
.herd i:nth-child(4){--size:8%;--pose:6;left:36%;bottom:12%}
.herd i:nth-child(5){--size:12%;--pose:1;left:57%;bottom:7%}
.herd i:nth-child(6){--size:9%;--pose:5;left:69%;bottom:30%;opacity:.68}
.herd i:nth-child(7){--size:15%;--pose:7;left:81%;bottom:9%}
@keyframes run{from{transform:translateX(-100%)}to{transform:none}}
@keyframes stride{to{mask-position:calc((var(--pose) + 8) * 100% / 7) var(--y,0%)}}
@media(prefers-reduced-motion:no-preference){
  .procession{animation:run 4.8s linear both}
  .herd i{animation:stride .6s steps(8) 8}
  .card .cover img,.gallery a,.feature-media img{transition:transform .35s ease}
  .card:hover img,.gallery a:hover,.feature-media:hover img{transform:scale(1.045)}
}
@media(prefers-reduced-motion:reduce){.torch,.herd+.herd{display:none}}

/* Smaller openings follow a seam through the rock. */
.row{position:relative;max-width:1150px;margin:50px auto 0}
.feature+.row{margin-top:16px}
.row-head{margin-bottom:20px;gap:22px}
.row-head::after{content:'';flex:1;height:4px;background:var(--line);clip-path:polygon(0 39%,24% 0,36% 41%,78% 27%,100% 45%,70% 76%,44% 64%,25% 94%)}
.more{order:1}
.row h2 svg:last-child{width:20px}
.grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:36px 20px;max-width:1150px;margin:auto}
.card{display:block;text-align:center}
.card .portal{filter:drop-shadow(0 4px 8px #0e080695)}
.card .cover{aspect-ratio:1.83;clip-path:polygon(0 41%,8% 10%,39% 2%,72% 4%,94% 13%,100% 44%,95% 78%,82% 94%,48% 97%,26% 95%,6% 82%)}
li:nth-child(even) .card .cover{clip-path:polygon(1% 24%,19% 7%,63% 2%,91% 9%,100% 38%,96% 74%,73% 98%,19% 92%,6% 77%)}
.card strong{display:block;font:600 clamp(19px,1.9vw,26px)/1.25 var(--serif);margin:10px 0 0;letter-spacing:-.024em;text-shadow:0 2px 5px #160a08}
.card:hover strong,.card:focus-visible strong,.row h2 a:hover{color:var(--sun)}
.card:hover .portal,.card:focus-visible .portal,.gallery a:hover{filter:brightness(1.14)}
.categories{max-width:880px;margin:auto;display:grid;gap:0 54px;grid-template-columns:1fr 1fr}
.categories a{display:flex;align-items:center;gap:16px;padding:24px 6px;font:600 26px/1.3 var(--serif);letter-spacing:-.02em;border-bottom:1px solid var(--line)}
.categories svg:first-child{color:var(--ochre);width:36px;height:36px}
.categories svg:last-child{margin-left:auto;color:var(--muted);width:18px}
#library{text-align:center}
#library>p{margin-bottom:20px}
#library .button{margin-top:15px}
#library li:first-child{grid-column:span 2;grid-row:span 2}
#library li:first-child strong{font-size:30px}
.install,.guide,.releases,.address,dl{max-width:720px;margin:44px auto 0}
.install p,.guide p,.address a{display:block;margin-top:12px}
.install h2,.guide h2,.address h2,.releases h2{font-size:26px}
.guide h2:not(:first-child){margin-top:36px}
pre{white-space:pre-wrap;overflow-wrap:anywhere;padding:16px 20px;font-size:14px;line-height:1.8;background:#100d0b99;border-left:2px solid #fcb56a87}
.state,.missing{display:grid;text-align:center;justify-items:center;align-content:center;gap:18px;min-height:26vh;isolation:isolate}
.missing{min-height:70vh}
.state p,.missing p{color:var(--sand);font-size:18px;text-wrap:balance}
.state svg,.missing svg{width:88px;height:88px;color:var(--ochre);filter:drop-shadow(0 3px 1px #080501) drop-shadow(0 0 26px #ff741665)}
.missing svg{width:128px;height:128px}
.missing h1{font-size:80px}
.missing .button{margin-top:12px}
.tags,.actions,.gallery,.lightbox-bar,.lightbox-nav{display:flex;gap:14px;align-items:center;flex-wrap:wrap}
.tags{gap:4px 18px}
.tag{padding-block:5px;text-decoration:underline;text-underline-offset:5px;text-decoration-color:#ffb56190}
.tag:hover{text-decoration-color:currentColor}
.actions{justify-content:center;gap:12px 24px;margin-block:24px;text-shadow:none}
.app{gap:6px}
.app svg{width:16px}
dl{display:grid;grid-template-columns:auto minmax(0,1fr);gap:10px 20px;font-size:15px;padding-top:24px;border-top:1px solid var(--line);text-align:left}
dt,th{color:var(--muted);font-weight:450}
dd a,td a,.address a{color:var(--ochre)}
.gallery{justify-content:center;margin:36px auto 0;gap:16px}
.gallery a{display:block;width:clamp(96px,14vw,200px)}
.gallery img{aspect-ratio:16/9;height:auto;clip-path:polygon(1% 6%,94% 0,100% 10%,98% 99%,4% 96%,0 87%)}
table{width:100%;text-align:left;margin-top:14px;font-size:15px;border-collapse:collapse;font-variant-numeric:tabular-nums}
th,td{padding:9px 12px 9px 0}
td{border-top:1px solid var(--line)}
th:last-child,td:last-child{text-align:right;padding-right:0}
html:has(dialog[open]){overflow:hidden}
dialog{border:0;padding:0;color:inherit;background:var(--ground)}
dialog::backdrop{background:#0d0b09f5}
.lightbox{width:min(94vw,1300px)}
.lightbox img{height:auto;max-height:76dvh;object-fit:contain}
.lightbox-bar{justify-content:space-between;padding:14px}
.player{height:100%;width:100%;max-width:none;max-height:none;margin:0;overflow:hidden}
.player::backdrop{background:transparent}
.fly-through{position:absolute;pointer-events:none;z-index:2}
.viewport{display:grid;grid-template-rows:auto minmax(0,1fr);height:100%;background:#090808}
.player-bar{display:grid;grid-template-columns:1fr minmax(0,2fr) 1fr;align-items:center;padding:env(safe-area-inset-top) max(16px,env(safe-area-inset-right)) 0 max(16px,env(safe-area-inset-left));color:var(--muted);font-size:14px}
.player-bar button{min-height:48px;justify-self:start;font-weight:540}
.player-bar button:hover{color:var(--sun)}
.player-bar [data-fullscreen]{justify-self:end}
.player-bar strong{text-align:center;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.stage{position:relative}
.stage iframe,.stage [role=status]{position:absolute;inset:0;border:0;width:100%;height:100%}
.stage [role=status]{z-index:1;background:#090808;display:grid;place-items:center;pointer-events:none}

@media(max-width:1060px){
  :root{--gap:3vw}.brand svg+svg{width:96px}.brand svg:first-child{width:37px;height:37px}
  nav{gap:16px}nav a{font-size:14px;gap:6px}nav svg{width:20px;height:20px}kbd{display:none}
  .grid{gap:28px 14px}.feature-media{width:80vw;aspect-ratio:2.12}
}
@media(max-width:875px){
  :root{--gap:5vw}
  header{grid-template-columns:1fr auto;padding-top:max(14px,env(safe-area-inset-top));gap:7px;margin-bottom:16px}
  nav{grid-column:1/-1;grid-row:2;justify-content:space-around}
  .search{width:min(42vw,260px);font-size:16px}
  .feature-media{margin:0 calc(-1 * var(--gap));width:100vw;aspect-ratio:1.9}
  .feature-body,.game-head{margin-top:-13vw}
  .grid{grid-template-columns:repeat(3,minmax(0,1fr))}
  .categories{gap:0 20px}.categories a{font-size:21px}
}
@media(max-width:640px){
  nav{justify-content:space-between;gap:6px}nav a{font-size:12px;gap:3px;flex-direction:column;justify-content:center;min-height:57px}nav svg{width:24px;height:24px}
  .brand{gap:7px}.search{height:40px;gap:6px}
  .wall{height:702px;background-size:177% 116%,auto 80%;background-position:center top;background-repeat:no-repeat}
  .wall::before,.torch{background-size:100% 55%;background-position:center 73%;opacity:.18;background-repeat:no-repeat}
  .feature-media{aspect-ratio:1.54;margin-top:-8px}
  .feature-body,.game-head{margin-top:-14vw}
  .feature h2,.game-head h1{margin-top:6px}.label,.tags{font-size:11px}
  .feature h2+p,.game-desc{font-size:15px;line-height:1.48}
  .primary{min-width:142px;min-height:52px;font-size:18px}
  .feature .primary,.actions [data-launch]{width:90px;height:90px;margin-top:8px;font-size:17px}
  .primary svg{width:20px;height:20px}
  .crossing{margin:-87px calc(-1 * var(--gap)) 0}
  .procession{min-height:102px;aspect-ratio:5.2}
  .herd i:nth-child(1){--size:21%;left:0;bottom:28%}
  .herd i:nth-child(2),.herd i:nth-child(6){display:none}
  .herd i:nth-child(3){--size:22%;left:17%;bottom:6%}
  .herd i:nth-child(4){--size:10%;left:63%;bottom:5%}
  .herd i:nth-child(5){--size:19%;left:64%;bottom:28%}
  .herd i:nth-child(7){--size:21%;left:80%;bottom:7%}
  .row{margin-top:34px}.feature+.row{margin-top:10px}.row-head{gap:14px;margin-bottom:14px}
  .grid{grid-template-columns:repeat(2,minmax(0,1fr));gap:22px 10px}.card strong{margin-top:6px}
  .categories{grid-template-columns:1fr}.categories a{padding:17px 4px}
  .gallery{gap:8px;margin-top:24px}.gallery a{width:28vw}.actions{margin-block:20px;gap:16px}
  #library li:first-child{grid-row:auto}#library li:first-child strong{font-size:24px}
  table{font-size:13px}th,td{padding-right:6px}.lightbox-bar,.lightbox-nav{gap:8px;padding:4px}.lightbox .button{padding-inline:10px;font-size:14px}
  .player-bar [data-fullscreen] span{position:absolute;clip-path:inset(50%);width:1px;overflow:hidden}.player-bar [data-fullscreen]{padding-left:20px}.player-bar button{gap:6px}
}
@media(max-width:360px){:root{--gap:12px}.search{width:46vw;gap:4px}.brand svg+svg{width:76px}nav a{font-size:11px}}
@media(scripting:none){.search,#library{display:none}}
@media(scripting:enabled){#library[aria-busy]~.install{display:none}}
`;