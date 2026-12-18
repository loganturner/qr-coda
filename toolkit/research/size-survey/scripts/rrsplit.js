const s=require('fs').readFileSync(process.argv[2],'utf8');
const m=s.match(/\[M='([^']*)'/);const L=m[1].length;
console.log({total:s.length,payloadChars:L,payloadBytesAt6bit:(L*6/8).toFixed(0),decoderChars:s.length-L});
