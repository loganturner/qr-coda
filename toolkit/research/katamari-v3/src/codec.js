// Shared CM coder: encoder side (E), loader text, verification.  Usage as module.
const fs=require('fs');
const DEF={lr:.01,lim:3,ad:1.1,w0:.2,eps:.005};
function loaderText(n,P){P=Object.assign({},DEF,P||{});return (`M={};s="";v=p=z=0;r=1;D=N.innerText;B=(c,j,u)=>{d=0;c=c.map((a,i)=>(a=M[i+M+j+M+a]??={p:.5,n:0},i=M[i+M+u+M+a.n]??={p:${P.w0}},d+=(x=Math.log(a.p/(1-a.p)))*i.p,[a,i,x]));`+
`for(;r<1e5;r*=10)v=+(v+D[p++]);h=1/(1+Math.exp(-d));k=~~((r-2)*h)+1;b=v<k;b?r=k:(v-=k,r-=k);for([a,i,x]of c)i.p+=(b-h)*x*${P.lr},a.p+=(b*${+(1-2*P.eps).toFixed(4)}+${P.eps}-a.p)/(a.n+${P.ad}),a.n+=a.n<${P.lim};return b};`+
`for(;z++<${n};s+=String.fromCharCode(j-128))for(j=1;j<128;)j+=j+B([1,2,3,0].map(i=>i&&s.slice(-i)),j);eval(s)`).replace(/0\./g,'.').replace(/1(\.0\d)/g,'1$1')}
function Enc(P,full){P=Object.assign({},DEF,P||{});const M=new Map();let r=1,low=0n,nd=0;const o={cost:0,near:1};
 const m=+(1-2*P.eps).toFixed(4);
 o.E=(c,j,u,bit)=>{let dd=0;c=c.map((a,i)=>{const ka=i+'[object Object]'+j+'[object Object]'+a;let A=M.get(ka);if(!A)M.set(ka,A={p:.5,n:0});const kw=i+'[object Object]'+u+'[object Object]'+A.n;let W=M.get(kw);if(!W)M.set(kw,W={p:P.w0});const x=Math.log(A.p/(1-A.p));dd+=x*W.p;return[A,W,x]});
  for(;r<1e5;r*=10){if(full)low*=10n;nd++}
  const h=1/(1+Math.exp(-dd)),z=(r-2)*h,k=~~z+1,b=!!bit;const fr=z-Math.floor(z);const dist=Math.min(fr,1-fr);if(dd!==0&&dist<o.near)o.near=dist;if(dd!==0&&dist<1e-9)o.flags=(o.flags||0)+1;
  if(b){o.cost-=Math.log2(k/r);r=k}else{o.cost-=Math.log2(1-k/r);if(full)low+=BigInt(k);r-=k}
  for(const[a,i,x]of c){i.p+=(b-h)*x*P.lr;a.p+=(b*m+P.eps-a.p)/(a.n+P.ad);a.n+=a.n<P.lim}return b};
 o.text=(s0)=>{let s='';for(const ch of s0){const y=ch.charCodeAt(0);if(y>127||y<1)throw Error('non-ascii '+ch);for(let j=1,i=6;i>=0;i--){const b=y>>i&1;o.E([1,2,3,0].map(i=>i&&s.slice(-i)),j,undefined,b);j=j*2+b}s+=ch}};
 o.digits=()=>{for(let z=10n**6n;z>=1n;z/=10n){const v=(low+z-1n)/z*z;if(v<low+BigInt(Math.floor(r)))return v.toString().padStart(nd,'0')}};
 o.nd=()=>nd;return o}
const esc=t=>t.replace(/[^A-Za-z0-9\-._~:\/?@!$&()*+,;=']/g,c=>'%'+c.charCodeAt(0).toString(16).toUpperCase().padStart(2,'0'));
function head(n,P){return "data:text/html,%3Cbody/onload='"+esc(loaderText(n,P))+"'id=N%3E"}
function bits(h,D){return 4+16+h.length*8+4+14+Math.floor(D.length/3)*10+[0,4,7][D.length%3]}
class AB{constructor(o){this.a=new Float32Array(o.length);this.length=o.length}getChannelData(){return this.a}}
// run real loader on digits; returns {text, env}
function runLoader(h,D,runPlayer){const ld=decodeURIComponent(h).match(/onload='(.*)'id=N>/s)[1];
 const env={N:{innerText:D,style:{}},navigator:{},AudioBuffer:AB};const ctx=new Proxy(env,{has:(t,k)=>!(k in globalThis)||k in t,get:(t,k)=>k===Symbol.unscopables?undefined:t[k],set:(t,k,v)=>{t[k]=v;return true}});
 const txt=new Function('c_','with(c_){'+ld.replace('eval(s)','s')+';return s}')(ctx);
 if(runPlayer)new Function('c_','with(c_){'+txt+'\n}')(ctx);return {txt,env}}
module.exports={loaderText,Enc,head,bits,runLoader,AB,esc,DEF};
