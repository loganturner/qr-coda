import re, subprocess, json, qrcode, os, sys
OUT=(sys.argv[1] if len(sys.argv)>1 else '.').rstrip('/')+'/'
# shared pieces (golfed). R renders 8 s of a looping arpeggio into AudioBuffer b.
R="n=352800;b=new AudioBuffer({length:n,sampleRate:44100});d=b.getChannelData(0);for(i=n;i--;)d[i]=Math.sin(i*[262,330,392,523][i>>14&3]*.0001425)*.3*(1-(i&16383)/16384);"
WA="x=new AudioContext;s=x.createBufferSource();s.buffer=b;s.loop=1;s.connect(x.destination);s.start();"
META='title:"Probe Song",artist:"QR Coda",album:"Test Deck"'
SVG="data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 8 8'><path fill='%23f9c' d='M0 0h8v8H0z'/><path d='M1 1h3v3H1zm3 3h3v3H4z'/></svg>"
SVGA=',artwork:[{src:"'+SVG+'",sizes:"512x512",type:"image/svg+xml"}]'
CAN="c=document.createElement('canvas');c.width=c.height=512;g=c.getContext('2d');g.fillStyle='#f9c';g.fillRect(0,0,512,512);g.fillStyle='#000';g.fillRect(64,64,192,192);g.fillRect(256,256,192,192);"
CANA=',artwork:[{src:c.toDataURL(),sizes:"512x512",type:"image/png"}]'
MS="navigator.mediaSession.metadata=new MediaMetadata({"
# position state + seeking with Web Audio: restart the source at an offset
POS=("t=0;L=8;S=o=>{s&&s.stop();s=x.createBufferSource();s.buffer=b;s.loop=1;s.connect(x.destination);s.start(0,o);t=x.currentTime-o;"
     "m.setPositionState({duration:L,position:o,playbackRate:1})};m=navigator.mediaSession;s=0;x=new AudioContext;S(0);"
     "m.setActionHandler('seekto',e=>S(e.seekTime));m.setActionHandler('pause',_=>{x.suspend();m.playbackState='paused'});"
     "m.setActionHandler('play',_=>{x.resume();m.playbackState='playing'});")
# WAV writer -> blob URL
WAV=("a=new DataView(new ArrayBuffer(44+n*2));[1179011410,36+n*2,1163280727,544501094,16,65537,44100,88200,1048578,1635017060,n*2].map((v,i)=>a.setUint32(i*4,v,1));"
     "for(i=0;i<n;)a.setInt16(44+i*2,d[i++]*32767,1);")
BLOB="A=new Audio(URL.createObjectURL(new Blob([a])));A.loop=1;A.play();"
BLOBNL="A=new Audio(URL.createObjectURL(new Blob([a])));A.play();"
B64="u='';y=new Uint8Array(a.buffer);for(i=0;i<y.length;)u+=String.fromCharCode(y[i++]);A=new Audio('data:audio/wav;base64,'+btoa(u));A.loop=1;A.play();"
SESS="(navigator.audioSession||{}).type='playback';"

tests=[
 ('1-webaudio-meta','Web Audio + title/artist/album', R+SESS+WA+MS+META+'})'),
 ('2-webaudio-meta-svgart','Web Audio + metadata + SVG data: artwork', R+SESS+WA+MS+META+SVGA+'})'),
 ('3-webaudio-meta-pngart','Web Audio + metadata + canvas PNG artwork', R+SESS+WA+CAN+MS+META+CANA+'})'),
 ('4-webaudio-position','Web Audio + metadata + setPositionState + seekto/play/pause handlers', R+SESS+POS+MS+META+'})'),
 ('5-audioelem-blob','<audio> from WAV blob URL, loop, + metadata + PNG art', R+WAV+BLOB+CAN+MS+META+CANA+'})'),
 ('6-audioelem-blob-noloop','same as 5 without loop', R+WAV+BLOBNL+CAN+MS+META+CANA+'})'),
 ('7-audioelem-datawav','<audio> from base64 data: WAV, loop, + metadata + PNG art', R+WAV+B64+CAN+MS+META+CANA+'})'),
 ('0-webaudio-bare','Web Audio only, no metadata (control)', R+SESS+WA),
]
def enc(html):
    # percent-encode only what a pasted/scanned URL needs: % # space newline < > " (keep the rest raw)
    return 'data:text/html,'+''.join({'%':'%25','#':'%23',' ':'%20','\n':'%0A','<':'%3C','>':'%3E','"':'%22'}.get(ch,ch) for ch in html)
rows=[]; txt=[]
for name,desc,js in sorted(tests):
    subprocess.run(['node','-e','new Function(process.argv[1])',js],check=True)
    html="<button onclick='P()'>Play</button><script>P=_=>{"+js+"}</script>" if "'" not in js else "<button onclick=P()>Play</button><script>P=_=>{"+js+"}</script>"
    url=enc(html)
    rows.append((name,desc,len(js),len(url)))
    txt.append(f"## {name}: {desc}  ({len(url)} chars)\n{url}\n")
    open(OUT+name+'.url','w').write(url+'\n')
    q=qrcode.QRCode(error_correction=qrcode.constants.ERROR_CORRECT_L,border=4,box_size=4);q.add_data(url.encode());q.make(fit=True);q.make_image().save(OUT+name+'.png')
open(OUT+'all-tests.txt','w').write('\n'.join(txt))
for r in rows: print(r)
