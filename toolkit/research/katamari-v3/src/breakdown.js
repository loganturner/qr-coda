const C=require('./codec.js'),fs=require('fs');
const txt=fs.readFileSync('v11/v11.player.js','utf8'),G=JSON.parse(fs.readFileSync(process.argv[2]||'v11/v11.score.json'));
const dec=txt.slice(0,txt.indexOf('Z=new AudioBuffer'));const nb=7;
const e=C.Enc({},0);e.text(txt);const ct=e.cost;const acc={pres0:0,pres1:0,pitch:0,attr:0,n0:0,n1:0};
const g={S:0,q:0,e:0,l:0,o:0,w:0,A:0,u:0,U:0,t:0,g:0,X:0,y:0};
const feed=(X,j,u)=>{const y=G[g.q][g.t],n=y&127,at=y>>7;let b;if(j===0)b=y>0;else if(j>0)b=n>>(6-(31-Math.clz32(j)))&1;else b=at>>(nb-1-(31-Math.clz32(-j)))&1;const c0=e.cost;e.E(X,j,u,b);const d=e.cost-c0;
 if(j===0){if(b){acc.pres1+=d;acc.n1++}else{acc.pres0+=d;acc.n0++}}else if(j>0)acc.pitch+=d;else acc.attr+=d;return b};
new Function('B','g_','with(g_){'+dec+'}')(feed,g);
for(const k in acc)if(!k.startsWith('n'))acc[k]=+(acc[k]/8).toFixed(1);console.log('player',ct/8,'score',(e.cost-ct)/8,acc);
