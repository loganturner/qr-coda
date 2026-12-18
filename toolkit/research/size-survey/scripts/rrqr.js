const s=require('fs').readFileSync(process.argv[2],'utf8');
const esc=t=>t.replace(/[^A-Za-z0-9\-._~:\/?@!$&()*+,;=']/g,c=>'%'+c.charCodeAt(0).toString(16).toUpperCase().padStart(2,'0'));
const m=s.match(/\[M='([^']*)'/)[1];const dec=s.replace(m,'');
console.log({payloadChars:m.length,payloadEscaped:esc(m).length,decoderChars:dec.length,decoderEscaped:esc(dec).length,totalEscapedBytes:esc(s).length,
 payloadIfNumeric:Math.ceil(m.length*6/8/0.997)});
