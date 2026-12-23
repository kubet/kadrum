import { build } from 'esbuild';
import { copyFileSync as copy, cpSync, mkdtempSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

// Leave the playable export in place until the new offline build is complete.
const dir=mkdtempSync('.build-');
try {
  cpSync('public',dir,{recursive:true});
  copy('node_modules/three/LICENSE',`${dir}/three-license.txt`);
  await build({entryPoints:['src/game.js'],outfile:`${dir}/game.js`,external:['./kadrum.min.js','./mechanics.min.js'],
    format:'esm',bundle:true,minify:true,legalComments:'none',target:'es2020'});
  const cli=process.env.KADRUM_CLI;
  execFileSync(cli?process.execPath:'kadrum',cli?[cli,'pwa',dir]:['pwa',dir],{stdio:'inherit'});
  cpSync(dir,'dist',{recursive:true,filter:file=>file!==`${dir}/sw.js`});
  copy(`${dir}/sw.js`,'dist/sw.js');
} finally {
  rmSync(dir,{recursive:true,force:true});
}
