import type { Category } from '@kadrum/cli';
import { ochre, rock } from './brand.js';

// Positions in the painted atlas, independent of the order of the catalogue.
const signs: Record<Category, number> = {
  action: 0, arcade: 1, puzzle: 2, racing: 3, sports: 4,
  shooter: 5, platformer: 6, strategy: 7, simulation: 8, adventure: 9,
  rpg: 10, card: 11, word: 12, music: 13, casual: 14,
};

// Older iOS accepts the prefixed spelling only. Keep image URLs independent
// of variable positions so changing a pose never reloads the mask.
const mask = (value: string, property = 'mask') => `-webkit-${property}:${value};${property}:${value}`;
const position = (value: string) => mask(value, 'mask-position');

export const CSS = `
@font-face{
  font-family:Spectral;font-style:normal;font-weight:600;font-display:swap;
  src:url(/assets/spectral.woff2) format('woff2')
}
:root{
  color-scheme:dark;--ground:${rock};--sand:#fff1d9;--muted:#decbba;--ochre:${ochre};--sun:#ffda90;
  --line:#ffcf9536;--serif:Spectral,Georgia,serif;--gap:clamp(22px,3vw,60px);
  --rail:clamp(196px,15vw,224px);--left:calc(var(--rail) + env(safe-area-inset-left));
  font:16px/1.5 system-ui,sans-serif;color:var(--sand);background:#110e10;scroll-padding:18px
}
html{overflow-x:clip}
*{box-sizing:border-box}
[hidden]{display:none!important}
body,h1,h2,p,ul,figure,dl,dd{margin:0}
body{
  position:relative;overflow-wrap:anywhere;isolation:isolate;min-height:100vh;min-height:100dvh;overflow-x:clip;
  padding-inline:var(--left) env(safe-area-inset-right)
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
h1,h2{font:600 clamp(28px,2.7vw,39px)/1.12 var(--serif);letter-spacing:-.032em;text-wrap:balance}
h1,#results h2{font-size:clamp(40px,4.6vw,72px)}
p{color:var(--muted);text-wrap:pretty}
strong{color:var(--sand);font-weight:600}

/* The wall and the older paintings share coordinates. */
.wall,body::before{position:absolute;inset:0 0 auto;z-index:-1;pointer-events:none}
body::before{content:'';height:100%;background:url(/assets/grain.webp);opacity:.054}
.wall{
  --traces-w:clamp(1120px,100cqw,2200px);
  left:var(--left);right:env(safe-area-inset-right);height:clamp(840px,64vw,1900px);overflow:clip;container-type:size;
  background:
    radial-gradient(ellipse 46% 28% at 50% 62%,#1d100eeb,#1d100ea8 42%,transparent),
    radial-gradient(ellipse 96% 88% at 50% 34%,transparent 54%,#110e1066 86%,#110e10b8 100%),
    url(/assets/wall.webp) center top/cover no-repeat;
  ${mask('linear-gradient(to bottom,black 0%,black 52%,#000000cc 72%,transparent 98%)', 'mask-image')}
}
.wall::before,.torch::before{
  content:'';position:absolute;inset:0;
  background:url(/assets/traces.webp) center top/var(--traces-w) auto no-repeat
}
.wall::before{mix-blend-mode:screen;opacity:.34}
/* Move a small pool of light, counter-moving the drawing to keep it on the rock. */
.torch{
  --x:0px;--y:0px;position:absolute;left:-230px;top:-230px;width:460px;height:460px;overflow:hidden;
  transform:translate(var(--x),var(--y));mix-blend-mode:screen;${mask('radial-gradient(closest-side,black,transparent)', 'mask-image')}
}
.torch::before{width:100cqw;height:100cqh;transform:translate(calc(230px - var(--x)),calc(230px - var(--y)))}
.torch::after{content:'';position:absolute;inset:0;background:#ff720421}
body:not(:has(.feature-media)) .wall{opacity:.54}
header,main{width:min(calc(100% - var(--gap) * 2),1350px);margin:auto}
header{display:flex;justify-content:flex-end;align-items:center;height:calc(74px + env(safe-area-inset-top));padding-top:env(safe-area-inset-top)}
.header-tools{display:flex;align-items:center;gap:14px}
.icon-link{display:inline-flex;align-items:center;gap:7px;height:40px;padding:0 12px;border-radius:999px;color:var(--muted);border:1px solid #ffcf9530;background:#1c1512cc;font-size:14px;font-weight:580;transition:color .14s,border-color .14s,background .14s}
.icon-link:hover,.icon-link[aria-current]{color:var(--sun);border-color:var(--ochre);background:#2a1d15ee}
.icon-link svg{width:19px;height:19px}
.gh-link{width:40px;padding:0;justify-content:center}
html.kadrum-app .rail-apk,html.kadrum-app .install,html.tv-ui .rail-apk{display:none}
.rail{
  position:fixed;inset:0 auto 0 0;width:var(--left);z-index:3;overflow-y:auto;display:flex;flex-direction:column;
  padding:env(safe-area-inset-top) 14px max(16px,env(safe-area-inset-bottom)) calc(14px + env(safe-area-inset-left));
  background:linear-gradient(100deg,#191310f5,#110e10ed),url(/assets/grain.webp);
  box-shadow:inset -1px 0 #ffca8a1f,6px 0 28px #0e080633
}
.rail-apk{
  margin-top:auto;display:flex;align-items:center;gap:10px;padding:11px 14px;border-radius:12px;
  font-size:13.5px;font-weight:580;color:var(--muted);border:1px solid #ffcf9529;background:#1c1512b8;
  transition:color .14s,border-color .14s,background .14s
}
.rail-apk svg{width:19px;height:19px;color:var(--ochre)}
.rail-apk:hover,.rail-apk[aria-current]{color:var(--sun);border-color:var(--ochre);background:#2a1d15e0}
.brand,nav a,.button,.search,.more,.row h2 a,.crumb,.actions,.app,.player-bar button,.install h2,.heading h1,.tags{display:flex;align-items:center;gap:10px}
.brand{width:fit-content;height:100px;margin:0 auto;gap:8px;flex:none}
.brand svg:first-child{color:var(--ochre);width:44px;height:44px}
.brand svg+svg{width:110px;height:auto}
nav{display:grid;gap:8px;margin-top:12px}
nav a{font-size:16px;font-weight:550;min-height:52px;color:var(--muted);position:relative;gap:14px;white-space:nowrap;padding-inline:14px}
nav svg{width:23px;height:23px}
nav a:hover,.categories a:hover,nav [aria-current]{color:var(--sun)}
nav [aria-current]{background:linear-gradient(90deg,#ff9e3721,transparent)}
nav [aria-current]::after{content:'';position:absolute;inset:18% auto 18% 0;width:4px;background:var(--ochre);clip-path:polygon(41% 0,100% 76%,44% 100%,0 47%,13% 8%)}
.search{position:relative;color:var(--muted);width:min(24vw,224px);height:44px;font-size:16px;cursor:text}
.search::after{content:'';position:absolute;inset:auto 0 0;height:2px;background:currentColor;opacity:.5;clip-path:polygon(0 60%,9% 12%,40% 42%,76% 10%,100% 30%,87% 68%,25% 94%)}
.search:hover,.search:focus-within{color:var(--sun)}
.search:focus-within::after{opacity:1;height:3px}
.search input{appearance:none;outline:none;min-width:0;width:100%;height:100%;color:var(--sand)}
.search input::placeholder{color:var(--muted)}
kbd{font:14px/20px system-ui;color:var(--muted);text-align:center;min-width:21px}
.search label{cursor:text}
.search button{margin-left:-8px;min-width:36px;height:44px;display:grid;place-items:center}
.search button:hover{color:var(--sun)}
.search:focus-within kbd,.search input:not(:placeholder-shown)~kbd,.search input:placeholder-shown~button{display:none}
.search input::-webkit-search-cancel-button{display:none}
main{padding-bottom:max(84px,env(safe-area-inset-bottom))}
.heading:not(:empty,:has(.sr)),#results h2{text-align:center;margin:clamp(24px,4vw,70px) auto 34px}
.heading h1{justify-content:center;gap:18px}
.heading h1 svg,.install svg,.row h2 svg{color:var(--ochre);width:1em;height:1em}
.heading .crumb{margin:0 auto 12px}
main:has(#results:not([hidden])) .heading{display:none}
.crumb,.more,.app,.tags{font-weight:580;font-size:15px;color:var(--ochre)}
.crumb,.more,.app{min-height:44px;width:fit-content;gap:8px}
.button{display:inline-flex;justify-content:center;min-height:46px;font-weight:620;padding:0 18px;border-bottom:1px solid var(--ochre)}
.primary{position:relative;min-height:50px;color:var(--sun);font:600 22px/1.2 var(--serif);border:none;gap:12px}
.primary::after{content:'';position:absolute;inset:auto 0 0;height:3px;background:var(--ochre);clip-path:polygon(0 41%,76% 0,100% 44%,47% 100%,8% 87%)}
.primary:hover{color:white}
.primary:active{transform:translateY(2px)}
.portal{display:block;position:relative}
.cover{display:grid;place-items:center;position:relative;overflow:hidden;aspect-ratio:16/9;width:100%;color:var(--ochre)}
.cover>span{display:grid;place-items:center;width:100%;height:100%;font:600 clamp(32px,5vw,80px)/1 var(--serif);background:radial-gradient(ellipse,#783c22,#281811)}
.cover img{position:absolute;inset:0}
.cover [data-game-icon]{object-fit:contain;padding:8%;background:#241c18}
.cover:has(img:not([hidden]))>span{visibility:hidden}

/* One skylight, on both sides of the detail link. */
.feature,.game{text-align:center;position:relative}
.feature-media{display:block;position:relative;margin:-10px auto 0;width:min(88%,960px,calc(42vh * 2.33));aspect-ratio:2.33}
.feature-media .portal{height:100%;background:url(/assets/threshold.webp) center/100% 100%}
.feature-media .cover{height:100%;aspect-ratio:auto}
.feature-media .cover,.night div{${mask('url(/assets/opening.webp) center/100% 100% no-repeat')}}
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
  flex-direction:column;gap:1px;padding:0 0 1px;text-shadow:none;border-radius:50%;font:600 19px/1.1 var(--serif);
  color:#2d160b;filter:drop-shadow(0 2px 6px #160804cc) drop-shadow(0 0 18px #ff83182e)
}
.feature .primary{margin-top:12px}
.feature .primary::after,[data-launch]::after{display:none}
.feature .primary:hover,[data-launch]:hover{color:#1b100d;filter:brightness(1.12) drop-shadow(0 0 16px #fc822661)}
.primary svg{width:24px;height:24px}
.warning{color:#ffcca2}

/* Gait and travel are independent: hold each drawing, move the group. */
.crossing{position:relative;overflow:hidden;pointer-events:none;padding-top:30px;margin:-146px auto 0;z-index:-1;
  ${mask('linear-gradient(90deg,transparent,#000 5% 95%,transparent)', 'mask-image')}
}
.procession{position:relative;width:100%;aspect-ratio:7.8;min-height:132px}
.herd{position:absolute;inset:0}
.herd+.herd{left:100%;right:-100%}
.herd i{
  position:absolute;display:block;aspect-ratio:134/112;width:var(--size);background:linear-gradient(145deg,#ffc170,#e86b29);
  ${mask('url(/assets/herd.webp) 0 0/800% 200% repeat-x')};
  ${position('calc(var(--pose) * 100% / 7) var(--y,0%)')}
}
.herd i:nth-child(1){--size:13%;--y:100%;--pose:7;left:1%;bottom:10%}
.herd i:nth-child(2){--size:9%;--pose:2;left:17%;bottom:35%;opacity:.65}
.herd i:nth-child(3){--size:13%;--pose:0;left:23%;bottom:3%}
.herd i:nth-child(4){--size:8%;--pose:6;left:36%;bottom:12%}
.herd i:nth-child(5){--size:12%;--pose:1;left:57%;bottom:7%}
.herd i:nth-child(6){--size:9%;--pose:5;left:69%;bottom:30%;opacity:.68}
.herd i:nth-child(7){--size:15%;--pose:7;left:81%;bottom:9%}
@keyframes run{from{transform:translateX(-100%)}to{transform:none}}
@keyframes stride{to{${position('calc((var(--pose) + 8) * 100% / 7) var(--y,0%)')}}}
@media(prefers-reduced-motion:no-preference){
  .procession{animation:run 4.8s linear both}
  .herd i{animation:stride .6s steps(8) 8 both}
  .card .cover img,.gallery a,.feature-media img{transition:transform .35s ease}
}
@media(hover:hover) and (prefers-reduced-motion:no-preference){
  .card:hover img,.gallery a:hover,.feature-media:hover img{transform:scale(1.045)}
}
@media(prefers-reduced-motion:reduce){.torch,.herd+.herd{display:none}}

/* Smaller openings follow a seam through the rock. */
.row{position:relative;max-width:1150px;margin:50px auto 0}
.feature+.row{margin-top:16px}
.row-head{margin-bottom:20px;gap:22px;justify-content:center;position:relative}
.row-head .more{position:absolute;right:0}
.row h2 svg:last-child{width:20px}
.grid{--columns:4;--gutter:20px;display:flex;justify-content:center;flex-wrap:wrap;gap:36px var(--gutter);max-width:1150px;margin:auto}
.grid li{width:calc((100% + var(--gutter)) / var(--columns) - var(--gutter))}
.card{display:block;text-align:center}
.card .portal{--cut:0;filter:drop-shadow(0 4px 8px #0e080695)}
li:nth-child(4n+2) .portal{--cut:1}
li:nth-child(4n+3) .portal{--cut:2}
li:nth-child(4n+4) .portal{--cut:3}
.card .cover,.card .portal::before{
  ${mask('url(/assets/finds.webp) 0 0/400% 100% no-repeat')};
  ${position('calc(var(--cut) * 100% / 3) 0')}
}
.card .portal::before{
  content:'';position:absolute;inset:-1.5%;background:linear-gradient(115deg,#814021,#ffb464 20%,#73351c 46%,#3b1b16 81%,#cb762e)
}
.card .cover{aspect-ratio:1.75}
.card .cover img[data-cover]{scale:1.18}
@media(min-width:961px){
  .feature+.row li:is(:first-child,:last-child){margin-top:-26px}
}
.card strong{display:block;font:600 clamp(19px,1.9vw,26px)/1.25 var(--serif);margin:10px 0 0;letter-spacing:-.024em;text-shadow:0 2px 5px #160a08}
.card:hover strong,.card:focus-visible strong,.row h2 a:hover{color:var(--sun)}
.card:hover .portal,.card:focus-visible .portal,.gallery a:hover{filter:brightness(1.14)}

/* Painted landmarks, then small groups of games, not empty shelves. */
.animal{
  display:block;width:135px;aspect-ratio:192/140;background:linear-gradient(135deg,#ffcc82,#d36328);
  ${mask('url(/assets/signs.webp) no-repeat 0 0/500% 300%')}
}
${Object.entries(signs).map(([name, index]) => `[data-sign=${name}]{${position(`${index % 5 * 25}% ${Math.floor(index / 5) * 50}%`)}}`).join('')}
.heading .animal{margin:0 auto 10px}
.categories{max-width:860px;margin:auto;display:flex;justify-content:center;flex-wrap:wrap;gap:42px}
.categories li{width:calc(33.333% - 28px)}
.categories li:last-child{width:100%}
.categories a,.trail h2 a{display:flex;align-items:center;justify-content:center;gap:10px;flex-wrap:wrap;padding:6px;font:600 26px/1.3 var(--serif);letter-spacing:-.02em}
.categories svg{color:var(--ochre);width:26px;height:26px}
.categories svg:last-child{width:18px}
.categories .animal,.row .animal{margin-inline:calc(50% - 68px)}
a:hover .animal,a:focus-visible .animal{background:var(--sun)}
.trail{max-width:1080px;margin:80px auto 0;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:84px 40px;position:relative}
.trail::before{
  content:'';position:absolute;inset:-120px calc(-1 * var(--gap) - 12vw);pointer-events:none;z-index:-1;
  background:url(/assets/wall.webp) center/cover no-repeat;opacity:.38;${mask('radial-gradient(ellipse 50% 48% at 50% 50%,black 15%,transparent 70%)', 'mask-image')}
}
.trail .row{display:flex;justify-content:center;align-items:center;margin:0;gap:24px}
.trail .row:only-child{grid-column:1/-1}
.trail .row-head{margin:0;width:205px;flex:none}
.trail .grid{flex-direction:column;gap:4px;margin:0}
.trail li{width:auto}
.trail .card{display:flex;align-items:center;text-align:left;gap:12px;min-height:50px}
.trail .portal{width:63px;flex:none}
.trail .cover{aspect-ratio:1.27}
.trail strong{font:550 16px/1.25 system-ui,sans-serif;letter-spacing:0;margin:0}
.trail .warning{font-size:13px}
@supports(animation-timeline:view()){
  @media(prefers-reduced-motion:no-preference){
    @keyframes emerge{from{transform:translate(-20%,8%);opacity:.58}}
    .trail .animal{animation:emerge linear both;animation-timeline:view();animation-range:entry 0% cover 30%}
  }
}
#library{text-align:center}
#library>p{margin-bottom:20px}
#library .button{margin-top:22px}
#library .state{min-height:0}
.camp{width:min(100%,440px);aspect-ratio:440/176;background:url(/assets/camp.webp) center/contain no-repeat;mix-blend-mode:screen}
#library li:first-child{width:min(100%,560px)}
#library li:first-child strong{font-size:30px}
.install,.guide,.releases,.address,dl{max-width:720px;margin:44px auto 0}
.install p,.guide p,.address a{display:block;margin-top:12px}
.install h2,.guide h2,.address h2,.releases h2{font-size:26px}
.install{max-width:60ch;margin-top:64px;text-align:center}
.install h2{justify-content:center}
.apk-hero{max-width:760px;margin:0 auto;text-align:center}
.apk-badge{display:inline-flex;align-items:center;gap:8px;padding:6px 14px;border-radius:999px;background:#261b15;border:1px solid #ffcf9544;color:var(--sun);font-size:13px;font-weight:620;letter-spacing:.06em;text-transform:uppercase}
.apk-badge svg{width:18px;height:18px;color:var(--ochre)}
.apk-lead{max-width:60ch;margin:18px auto 0;font-size:clamp(16px,1.4vw,19px);color:var(--sand)}
.apk-cta{display:flex;flex-wrap:wrap;justify-content:center;align-items:center;gap:14px;margin:24px auto 0}
.apk-auto{margin:12px auto 0;font-size:13.5px;color:var(--muted)}
.apk-dl{padding:0 28px;min-height:54px;border-radius:999px;background:linear-gradient(180deg,#ffcf6e,#e59736);color:#201109;font:700 18px/1 var(--serif);box-shadow:0 4px 18px #ff8f2244}
.apk-dl::after{display:none}
.apk-dl:hover{color:#140a05;filter:brightness(1.1)}
.apk-specs{max-width:700px;margin:30px auto 0}
.apk-specs code,.apk-steps code{padding:2px 6px;border-radius:5px;background:#231a15;color:var(--sun);font-size:.92em}
.apk-steps{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:18px;max-width:960px;margin:36px auto 0}
.apk-steps article{padding:18px 20px;border-radius:14px;background:#1a1411d8;border:1px solid #ffcf9528;text-align:left}
.apk-steps h2{font-size:20px;color:var(--sun);margin-bottom:8px}
.apk-steps p{font-size:14.5px;line-height:1.55}
@media(max-width:760px){.apk-steps{grid-template-columns:1fr}.apk-link span{display:none}.apk-link{width:40px;padding:0;justify-content:center}}
.guide h2:not(:first-child){margin-top:36px}
pre{white-space:pre-wrap;overflow-wrap:anywhere;padding:16px 20px;font-size:14px;line-height:1.8;background:#100d0b99;border-left:2px solid #fcb56a87}
.state,.missing{display:grid;text-align:center;justify-items:center;align-content:center;gap:18px;min-height:26vh}
.missing{min-height:76vh;min-height:76dvh;gap:10px}
.state p,.missing p{color:var(--sand);font-size:18px;text-wrap:balance}
.state svg{width:88px;height:88px;color:var(--ochre);filter:drop-shadow(0 3px 1px #080501) drop-shadow(0 0 26px #ff741665)}
.night{width:min(100%,700px);aspect-ratio:944/433;background:url(/assets/threshold.webp) center/100% 100%}
.night div{position:relative;height:100%;background:url(/assets/night.webp) center/100% 100%}
.night svg{position:absolute;width:15%;height:auto;left:42.5%;bottom:29%;color:#ffe095;filter:drop-shadow(0 2px 2px #190b16aa)}
.missing h1{font-size:clamp(60px,8vw,104px);margin-top:max(-68px,-9vw);position:relative;text-shadow:0 2px 6px #100906}
.missing .button{margin-top:12px}
.tags,.actions,.gallery,.lightbox-bar,.lightbox-nav{display:flex;gap:14px;align-items:center;flex-wrap:wrap}
.tags{gap:4px 18px}
.tag{padding-block:5px;text-decoration:underline;text-underline-offset:5px;text-decoration-color:#ffb56190}
.tag:hover{text-decoration-color:currentColor}
.actions{justify-content:center;gap:12px 24px;margin-block:12px;text-shadow:none;position:relative}
.app{gap:6px;position:absolute;left:calc(50% + 74px)}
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
.player{height:100%;height:100dvh;width:100%;max-width:none;max-height:none;margin:0;overflow:hidden}
body:has(.player[open]) :is(header,.game-head,.gallery,dl,.releases,.address){visibility:hidden}
body:has(.player[open]) .feature-media .cover::after{display:none}
.player::backdrop{background:transparent}
.viewport{display:grid;grid-template-rows:auto minmax(0,1fr);height:100%;background:#090808}
.player-bar{display:grid;grid-template-columns:auto minmax(0,1fr) auto;align-items:center;gap:14px;padding:env(safe-area-inset-top) max(16px,env(safe-area-inset-right)) 0 max(16px,env(safe-area-inset-left));color:var(--muted);font-size:14px}
.player-bar button{min-height:44px;justify-self:start;font-weight:540}
.player-bar button:hover{color:var(--sun)}
.player-bar [data-fullscreen]{justify-self:end}
html.kadrum-app .player-bar [data-fullscreen]{display:none}
.player-meta{display:flex;align-items:center;justify-content:center;gap:16px;min-width:0;overflow:hidden}
.player-bar strong{text-align:center;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:var(--sand);font-size:14.5px;flex:0 1 auto}
.hint-key{font-style:normal;font-size:11px;font-weight:700;letter-spacing:.03em;padding:2px 7px;border-radius:6px;background:#241b15;border:1px solid #ffcf9540;color:var(--sun);white-space:nowrap}
.player-controls{display:flex;align-items:center;gap:10px;min-width:0;overflow:hidden;font-size:12px;color:#cbbba8;white-space:nowrap}
.player-controls span{display:inline-flex;align-items:center;gap:5px}
.player-controls b{font-weight:700;font-size:11px;padding:1.5px 6px;border-radius:5px;background:#221914;border:1px solid #ffcf9538;color:var(--sun)}
@media(max-width:740px){.player-controls{display:none}}
.stage{position:relative;margin:0 env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)}
.stage iframe,.stage [role=status]{position:absolute;inset:0;border:0;width:100%;height:100%}
.stage [role=status]{z-index:1;background:#090808;display:grid;place-items:center;pointer-events:none}

@media(max-width:1180px){
  .trail{gap:60px 24px}.trail .row{gap:12px}.trail .row-head{width:180px}.trail h2 a{font-size:22px}
}
@media(max-width:1060px){
  :root{--rail:170px;--gap:3vw}
  .rail{padding-inline:calc(9px + env(safe-area-inset-left)) 9px}
  .brand{height:86px;gap:6px}.brand svg+svg{width:96px}.brand svg:first-child{width:37px;height:37px}
  nav a{font-size:15px;gap:10px;padding-inline:10px}nav svg{width:21px;height:21px}kbd{display:none}
  .grid{--gutter:14px;row-gap:28px}.feature-media{width:100%;aspect-ratio:2.12}
  .trail{grid-template-columns:1fr;margin-top:54px}
  .trail .row{gap:32px}.trail .grid{width:220px}
  .categories{gap:24px 12px}.categories a{font-size:21px}
  .categories li{width:calc(33.333% - 8px)}
}
@media(max-width:960px){
  .search{width:200px}
  .feature-media{margin:0 calc(-1 * var(--gap));width:calc(100% + 2 * var(--gap));aspect-ratio:1.9}
  .feature-body,.game-head{margin-top:-11vw}
  .grid{--columns:3}
  .feature+.row .grid{--columns:2;max-width:600px}
  .categories a{padding:8px 0;gap:6px;font-size:19px}
  .categories svg{width:20px;height:20px}
}
@media(max-width:700px),(pointer:coarse) and (max-height:500px){
  :root{--rail:0px;--gap:4.5vw;--bar:calc(64px + env(safe-area-inset-bottom));scroll-padding-bottom:calc(var(--bar) + 18px)}
  header{justify-content:space-between;gap:8px;height:calc(64px + env(safe-area-inset-top))}
  .rail{display:contents}
  .brand{height:auto;gap:6px;margin:0;flex:none}
  .rail-apk{display:none}
  .brand svg:first-child{width:28px;height:28px}
  .brand svg+svg{width:70px}
  .header-tools{gap:6px;min-width:0}
  .search{width:min(38vw,170px);height:36px;gap:5px;font-size:14px}
  .icon-link{height:34px;font-size:12px}
  .gh-link,.apk-link{width:34px;padding:0;justify-content:center}
  .apk-link span{display:none}
  nav{
    position:fixed;inset:auto 0 0;z-index:3;height:var(--bar);margin:0;display:flex;gap:4px;
    padding:0 max(8px,env(safe-area-inset-right)) env(safe-area-inset-bottom) max(8px,env(safe-area-inset-left));
    background:linear-gradient(#1f1613f5,#110e10f5),url(/assets/grain.webp);box-shadow:0 -1px #ffca8a30,0 -6px 22px #09060666
  }
  nav a{flex:auto;font-size:12px;gap:3px;padding:0;flex-direction:column;justify-content:center}
  nav svg{width:24px;height:24px}
  nav [aria-current]{background:none}
  nav [aria-current]::after{inset:0 31% auto;width:auto;height:3px;clip-path:polygon(0 41%,76% 0,100% 44%,47% 100%,8% 87%)}
  main{padding-bottom:calc(var(--bar) + 42px)}
  .feature-body,.game-head{margin-top:-13vw}
  .actions{flex-direction:column;gap:8px}
  .app{position:static}
}
@media(max-width:640px){
  .wall{
    top:calc(env(safe-area-inset-top) - 48px);height:702px;
    background:radial-gradient(ellipse 42% 26% at 50% 70%,#1d100eeb,#1d100eb0 40%,transparent) center top/177% 98% no-repeat,
      url(/assets/wall-phone.webp) center top/cover no-repeat
  }
  /* Fade the rock and torch together without rasterizing a masked wall. */
  .wall::after{content:'';position:absolute;inset:0;background:linear-gradient(#110e10cc,#110e10aa 14%,transparent 29% 42%,#110e1088 65%,#110e10 86%)}
  .wall::before,.torch::before{background-size:100% 55%;background-position:center 73%;background-repeat:no-repeat}
  .wall::before{opacity:.18}
  .feature-media{aspect-ratio:1.54;margin-top:-8px}
  .feature-body,.game-head{margin-top:-14vw}
  .feature h2,.game-head h1{margin-top:6px}.label,.tags{font-size:11px}
  .feature h2+p,.game-desc{font-size:15px;line-height:1.48}
  .primary{font-size:20px}
  .feature .primary,.actions [data-launch]{width:90px;height:90px;margin-top:8px;font-size:17px}
  .primary svg{width:20px;height:20px}
  .crossing{padding-top:12px;margin:-99px calc(-1 * var(--gap)) 0}
  .procession{min-height:102px;aspect-ratio:5.2}
  .herd i:nth-child(1){--size:21%;left:0;bottom:28%}
  .herd i:nth-child(2),.herd i:nth-child(6){display:none}
  .herd i:nth-child(3){--size:22%;left:17%;bottom:6%}
  .herd i:nth-child(4){--size:10%;left:63%;bottom:5%}
  .herd i:nth-child(5){--size:19%;left:64%;bottom:28%}
  .herd i:nth-child(7){--size:21%;left:80%;bottom:7%}
  .row{margin-top:34px}.feature+.row{margin-top:10px}.row-head{gap:14px;margin-bottom:14px}
  .grid{--columns:2;--gutter:10px;row-gap:22px}.card strong{margin-top:6px}
  .categories li{width:calc(50% - 6px)}
  .animal{width:104px}.categories .animal,.row .animal{margin-inline:calc(50% - 52px)}
  .trail{gap:42px}
  .trail .row{gap:14px;justify-content:space-between}
  .trail .row-head{width:42%;margin:0}
  .trail h2 a{font-size:18px;gap:4px;padding:0}
  .trail h2 svg:last-child{width:16px}
  .trail .grid{width:54%}.trail .card{gap:6px;min-height:46px}.trail strong{font-size:14px}
  .trail .portal{width:46px}
  .gallery{gap:8px;margin-top:24px}.gallery a{width:28vw}.actions{margin-block:14px;gap:6px;flex-direction:column}
  .app{position:static}
  #library li:first-child strong{font-size:24px}
  table{font-size:13px}th,td{padding-right:6px}.lightbox-bar,.lightbox-nav{gap:8px;padding:4px}.lightbox .button{padding-inline:10px;font-size:14px}
  .player-bar [data-fullscreen] span{position:absolute;clip-path:inset(50%);width:1px;overflow:hidden}.player-bar [data-fullscreen]{padding-left:20px}.player-bar button{gap:6px}
}
@media(max-width:360px){
  :root{--gap:12px}.search{width:46vw;gap:4px}.brand svg+svg{width:76px}nav a{font-size:11px}
  .trail h2 svg:last-child,.categories li:not(:last-child) svg:last-child{display:none}
}
@media(min-width:2100px){
  :root{font-size:18px;--rail:256px;--gap:clamp(36px,3vw,84px)}
  .wall{--traces-w:clamp(1500px,84cqw,2200px);height:clamp(1080px,60vw,1900px)}
  header,main{width:min(calc(100% - var(--gap) * 2),1620px)}
  header{height:calc(92px + env(safe-area-inset-top))}
  .brand{height:112px}.brand svg:first-child{width:48px;height:48px}.brand svg+svg{width:124px}
  nav a{font-size:18px;min-height:56px}nav svg{width:25px;height:25px}
  .search{width:270px;height:48px;font-size:18px}
  .feature-media{width:min(92%,1220px,calc(54vh * 2.33))}
  .feature-body,.game-head{margin-top:max(-155px,-8.2vw)}
  .feature h2,.game-head h1{font-size:clamp(58px,4.2vw,96px)}
  .feature h2+p,.game-desc{font-size:20px}
  .feature .primary,.actions [data-launch]{width:116px;height:116px;font-size:21px}
  .row,.grid{max-width:1380px;--gutter:26px}
  .card strong{font-size:clamp(22px,1.4vw,28px)}
  .trail{max-width:1300px;gap:92px 56px}
  .trail .row-head{width:230px}.trail h2 a{font-size:28px}.trail .portal{width:74px}.trail strong{font-size:18px}
  .animal{width:154px}.categories .animal,.row .animal{margin-inline:calc(50% - 77px)}
}
@media(min-width:3000px){
  :root{font-size:22px;--rail:312px;--gap:clamp(56px,3.2vw,120px)}
  .wall{--traces-w:clamp(1900px,74cqw,2600px);height:clamp(1420px,52vw,2100px)}
  header,main{width:min(calc(100% - var(--gap) * 2),2120px)}
  header{height:calc(112px + env(safe-area-inset-top))}
  .brand{height:132px;gap:12px}.brand svg:first-child{width:58px;height:58px}.brand svg+svg{width:146px}
  nav{gap:12px}nav a{font-size:22px;min-height:66px;gap:18px;padding-inline:18px}nav svg{width:30px;height:30px}
  .search{width:340px;height:56px;font-size:21px}
  .feature-media{width:min(92%,1560px,calc(56vh * 2.33))}
  .feature-body,.game-head{margin-top:max(-195px,-7.2vw)}
  .label,.tags{font-size:15px}
  .feature h2,.game-head h1{font-size:clamp(80px,3.4vw,120px)}
  .feature h2+p,.game-desc{font-size:25px}
  .feature .primary,.actions [data-launch]{width:138px;height:138px;font-size:25px}
  .primary svg{width:30px;height:30px}
  .row,.grid{max-width:1800px;--gutter:34px}
  .card strong{font-size:31px;margin-top:14px}
  .trail{max-width:1700px;gap:114px 76px}
  .trail .row-head{width:276px}.trail h2 a{font-size:34px}.trail .portal{width:88px}.trail strong{font-size:22px}
  .animal{width:186px}.categories .animal,.row .animal{margin-inline:calc(50% - 93px)}
}
/* TV / APK / Controller Console Mode: bottom dock, compact hero, organic torch-lit selection */
html.tv-ui{--rail:0px;--bar:calc(64px + env(safe-area-inset-bottom));scroll-padding-bottom:calc(var(--bar) + 28px)}
html.tv-ui header{justify-content:space-between;height:calc(54px + env(safe-area-inset-top));max-width:1440px}
html.tv-ui .rail{display:contents}
html.tv-ui .brand{height:auto;gap:8px;margin:0}
html.tv-ui .brand svg:first-child{width:32px;height:32px}
html.tv-ui .brand svg+svg{width:88px}
html.tv-ui nav{
  position:fixed;left:50%;bottom:max(10px,env(safe-area-inset-bottom));transform:translateX(-50%);
  z-index:6;margin:0;display:flex;align-items:center;gap:6px;padding:5px 10px;border-radius:999px;
  background:linear-gradient(180deg,#251a14fa,#140f0dfc);
  border:1.5px solid #ffcf9545;box-shadow:0 8px 24px #060403cc
}
/* 60fps Android TV GPU budget: drop full-screen blend/blur/noise layers & unselected drop-shadows */
html.tv-ui .torch,html.tv-ui body::before,html.tv-ui .trail::before{display:none!important}
html.tv-ui .wall::before{mix-blend-mode:normal;opacity:.22}
html.tv-ui .procession,html.tv-ui .herd i{animation:none!important}
html.tv-ui .card{will-change:transform}
html.tv-ui .card .portal{filter:none}
html.tv-ui a.card.pad-selected .portal{filter:brightness(1.13) drop-shadow(0 0 14px #ff962488)}
html.tv-ui nav a{min-height:42px;padding:0 15px;border-radius:999px;font-size:14.5px;gap:8px;white-space:nowrap}
html.tv-ui nav svg{width:19px;height:19px}
html.tv-ui nav [aria-current]{background:#ffaa4026;color:var(--sun)}
html.tv-ui nav [aria-current]::after{display:none}
html.tv-ui main{max-width:1440px;padding-bottom:calc(var(--bar) + 46px)}
html.tv-ui .feature-media{width:min(60%,600px,calc(26vh * 2.33));aspect-ratio:2.33;margin:-12px auto 0}
html.tv-ui .feature-body,html.tv-ui .game-head{margin-top:max(-72px,-6vw)}
html.tv-ui .feature h2,html.tv-ui .game-head h1{font-size:clamp(28px,3.2vw,46px);margin:1px 0 3px}
html.tv-ui .feature h2+p,html.tv-ui .game-desc{font-size:clamp(13px,1.15vw,15.5px);line-height:1.45}
html.tv-ui .feature .primary,html.tv-ui .actions [data-launch]{width:70px;height:70px;margin-top:4px;font-size:14px}
html.tv-ui .crossing{margin-top:-80px;padding-top:6px;opacity:.52}
html.tv-ui .procession{min-height:66px}
html.tv-ui .feature+.row{margin-top:0}
html.tv-ui .feature+.row li:is(:first-child,:last-child){margin-top:0}
html.tv-ui .row{max-width:1340px;margin-top:24px}
html.tv-ui .row-head{margin-bottom:10px}
html.tv-ui .grid{--columns:4;--gutter:20px;max-width:1340px;gap:20px var(--gutter)}
html.tv-ui .feature+.row .grid{--columns:4;--gutter:20px;max-width:1340px}
html.tv-ui .card strong{font-size:clamp(15px,1.45vw,21px);margin-top:7px}
@media(min-width:701px) and (max-height:600px){
  html.tv-ui header{height:44px}
  html.tv-ui .brand svg:first-child{width:28px;height:28px}
  html.tv-ui .brand svg+svg{width:76px}
  html.tv-ui .feature-media{width:min(46%,440px,calc(24vh * 2.33));margin-top:-8px}
  html.tv-ui .feature-body,html.tv-ui .game-head{margin-top:-48px}
  html.tv-ui .feature h2,html.tv-ui .game-head h1{font-size:32px;margin:0 0 2px}
  html.tv-ui .feature h2+p,html.tv-ui .game-desc{font-size:12.5px;line-height:1.35}
  html.tv-ui .feature .primary,html.tv-ui .actions [data-launch]{width:56px;height:56px;margin-top:4px;font-size:12.5px}
  html.tv-ui .feature .primary svg{width:16px;height:16px}
  html.tv-ui .crossing{display:none}
  html.tv-ui .feature+.row{margin-top:4px}
  html.tv-ui .row-head{margin-bottom:6px}
  html.tv-ui .row h2{font-size:22px}
  html.tv-ui .card strong{font-size:14.5px;margin-top:4px}
  html.tv-ui nav{bottom:8px;padding:4px 8px}
  html.tv-ui nav a{min-height:36px;padding:0 12px;font-size:13px}
}
@media(max-width:700px){
  html.tv-ui header{height:calc(58px + env(safe-area-inset-top))}
  html.tv-ui .brand svg:first-child{width:28px;height:28px}
  html.tv-ui .brand svg+svg{width:70px}
  html.tv-ui nav{left:0;right:0;bottom:0;transform:none;border-radius:0;border-inline:0;border-bottom:0;padding:0 max(6px,env(safe-area-inset-right)) env(safe-area-inset-bottom) max(6px,env(safe-area-inset-left));height:var(--bar)}
  html.tv-ui nav a{flex:1;flex-direction:column;justify-content:center;gap:2px;padding:4px 2px;font-size:11.5px;min-height:0}
  html.tv-ui .feature-media{width:100%;aspect-ratio:1.72;margin:0 auto}
  html.tv-ui .feature+.row{margin-top:24px}
  html.tv-ui .grid,html.tv-ui .feature+.row .grid{--columns:2;--gutter:12px}
}

/* Thoughtful organic console selection (zero boxy tab-focus rectangles) */
html.pad-active :focus,html.pad-active :focus-visible{outline:none!important}
.pad-selected{position:relative;z-index:4;transition:transform .16s cubic-bezier(.2,.85,.25,1),filter .16s ease,color .16s ease}
a.card.pad-selected{transform:translateY(-9px) scale(1.10)}
a.card.pad-selected .portal{filter:brightness(1.14) drop-shadow(0 0 18px #ff962490) drop-shadow(0 16px 24px #060302dd)}
a.card.pad-selected .portal::before{inset:-3.8%;background:linear-gradient(115deg,#fff6d1,#ffc458 28%,#ff8220 56%,#ffd776 84%,#fff7dc)}
a.card.pad-selected .cover img{transform:scale(1.06)}
a.card.pad-selected strong{color:#fff7dc;text-shadow:0 2px 12px #ff982499;position:relative}
a.card.pad-selected strong::after{
  content:'';display:block;width:46px;height:3px;margin:5px auto 0;
  background:linear-gradient(90deg,transparent,#ffcf72 22%,#ff9b30 50%,#ffcf72 78%,transparent);
  clip-path:polygon(0 45%,72% 0,100% 48%,44% 100%,10% 85%)
}
.trail a.card.pad-selected{transform:translateX(8px) scale(1.06)}
.trail a.card.pad-selected strong::after{margin:3px 0 0;width:36px}
.feature .primary.pad-selected,.actions [data-launch].pad-selected{
  transform:scale(1.18);filter:brightness(1.16) drop-shadow(0 0 22px #ffb84d) drop-shadow(0 0 8px #fff1c2)
}
.categories a.pad-selected{transform:translateY(-5px) scale(1.10);color:#fff7dc!important}
.categories a.pad-selected .animal{background:linear-gradient(135deg,#fff5cc,#ffb648);filter:drop-shadow(0 0 18px #ff9624aa)}
.categories a.pad-selected::after{
  content:'';position:absolute;left:50%;bottom:-4px;transform:translateX(-50%);width:54px;height:3px;
  background:linear-gradient(90deg,transparent,#ffd074,#ff9628,#ffd074,transparent)
}
nav a.pad-selected{
  background:linear-gradient(180deg,#ffd47e,#e28c2d)!important;color:#1a0e07!important;
  border-radius:999px;transform:scale(1.06);box-shadow:0 6px 20px #ff96245c
}
nav a.pad-selected svg{color:#1a0e07}
.apk-dl.pad-selected{transform:translateY(-2px) scale(1.07);filter:brightness(1.12) drop-shadow(0 0 20px #ff9c2877)}
.button:not(.primary).pad-selected,.icon-link.pad-selected,.app.pad-selected,.more.pad-selected,.crumb.pad-selected,.tag.pad-selected{
  color:#fff8e6!important;background:#ffaa402e!important;border-radius:999px;padding-inline:16px;
  transform:translateY(-2px) scale(1.06);box-shadow:0 8px 22px #ff8c1a45
}
.gallery a.pad-selected{transform:translateY(-5px) scale(1.10);filter:brightness(1.15) drop-shadow(0 0 18px #ff9e2c88)}
.pad-hints{
  position:fixed;right:max(18px,env(safe-area-inset-right));bottom:max(20px,env(safe-area-inset-bottom));
  z-index:6;display:none;align-items:center;gap:12px;padding:7px 14px;border-radius:999px;
  background:#17110ee8;border:1px solid #ffcf953a;color:var(--muted);font-size:12px;font-weight:600;
  pointer-events:none;box-shadow:0 6px 18px #05030299
}
.pad-hints b{display:inline-grid;place-items:center;min-width:20px;height:20px;padding:0 5px;border-radius:999px;background:var(--ochre);color:#1d1109;font-size:11px;font-weight:800;margin-right:4px}
html.pad-active .pad-hints{display:flex}
@media(max-width:1120px){.pad-hints{display:none!important}}
@media(scripting:none){.search,#library{display:none}}
@media(scripting:enabled){#library[aria-busy]~.install{display:none}}
`;