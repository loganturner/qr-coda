// Codec 01 reference encoder, decoder check and renderer (QR Coda format v1, SPEC.md sections 1, 2 and 6a).
//   node codec01.js song.json out/prefix     writes prefix.head, prefix.digits, prefix.player.js and prints a JSON report
//   node codec01.js song.json out/prefix --no-range-check   same, skipping the Bagatelle range checks (for must-reject test vectors only)
//   node codec01.js song.json --pcm out.f32  renders the song with the real player text (float32 mono, 44.1 kHz)
// song.json: {meta:{title,artist,deck,card}, C, T, runs:[[rows,ticks,samplesPerTick,perRowChange]] (stored in units of 1/256 sample), loop:[on,startRow],
//   gain, tune (cents), flags:{w32,interp,vib,glide,arps}, waves:[[digits]], voices:[[wave,decay,arp1,arp2]],
//   drums:[[5 digits]], roles:[0-4 per channel], programs:null|[GM per voice], score:[[cells per row] per channel],
//   voices may carry a 5th digit, vibrato depth (default 4); programMode 1 (per voice, default) or 2 (per channel); drumKeys: null|[GM key per drum];
//   output: optional 'element' | 'webaudio' (page playback, SPEC 3.5; default element unless the loop point is after 0)}
'use strict';
const fs = require('fs');

// ---- the coder's fixed parameters (part of codec 01)
const P = {lr: .01, lim: 3, ad: 1.1, w0: .2, eps: .005};

// ---- tailored player (format v1): this song's settings written in as literals; the song stream still carries
// the same settings for players that do not run the page. 
function makePlayer(J) {
  const num = x => String(+x).replace(/^0\./, '.').replace(/^-0\./, '-.'), sig = (x, n) => num(+(+x).toPrecision(n));     // the page only has to sound like the song (SPEC 3.3): tuning and level need few digits
  const F = J.flags, nv = J.voices.length, ton = J.waves.length > 0, dr = J.drums.length > 0, N = F.w32 ? 32 : 16;
  let Q = 8; while (Q < 8 * nv) Q *= 2;
  const runs = J.runs.map(([n, k, d, e]) => [n, k, d / 256, e / 256]);
  const one = runs.length == 1 && !runs[0][3];
  // length and loop start, by the same accumulation the renderer uses
  let E = 0, Ls = 0, t = 0;
  for (const [n, k, d0, e] of runs) for (let i = 0, d = d0; i < n; i++, d += e, t++) { if (t == J.loop[1]) Ls = E | 0; for (let z = k; z--;) E += d }
  const len = (E | 0) + 9;
  const vd = v => v[4] ?? 4;     // Bagatelle 0.2 vibrato depth digit per voice (x 0.055 semitones; 4 = the old fixed 0.22)
  const vs = J.voices.map(v => '' + v[0] + v[1] + (F.arps ? v[2].toString(36) + v[3].toString(36) : '') + (F.vib ? vd(v) : '')).join(''), st = (F.arps ? 4 : 2) + (F.vib ? 1 : 0);
  const wv = F.interp ? `(r=w[(x=P%1*${N})|0])+(w[x+1&${N - 1}]-r)*(x%1)` : `w[P%1*${N}|0]`;
  const wave = `(P+=F,${wv})`, drum = `G*((r=(Xs=(Xs*69069+1)%2**32)/2**31-1)-(L+=(r-L)*H))+(J&&J*Math.sin(T*Math.sqrt(i-I)))`;
  const pit = `s${F.glide ? '+f' : ''}${F.arps ? '+a[(h-k-1)%3]' : ''}${F.vib ? '+(t-o>1&&Y*Math.sin(i/919))' : ''}-50`;
  const setD = `I=i;L=0;[G,H,K,J,T]=[..."${J.drums.map(d => d.join('')).join('')}"].slice(s*5-500);H=2**-H;[G,J]=[G,J].map(x=>x>0&&2**(x/2-3.5));T*=.0952;K=K*6+2`;
  const setV = `w=[..."${vs}"].slice((c>>10)*${st});K=.3*2**w[1];${F.arps ? 'a=[0,...w.slice(2,4).map(x=>parseInt(x,36))];' : ''}${F.vib ? `Y=w[${F.arps ? 4 : 2}]*.055;` : ''}w=W[w[0]]`;
  const f0 = 440 * 2 ** (J.tune / 1200) / 44100, gain = J.gain / 1024;
  const dec = `S=[];for(q=0;q<${J.C};q++)for(S[q]=e=[],l=[],o=w=A=0,u=S[q-1]||e,t=0;t<${J.T};e[t++]=y)if(g=t-o,X=[e.slice(-16),[l.slice(-3),g],[l.slice(-6),g],l.slice(-16),[e[t-256],e[t-128]],[u[t],l.slice(-1)],[g,w,t&15],e.slice(-24),[l.slice(-8),g],[u[t],u[t-1],u[t+1]],[q,t>>6],[u[t],g],[l.slice(-1),g],[e[t-64],e[t-65]]],y=0,B(X,0,e[t-1]>0?.1:.2)){for(y=1;y<128;)y+=y+B(X,y,.3);l.push(y-=128);w=g;o=t;if(y>1){for(X[0]=A,A=1;A<${Q};)A+=A+B(X,-A,.5);y+=(A-=${Q})*128}}`;
  const ren = (one ? '' : `R=[];[${runs.map(r => '[' + r.map(x => num(x)).slice(0, r[3] ? 4 : 3) + ']')}].map(([n,k,d,e])=>{for(;n--;${runs.some(r => r[3]) ? 'd+=e||0' : ''})R.push([k,d])});`) +
    (ton ? `W=${JSON.stringify(J.waves.map(w => w.join('')).join())}.split(",").map(w=>[...w].map(x=>x/4.5-1));` : '') +
    `Z=new AudioBuffer({length:${len},sampleRate:44100});b=Z.getChannelData(0);S.map(e=>{E=o=${F.glide ? 'f=' : ''}0;${dr ? 'Xs=1;' : ''}${one ? `h=${runs[0][1]};d=${num(runs[0][2])};` : ''}let i=0,s=0,P=0,V=0,w,${F.arps ? 'a=[0],' : ''}${F.vib ? 'Y=0,' : ''}${dr ? 'I,L,T,G,H,J,' : ''}x,K,F,n,r;e.map((c,t)=>{${one ? '' : '[h,d]=R[t];'}if(n=c&127){${F.glide ? 'f=n<100&s>1&s<100&t-o<3&(n-s)**2<9?s-n:0;' : ''}s==n||(o=t);s=n;V=${sig(gain, 3)}*2**(-(c>>7&7)/2);${ton && dr ? `if(s>99){${setD}}else{${setV}}` : `if(s>1){${dr ? setD : setV}}`}K=Math.exp(-K/44100)}for(k=h;k--;${F.glide ? 'f-=Math.sign(f)' : ''}){${ton ? `F=2**((${pit})/12)*${sig(f0, 7)};` : ''}n=(E+=d)-i|0;if(s<2|V<1e-4)i+=n;else for(;n--;V*=K)b[i++]+=V*${ton && dr ? `(s>99?${drum}:${wave})` : ton ? wave : `(${drum})`}}})})`;
  const m = J.meta || {}, ua = t => t.replace(/[^\x20-\x7e]/g, c => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0')), q = x => ua((x || '').normalize('NFC').replace(/[<&"\\]/g, ''));
  const ms = m.title || m.artist ? `try{navigator.mediaSession.metadata=new MediaMetadata(${ua(JSON.stringify(Object.assign({}, m.title ? {title: m.title.normalize('NFC')} : {}, m.artist ? {artist: m.artist.normalize('NFC')} : {})))})}catch(e){}` : '';
  // output (SPEC 3.5): an audio element playing a WAV of the buffer gives scrubbing and skip buttons on iOS but can only
  // loop the whole song, so it is used when the song ends or loops from the start; Web Audio keeps a mid-song loop point
  const elem = J.output == 'element' || (J.output != 'webaudio' && !(J.loop[0] && Ls));
  if (elem && J.loop[0] && Ls) throw Error('the element output cannot loop to a mid-song loop point');
  // default page (SPEC 3.6): heading, then the native audio controls (element) or one play/pause button (Web Audio)
  const sub = [m.artist && q(m.artist), m.deck != null && m.card != null ? `deck ${m.deck} card ${m.card}` : m.card != null ? `card ${m.card}` : ''].filter(x => x).join('<br>');
  const hd = `${m.title ? `<h3>${q(m.title)}</h3>` : ''}${sub}`;
  const top = `${elem ? '' : '(navigator.audioSession||{}).type="playback";'}${ms}N.innerHTML="${hd}`;
  const page = elem
    ? `a=new DataView(new ArrayBuffer(44+(n=${len})*2));[1179011410,36+n*2,1163280727,544501094,16,65537,44100,88200,1048578,1635017060,n*2].map((v,i)=>a.setUint32(i*4,v,1));for(i=0;i<n;)a.setInt16(44+i*2,Math.max(-1,Math.min(1,b[i++]))*32767,1);` +
      `A=new Audio(URL.createObjectURL(new Blob([a])));A.controls=1;${J.loop[0] ? 'A.loop=1;' : ''}` + top + `<p>";N.append(A)`
    : `x=0;g=_=>{x=new AudioContext;q=x.createBufferSource();q.buffer=Z;${J.loop[0] ? `q.loop=1;${Ls ? `q.loopStart=${num(Ls / 44100)};q.loopEnd=Z.duration;` : ''}` : ''}q.connect(x.destination);q.start()};` + top +
      `<p><button onclick=x?x.state==\\"running\\"?x.suspend():x.resume():g()>Play/Pause</button>"`;
  const head = 'M={};v=0;r=1;p=+D.slice(4,9);' + dec + ';';
  const text = 'document.head.innerHTML="<meta name=viewport content=width=device-width>";N.innerHTML="\\u231b";setTimeout(_=>{' + head + ren + ';' + page + '},50)';     // phone-width layout (body zoom clipped iOS's native audio controls); let the status text paint first
  if ([...text].some(c => c.charCodeAt(0) > 127 || c.charCodeAt(0) < 32)) throw Error('player text must be printable ASCII');
  return {text, head, ren, output: elem ? 'element' : 'webaudio'};
}


// ---- loader: plain JS in the URI head. Reads the player-stream offset from the header, decodes the player text, runs it.
// Two stages (SPEC 3.2 leaves the loader to the page): a short STUB in the URI head decodes INNER, the rest of the
// loader, from the player stream's first digits (2 digits a character, code - 32), which costs 6.6 bits a character
// instead of 8 plus percent escapes. INNER then decodes the player text from the digits after it.
const INNER0 = n => (`M={};s="";v=z=0;r=1;B=(c,j,u)=>{d=0;c=c.map((a,i)=>(a=M[[i,j,a]]??={p:.5,n:0},i=M[[i,u,a.n]]??={p:${P.w0}},d+=(x=Math.log(a.p/(1-a.p)))*i.p,[a,i,x]));` +
 `for(;r<1e5;r*=10)v=v*10+ +D[p++];h=1/(1+Math.exp(-d));k=~~((r-2)*h)+1;b=v<k;b?r=k:(v-=k,r-=k);for([a,i,x]of c)i.p+=(b-h)*x*${P.lr},a.p+=(b*${+(1 - 2 * P.eps).toFixed(4)}+${P.eps}-a.p)/(a.n+${P.ad}),a.n+=a.n<${P.lim};return b};` +
 `for(;z++<${n};s+=String.fromCharCode(j-128))for(j=1;j<128;)j+=j+B([1,2,3,0].map(i=>i&&s.slice(-i)),j);eval(s)`).replace(/0\./g, '.');
const INNER = n => { const t = INNER0(n); let k = 0; while (k != 2 * (`p+=${k};` + t).length) k = 2 * (`p+=${k};` + t).length; return `p+=${k};` + t };
const STUB = n => `D=N.innerText;p=+D.slice(9,14);eval(D.substr(p,${INNER(n).length * 2}).replace(/../g,x=>String.fromCharCode(+x+32)))`;
const innerDigits = n => [...INNER(n)].map(c => { const v = c.charCodeAt(0) - 32; if (v < 0 || v > 99) throw Error('loader character out of range'); return String(v).padStart(2, '0') }).join('');
const LOADER = n => STUB(n);     // the head's script
const esc = t => t.replace(/[^A-Za-z0-9\-._~:\/?@!$&()*+,;=']/g, c => '%' + c.charCodeAt(0).toString(16).toUpperCase().padStart(2, '0'));
const HEAD = n => "data:text/html,%3Cbody/onload='" + esc(LOADER(n)) + "'id=N%3E";     // n = player text length

// ---- arithmetic encoder mirroring B (BigInt digits), with the rounding guard from SPEC section 9
function Coder() {
  const M = new Map(); let r = 1, low = 0n, nd = 0, cost = 0, near = 1, nb = 0;
  const get = (k, f) => { let v = M.get(k); if (!v) M.set(k, v = f()); return v };
  const m = +(1 - 2 * P.eps).toFixed(4);
  this.E = (c, j, u, bit) => {
    nb++; let dd = 0; c = c.map((a, i) => { a = get('' + [i, j, a], () => ({p: .5, n: 0})); const w = get('' + [i, u, a.n], () => ({p: P.w0})), x = Math.log(a.p / (1 - a.p)); dd += x * w.p; return [a, w, x] });
    for (; r < 1e5; r *= 10) { low *= 10n; nd++ }
    const h = 1 / (1 + Math.exp(-dd)), y = (r - 2) * h, k = ~~y + 1, b = !!bit;
    if (dd !== 0) near = Math.min(near, Math.abs(y - Math.round(y)));
    if (b) { cost -= Math.log2(k / r); r = k } else { cost -= Math.log2(1 - k / r); low += BigInt(k); r -= k }
    for (const [a, i, x] of c) { i.p += (b - h) * x * P.lr; a.p += (b * m + P.eps - a.p) / (a.n + P.ad); a.n += a.n < P.lim }
    return b ? 1 : 0;
  };
  this.finish = () => { for (let z = 10n ** 6n; z >= 1n; z /= 10n) { const v = (low + z - 1n) / z * z; if (v < low + BigInt(Math.floor(r))) return {digits: v.toString().padStart(nd, '0'), bits: cost, near, entries: M.size, decisions: nb} } };
}

// run a JS text with every free name it assigns kept in `env`
const scoped = env => new Proxy(env, {has: (t, k) => !(k in globalThis) || k in t, get: (t, k) => k === Symbol.unscopables ? undefined : t[k]});
class AB { constructor(o) { this.a = new Float32Array(o.length) } getChannelData() { return this.a } }
const stubs = () => ({N: {innerText: '', style: {}}, AudioBuffer: AB, MediaMetadata: undefined});

// field values in the order the player reads them; [value, width]
function fields(J) {
  const f = [], push = (v, w) => { if (!(Number.isInteger(v) && v >= 0 && v < 2 ** w)) throw Error(`field out of range: ${v} in ${w} bits`); f.push([v, w]) };
  const str = s => {     // package 5: NFC, units 32-126 as 7 bits, any other scalar value as 127 then 21 bits
    const u = [...(s || '').normalize('NFC')]; if (u.length > 63) throw Error('metadata: 63 characters at most');
    push(u.length, 6); for (const ch of u) { const c = ch.codePointAt(0); if (c < 32 || (c >= 127 && c < 160) || (c >= 0xd800 && c < 0xe000)) throw Error('metadata: no control characters'); if (c < 127) push(c, 7); else { push(127, 7); push(c, 21) } }
  };
  const m = J.meta || {}, has = [m.title, m.artist, m.deck != null, m.card != null];
  push(has.reduce((a, x) => a * 2 + (x ? 1 : 0), 0), 4); if (has[0]) str(m.title); if (has[1]) str(m.artist); if (has[2]) push(m.deck, 10); if (has[3]) push(m.card, 10);
  push(0, 1);     // metadata extension records: none
  push(J.C - 1, 5); push(J.T, 16); push(J.runs.length, 8);
  for (const [n, k, d, e] of J.runs) { push(n, 16); push(k, 5); push(d, 20); push((e + 2 ** 16) % 2 ** 16, 16) }
  push(J.loop[0] ? 1 : 0, 1); push(J.loop[1], 16); push(J.gain, 10); push((J.tune + 4096) % 4096, 12);
  const F = J.flags; push((F.w32 ? 16 : 0) + (F.interp ? 8 : 0) + (F.vib ? 4 : 0) + (F.glide ? 2 : 0) + (F.arps ? 1 : 0), 5);
  push(J.waves.length, 4); for (const w of J.waves) { if (w.length != (F.w32 ? 32 : 16)) throw Error('wave length'); for (const x of w) push(x, 4) }
  push(J.voices.length, 5); for (const v of J.voices) { push(v[0], 4); push(v[1], 4); if (F.arps) { push(v[2], 6); push(v[3], 6) } if (F.vib) push(v[4] ?? 4, 4) }
  push(J.drums.length, 5); for (const d of J.drums) for (const x of d) push(x, 4);
  if (J.roles.length != J.C) throw Error('one role per channel'); for (const x of J.roles) push(x, 3);
  const pm = J.programs ? J.programMode || 1 : 0; push(pm, 2); if (pm) for (const x of J.programs) push(x, 7);     // 0.2: programs per voice (1) or per channel (2)
  push(J.drumKeys ? 1 : 0, 1); if (J.drumKeys) for (const x of J.drumKeys) push(x, 7);     // 0.2: General MIDI percussion key per drum
  push(0, 1);     // codec extension records: none
  return f;
}

// fixed-point fields from a song in float units (what the front ends produce)
function normalize(J) {
  J = Object.assign({meta: {}, loop: [1, 0], roles: null, programs: null, flags: {}}, J);
  J.C = J.score.length; J.T = J.score[0].length;
  J.runs = J.runs.map(([n, k, d, e]) => [n, k, Math.round(d * 256), Math.round((e || 0) * 256)]);
  J.gain = Math.min(1023, Math.max(1, Math.round(J.gain * 1024)));
  J.tune = Math.round(J.tune); J.roles = J.roles || J.score.map(() => 0);
  if (J.runs.reduce((a, r) => a + r[0], 0) != J.T) throw Error('runs must cover every row');
  if (!J.skipRangeCheck) checkRanges(J);     // skipRangeCheck: only for making must-reject test vectors
  return J;
}

// Bagatelle 0.1 sections 2, 3 and 5: every MUST range, so the encoder refuses what a decoder would reject
function checkRanges(J) {
  const bad = m => { throw Error('out of range (Bagatelle 2/5): ' + m) }, F = J.flags, dig = x => Number.isInteger(x) && x >= 0 && x <= 9;
  if (J.C < 1 || J.C > 32) bad(`${J.C} channels (1 to 32)`);
  if (J.T < 1 || J.T > 65535) bad(`${J.T} rows (1 to 65,535)`);
  if (J.C * J.T > 2 ** 20) bad(`channels x rows = ${J.C * J.T} (at most 1,048,576)`);
  if (!J.runs.length || J.runs.length > 255) bad(`${J.runs.length} tempo runs`);
  let E = 0;
  for (const [n, k, d0, e] of J.runs) for (let i = 0, d = d0 / 256; i < n; i++, d += e / 256) { if (!(d >= 1 && d < 4096)) bad(`samples per tick ${d} (1 to under 4,096)`); for (let z = 0; z < k; z++) E += d }
  if (Math.floor(E) + 9 > 2 ** 25) bad(`length ${Math.floor(E) + 9} samples (at most 2^25, about 12.7 minutes)`);
  if (J.loop[0] ? J.loop[1] >= J.T : J.loop[1] !== 0) bad('loop start row');
  if (J.gain < 1 || J.gain > 1023) bad('gain'); if (J.tune < -2048 || J.tune > 2047) bad('tune');
  if (J.waves.length > 10 || J.waves.some(w => !w.every(dig))) bad('waves: at most 10, points 0 to 9');
  if (J.voices.length > 16 || J.voices.some(v => v[0] >= J.waves.length || !dig(v[1]) || (F.arps && (v[2] > 35 || v[3] > 35)))) bad('voices: at most 16, wave in range, decay 0 to 9, steps 0 to 35');
  if (J.drums.length > 28 || J.drums.some(d => d.length != 5 || !d.every(dig))) bad('drums: at most 28, five digits 0 to 9');
  if (J.roles.some(r => !(r >= 0 && r <= 4))) bad('roles 0 to 4');
  if (F.vib && J.voices.some(v => !dig(v[4] ?? 4))) bad('vibrato depth 0 to 9');
  if (J.programs && (J.programs.length != ((J.programMode || 1) == 2 ? J.C : J.voices.length) || ![1, 2].includes(J.programMode || 1) || J.programs.some(x => !(x >= 0 && x < 128)))) bad('programs: one 0-127 value per voice (mode 1) or per channel (mode 2)');
  if (J.drumKeys && (J.drumKeys.length != J.drums.length || J.drumKeys.some(x => !(x >= 0 && x < 128)))) bad('drum keys: one 0-127 value per drum');
  for (const r of J.score) for (const c of r) { const n = c & 127; if (n > 1 && n < 100 ? c >> 10 >= J.voices.length : n >= 100 && n - 100 >= J.drums.length) bad(`cell ${c} names a missing voice or drum`) }
}

// settings field reader context: (width, prefix), mixer key .6 (SPEC 6a)
// Package 4: every coding decision must sit at least 1e-7 from a rounding boundary, so decoders on any libm agree.
// When one doesn't, re-encode with a harmless change to that stream: settings, gain one step (0.1%) lower; score,
// channel order rotated; player, a trailing ';'.
const MARGIN = 1e-7;
function encode(J0) {
  let tweak = {gain: 0, rot: 0, pad: 0};
  for (let tries = 0; ; tries++) {
    const r = encode1(J0, tweak);
    if (r.near.settings >= MARGIN && r.near.score >= MARGIN && r.near.player >= MARGIN) return r;
    if (tries > 12) throw Error('could not keep the 1e-7 coding margin');
    tweak = {gain: tweak.gain + (r.near.settings < MARGIN), rot: tweak.rot + (r.near.score < MARGIN), pad: tweak.pad + (r.near.player < MARGIN)};
  }
}
function encode1(J0, tw) {
  let Jt = J0;
  if (tw.rot) { const C = J0.score.length, k = tw.rot % C, rot = a => a && [...a.slice(C - k), ...a.slice(0, C - k)]; Jt = {...J0, score: rot(J0.score), roles: rot(J0.roles)}; }
  const J = normalize(Jt); if (tw.gain) J.gain = Math.max(1, J.gain - tw.gain); const G = J.score; let Q = 8; while (Q < 8 * J.voices.length) Q *= 2;
  const nb = Math.log2(Q), depth = j => 31 - Math.clz32(j);
  const fl = fields(J), pl = makePlayer(J); if (tw.pad) { pl.text += ';'.repeat(tw.pad); }
  // settings stream (metadata first)
  const cf = new Coder();
  for (const [v, w] of fl) for (let y = 1, i = w - 1; i >= 0; i--) { const b = Math.floor(v / 2 ** i) % 2; cf.E([w], y, .6, b); y = y * 2 + b }
  const set = cf.finish();
  // score stream: run the player's decoding part with B answering from the song
  const cs = new Coder(), env = stubs(); env.D = '0'.repeat(19);
  env.B = (c, j, u) => { const y = G[env.q][env.t], n = y & 127, at = y >> 7; return cs.E(c, j, u, j === 0 ? +(y > 0) : j > 0 ? n >> (6 - depth(j)) & 1 : at >> (nb - 1 - depth(-j)) & 1) };
  new Function('c_', 'with(c_){' + pl.head + '}')(scoped(env));
  const score = cs.finish();
  // player stream: 7 bits a character, order-3 contexts
  const ct = new Coder(); let s = '';
  for (const ch of pl.text) { const y = ch.charCodeAt(0); for (let j = 1, i = 6; i >= 0; i--) { const b = y >> i & 1; ct.E([1, 2, 3, 0].map(i => i && s.slice(-i)), j, undefined, b); j = j * 2 + b } s += ch }
  const player = ct.finish(); player.digits = innerDigits(pl.text.length) + player.digits; player.bits += innerDigits(pl.text.length).length * Math.log2(10);
  // SPEC 9a: decoder state and work caps, so a small device can decode any card
  const CAP = 1048576, entries = {settings: set.entries, score: score.entries, player: player.entries}, decisions = set.decisions + score.decisions + player.decisions;
  const over_cap = [...Object.entries(entries).filter(([, n]) => n > CAP).map(([k, n]) => `${k} stream needs ${n} decoder contexts`), ...(decisions > CAP ? [`payload needs ${decisions} binary decisions`] : [])]
    .map(x => x + `, over the ${CAP} cap (SPEC 9a)`);     // front ends must refuse or shrink such a song
  const S = 19 + set.digits.length, O = S + score.digits.length, E = O + player.digits.length; if (E > 99999) throw Error('streams too long');
  const p5 = x => String(x).padStart(5, '0'), D = '1' + '01' + '0' + p5(S) + p5(O) + p5(E) + set.digits + score.digits + player.digits;     // package draft 0.7: V C F S O E
  const head = HEAD(pl.text.length), bits = 20 + 8 * head.length + 18 + Math.floor(D.length / 3) * 10 + [0, 4, 7][D.length % 3];
  return {J, D, pl, fl, bits, limit: 23648, spare_bytes: +((23648 - bits) / 8).toFixed(1), head: head.length, headText: head, settings_bytes: +(set.bits / 8).toFixed(1), score_bytes: +(score.bits / 8).toFixed(1),
          player_bytes: +(player.bits / 8).toFixed(1), guard: Math.min(set.near, score.near, player.near), near: {settings: set.near, score: score.near, player: player.near}, tweak: tw, entries, decisions, over_cap, env};
}

// decode the digits with the real loader and player, as a browser would, and the settings stream with the loader's
// own B, then compare everything with the input
function verify(D, J, pl, fl) {
  const env = stubs(); env.N.innerText = D; const ctx = scoped(env);
  const inner = new Function('c_', 'with(c_){' + STUB(pl.text.length).replace(/^(.*)eval\((.*)\)$/, '$1return $2') + '}')(ctx);
  if (inner !== INNER(pl.text.length)) return false;
  const text = new Function('c_', 'with(c_){' + inner.replace('eval(s)', 'return s') + '}')(ctx);
  if (text !== pl.text) return false;
  new Function('c_', 'with(c_){' + pl.head + '}')(ctx);
  if (!(env.S.length == J.C && env.S.every((a, q) => a.every((v, t) => v === J.score[q][t])))) return false;
  env.M = {}; env.v = 0; env.r = 1; env.p = 19; const rd = new Function('c_', 'with(c_){for(y=1;y<2**w;)y+=y+B([w],y,.6);return y-2**w}');
  return fl.every(([v, w]) => (env.w = w, rd(ctx)) === v);     // names inside with() resolve to env, so pass w there
}

function render(r) { return new Function('S', 'AudioBuffer', 'var R,W,Z,b,E,o,f,h,d,k,Xs;' + r.pl.ren + ';return b')(r.env.S, AB) }

module.exports = {LOADER, HEAD, encode, verify, normalize, render, makePlayer, fields};

if (require.main === module) {
  const J = JSON.parse(fs.readFileSync(process.argv[2], 'utf8')); const nr = process.argv.indexOf('--no-range-check'); if (nr > 0) { J.skipRangeCheck = true; process.argv.splice(nr, 1) }
  if (process.argv[3] == '--pcm') { const r = encode(J); fs.writeFileSync(process.argv[4], Buffer.from(render(r).buffer)); process.exit() }
  const r = encode(J), out = {bits: r.bits, limit: r.limit, spare_bytes: r.spare_bytes, head: r.head, player: r.player_bytes, settings: r.settings_bytes, score: r.score_bytes, song: +(r.settings_bytes + r.score_bytes).toFixed(1), digits: r.D.length, guard: +r.guard.toExponential(2), verified: null};
  out.over_cap = r.over_cap; if (r.over_cap.length) { console.error(r.over_cap.join('\n')); process.exitCode = 1 }
  if (process.argv[3]) { out.verified = verify(r.D, r.J, r.pl, r.fl); fs.writeFileSync(process.argv[3] + '.player.js', r.pl.text); fs.writeFileSync(process.argv[3] + '.head', r.headText); fs.writeFileSync(process.argv[3] + '.digits', r.D) }
  console.log(JSON.stringify(out));
}
