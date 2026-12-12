import { ochre, rock } from './brand.js';

export const CSS = `
:root{
  color-scheme:dark;--ground:${rock};--stone:#30241d;--sand:#fff2da;--muted:#d6c3ad;--ochre:${ochre};--sun:#ffca64;
  --rail:220px;--gap:clamp(28px,4vw,70px);--wall:url(/assets/basalt.webp);
  font:16px/1.5 ui-rounded,system-ui,sans-serif;color:var(--sand);background:var(--ground);
  scroll-padding:16px
}
*{box-sizing:border-box}
[hidden]{display:none!important}
body,h1,h2,p,ul,figure,dl,dd{margin:0}
body{padding-left:var(--rail);overflow-wrap:anywhere;isolation:isolate}
body::before,body::after{content:"";position:fixed;inset:0;pointer-events:none;z-index:-1}
body::before{
  background:radial-gradient(ellipse at 68% 32%,#100c0866,#100d0ae0 105%),var(--wall) center/cover
}
body::after{
  background:radial-gradient(ellipse at 22% 0%,#ff7b2624,transparent 42%),radial-gradient(ellipse at 90% 60%,#fb722016,transparent 42%);
  mix-blend-mode:screen
}
ul{list-style:none;padding:0}
a{color:inherit;text-decoration:none}
a:hover,button:hover{color:white}
button,input,kbd{color:inherit;font:inherit}
button,input{border:0;background:none;padding:0}
button{cursor:pointer}
svg{width:1.3em;height:1.3em;flex:none;display:block}
img{display:block;object-fit:cover;width:100%;height:100%}
:focus-visible,.search:focus-within{outline:3px solid var(--sun);outline-offset:4px}
.sr,.skip:not(:focus){position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
.skip:focus{position:fixed;z-index:5;top:8px;left:8px;background:var(--ground);padding:12px}
h1,h2{line-height:1.15;letter-spacing:-.012em;font-weight:720;text-shadow:0 2px 3px #100905}
h1{font-size:clamp(30px,2.7vw,42px)}
h2{font-size:clamp(22px,1.9vw,30px)}
p{color:var(--muted);text-wrap:pretty}
strong{color:var(--sand);font-weight:640}
header{
  position:fixed;inset:0 auto 0 0;width:var(--rail);padding:0 12px;overflow:auto;isolation:isolate;
  background:linear-gradient(#130f0bbe,#100c0ad9),var(--wall) left top/1100px;
  border-right:1px solid #ffc78326;box-shadow:4px 0 16px #0f09065c
}
.brand,nav a,.button,.search,.more,.row h2 a,.crumb,.actions,.app,.player-bar button,.install h2,.heading h1{display:flex;align-items:center;gap:10px}
.brand{height:100px;padding-inline:12px;filter:drop-shadow(0 2px 1px #0d0703)}
.brand svg:first-child{color:var(--ochre);width:46px;height:46px;transform-origin:50% 85%;filter:drop-shadow(0 0 10px #ff8c2666)}
.brand svg+svg{width:111px;height:auto}
nav{display:grid;gap:8px;margin-top:12px}
nav a{font-size:16px;font-weight:610;gap:14px;padding:14px 20px;color:var(--muted);text-shadow:0 1px 3px #190e08}
nav svg{width:24px;height:24px}
nav a:hover,.categories a:hover{color:var(--ochre)}
nav [aria-current]{color:var(--sand);background:url(/assets/earth.webp) center/100% 110% no-repeat}
nav [aria-current] svg,.heading h1 svg,.install svg{color:var(--ochre)}
@media(min-width:901px) and (min-height:600px){
  header::before,header::after{content:"";position:absolute;inset:auto 0 0;height:min(54%,calc(var(--rail)*1.84));z-index:-1}
  header::before{background:url(/assets/herd.webp) center bottom/100% 100%;mask-image:linear-gradient(transparent,#000 26%)}
  header::after{background:radial-gradient(ellipse at 12% 90%,#ff751932,transparent 65%);mix-blend-mode:screen}
}
main{max-width:1480px;margin:auto;padding:0 var(--gap) 80px}
.top{min-height:100px;display:flex;align-items:center;justify-content:space-between;gap:16px;padding:24px 0}
.heading{display:grid;gap:14px}
.crumb,.more,.app,.tags{font-weight:550;font-size:15px;color:var(--ochre)}
.crumb,.more,.app{min-height:40px;width:fit-content}
.search,pre,.categories a{
  background:#100b08a8;box-shadow:inset 0 2px 6px #0d0703b3,0 1px 1px #ffc47e40;border-radius:8px
}
.search{color:var(--muted);width:min(32vw,320px);padding:0 16px;height:44px;flex:none}
.search input{outline:none;min-width:0;width:100%;color:var(--sand);height:100%}
.search input::placeholder{color:var(--muted)}
kbd{font:14px/21px system-ui;color:var(--muted);text-align:center;min-width:22px;border:1px solid #efc69547;border-radius:4px}
.search:focus-within kbd{display:none}
.button{display:inline-flex;justify-content:center;font-weight:650;padding:0 20px;min-height:46px;border-radius:7px;background:var(--stone)}
.primary{
  position:relative;isolation:isolate;color:#2d1708;background:none;padding-inline:36px;min-height:52px;font-size:18px;font-weight:770;
  filter:drop-shadow(0 3px 2px #100601a6) drop-shadow(0 1px 12px #f8841630)
}
.primary::before,.primary::after{content:"";position:absolute;z-index:-1}
.primary::before{inset:4% 2%;background:var(--sun);border-radius:8px}
.primary::after{inset:-8% -6%;background:url(/assets/gold.webp) center/100% 100%}
.primary:hover{color:#241100;filter:brightness(1.13) drop-shadow(0 1px 16px #ff982e55)}
.primary:active{transform:translateY(2px)}
.primary svg{width:17px;height:17px}
.cover,.gallery a{
  display:grid;place-items:center;position:relative;overflow:hidden;border-radius:7px;background:var(--stone) var(--wall) center/780px;
  aspect-ratio:16/9;width:100%;color:var(--ochre);
  box-shadow:0 2px 1px #ffcd8573,0 -2px 1px #0e0805,0 6px 12px #0e0805a6,0 6px 24px #d977221a
}
.card .cover::after,.game .cover::after,.gallery a::after{
  content:"";position:absolute;inset:0;border-radius:inherit;box-shadow:inset 0 3px 7px #0c080680,inset 0 0 0 1px #ffdeac3d
}
.cover>span{font-size:clamp(32px,5vw,80px);font-weight:800}
.cover img{position:absolute;inset:0}
.cover [data-game-icon]{object-fit:contain;padding:8%;background:#160f0c77}
.cover:has(img:not([hidden]))>span{visibility:hidden}

/* The opening and its lit lip share the same chipped edge. */
.feature{isolation:isolate;position:relative;display:flex;align-items:center;min-height:clamp(350px,29.5vw,510px)}
.feature-media{
  position:absolute;inset:-3% calc(-.82 * var(--gap)) -6% 32%;z-index:-1;max-height:560px;margin-block:auto;
  background:url(/assets/threshold.webp) center/100% 100%
}
.feature .cover{height:100%;aspect-ratio:auto;border-radius:0;box-shadow:none;mask:url(/assets/opening.webp) center/100% 100%}
.feature [data-cover]{object-position:50% 57%;transform:scale(1.13)}
.feature-media::before{
  content:"";position:absolute;inset:-10% 0 -12% -40%;pointer-events:none;
  background:radial-gradient(ellipse 42% 50% at 58% 50%,#ffb15059,#fc802022 69%,transparent)
}
.feature-media::after{
  content:"";position:absolute;top:78%;left:5%;width:2px;height:2px;border-radius:50%;pointer-events:none;
  color:#ffc373;box-shadow:-42px -26px 1px,-54px 27px 2px,-24px 12px 0 -0.5px,-4px 57px 1px,52px 63px 2px,
    -33px 72px 1px #ff9740,-77px 51px 0 -.5px,-85px -6px 1px,-15px -102px 2px,14px -45px 1px,5px 16px 3px;
}
.feature-body{width:36%;padding:26px 0;text-shadow:0 2px 5px #0e0704}
.label{text-transform:uppercase;letter-spacing:.19em;font-weight:790;font-size:13px;color:var(--ochre)}
.feature h2{font-size:clamp(38px,4.35vw,76px);line-height:1.04;letter-spacing:-.025em;margin:12px 0 16px;font-weight:780}
.feature-body h2+p{font-size:clamp(16px,1.35vw,21px);color:#f3e2cf;max-width:min(32ch,94%)}
.feature .primary{margin-top:28px;text-shadow:none}
.row,.releases,.address,.install{margin-top:36px}
.row-head{display:flex;align-items:center;justify-content:space-between;min-height:40px;margin-bottom:12px}
.row h2 svg{width:19px;color:var(--ochre)}
.row h2 svg:first-child{width:1.12em}
.grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:26px 20px}
@media(min-width:701px){.row .grid:has(>li:nth-child(4)){grid-template-columns:repeat(4,minmax(0,1fr))}}
.card{display:block;border-radius:7px}
.card strong{display:block;font-size:17px;line-height:1.3;margin-top:12px;letter-spacing:-.01em;text-shadow:0 2px 3px #150b05}
.card:hover strong,.row h2 a:hover{color:var(--ochre)}
.card:hover .cover,.gallery a:hover{outline:2px solid var(--ochre);outline-offset:2px}
.warning{color:#f7b68b}
.categories{display:grid;gap:18px;grid-template-columns:repeat(3,1fr)}
.categories a{
  display:flex;align-items:center;gap:16px;padding:28px 22px;font-size:20px;font-weight:650;
  background:radial-gradient(ellipse at left,#a9551a22,transparent 65%),#0f0b087a
}
.categories svg:first-child{color:var(--ochre);width:34px;height:34px;filter:drop-shadow(0 2px 1px #110805)}
.categories svg:last-child{margin-left:auto;color:var(--muted);width:18px}
#results h2,#library>p{margin-bottom:24px}
#library .button{margin-top:18px}
#library li:first-child{grid-column:span 2;grid-row:span 2}
#library li:first-child strong{font-size:26px}
.install,.guide{max-width:66ch}
.install p,.guide p,.address a{display:block;margin-top:14px}
.install h2{font-size:21px}
.guide h2{margin-top:32px}
pre{white-space:pre-wrap;overflow-wrap:anywhere;padding:18px;font-size:14px;line-height:1.8}
.state,.missing{display:grid;text-align:center;justify-items:center;align-content:center;gap:18px;min-height:40vh;isolation:isolate}
.missing{min-height:66vh}
.state::before,.missing::before{
  content:"";grid-area:1/1;width:100%;height:100%;align-self:center;z-index:-1;pointer-events:none;
  background:radial-gradient(ellipse 42% 50%,#fa772b59,transparent),var(--wall) center/900px 213px;
  background-blend-mode:color-dodge;mask-image:radial-gradient(ellipse 50% 49%,black,transparent);
  transform:scaleY(3)
}
.state p,.missing p{color:var(--sand);font-size:17px;text-wrap:balance;text-shadow:0 1px 3px #100905}
.state svg,.missing svg{
  grid-area:1/1;width:88px;height:88px;color:var(--ochre);overflow:visible;
  filter:drop-shadow(0 3px 1px #080501) drop-shadow(0 0 26px #ff741687);transform-origin:50% 92%
}
.missing svg{width:120px;height:120px}
.missing h1{font-size:56px}
.missing .button{margin-top:12px}
.game{display:grid;grid-template-columns:minmax(0,1.8fr) minmax(320px,1fr);gap:var(--gap)}
.game-head h1{margin:12px 0 16px;font-size:clamp(34px,3.5vw,56px);line-height:1.05}
.tags,.actions,.gallery,.lightbox-bar,.lightbox-nav{display:flex;gap:14px;align-items:center;flex-wrap:wrap}
.tags{gap:4px 18px}
.game-desc{font-size:17px}
.actions{gap:12px 22px;margin-block:26px}
.app{gap:6px}
.app svg{width:16px}
dl{display:grid;grid-template-columns:auto 1fr;gap:8px 20px;font-size:15px}
dt,th{color:var(--muted);font-weight:450}
dd a,td a,.address a{color:var(--ochre)}
.gallery{margin-top:14px;gap:10px}
.gallery a{width:clamp(72px,8vw,130px)}
.gallery img{aspect-ratio:16/9;height:auto;border-radius:inherit}
.releases,.address{max-width:800px}
table{width:100%;text-align:left;margin-top:14px;font-size:15px;border-collapse:collapse}
th,td{padding:6px 12px 6px 0}
th:last-child,td:last-child{text-align:right;padding-right:0}
html:has(dialog[open]){overflow:hidden}
dialog{border:0;padding:0;color:inherit;background:var(--ground)}
dialog::backdrop{background:#10100ff2}
.lightbox{width:min(94vw,1300px);border-radius:12px}
.lightbox img{height:auto;max-height:76dvh;object-fit:contain}
.lightbox-bar{justify-content:space-between;padding:14px}
.player{height:100%;width:100%;max-width:none;max-height:none;margin:0}
.viewport{display:grid;grid-template-rows:auto minmax(0,1fr);height:100%;background:#090808}
.player-bar{display:grid;grid-template-columns:1fr minmax(0,2fr) 1fr;align-items:center;padding:env(safe-area-inset-top) max(16px,env(safe-area-inset-right)) 0 max(16px,env(safe-area-inset-left));color:var(--muted);font-size:14px}
.player-bar button{min-height:48px;justify-self:start}
.player-bar [data-fullscreen]{justify-self:end}
.player-bar strong{text-align:center;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.stage{position:relative}
.stage iframe,.stage [role=status]{position:absolute;inset:0;border:0;width:100%;height:100%}
.stage [role=status]{z-index:1;background:#090808;display:grid;place-items:center;pointer-events:none}

@keyframes fire{0%,100%{opacity:.55}34%{opacity:.94}39%{opacity:.82}62%{opacity:1}78%{opacity:.65}}
@keyframes greet{28%{transform:rotate(-11deg)}58%{transform:rotate(8deg)}80%{transform:rotate(-3deg)}}
@keyframes rise{from{transform:translate(-12px,14px);opacity:0}32%,62%{opacity:.9}to{transform:translate(6px,-56px);opacity:0}}
@keyframes wait{50%{transform:rotate(-8deg) translateY(1px)}}
@keyframes beckon{0%,55%,100%{transform:rotate(0)}70%,86%{transform:rotate(16deg)}78%{transform:rotate(8deg)}}
@keyframes dance{25%{transform:translateY(-9px) rotate(10deg)}50%{transform:scaleY(.91)}75%{transform:translateY(-9px) rotate(-10deg)}}
@media(prefers-reduced-motion:no-preference){
  body::after,header::after{animation:fire 7s ease-in-out infinite}
  header::after{animation-duration:4.7s}
  .feature-media::after{animation:rise 8s linear -4s infinite}
  .brand svg:first-child{animation:greet 1.1s ease-in-out}
  .brand:hover svg:first-child,.stage .state svg{animation:dance 1.2s ease-in-out infinite}
  .state svg path:first-child,.missing svg path:first-child{transform-origin:24px 19px;animation:wait 3s ease-in-out infinite}
  .missing svg path:last-child,.state svg path:last-child{transform-origin:23.5px 28px;animation:beckon 4.5s ease-in-out infinite}
  .card .cover,.gallery a{transition:transform .23s ease}
  .card:hover .cover,.gallery a:hover{transform:translateY(-3px)}
  body:has(dialog[open])::after,body:has(dialog[open]) header::after,body:has(dialog[open]) .brand svg{animation-play-state:paused}
}
@media(max-width:1080px){
:root{--rail:178px;--gap:24px}
header{padding-inline:8px}.brand{gap:6px;padding-inline:6px}.brand svg+svg{width:96px}nav a{padding:12px 9px;gap:10px;font-size:15px}
.categories{grid-template-columns:1fr 1fr}.grid{gap:22px 14px}.feature-body h2+p{max-width:92%}
.game{grid-template-columns:minmax(0,1.55fr) minmax(270px,1fr)}.actions{gap:14px}.primary{padding-inline:22px}
}
@media(max-width:900px){
:root{--rail:0px;scroll-padding-bottom:calc(90px + env(safe-area-inset-bottom))}
header{position:static;overflow:visible;padding:0;isolation:auto;border:none;box-shadow:none}
.brand{position:absolute;left:var(--gap);top:0;height:76px;padding:0;gap:6px}
.brand svg:first-child{width:34px;height:34px}.brand svg+svg{width:86px}
nav{
  position:fixed;inset:auto 0 0;z-index:3;grid-template-columns:repeat(4,1fr);
  padding:6px 4px calc(6px + env(safe-area-inset-bottom));gap:0;
  background:linear-gradient(#1a110abf,#110d0ce8),var(--wall) center/740px;
  border-top:1px solid #ffc47e47;box-shadow:0 -4px 16px #10080480
}
nav a{font-size:12px;flex-direction:column;padding:6px 0;gap:4px;white-space:nowrap}
nav [aria-current]{background:none;color:var(--ochre);filter:drop-shadow(0 0 8px #f56e1459)}
main{padding-bottom:calc(108px + env(safe-area-inset-bottom))}
.top{flex-direction:column-reverse;padding:0 0 18px;align-items:stretch;min-height:0;gap:6px}
.search{align-self:end;width:min(46vw,320px);margin:18px 0;height:40px;gap:8px;padding-inline:12px}
kbd,.heading:empty,main:has(.feature) .heading,.heading:has(.crumb:only-child),#main:has(#results:not([hidden])) .heading{display:none}
.heading{gap:6px}.heading .crumb{min-height:32px}.top:has(.heading:empty),main:has(.feature) .top,.top:has(.crumb:only-child){padding:0;gap:0}
.game{grid-template-columns:1fr}.gallery a{width:90px}
}
@media(max-width:700px){
:root{--gap:18px}
.feature{display:block;min-height:0}
.feature-media{position:relative;margin:0 calc(-1 * var(--gap));inset:auto;display:block;aspect-ratio:1.68;z-index:0;isolation:isolate}
.feature-media::before{inset:-8% 0 -14%}
.feature-media::after{left:26%;top:88%}
.feature-body{position:relative;padding:0 2px;margin-top:8px;width:100%;pointer-events:none}.feature-body a{pointer-events:auto}
.feature h2{font-size:38px;margin:6px 0 10px}.feature-body h2+p{font-size:16px;max-width:none}.feature .primary{margin-top:22px;min-height:46px;padding-inline:30px}
.label{font-size:11px}.row,.releases,.address,.install{margin-top:30px}.row-head{margin-bottom:10px}
.grid{grid-template-columns:repeat(2,minmax(0,1fr));gap:22px 12px}.card strong{font-size:15px;margin-top:8px}
.categories{grid-template-columns:1fr;gap:12px}.categories a{padding:18px;font-size:18px}
.game{gap:20px}.gallery{gap:8px;margin-top:10px}.gallery a{width:72px}.game-head h1{margin-block:8px 12px}.game-desc{font-size:16px}.actions{margin-block:20px;gap:20px}
#library li:first-child{grid-row:auto}#library li:first-child strong{font-size:22px}
table{font-size:13px}th,td{padding-right:6px}.lightbox-bar,.lightbox-nav{gap:8px;padding:4px}.lightbox .button{padding-inline:10px;font-size:14px}
.player-bar [data-fullscreen] span{position:absolute;clip-path:inset(50%);width:1px;overflow:hidden}.player-bar [data-fullscreen]{padding-left:20px}.player-bar button{gap:6px}
}
@media(max-width:360px){:root{--gap:12px}.search{width:47vw;padding-inline:8px;gap:4px}.brand svg+svg{width:76px}nav a{font-size:11px}}
@media(scripting:none){.search,#library{display:none}}
`;
