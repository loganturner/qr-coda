const base=(ctx,pre='',post='',init='')=>(C,T)=>`S=[];for(q=0;q<${C};q++)for(S[q]=e=[],l=[],o=w=A=0,u=S[q-1]||e,${init}t=0;t<${T};e[t++]=y)if(g=t-o,${pre}X=[${ctx}],y=0,B(X,0,e[t-1]>0?.1:.2)){for(y=1;y<128;)y+=y+B(X,y,.3);l.push(y-=128);w=g;o=t;${post}if(y>1){for(X[0]=A,A=1;A<128;)A+=A+B(X,-A,.5);y+=(A-=128)*128}}`;
const C14='e.slice(-16),[l.slice(-3),g],[l.slice(-6),g],l.slice(-16),[e[t-256],e[t-128]],[u[t],l.slice(-1)],[g,w,t&15],e.slice(-24),[l.slice(-8),g],[u[t],u[t-1],u[t+1]],[q,t>>6],[u[t],g],[l.slice(-1),g],[e[t-64],e[t-65]]';
// echo: best (channel<q, delay -8..8) by decayed pitch agreement
const echoUpd=`for(k=0;k<q*17;k++)(Y[k]=(Y[k]|0)*.9+((S[k/17|0][t-k%17+8]&127)==y))>Y[K]&&(K=k);`;
const echoV='(S[K/17|0]||e)[t-K%17+8]';
module.exports={
 v11:base(C14),
 echo1:base(C14+`,[${echoV}]`,'',echoUpd,'Y=[],K=0,'),
 echo2:base(C14+`,[${echoV},g]`,'',echoUpd,'Y=[],K=0,'),
 echo3:base(C14+`,[${echoV},l.slice(-1)],[${echoV}&127,g>9]`,'',echoUpd,'Y=[],K=0,'),
};
const V=module.exports;
V.A=base(C14+',[t&63,q]');V.B=base(C14+',[e[t-32],e[t-16]]');V.Cc=base(C14+',[l.slice(-2),g,t&7]');
V.D=base(C14.replace('e.slice(-24)','e.slice(-32)'));V.E=base(C14+',[u[t],(S[q-2]||e)[t]]');V.F=base(C14+',[e[t-192],e[t-384]]');
V.G=base(C14+',[l.slice(-2),e[t-64]]');V.H=base(C14+',[e[t-512],e[t-1024]]');
const PL=require('./player.js');const L=PL.CTX.split(/,(?![^\[]*\])/);
V.full=base(PL.CTX);
L.forEach((c,i)=>{V['abl'+i]=base(L.filter((_,k)=>k!==i).join(','))});
module.exports.L=L;
const b2=(f)=>(C,T)=>f(PL.dec(PL.CTX).replace('q<C','q<'+C).replace('t<T','t<'+T));
V.u1=b2(d=>d.replace('B(X,y,.3)','B(X,y,y)'));
V.u2=b2(d=>d.replace('B(X,-A,.5)','B(X,-A,-A)'));
V.u3=b2(d=>d.replace('B(X,0,e[t-1]>0?.1:.2)','B(X,0,g>8?9:g)'));
V.u4=b2(d=>d.replace('B(X,0,e[t-1]>0?.1:.2)','B(X,0,[e[t-1]>0,t&3])'));
V.u5=b2(d=>d.replace('B(X,y,.3)','B(X,y,y>7?.3:y)'));
V.u6=b2(d=>d.replace('B(X,0,e[t-1]>0?.1:.2)','B(X,0,e[t-1]>0?.1:q)'));
