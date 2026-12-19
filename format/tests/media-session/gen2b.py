# Probe 2 follow-up: SVG artwork with explicit pixel size (2b) and also crispEdges (2c).  Usage: python3 gen2b.py [out-dir]
import subprocess, qrcode, sys
OUT=(sys.argv[1] if len(sys.argv)>1 else '.').rstrip('/')+'/'
R="n=352800;b=new AudioBuffer({length:n,sampleRate:44100});d=b.getChannelData(0);for(i=n;i--;)d[i]=Math.sin(i*[262,330,392,523][i>>14&3]*.0001425)*.3*(1-(i&16383)/16384);"
WA="(navigator.audioSession||{}).type='playback';x=new AudioContext;s=x.createBufferSource();s.buffer=b;s.loop=1;s.connect(x.destination);s.start();"
def art(extra): return "data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' width='512' height='512' viewBox='0 0 8 8'"+extra+"><path fill='%23f9c' d='M0 0h8v8H0z'/><path d='M1 1h3v3H1zm3 3h3v3H4z'/></svg>"
def js(extra): return R+WA+'navigator.mediaSession.metadata=new MediaMetadata({title:"Probe Song",artist:"QR Coda",album:"Test Deck",artwork:[{src:"'+art(extra)+'",sizes:"512x512",type:"image/svg+xml"}]})'
tests=[('2b-svgart-sized','SVG art with width/height 512',js('')),('2c-svgart-sized-crisp','2b + shape-rendering crispEdges',js(" shape-rendering='crispEdges'"))]
def enc(h): return 'data:text/html,'+''.join({'%':'%25','#':'%23',' ':'%20','\n':'%0A','<':'%3C','>':'%3E','"':'%22'}.get(c,c) for c in h)
txt=[]
for name,desc,j in tests:
    subprocess.run(['node','-e','new Function(process.argv[1])',j],check=True)
    url=enc("<button onclick=P()>Play</button><script>P=_=>{"+j+"}</script>"); print(name,len(j),len(url))
    txt.append(f"## {name}: {desc}  ({len(url)} chars)\n{url}\n"); open(OUT+name+'.url','w').write(url+'\n')
    q=qrcode.QRCode(error_correction=qrcode.constants.ERROR_CORRECT_L,border=4,box_size=4);q.add_data(url.encode());q.make(fit=True);q.make_image().save(OUT+name+'.png')
open(OUT+'round2b-tests.txt','w').write('\n'.join(txt))
