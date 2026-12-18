// Generic "advanced codec" player text: identical for every song using the codec. Song data follows the
// text as "//"+DATA and is read with JSON.parse (never executed). DATA, JSON without the outer brackets:
//  [C,T], runs [[rows,ticks,samplesPerTick,slopePerRow],..], [f0,gain,vibDepth,vibRate],
//  waves [[y0,dx,y,dx,y..],..] (dx in 1/64 cycle, sum 64; y in 1/100), voices [[wave,decay],..], drums ["GHKJT",..]
const CTX='e.slice(-16),[l.slice(-3),g],[l.slice(-6),g],l.slice(-16),[e[t-256],e[t-128]],[u[t],l.slice(-1)],[g,w,t&15],e.slice(-32),[l.slice(-8),g],[u[t],u[t-1],u[t+1]],[q,t>>6],[u[t],g],[l.slice(-1),g],[e[t-64],e[t-65]],[t&63,q]';
const head=`[[C,T],R,[O,G,Y,U],W,V,I]=JSON.parse(s.split("/").pop());`;
const dec=(ctx=CTX)=>`S=[];for(q=0;q<C;q++)for(S[q]=e=[],l=[],o=w=A=0,u=S[q-1]||e,t=0;t<T;e[t++]=y)if(g=t-o,X=[${ctx}],y=0,B(X,0,e[t-1]>0?.1:.2)){for(y=1;y<128;)y+=y+B(X,y,.3);l.push(y-=128);w=g;o=t;if(y>1){for(X[0]=A,A=1;A<128;)A+=A+B(X,-A,.5);y+=(A-=128)*128}}`;
const ren=`;X=[];E=9;R.map(([m,k,d,f])=>{for(;m--;d+=f)X.push([k,d]),E+=k*d});`+
`W=W.map(([y,...a],w)=>{for(w=[];a+"";y=a.shift())for(k=a.shift()*8,j=0;j<k;)w.push((y+(a[0]-y)*j++/k)/100);return w});`+
`Z=new AudioBuffer({length:E|0,sampleRate:44100});b=Z.getChannelData(0);`+
`S.map(e=>{let i=0,E=0,s=0,P=0,o=0,f=0,L,j,v,w,z,y,H,J,K,F,n,k,r,h,d;e.map((c,t)=>{[h,d]=X[t];if(c){n=c&127;f=n<100&s>1&s<100&t-o<3&(n-s)**2<9?s-n:0;s=n;o=t;j=i;L=0;v=G*2**(-(c>>7&7)/2);`+
`if(s>99){[y,H,K,J,z]=I.slice(s*5-500);H=2**-H;y=2**(y/2-3.5);J=J>0&&2**(J/2-3.5);z*=.0952;K=K*6+2}else[w,K]=V.slice(c>>10<<1),w=W[w];K=Math.exp(-K/44100)}`+
`for(k=h;k--;f-=Math.sign(f)){F=2**((s+f+(t-o>1&&Y*Math.sin(i/U))-50)/12)*O;n=(E+=d)-i|0;if(s<2|v<1e-4)i+=n;else for(;n--;v*=K)b[i++]+=v*(s>99?y*((r=Math.random()*2-1)-(L+=(r-L)*H))+(J&&J*Math.sin(z*Math.sqrt(i-j))):w[(P+=F)%1*512|0])}})});`;
const ui=`g=_=>{x&&x.close();(q=new AudioBufferSourceNode(x=new AudioContext,{buffer:Z,loop:1})).connect(x.destination);q.start()};p=_=>x?x.state<"s"?x.suspend():x.resume():g();x=0;(navigator.audioSession||{}).type="playback";N.style.zoom=4;N.innerHTML="<button onclick=p()>Play/Pause<button onclick=g()>Restart"`;
const player=(ctx)=>head+dec(ctx)+ren+ui;
module.exports={dec,CTX,head,ren,ui,player};
