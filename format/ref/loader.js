// Canonical loader for QR Coda package draft 0.7 (SPEC.md 3.2). Its text is fixed except for n, the player length
// in characters. It reads O from the header, decodes n characters of player text with the bit coder, and runs it.
export const LOADER = n => (`M={};s="";v=z=0;r=1;D=N.innerText;p=+D.slice(9,14);B=(c,j,u)=>{d=0;c=c.map((a,i)=>(a=M[[i,j,a]]??={p:.5,n:0},i=M[[i,u,a.n]]??={p:0.2},d+=(x=Math.log(a.p/(1-a.p)))*i.p,[a,i,x]));` +
  `for(;r<1e5;r*=10)v=v*10+ +D[p++];h=1/(1+Math.exp(-d));k=~~((r-2)*h)+1;b=v<k;b?r=k:(v-=k,r-=k);for([a,i,x]of c)i.p+=(b-h)*x*0.01,a.p+=(b*0.99+0.005-a.p)/(a.n+1.1),a.n+=a.n<3;return b};` +
  `for(;z++<${n};s+=String.fromCharCode(j-128))for(j=1;j<128;)j+=j+B([1,2,3,0].map(i=>i&&s.slice(-i)),j);eval(s)`).replace(/0\./g, '.');
export const escapeLoader = t => t.replace(/[^A-Za-z0-9\-._~:\/?@!$&()*+,;=']/g, c => '%' + c.charCodeAt(0).toString(16).toUpperCase().padStart(2, '0'));
export const HEAD = n => "data:text/html,%3Cbody/onload='" + escapeLoader(LOADER(n)) + "'id=N%3E";
