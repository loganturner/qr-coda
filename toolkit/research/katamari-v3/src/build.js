// node build.js in.json outprefix [--cost]   in.json: {S:grid, data:"comma numbers", P:{coder params}, ctx?:string}
const C=require('./codec.js'),fs=require('fs');const PL=require(process.env.PLAYER||'./player.js');
const J=JSON.parse(fs.readFileSync(process.argv[2]));const out=process.argv[3];const costOnly=process.argv.includes('--cost');
const G=J.S,nb=7,P=J.P||{};
const text=PL.player(J.ctx)+(J.data?'//'+J.data:'');
if(PL.player(J.ctx).includes('//'))throw Error('player contains //');
const e=C.Enc(P,!costOnly);e.text(text);const ct=e.cost;
const g=new Proxy({s:text},{has:(t,k)=>k!=='B',get:(t,k)=>k===Symbol.unscopables?undefined:(k in t?t[k]:globalThis[k]),set:(t,k,v)=>{t[k]=v;return true}});
const per=G.map(r=>r.map(()=>0));
const feed=(X,j,u)=>{const y=G[g.q][g.t],n=y&127,at=y>>7;let b;if(j===0)b=y>0;else if(j>0)b=n>>(6-(31-Math.clz32(j)))&1;else b=at>>(nb-1-(31-Math.clz32(-j)))&1;const c0=e.cost;e.E(X,j,u,b);per[g.q][g.t]+=e.cost-c0;return b};
new Function('B','g_','with(g_){'+PL.head+PL.dec(J.ctx)+'}')(feed,g);
if(!g.S.every((a,q)=>a.every((v,t)=>v===G[q][t])))throw Error('feeder mismatch');
const res={player_chars:J.data?text.lastIndexOf('//'):text.length,data_chars:(J.data||'').length,text_bytes:+(ct/8).toFixed(1),score_bytes:+((e.cost-ct)/8).toFixed(1),notes:G.flat().filter(v=>v>1).length,near:e.near,flags:e.flags||0};
const h=C.head(text.length,P);res.head=h.length;res.est_bits=Math.round(4+16+h.length*8+4+14+(e.cost/Math.log2(10)+8)*10/3);res.est_spare=+((23648-res.est_bits)/8).toFixed(1);
if(costOnly){if(out)fs.writeFileSync(out+'.cells.json',JSON.stringify(per));console.log(JSON.stringify(res));process.exit()}
const D=e.digits();res.digits=D.length;res.bits=C.bits(h,D);res.spare_bytes=+((23648-res.bits)/8).toFixed(1);
const t0=Date.now();const {txt,env}=C.runLoader(h,D,true);res.text_ok=txt===text;
res.verified=res.text_ok&&env.S.length===G.length&&env.S.every((a,q)=>a.length===G[q].length&&a.every((v,t)=>v===G[q][t]));res.render_ms=Date.now()-t0;
fs.writeFileSync(out+'.uri',h+D);fs.writeFileSync(out+'.head',h);fs.writeFileSync(out+'.digits',D);fs.writeFileSync(out+'.player.txt',text);
fs.writeFileSync(out+'.f32',Buffer.from(env.Z.a.buffer));fs.writeFileSync(out+'.cells.json',JSON.stringify(per));
console.log(JSON.stringify(res));
