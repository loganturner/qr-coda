// node encode.js song.json [outprefix]   Builds the player text, entropy-codes it with the score, verifies by decoding.
// node encode.js song.json --pcm out.f32  Renders the score through the exact player code instead.
const fs=require('fs');const J=JSON.parse(fs.readFileSync(process.argv[2],'utf8'));const PCM=process.argv[3]=='--pcm';
const P=Object.assign({lr:.01,lim:3,ad:1.1,w0:.2,eps:.005},J.params||{});
const {S:G,T,N,waves,voices,drums,runs}=J,C=G.length,nb=3+Math.ceil(Math.log2(Math.max(1,voices.length)));
const num6=x=>String(+(+x).toPrecision(6)).replace(/^0\./,'.');
const num=x=>String(+x.toPrecision(4)).replace(/^0\./,'.').replace(/^-0\./,'-.');
// ---- player text (this is what the QR carries, compressed)
const dec=`S=[];for(q=0;q<${C};q++)for(S[q]=e=[],l=[],o=w=A=0,u=S[q-1]||e,t=0;t<${T};e[t++]=y)if(g=t-o,X=[e.slice(-16),[l.slice(-3),g],[l.slice(-6),g],l.slice(-16),[e[t-256],e[t-128]],[u[t],l.slice(-1)],[g,w,t&15],e.slice(-24),[l.slice(-8),g],[u[t],u[t-1],u[t+1]],[q,t>>6],[u[t],g],[l.slice(-1),g],[e[t-64],e[t-65]]],y=0,B(X,0,e[t-1]>0?.1:.2)){for(y=1;y<128;)y+=y+B(X,y,.3);l.push(y-=128);w=g;o=t;if(y>1){for(X[0]=A,A=1;A<${1<<nb};)A+=A+B(X,-A,.5);y+=(A-=${1<<nb})*128}}`;
const one=runs.length==1&&!runs[0][3],ton=waves.length>0,dr=drums.length>0,st=J.arps?4:2;
const vs=voices.map(v=>''+v[0]+v[1]+(J.arps?v[2].toString(36)+v[3].toString(36):'')).join('');
const wv=J.interp?`(r=w[(x=P%1*${N})|0])+(w[x+1&${N-1}]-r)*(x%1)`:`w[P%1*${N}|0]`;
const wave=`(P+=F,${wv})`,drum=`G*((r=Math.random()*2-1)-(L+=(r-L)*H))+(J&&J*Math.sin(T*Math.sqrt(i-I)))`;
const pit=`s${J.glide?'+f':''}${J.arps?'+a[(h-k-1)%3]':''}${J.vib?'+(t-o>1&&.22*Math.sin(i/919))':''}-50`;
const setD=`I=i;L=0;[G,H,K,J,T]=[..."${drums.map(d=>d.join('')).join('')}"].slice(s*5-500);H=2**-H;[G,J]=[G,J].map(x=>x>0&&2**(x/2-3.5));T*=.0952;K=K*6+2`;
const setV=`w=[..."${vs}"].slice((c>>10)*${st});K=.3*2**w[1];${J.arps?'a=[0,...w.slice(2,4).map(x=>parseInt(x,36))];':''}w=W[w[0]]`;
const ren=(one?'':`R=[];[${runs.map(r=>'['+r.map(x=>num6(x)).slice(0,r[3]?4:3)+']')}].map(([n,k,d,e])=>{for(;n--;${runs.some(r=>r[3])?'d+=e||0':''})R.push([k,d])});`)+(ton?`W=${JSON.stringify(waves.map(w=>w.join('')).join())}.split(",").map(w=>[...w].map(x=>x/4.5-1));`:'')+
`Z=new AudioBuffer({length:${J.length},sampleRate:44100});b=Z.getChannelData(0);S.map(e=>{E=o=${J.glide?'f=':''}0;${one?`h=${runs[0][1]};d=${num6(runs[0][2])};`:''}let i=0,s=0,P=0,V=0,w,${J.arps?'a=[0],':''}${dr?'I,L,T,G,H,J,':''}x,K,F,n,r;e.map((c,t)=>{${one?'':'[h,d]=R[t];'}if(n=c&127){${J.glide?'f=n<100&s>1&s<100&t-o<3&(n-s)**2<9?s-n:0;':''}s==n||(o=t);s=n;V=${num(J.gain)}*2**(-(c>>7&7)/2);${ton&&dr?`if(s>99){${setD}}else{${setV}}`:`if(s>1){${dr?setD:setV}}`}K=Math.exp(-K/44100)}for(k=h;k--;${J.glide?'f-=Math.sign(f)':''}){${ton?`F=2**((${pit})/12)*${J.f0.toPrecision(5).replace(/^0/,'')};`:''}n=(E+=d)-i|0;if(s<2|V<1e-4)i+=n;else for(;n--;V*=K)b[i++]+=V*${ton&&dr?`(s>99?${drum}:${wave})`:ton?wave:`(${drum})`}}})})`;
const L=J.labels||['Play/Pause','Restart'],q=s=>s.replace(/[<&"\\]/g,'');
const ui=`g=_=>{x&&x.close();x=new AudioContext;q=x.createBufferSource();q.buffer=Z;${J.loop===false?'':'q.loop=1;'}q.connect(x.destination);q.start()};x=0;(navigator.audioSession||{}).type="playback";N.style.zoom=4;N.innerHTML="${J.title?`<small>${q(J.title)}</small><br>`:''}<button onclick=x?x.state==\\"running\\"?x.suspend():x.resume():g()>${q(L[0])}</button> <button onclick=g()>${q(L[1])}</button>"`;
let textP=dec+ren+';'+ui;
if(process.env.STRIP){const lits=[JSON.stringify(waves.map(w=>w.join('')).join()),'"'+vs+'"','"'+drums.map(d=>d.join('')).join('')+'"','['+runs.map(r=>'['+r.map(x=>num6(x)).slice(0,r[3]?4:3)+']')+']','length:'+J.length,'<'+C+';','<'+T+';',num(J.gain)+'*'];
 const rep=['WV','VS','DR','RU','length:LN','<CC;','<TT;','GN*'];lits.forEach((l,i)=>{if(!textP.includes(l))console.error('missing',i,l.slice(0,40));textP=textP.split(l).join(rep[i])});
 fs.writeFileSync('lits.txt',lits.join('\n'))}
if([...textP].some(c=>c.charCodeAt(0)>127||c.charCodeAt(0)<1))throw Error('player text must be ASCII; use plain letters in title and labels');
class AB{constructor(o){this.a=new Float32Array(o.length)}getChannelData(){return this.a}}
if(PCM){const b=new Function('S','AudioBuffer','var R,W,Z,b;'+ren+';return b')(G,AB);fs.writeFileSync(process.argv[4],Buffer.from(b.buffer));process.exit()}
// ---- loader: plain JS in the URI, decodes everything else
const loader=n=>(`M={};s="";v=p=z=0;r=1;D=N.innerText;B=(c,j,u)=>{d=0;c=c.map((a,i)=>(a=M[[i,j,a]]??={p:.5,n:0},i=M[[i,u,a.n]]??={p:${P.w0}},d+=(x=Math.log(a.p/(1-a.p)))*i.p,[a,i,x]));`+
`for(;r<1e5;r*=10)v=v*10+ +D[p++];h=1/(1+Math.exp(-d));k=~~((r-2)*h)+1;b=v<k;b?r=k:(v-=k,r-=k);for([a,i,x]of c)i.p+=(b-h)*x*${P.lr},a.p+=(b*${+(1-2*P.eps).toFixed(4)}+${P.eps}-a.p)/(a.n+${P.ad}),a.n+=a.n<${P.lim};return b};`+
`for(;z++<${n};s+=String.fromCharCode(j-128))for(j=1;j<128;)j+=j+B([1,2,3,0].map(i=>i&&s.slice(-i)),j);eval(s)`).replace(/0\./g,'.').replace(/1(\.0\d)/g,'1$1');
const head0=()=>0;let M=new Map(),r=1,low=0n,nd=0,cost=0;const get=(k,f)=>{let v=M.get(k);if(!v)M.set(k,v=f());return v};
const E=(c,j,u,bit)=>{let dd=0;c=c.map((a,i)=>{a=get(''+[i,j,a],()=>({p:.5,n:0}));const w=get(''+[i,u,a.n],()=>({p:P.w0})),x=Math.log(a.p/(1-a.p));dd+=x*w.p;return[a,w,x]});
 for(;r<1e5;r*=10){low*=10n;nd++}
 const h=1/(1+Math.exp(-dd)),k=~~((r-2)*h)+1,b=!!bit;if(b){cost-=Math.log2(k/r);r=k}else{cost-=Math.log2(1-k/r);low+=BigInt(k);r-=k}
 const m=+(1-2*P.eps).toFixed(4);for(const[a,i,x]of c){i.p+=(b-h)*x*P.lr;a.p+=(b*m+P.eps-a.p)/(a.n+P.ad);a.n+=a.n<P.lim}return b};
let s='';for(const ch of textP){const y=ch.charCodeAt(0);for(let j=1,i=6;i>=0;i--){const b=y>>i&1;E([1,2,3,0].map(i=>i&&s.slice(-i)),j,undefined,b);j=j*2+b}s+=ch}
const ct=cost;if(process.env.TEXTONLY){fs.writeFileSync((process.env.OUT||'p')+'.js',textP);console.log(JSON.stringify({player_bytes:+(ct/8).toFixed(1),chars:textP.length,head:head0()}));process.exit()}{const g={S:0,q:0,e:0,l:0,o:0,w:0,A:0,u:0,t:0,g:0,X:0,y:0};
 const feed=(X,j,u)=>{const y=G[g.q][g.t],n=y&127,at=y>>7;let b;if(j===0)b=y>0;else if(j>0)b=n>>(6-(31-Math.clz32(j)))&1;else b=at>>(nb-1-(31-Math.clz32(-j)))&1;return E(X,j,u,b)};
 new Function('B','g_','with(g_){'+dec+'}')(feed,g)}
let D;for(let z=10n**6n;z>=1n;z/=10n){const v=(low+z-1n)/z*z;if(v<low+BigInt(Math.floor(r))){D=v.toString().padStart(nd,'0');break}}
const esc=t=>t.replace(/[^A-Za-z0-9\-._~:\/?@!$&()*+,;=']/g,c=>'%'+c.charCodeAt(0).toString(16).toUpperCase().padStart(2,'0'));
const ld=loader(textP.length),head="data:text/html,%3Cbody/onload='"+esc(ld)+"'id=N%3E";
const bits=4+16+head.length*8+4+14+Math.floor(D.length/3)*10+[0,4,7][D.length%3];
const out={bits,limit:23648,spare_bytes:+((23648-bits)/8).toFixed(1),head:head.length,player:+(ct/8).toFixed(1),music:+((cost-ct)/8).toFixed(1),digits:D.length,verified:null};
if(process.argv[3]){ // decode with the real loader and compare
 const env={N:{innerText:D,style:{}},navigator:{},AudioBuffer:AB};const ctx=new Proxy(env,{has:(t,k)=>!(k in globalThis)||k in t,get:(t,k)=>k===Symbol.unscopables?undefined:t[k]});
 const body=ld.replace('eval(s)','s');const txt=new Function('c_','with(c_){'+body+';return s}')(ctx);out.verified=txt===textP;
 if(out.verified){new Function('c_','with(c_){'+dec+'}')(ctx);out.verified=env.S.every((a,q)=>a.every((v,t)=>v===G[q][t]))}
 fs.writeFileSync(process.argv[3]+'.head',head);fs.writeFileSync(process.argv[3]+'.digits',D);fs.writeFileSync(process.argv[3]+'.player.js',textP)}
console.log(JSON.stringify(out));
