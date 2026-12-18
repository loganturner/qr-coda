// node extract.js file.uri outprefix : decodes player text and score with the real loader
const fs=require('fs');const U=fs.readFileSync(process.argv[2],'utf8');const i=U.indexOf("'id=N%3E")+5;
const head=decodeURIComponent(U.slice(0,i+3)),D=U.slice(i+3);
const ld=head.match(/onload='(.*)'id=N>/s)[1];
class AB{constructor(o){this.a=new Float32Array(o.length);this.length=o.length}getChannelData(){return this.a}}
const env={N:{innerText:D,style:{}},navigator:{},AudioBuffer:AB};
const ctx=new Proxy(env,{has:(t,k)=>!(k in globalThis)||k in t,get:(t,k)=>k===Symbol.unscopables?undefined:t[k]});
const txt=new Function('c_','with(c_){'+ld.replace('eval(s)','s')+';return s}')(ctx);
fs.writeFileSync(process.argv[3]+'.player.js',txt);fs.writeFileSync(process.argv[3]+'.loader.js',ld);
new Function('c_','with(c_){'+txt+'}')(ctx);
fs.writeFileSync(process.argv[3]+'.score.json',JSON.stringify(env.S));
fs.writeFileSync(process.argv[3]+'.f32',Buffer.from(env.Z.a.buffer));
console.log(txt.length,env.S.length,env.S[0].length,D.length,'pos',env.p);
