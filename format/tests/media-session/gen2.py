# Round 2: Web Audio timeline probes. Each second plays a different note of a C major scale
# (C D E F G A B C), so the heard position is easy to tell.  Usage: python3 gen2.py [out-dir]
import subprocess, qrcode, sys
OUT=(sys.argv[1] if len(sys.argv)>1 else '.').rstrip('/')+'/'
R=("n=352800;b=new AudioBuffer({length:n,sampleRate:44100});d=b.getChannelData(0);"
   "for(i=n;i--;)d[i]=Math.sin(i*[262,294,330,349,392,440,494,523][i/44100|0]*.0001425)*.3*(1-i%11025/11025);")
HEAD="(navigator.audioSession||{}).type='playback';m=navigator.mediaSession;x=new AudioContext;s=0;L=8;"
def body(pos, loopstart=False, resync=False, skips=False):
    js=R+HEAD
    js+="Z=_=>{p=x.currentTime-t;m.setPositionState({duration:L,position:"+pos+",playbackRate:1})};"
    js+="S=o=>{s&&s.stop();s=x.createBufferSource();s.buffer=b;s.loop=1;"+("s.loopStart=2;" if loopstart else "")+"s.connect(x.destination);s.start(0,o);t=x.currentTime-o;Z()};"
    js+="m.setActionHandler('seekto',e=>S(e.seekTime));"
    js+="m.setActionHandler('pause',_=>{x.suspend();m.playbackState='paused';Z()});"
    js+="m.setActionHandler('play',_=>{x.resume();m.playbackState='playing';Z()});"
    if skips:
        js+="m.setActionHandler('seekbackward',e=>{Z();S(Math.max(0,m.q-(e.seekOffset||2)))});"
        js+="m.setActionHandler('seekforward',e=>{Z();S(Math.min(L-.1,m.q+(e.seekOffset||2)))});"
        js=js.replace("position:"+pos+",","position:m.q="+pos+",")
    js+='m.metadata=new MediaMetadata({title:"Probe Song",artist:"QR Coda"});m.playbackState="playing";S(0);'
    if resync: js+="setInterval(Z,1e3);"
    return js
WRAP="p%L"; INTRO="p<L?p:2+(p-2)%6"
tests=[
 ('8-position-order','handlers and playbackState set before position state; no resync', body(WRAP)),
 ('9-position-resync','8 + position state re-sent every second, so the bar wraps when the song loops', body(WRAP,resync=True)),
 ('10-position-skips','9 + skip back/forward handlers', body(WRAP,resync=True,skips=True)),
 ('11-position-introloop','9, but the song loops back to 0:02 (intro C, loop D..C)', body(INTRO,loopstart=True,resync=True)),
]
def enc(html):
    return 'data:text/html,'+''.join({'%':'%25','#':'%23',' ':'%20','\n':'%0A','<':'%3C','>':'%3E','"':'%22'}.get(ch,ch) for ch in html)
txt=[]
for name,desc,js in tests:
    subprocess.run(['node','-e','new Function(process.argv[1])',js],check=True)
    url=enc("<button onclick=P()>Play</button><script>P=_=>{"+js+"}</script>")
    print(name,len(js),len(url))
    txt.append(f"## {name}: {desc}  ({len(url)} chars)\n{url}\n")
    open(OUT+name+'.url','w').write(url+'\n')
    q=qrcode.QRCode(error_correction=qrcode.constants.ERROR_CORRECT_L,border=4,box_size=4);q.add_data(url.encode());q.make(fit=True);q.make_image().save(OUT+name+'.png')
open(OUT+'round2-tests.txt','w').write('\n'.join(txt))
