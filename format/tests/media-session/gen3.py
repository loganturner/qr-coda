# Round 3: hybrids of Web Audio and the HTML audio element, for a timeline iOS will let you scrub.
# Song: C D E F G A B C, one note per second; intro = first 2 s, loop = 2..8 s.  Usage: python3 gen3.py [out-dir]
import subprocess, qrcode, sys
OUT=(sys.argv[1] if len(sys.argv)>1 else '.').rstrip('/')+'/'
R=("n=352800;b=new AudioBuffer({length:n,sampleRate:44100});d=b.getChannelData(0);"
   "for(i=n;i--;)d[i]=Math.sin(i*[262,294,330,349,392,440,494,523][i/44100|0]*.0001425)*.3*(1-i%11025/11025);")
META='m.metadata=new MediaMetadata({title:"Probe Song",artist:"QR Coda"});'
WAV=("a=new DataView(new ArrayBuffer(44+n*2));[1179011410,36+n*2,1163280727,544501094,16,65537,44100,88200,1048578,1635017060,n*2].map((v,i)=>a.setUint32(i*4,v,1));"
     "for(i=0;i<n;)a.setInt16(44+i*2,d[i++]*32767,1);A=new Audio(URL.createObjectURL(new Blob([a])));")
M="m=navigator.mediaSession;"
# 12: Web Audio routed into an audio element through a MediaStream; our own position state + seek handlers
WA12=("(navigator.audioSession||{}).type='playback';"+M+"x=new AudioContext;k=x.createMediaStreamDestination();A=new Audio;A.srcObject=k.stream;A.play();s=0;L=8;"
      "Z=_=>{p=x.currentTime-t;m.setPositionState({duration:L,position:p<L?p:2+(p-2)%6,playbackRate:1})};"
      "S=o=>{s&&s.stop();s=x.createBufferSource();s.buffer=b;s.loop=1;s.loopStart=2;s.loopEnd=L;s.connect(k);s.start(0,o);t=x.currentTime-o;Z()};"
      "m.setActionHandler('seekto',e=>S(e.seekTime));"
      "m.setActionHandler('pause',_=>{x.suspend();A.pause();m.playbackState='paused';Z()});"
      "m.setActionHandler('play',_=>{x.resume();A.play();m.playbackState='playing';Z()});"
      +META+"m.playbackState='playing';S(0);setInterval(Z,1e3);")
# 13: audio element from WAV; intro loop by jumping back to 0:02 when it ends
E13=M+WAV+"A.onended=_=>{A.currentTime=2;A.play()};A.play();"+META
# 14: 13 + our own seekto handler and position updates after seeks and loops
E14=(M+WAV+"U=_=>m.setPositionState({duration:8,position:A.currentTime,playbackRate:1});A.onseeked=A.onplaying=U;"
     "m.setActionHandler('seekto',e=>{A.currentTime=e.seekTime;U()});A.onended=_=>{A.currentTime=2;A.play()};A.play();"+META)
# 15: round-2 test 11 with the loop bug fixed (loopEnd set)
W15=("(navigator.audioSession||{}).type='playback';"+M+"x=new AudioContext;s=0;L=8;"
     "Z=_=>{p=x.currentTime-t;m.setPositionState({duration:L,position:p<L?p:2+(p-2)%6,playbackRate:1})};"
     "S=o=>{s&&s.stop();s=x.createBufferSource();s.buffer=b;s.loop=1;s.loopStart=2;s.loopEnd=L;s.connect(x.destination);s.start(0,o);t=x.currentTime-o;Z()};"
     "m.setActionHandler('seekto',e=>S(e.seekTime));"
     "m.setActionHandler('pause',_=>{x.suspend();m.playbackState='paused';Z()});"
     "m.setActionHandler('play',_=>{x.resume();m.playbackState='playing';Z()});"
     +META+"m.playbackState='playing';S(0);setInterval(Z,1e3);")
tests=[
 ('12-stream-hybrid','Web Audio played through an audio element (MediaStream), own position + seek handlers, intro loop',R+WA12),
 ('13-elem-introloop','audio element from WAV; on end, jump back to 0:02',R+E13),
 ('14-elem-introloop-sync','13 + own seekto handler and position updates after seeks/loops',R+E14),
 ('15-webaudio-introloop-fixed','round 2 test 11 with the audio loop fixed (loops 0:02-0:08)',R+W15),
]
def enc(h): return 'data:text/html,'+''.join({'%':'%25','#':'%23',' ':'%20','\n':'%0A','<':'%3C','>':'%3E','"':'%22'}.get(c,c) for c in h)
txt=[]
for name,desc,j in tests:
    subprocess.run(['node','-e','new Function(process.argv[1])',j],check=True)
    url=enc("<button onclick=P()>Play</button><script>P=_=>{"+j+"}</script>"); print(name,len(j),len(url))
    txt.append(f"## {name}: {desc}  ({len(url)} chars)\n{url}\n"); open(OUT+name+'.url','w').write(url+'\n')
    q=qrcode.QRCode(error_correction=qrcode.constants.ERROR_CORRECT_L,border=4,box_size=4);q.add_data(url.encode());q.make(fit=True);q.make_image().save(OUT+name+'.png')
open(OUT+'round3-tests.txt','w').write('\n'.join(txt))
