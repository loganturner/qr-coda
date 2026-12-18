// node lab.js score.json variant  -> cost of dec text + score under that dec variant (encoder params P via env)
const C=require('./codec.js'),fs=require('fs');
const G=JSON.parse(fs.readFileSync(process.argv[2]));const V=require('./variants.js')[process.argv[3]];
const P=JSON.parse(process.env.P||'{}');const nb=7;
const dec=V(G.length,G[0].length);
const e=C.Enc(P,0);e.text(dec);const ct=e.cost;const acc={p0:0,p1:0,pitch:0,attr:0};
const g=new Proxy({},{has:(t,k)=>k!=='B',get:(t,k)=>k===Symbol.unscopables?undefined:(k in t?t[k]:globalThis[k]),set:(t,k,v)=>{t[k]=v;return true}});
const feed=(X,j,u)=>{const y=G[g.q][g.t],n=y&127,at=y>>7;let b;if(j===0)b=y>0;else if(j>0)b=n>>(6-(31-Math.clz32(j)))&1;else b=at>>(nb-1-(31-Math.clz32(-j)))&1;const c0=e.cost;e.E(X,j,u,b);const d=e.cost-c0;
 if(j===0){if(b)acc.p1+=d;else acc.p0+=d}else if(j>0)acc.pitch+=d;else acc.attr+=d;return b};
const t0=Date.now();new Function('B','g_','with(g_){'+dec+'}')(feed,g);
const ok=g.S.every((a,q)=>a.every((v,t)=>v===G[q][t]));
for(const k in acc)acc[k]=+(acc[k]/8).toFixed(0);
console.log(process.argv[3].padEnd(10),'text',dec.length,'ch',(ct/8).toFixed(0),'B  score',((e.cost-ct)/8).toFixed(1),'total',(e.cost/8).toFixed(1),JSON.stringify(acc),ok?'':'MISMATCH',(Date.now()-t0)+'ms');
