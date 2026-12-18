// cost of v1.1 player + score under the original model, cross-check against its real digits
const C=require('./codec.js'),fs=require('fs');
const txt=fs.readFileSync('v11/v11.player.js','utf8'),G=JSON.parse(fs.readFileSync('v11/v11.score.json'));
const dec=txt.slice(0,txt.indexOf('Z=new AudioBuffer'));const nb=7;
const e=C.Enc({},1);e.text(txt);const ct=e.cost;
const g={S:0,q:0,e:0,l:0,o:0,w:0,A:0,u:0,U:0,t:0,g:0,X:0,y:0};
const feed=(X,j,u)=>{const y=G[g.q][g.t],n=y&127,at=y>>7;let b;if(j===0)b=y>0;else if(j>0)b=n>>(6-(31-Math.clz32(j)))&1;else b=at>>(nb-1-(31-Math.clz32(-j)))&1;return e.E(X,j,u,b)};
new Function('B','g_','with(g_){'+dec+'}')(feed,g);
const D=e.digits(),h=C.head(txt.length);console.log({player:ct/8,score:(e.cost-ct)/8,digits:D.length,bits:C.bits(h,D),head:h.length,near:e.near});
const orig=fs.readFileSync('v11/katamari-v1.1.uri','utf8');console.log('same as v1.1:',orig===h+D);
