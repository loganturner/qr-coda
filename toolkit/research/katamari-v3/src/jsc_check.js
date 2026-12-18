// run with node or bun: decodes the URI with the real loader, prints a hash of text+score
const C=require('./codec.js'),fs=require('fs');const U=fs.readFileSync(process.argv[2],'utf8');const i=U.indexOf("'id=N%3E")+8;
const h=U.slice(0,i),D=U.slice(i);const ld=decodeURIComponent(h).match(/onload='(.*)'id=N>/s)[1];
const env={N:{innerText:D,style:{}},navigator:{}};const ctx=new Proxy(env,{has:(t,k)=>!(k in globalThis)||k in t,get:(t,k)=>k===Symbol.unscopables?undefined:t[k],set:(t,k,v)=>{t[k]=v;return true}});
const txt=new Function('c_','with(c_){'+ld.replace('eval(s)','s')+';return s}')(ctx);
const dec=txt.slice(0,txt.indexOf(';Z=new AudioBuffer'));new Function('c_','with(c_){'+dec+'\n}')(ctx);
const crypto=require('crypto');console.log(crypto.createHash('sha256').update(txt+'|'+JSON.stringify(env.S)).digest('hex'),txt.length,env.S.flat().filter(v=>v>1).length);
