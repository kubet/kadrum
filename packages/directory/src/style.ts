import { ochre, rock } from './brand.js';

export const CSS = `
@font-face{
  font-family:Spectral;font-style:normal;font-weight:600;font-display:optional;
  src:url(/assets/spectral.woff2) format('woff2')
}
:root{
  color-scheme:dark;--ground:${rock};--sand:#fff1d9;--muted:#cbbba9;--ochre:${ochre};--sun:#ffca7b;
  --line:#ffcf9529;--serif:Spectral,Georgia,serif;--rail:220px;--gap:clamp(32px,4vw,70px);
  --rock:url(/assets/basalt.webp);--grain:url(/assets/grain.webp);--herd:url(/assets/herd.webp);
  font:16px/1.5 system-ui,sans-serif;color:var(--sand);background:#141110;scroll-padding:16px
}
*{box-sizing:border-box}
[hidden]{display:none!important}
body,h1,h2,p,ul,figure,dl,dd{margin:0}
body{padding-left:var(--rail);overflow-wrap:anywhere;isolation:isolate}
body::before,body::after{content:'';position:fixed;inset:0;pointer-events:none;z-index:-1}
body::before{background:radial-gradient(ellipse at 60% -20%,#562d1485,transparent 70%),radial-gradient(ellipse at 100% 80%,#37201342,transparent 50%)}
body::after{background:var(--grain);opacity:.054}
main::before{
  content:'';position:fixed;inset:auto 0 0 auto;z-index:-1;pointer-events:none;width:min(56vw,650px);height:min(50vh,420px);
  background:var(--rock) 30% 42%/auto 140%;mask-image:radial-gradient(ellipse at bottom right,#0009,transparent 71%)
}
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
h1,h2{font:600 1.75rem/1.15 var(--serif);letter-spacing:-.032em;text-wrap:balance}
h1{font-size:clamp(34px,3vw,48px)}
p{color:var(--muted);text-wrap:pretty}
strong{color:var(--sand);font-weight:600}
header{
  position:fixed;inset:0 auto 0 0;width:var(--rail);padding:0 16px;overflow:auto;isolation:isolate;
  background:#100e0ded;border-right:1px solid var(--line)
}
.brand,nav a,.button,.search,.more,.row h2 a,.crumb,.actions,.app,.player-bar button,.install h2,.heading h1{display:flex;align-items:center;gap:10px}
.brand{height:100px;padding-inline:8px;filter:drop-shadow(0 2px 1px #0d0703)}
.brand svg:first-child{color:var(--ochre);width:46px;height:46px;filter:drop-shadow(0 0 10px #ff8c2655)}
.brand svg+svg{width:111px;height:auto}
nav{display:grid;gap:7px;margin-top:12px}
nav a{font-size:16px;font-weight:540;gap:15px;padding:13px 15px;color:var(--muted);border-radius:8px;position:relative}
nav svg{width:24px;height:24px}
nav a:hover,.categories a:hover{color:var(--sun);background:#ffbf690c}
nav [aria-current]{color:var(--sun);background:#ffa1441c}
nav [aria-current]::before{content:'';position:absolute;left:0;height:54%;width:3px;background:var(--ochre);border-radius:2px}
.heading h1 svg,.install svg{color:var(--ochre);width:1em;height:1em}
@media(min-width:901px) and (min-height:600px){
  header::before,header::after{content:'';position:absolute;inset:auto 0 0;z-index:-1;pointer-events:none}
  header::before{
    height:min(64%,490px);background:radial-gradient(ellipse at 0 80%,#df621735,transparent 70%),var(--rock) 15% 50%/auto 115%;
    mask-image:linear-gradient(transparent,#000 73%)
  }
  header::after{aspect-ratio:10/11;bottom:9%;background:var(--herd) 0 0/800% 100%;mix-blend-mode:screen}
}
main{max-width:1480px;margin:auto;padding:0 var(--gap) 80px}
.top{min-height:100px;display:flex;align-items:center;justify-content:space-between;gap:16px;padding:24px 0}
.heading{display:grid;gap:12px}
.crumb,.more,.app,.tags{font-weight:560;font-size:15px;color:var(--ochre)}
.crumb,.more,.app{min-height:42px;width:fit-content;gap:8px}
.search{
  position:relative;z-index:1;
  color:var(--muted);width:min(32vw,310px);padding:0 12px 0 16px;height:44px;flex:none;
  border:1px solid #ffd29e38;background:#0d0a0873;border-radius:25px;font-size:15px;cursor:text
}
.search:hover{border-color:#ffd29e77}
.search:focus-within{color:var(--sun);border-color:var(--ochre);box-shadow:0 0 0 3px #ffb56121}
.search input{outline:none;min-width:0;width:100%;color:var(--sand);height:100%}
.search input::placeholder{color:var(--muted)}
kbd{font:13px/20px system-ui;color:var(--muted);text-align:center;min-width:21px;border:1px solid var(--line);border-radius:5px}
.search:focus-within kbd{display:none}
.button{display:inline-flex;justify-content:center;min-height:44px;font-weight:620;padding:0 18px;border-radius:7px;background:#ffffff0b;border:1px solid var(--line)}
.button:hover{background:#ffffff17}
.primary{
  color:#291508;padding-inline:35px;min-height:50px;font-size:18px;font-weight:700;border:none;
  background:#ffb75d;box-shadow:inset 0 1px #ffda95,0 2px 0 #b46529,0 5px 25px #e9711326
}
.primary:hover{color:#251300;background:#ffca76;box-shadow:0 2px 0 #bb722a,0 5px 26px #e9711338}
.primary:active{transform:translateY(2px);box-shadow:none}
.primary svg{width:17px;height:17px}
.portal{display:block;position:relative}
.cover{display:grid;place-items:center;position:relative;overflow:hidden;aspect-ratio:16/9;width:100%;color:var(--ochre)}
.cover>span{display:grid;place-items:center;width:100%;height:100%;font:600 clamp(32px,5vw,80px)/1 var(--serif);background:#35261c}
.cover img{position:absolute;inset:0}
.cover [data-game-icon]{object-fit:contain;padding:8%;background:#241c18}
.cover:has(img:not([hidden]))>span{visibility:hidden}

/* The aperture and the sunlit fracture share an edge. */
.feature{isolation:isolate;position:relative;display:flex;align-items:center;min-height:clamp(345px,29vw,510px)}
.feature-media{
  position:absolute;inset:-3% calc(-.82 * var(--gap)) -6% 32%;z-index:-1;max-height:560px;margin-block:auto;
}
.feature .portal{
  height:100%;background:url(/assets/threshold.webp) center/100% 100%
}
.feature .cover{height:100%;aspect-ratio:auto;mask:url(/assets/opening.webp) center/100% 100%}
.feature [data-cover]{object-position:50% 57%;transform:scale(1.13)}
.feature-media::before,.feature-media::after{content:'';position:absolute;pointer-events:none}
.feature-media::before{
  inset:-22% 0 -22% -31%;z-index:-1;background:var(--rock) center/cover;
  mask-image:radial-gradient(ellipse 52% 50% at 63% 50%,#000 55%,transparent)
}
.feature-media::after{
  inset:-20% 0 -18% -35%;z-index:-1;background:radial-gradient(ellipse 48% 49% at 60% 50%,#ffc56875,#fa7c2036 68%,transparent)
}
.feature .portal::after{
  content:'';position:absolute;top:78%;left:5%;width:2px;height:2px;border-radius:50%;pointer-events:none;
  color:#ffc373;box-shadow:-42px -26px 1px,-54px 27px 2px,-24px 12px 0 -.5px,-4px 57px 1px,52px 63px 2px,
    -33px 72px 1px #ff9740,-77px 51px 0 -.5px,-85px -6px 1px,-15px -102px 2px,14px -45px 1px,5px 16px 3px
}
.feature-body{width:36%;padding:26px 0}
.label,.tags{text-transform:uppercase;letter-spacing:.17em;font-weight:690;font-size:12px;color:var(--ochre)}
.feature h2{font-size:clamp(39px,4.35vw,76px);line-height:1.04;letter-spacing:-.05em;margin:12px 0 16px}
.feature-body h2+p{font-size:clamp(16px,1.3vw,20px);color:#e0d1bf;max-width:min(32ch,94%);line-height:1.6}
.feature .primary{margin-top:26px}
.row,.releases,.address,.install{margin-top:36px}
.row-head{display:flex;align-items:center;justify-content:space-between;min-height:42px;margin-bottom:10px}
.row h2 svg{width:18px;color:var(--ochre)}
.row h2 svg:first-child{width:1em}
.grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:26px 18px}
@media(min-width:701px){.row .grid:has(>li:nth-child(4)){grid-template-columns:repeat(4,minmax(0,1fr))}}
.card{display:block;border-radius:10px}
.card .cover,.game .cover{mask:url(/assets/window.webp) center/100% 100%}
.card [data-cover]{transform:translateY(-4%) scale(1.3)}
.game [data-cover]{transform:scale(1.16)}
.card .portal::after,.game .portal::after{content:'';position:absolute;inset:0;background:url(/assets/sill.webp) center/100% 100%}
.card strong{display:block;font-size:17px;line-height:1.35;margin:9px 5px 0;letter-spacing:-.012em}
.card:hover strong,.card:focus-visible strong,.row h2 a:hover{color:var(--sun)}
.card:hover .portal,.card:focus-visible .portal,.gallery a:hover{filter:brightness(1.17)}
.warning{color:#f7b68b}
.categories{display:grid;gap:0 36px;grid-template-columns:repeat(3,minmax(0,1fr))}
.categories a{
  display:flex;align-items:center;gap:16px;padding:24px 6px;font:600 23px/1.3 var(--serif);letter-spacing:-.02em;
  border-bottom:1px solid var(--line)
}
.categories svg:first-child{color:var(--ochre);width:32px;height:32px}
.categories svg:last-child{margin-left:auto;color:var(--muted);width:18px}
#results h2,#library>p{margin-bottom:20px}
#library .button{margin:20px 5px 0}
#library li:first-child{grid-column:span 2;grid-row:span 2}
#library li:first-child strong{font:600 28px/1.25 var(--serif);letter-spacing:-.03em}
.install,.guide{max-width:66ch}
.install p,.guide p,.address a{display:block;margin-top:12px}
.install h2,.guide h2,.address h2,.releases h2{font-size:24px}
.guide h2:not(:first-child){margin-top:36px}
pre{white-space:pre-wrap;overflow-wrap:anywhere;padding:16px 20px;font-size:14px;line-height:1.8;background:#100d0b99;border-left:2px solid #fcb56a87}
.state,.missing{display:grid;text-align:center;justify-items:center;align-content:center;gap:18px;min-height:40vh;isolation:isolate}
.missing{min-height:66vh}
.state::before,.missing::before{
  content:'';grid-area:1/1;width:100%;height:100%;align-self:center;z-index:-1;pointer-events:none;
  background:radial-gradient(ellipse 45% 50%,#e76f2552,transparent),var(--rock) center/860px 204px;
  mask-image:radial-gradient(ellipse 50% 49%,black,transparent);transform:scaleY(3)
}
.state p,.missing p{color:var(--sand);font-size:17px;text-wrap:balance}
.state svg,.missing svg{
  grid-area:1/1;width:88px;height:88px;color:var(--ochre);overflow:visible;
  filter:drop-shadow(0 3px 1px #080501) drop-shadow(0 0 26px #ff741665)
}
.missing svg{width:120px;height:120px}
.missing h1{font-size:64px}
.missing .button{margin-top:12px}
.game{display:grid;grid-template-columns:minmax(0,1.8fr) minmax(320px,1fr);gap:var(--gap)}
.game-head h1{margin:12px 0 16px;font-size:clamp(36px,3.55vw,56px);line-height:1.06}
.tags,.actions,.gallery,.lightbox-bar,.lightbox-nav{display:flex;gap:14px;align-items:center;flex-wrap:wrap}
.tags{gap:4px 18px}
.tag{padding-block:5px;text-decoration:underline;text-underline-offset:5px;text-decoration-color:#ffb56160}
.tag:hover{text-decoration-color:currentColor}
.game-desc{font-size:17px;line-height:1.6}
.actions{gap:12px 22px;margin-block:26px}
.app{gap:6px}
.app svg{width:16px}
dl{display:grid;grid-template-columns:auto minmax(0,1fr);gap:9px 20px;font-size:15px;padding-top:20px;border-top:1px solid var(--line)}
dt,th{color:var(--muted);font-weight:450}
dd a,td a,.address a{color:var(--ochre)}
.gallery{margin:14px 5px 0;gap:12px}
.gallery a{display:block;width:clamp(72px,8vw,130px);border-radius:5px}
.gallery img{aspect-ratio:16/9;height:auto;border-radius:inherit}
.releases,.address{max-width:800px}
table{width:100%;text-align:left;margin-top:14px;font-size:15px;border-collapse:collapse;font-variant-numeric:tabular-nums}
th,td{padding:9px 12px 9px 0}
td{border-top:1px solid var(--line)}
th:last-child,td:last-child{text-align:right;padding-right:0}
html:has(dialog[open]){overflow:hidden}
dialog{border:0;padding:0;color:inherit;background:var(--ground)}
dialog::backdrop{background:#0d0b09f5}
.lightbox{width:min(94vw,1300px);border-radius:12px}
.lightbox img{height:auto;max-height:76dvh;object-fit:contain}
.lightbox-bar{justify-content:space-between;padding:14px}
.player{height:100%;width:100%;max-width:none;max-height:none;margin:0}
.viewport{display:grid;grid-template-rows:auto minmax(0,1fr);height:100%;background:#090808}
.player-bar{display:grid;grid-template-columns:1fr minmax(0,2fr) 1fr;align-items:center;padding:env(safe-area-inset-top) max(16px,env(safe-area-inset-right)) 0 max(16px,env(safe-area-inset-left));color:var(--muted);font-size:14px}
.player-bar button{min-height:48px;justify-self:start;font-weight:540}
.player-bar button:hover{color:var(--sun)}
.player-bar [data-fullscreen]{justify-self:end}
.player-bar strong{text-align:center;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.stage{position:relative}
.stage iframe,.stage [role=status]{position:absolute;inset:0;border:0;width:100%;height:100%}
.stage [role=status]{z-index:1;background:#090808;display:grid;place-items:center;pointer-events:none}

@media(max-width:1080px){
  :root{--rail:178px;--gap:24px}
  header{padding-inline:8px}.brand{gap:6px;padding-inline:6px}.brand svg+svg{width:96px}nav a{padding:12px 10px;gap:10px;font-size:15px}
  .categories{grid-template-columns:1fr 1fr}.grid{gap:22px 14px}.feature-body h2+p{max-width:92%}
  .game{grid-template-columns:minmax(0,1.55fr) minmax(270px,1fr)}.actions{gap:14px}.primary{padding-inline:22px}
}
@media(max-width:900px){
  :root{--rail:0px;scroll-padding-bottom:calc(90px + env(safe-area-inset-bottom))}
  header{position:static;overflow:visible;padding:0;isolation:auto;border:none}
  .brand{position:absolute;left:var(--gap);top:0;height:76px;padding:0;gap:6px}
  .brand svg:first-child{width:34px;height:34px}.brand svg+svg{width:86px}
  nav{
    position:fixed;inset:auto 0 0;z-index:3;grid-template-columns:repeat(4,1fr);
    padding:6px 4px calc(6px + env(safe-area-inset-bottom));gap:0;
    background:#15110f;border-top:1px solid var(--line);box-shadow:0 -4px 16px #10080466
  }
  nav a{font-size:12px;flex-direction:column;padding:6px 0;gap:4px;white-space:nowrap}
  nav [aria-current]{background:none;color:var(--ochre)}
  nav [aria-current]::before{left:32%;top:-7px;width:36%;height:3px}
  main{padding-bottom:calc(108px + env(safe-area-inset-bottom))}
  .top{flex-direction:column-reverse;padding:0 0 18px;align-items:stretch;min-height:0;gap:6px}
  .search{align-self:end;width:min(46vw,320px);margin:18px 0;height:40px;gap:8px;padding-inline:12px;font-size:16px}
  kbd,.heading:empty,main:has(.feature) .heading,.heading:has(.crumb:only-child){display:none}
  .heading{gap:6px}.heading .crumb{min-height:32px}.top:has(.heading:empty),main:has(.feature) .top,.top:has(.crumb:only-child){padding:0;gap:0}
  .game{grid-template-columns:1fr}.gallery a{width:90px}
}
main:has(#results:not([hidden])) .heading{display:none}
main:has(#results:not([hidden])) .top{justify-content:flex-end}
@media(max-width:700px){
  :root{--gap:18px}
  .feature{display:block;min-height:0}
  .feature-media{position:relative;margin:0 calc(-1 * var(--gap));inset:auto;display:block;aspect-ratio:1.68;z-index:0;isolation:isolate}
  .feature-media::before,.feature-media::after{inset:-15% 0 -14%}
  .feature .portal::after{left:26%;top:88%}
  .feature-body{position:relative;padding:0 2px;margin-top:8px;width:100%;pointer-events:none}.feature-body a{pointer-events:auto}
  .feature h2{font-size:42px;margin:6px 0 10px}.feature-body h2+p{font-size:16px;max-width:none;line-height:1.5}
  .feature .primary{margin-top:22px;min-height:46px;padding-inline:30px}
  .feature-body::before{
    content:'';position:absolute;inset:auto calc(-1 * var(--gap)) -40px auto;width:190px;height:135px;z-index:-1;
    background:var(--rock) 24% 68%/510px;mask-image:radial-gradient(ellipse at 68% 53%,#000b,transparent 64%)
  }
  .feature-body::after{
    content:'';position:absolute;right:4%;bottom:-18px;width:80px;aspect-ratio:10/11;
    background:#ff984b;mask:var(--herd) 0 0/800% 100% luminance
  }
  .label,.tags{font-size:11px}.row,.releases,.address,.install{margin-top:30px}.row-head{margin-bottom:8px}
  h2{font-size:25px}.grid{grid-template-columns:repeat(2,minmax(0,1fr));gap:22px 10px}.card strong{font-size:15px;margin:7px 3px 0}
  .categories{grid-template-columns:1fr}.categories a{padding:17px 4px;font-size:20px}
  .game{gap:20px}.gallery{gap:8px;margin-top:10px}.gallery a{width:76px}.game-head h1{margin-block:8px 12px}.game-desc{font-size:16px}.actions{margin-block:20px;gap:20px}
  #library li:first-child{grid-row:auto}#library li:first-child strong{font-size:22px}
  table{font-size:13px}th,td{padding-right:6px}.lightbox-bar,.lightbox-nav{gap:8px;padding:4px}.lightbox .button{padding-inline:10px;font-size:14px}
  .player-bar [data-fullscreen] span{position:absolute;clip-path:inset(50%);width:1px;overflow:hidden}.player-bar [data-fullscreen]{padding-left:20px}.player-bar button{gap:6px}
}
@media(max-width:360px){:root{--gap:12px}.search{width:47vw;padding-inline:8px;gap:4px}.brand svg+svg{width:76px}nav a{font-size:11px}}
@media(scripting:none){.search,#library{display:none}}

@media(scripting:enabled){#library[aria-busy]~.install{display:none}}

/* Eight painted poses, three strides, then still until the next visit. */
@keyframes strides{to{background-position:calc(800% / 7) 0;mask-position:calc(800% / 7) 0}}
@keyframes fire{0%,100%{opacity:.5}46%{opacity:1}72%{opacity:.7}}
@keyframes rise{from{transform:translate(-12px,14px);opacity:0}32%,62%{opacity:.9}to{transform:translate(6px,-56px);opacity:0}}
@media(prefers-reduced-motion:no-preference){
  header::after,.feature-body::after{animation:strides .65s steps(8) 12s 3}
  .feature-media::after{animation:fire 9s ease-in-out infinite}
  .feature .portal::after{animation:rise 9s linear -4s infinite}
  .card .portal,.gallery a{transition:filter .2s ease,transform .2s ease}
  .card:hover .portal,.gallery a:hover{transform:translateY(-3px)}
  body:has(dialog[open]) :is(header,.feature-body,.feature-media,.portal)::after{animation-play-state:paused}
}
`;
