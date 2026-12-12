import { ochre, rock } from './brand.js';

export const CSS = `
:root{color-scheme:dark;--ground:${rock};--stone:#242421;--sand:#f5eddf;--muted:#bdb7ac;--ochre:${ochre};--sun:#ffca54;--rail:208px;--gap:clamp(24px,3.5vw,64px);font:16px/1.5 system-ui,sans-serif;color:var(--sand);background:var(--ground)}
*{box-sizing:border-box}
[hidden]{display:none!important}
body,h1,h2,p,ul,figure,dl,dd{margin:0}
body{padding-left:var(--rail);overflow-wrap:anywhere}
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
h1,h2{line-height:1.15;letter-spacing:-.035em;font-weight:700}
h1{font-size:clamp(30px,2.7vw,42px)}
h2{font-size:clamp(22px,1.9vw,30px)}
p{color:var(--muted);text-wrap:pretty}
strong{color:var(--sand);font-weight:640}
header{position:fixed;inset:0 auto 0 0;width:var(--rail);padding:0 14px;background:#131311;overflow:auto}
.brand,nav a,.button,.search,.more,.row h2 a,.crumb,.actions,.app,.player-bar button,.install h2,.heading h1{display:flex;align-items:center;gap:10px}
.brand{height:104px;padding-inline:8px}
.brand svg:first-child{color:var(--ochre);width:42px;height:42px}
.brand svg+svg{width:106px;height:auto}
nav{display:grid;gap:7px;margin-top:12px}
nav a{font-size:15px;font-weight:570;letter-spacing:-.01em;gap:14px;padding:14px;color:var(--muted);border-radius:10px}
nav svg{width:23px;height:23px}
nav a:hover,.button:hover,.categories a:hover{background:#302f2b}
nav [aria-current]{color:var(--sand);background:#2a2823}
nav [aria-current] svg,.heading h1 svg,.install svg{color:var(--ochre)}
main{max-width:1480px;margin:auto;padding:0 var(--gap) 80px}
.top{min-height:104px;display:flex;align-items:center;justify-content:space-between;gap:16px;padding:24px 0}
.heading{display:grid;gap:14px}
.crumb,.more,.app,.tags{font-weight:550;font-size:15px;color:var(--ochre)}
.crumb,.more,.app{min-height:40px;width:fit-content}
.search{color:var(--muted);background:var(--stone);border-radius:12px;width:min(34vw,340px);padding:0 14px;height:44px;flex:none}
.search input{outline:none;min-width:0;width:100%;color:var(--sand);height:100%}
.search input::placeholder{color:var(--muted)}
kbd{font-size:14px;color:var(--muted)}
.search:focus-within kbd{display:none}
.button{display:inline-flex;justify-content:center;font-weight:650;padding:0 20px;min-height:46px;border-radius:10px;background:var(--stone)}
.primary{color:#231b0f;background:var(--sun);padding-inline:30px;min-height:48px;font-size:17px;font-weight:720}
.primary:hover{color:#231b0f;background:#ffdb84}
.primary svg{width:17px;height:17px}
.cover{display:grid;place-items:center;position:relative;overflow:hidden;border-radius:12px;background:#30302b;aspect-ratio:16/9;width:100%;color:var(--ochre)}
.cover>span{font-size:clamp(32px,5vw,80px);font-weight:800}
.cover img{position:absolute;inset:0}
.cover [data-game-icon]{object-fit:contain;padding:8%;background:#30302b}
.cover:has(img:not([hidden]))>span{visibility:hidden}
.feature{isolation:isolate;position:relative;overflow:hidden;border-radius:18px;display:flex;align-items:center;min-height:clamp(350px,30vw,470px);background:var(--stone)}
.feature-media{position:absolute;inset:0 0 0 22%;z-index:-1;mask-image:linear-gradient(90deg,transparent 0%,black 43%)}
.feature .cover{height:100%;aspect-ratio:auto;border-radius:0}
.feature [data-cover]{object-position:50% 57%}
.feature-body{width:50%;padding:38px 0 38px clamp(26px,3.4vw,60px)}
.label{text-transform:uppercase;letter-spacing:.16em;font-weight:720;font-size:12px;color:var(--ochre)}
.feature h2{font-size:clamp(38px,4.1vw,72px);line-height:1.04;letter-spacing:-.05em;margin:12px 0 16px}
.feature-body h2+p{font-size:clamp(16px,1.35vw,21px);color:#e3ddd1;max-width:min(34ch,82%)}
.feature .primary{margin-top:28px}
.row,.releases,.address,.install{margin-top:38px}
.row-head{display:flex;align-items:center;justify-content:space-between;min-height:40px;margin-bottom:12px}
.row h2 svg{width:20px;color:var(--ochre)}
.grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:26px 18px}
.row .grid{grid-template-columns:repeat(4,minmax(0,1fr))}
.card{display:block;border-radius:12px}
.card strong{display:block;font-size:17px;line-height:1.3;margin-top:11px;letter-spacing:-.02em}
.card:hover strong,.row h2 a:hover{color:var(--ochre)}
.card:hover .cover,.gallery a:hover{outline:2px solid var(--muted);outline-offset:2px}
.warning{color:#f7b68b}
.categories{display:grid;gap:18px;grid-template-columns:repeat(3,1fr)}
.categories a{display:flex;align-items:center;gap:16px;padding:28px 22px;border-radius:12px;background:var(--stone);font-size:20px;font-weight:650}
.categories svg:first-child{color:var(--ochre);width:34px;height:34px}
.categories svg:last-child{margin-left:auto;color:var(--muted);width:18px}
#results h2,#library>p{margin-bottom:24px}
#library .button{margin-top:18px}
#library li:first-child{grid-column:span 2;grid-row:span 2}
#library li:first-child strong{font-size:26px}
.install,.guide{max-width:66ch}
.install p,.guide p,.address a{display:block;margin-top:14px}
.install h2{font-size:21px}
.guide h2{margin-top:32px}
pre{white-space:pre-wrap;overflow-wrap:anywhere;background:var(--stone);padding:18px;border-radius:10px;font-size:14px;line-height:1.8}
.state,.missing{display:grid;text-align:center;justify-items:center;align-content:center;gap:18px;min-height:40vh}
.missing{min-height:62vh}
.state svg,.missing svg{width:72px;height:72px;color:var(--ochre)}
.missing svg{width:100px;height:100px}
.missing h1{font-size:48px}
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
.gallery a{display:block;width:clamp(72px,8vw,130px);border-radius:7px}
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
.viewport{display:grid;grid-template-rows:auto minmax(0,1fr);height:100%;background:#10100f}
.player-bar{display:grid;grid-template-columns:1fr minmax(0,2fr) 1fr;align-items:center;padding:env(safe-area-inset-top) max(16px,env(safe-area-inset-right)) 0 max(16px,env(safe-area-inset-left));color:var(--muted);font-size:14px}
.player-bar button{min-height:48px;justify-self:start}
.player-bar [data-fullscreen]{justify-self:end}
.player-bar strong{text-align:center;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.stage{position:relative}
.stage iframe,.stage [role=status]{position:absolute;inset:0;border:0;width:100%;height:100%}
.stage [role=status]{z-index:1;background:#10100f;display:grid;place-items:center;pointer-events:none}
@media(max-width:1080px){
:root{--rail:178px;--gap:24px}
header{padding-inline:8px}.brand{gap:6px}.brand svg+svg{width:96px}nav a{padding:12px 9px;gap:10px}
.categories{grid-template-columns:1fr 1fr}.grid{gap:22px 14px}.feature-body h2+p{max-width:92%}
.game{grid-template-columns:minmax(0,1.55fr) minmax(270px,1fr)}.actions{gap:14px}.primary{padding-inline:22px}
}
@media(max-width:900px){
:root{--rail:0px}
header{position:static;overflow:visible;padding:0}
.brand{position:absolute;left:var(--gap);top:0;height:76px;padding:0;gap:6px}
.brand svg:first-child{width:34px;height:34px}.brand svg+svg{width:86px}
nav{position:fixed;inset:auto 0 0;z-index:3;grid-template-columns:repeat(4,1fr);padding:6px 4px calc(6px + env(safe-area-inset-bottom));gap:0;background:#11110f}
nav a{font-size:12px;flex-direction:column;padding:6px 0;gap:4px;white-space:nowrap}
nav [aria-current]{background:none;color:var(--ochre)}
main{padding-bottom:calc(108px + env(safe-area-inset-bottom))}
.top{flex-direction:column-reverse;padding:0 0 18px;align-items:stretch;min-height:0;gap:6px}
.search{align-self:end;width:min(46vw,320px);margin:18px 0;height:40px;gap:8px;padding-inline:12px}
kbd,.heading:empty,main:has(.feature) .heading,.heading:has(.crumb:only-child),#main:has(#results:not([hidden])) .heading{display:none}
.heading{gap:6px}.heading .crumb{min-height:32px}.top:has(.heading:empty),main:has(.feature) .top,.top:has(.crumb:only-child){padding:0;gap:0}
.game{grid-template-columns:1fr}.gallery a{width:90px}
}
@media(max-width:700px){
:root{--gap:18px}
.feature{display:block;min-height:0;border-radius:14px}
.feature-media{position:relative;inset:auto;display:block;mask-image:linear-gradient(black 68%,transparent);z-index:0}
.feature .cover{aspect-ratio:16/9;height:auto}.feature-body{position:relative;padding:0 22px 24px;margin-top:-18px;width:100%;pointer-events:none}.feature-body a{pointer-events:auto}
.feature h2{font-size:36px;margin:8px 0 10px}.feature-body h2+p{font-size:16px;max-width:none}.feature .primary{margin-top:18px;min-height:44px;padding-inline:28px}
.label{font-size:11px}.row,.releases,.address,.install{margin-top:26px}.row-head{margin-bottom:8px}
.grid,.row .grid{grid-template-columns:repeat(2,minmax(0,1fr));gap:20px 12px}.cover{border-radius:9px}.card strong{font-size:15px;margin-top:8px}
.categories{grid-template-columns:1fr;gap:12px}.categories a{padding:18px;font-size:18px}
.game{gap:20px}.gallery{gap:8px;margin-top:10px}.gallery a{width:72px}.game-head h1{margin-block:8px 12px}.game-desc{font-size:16px}.actions{margin-block:20px;gap:20px}
#library li:first-child{grid-row:auto}#library li:first-child strong{font-size:22px}
table{font-size:13px}th,td{padding-right:6px}.lightbox-bar,.lightbox-nav{gap:8px;padding:4px}.lightbox .button{padding-inline:10px;font-size:14px}
.player-bar [data-fullscreen] span{position:absolute;clip-path:inset(50%);width:1px;overflow:hidden}.player-bar [data-fullscreen]{padding-left:20px}.player-bar button{gap:6px}
}
@media(max-width:360px){:root{--gap:12px}.search{width:47vw;padding-inline:8px;gap:4px}.brand svg+svg{width:76px}nav a{font-size:11px}}
@media(scripting:none){.search,#library{display:none}}
`;
