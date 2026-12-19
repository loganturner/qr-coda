// Experimental C port of format/ref/decode.js: package draft 0.7 header and metadata, Bagatelle 0.2 settings and score.
// Purpose: check that a non-JS decoder can match the reference bit for bit, and measure its state.
// Contexts are kept as 64-bit FNV-1a hashes of the JavaScript array-to-string key (SPEC 6a), not as strings.
// Usage: dec <file holding a code>   prints the score cells, one per line (channel-major), and stats on stderr.
// Not tuned: it formats every key with snprintf. A device build would hash the key parts directly.
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <math.h>
#include <stdint.h>
#include <time.h>
typedef struct { uint64_t k; double p; uint8_t n, used; } Ent;
static Ent *H; static size_t HN, HC; static const char *D; static size_t DL;
// SPEC 9a caps: at most 2^20 entries (contexts plus mixer weights) per stream, 2^20 decisions per payload.
#ifndef MAX_ENTRIES
#define MAX_ENTRIES 1048576
#endif
#ifndef MAX_DECISIONS
#define MAX_DECISIONS 1048576
#endif
static unsigned long decisions;
static void fail(const char *why){ fprintf(stderr,"rejected: %s\n",why); exit(2); }
static uint64_t fnv(const char *s, size_t n){ uint64_t h=1469598103934665603ULL; for(size_t i=0;i<n;i++){h^=(uint8_t)s[i]; h*=1099511628211ULL;} return h?h:1; }
static Ent *get(const char *s, size_t n, double p0){ uint64_t k=fnv(s,n); size_t i=k&(HC-1);
  while(H[i].used){ if(H[i].k==k) return &H[i]; i=(i+1)&(HC-1);} if(HN>=MAX_ENTRIES) fail("too many contexts in a stream"); H[i].used=1;H[i].k=k;H[i].p=p0;H[i].n=0;HN++; return &H[i]; }
typedef struct { double v,r; size_t p; } St;
#define MAXC 16
// a context value is pre-rendered as text (JS array-to-string)
static int B(St *st, char ctx[][512], int nc, long j, const char *u){
  if(++decisions>MAX_DECISIONS) fail("too many binary decisions");
  if(st->p>DL+6) fail("stream ran past the end of the digits");
  Ent *a[MAXC], *w[MAXC]; double x[MAXC], d=0; char key[600];
  for(int i=0;i<nc;i++){ int n=snprintf(key,600,"%d,%ld,%s",i,j,ctx[i]); a[i]=get(key,n,0.5);
    n=snprintf(key,600,"%d,%s,%d",i,u,a[i]->n); w[i]=get(key,n,0.2); x[i]=log(a[i]->p/(1-a[i]->p)); d+=x[i]*w[i]->p; }
  for(;st->r<1e5;st->r*=10){ double dg = st->p<DL ? D[st->p]-'0' : NAN; st->p++; st->v=st->v*10+dg; }
  double h=1/(1+exp(-d)); double kk=(double)(int32_t)(int64_t)((st->r-2)*h)+1; int b=st->v<kk;
  if(b) st->r=kk; else { st->v-=kk; st->r-=kk; }
  for(int i=0;i<nc;i++){ w[i]->p+=(b-h)*x[i]*0.01; a[i]->p+=(b*0.99+0.005-a[i]->p)/(a[i]->n+1.1); a[i]->n+=a[i]->n<3; }
  return b; }
static St S0; static char C1[1][512];
static long f(int wd){ long y=1, lim=1L<<wd; while(y<lim){ snprintf(C1[0],512,"%d",wd); y+=y+B(&S0,C1,1,y,"0.6"); } return y-lim; }
static void ext(void){ if(f(1)) for(long n=f(4);n--;){ f(8); for(long k=f(8);k--;) f(8); } }
// append a list of ints (with "undefined" as empty) to buf
static char *cat(char *o, const long *v, const char *def, int n, int *first){ for(int i=0;i<n;i++){ if(!*first) *o++=','; *first=0; if(def[i]) o+=sprintf(o,"%ld",v[i]); } *o=0; return o; }
int main(int argc,char**argv){
  FILE *fp=fopen(argv[1],"rb"); static char buf[20000]; size_t n=fread(buf,1,sizeof buf-1,fp); buf[n]=0;
  char *m=strstr(buf,"'id=N%3E"); D=m+8; DL=0; while(D[DL]>='0'&&D[DL]<='9') DL++;
  HC=1<<21;   /* twice MAX_ENTRIES, so a probe always finds a free slot */ H=calloc(HC,sizeof(Ent)); clock_t t0=clock();
  if(DL<19) fail("payload shorter than the 19-digit header");
  if(D[0]!='1'||D[1]!='0'||D[2]!='1') fail("package or codec version this decoder doesn't know");
  int S=atoi((char[]){D[4],D[5],D[6],D[7],D[8],0});
  S0=(St){0,1,19};
  // package metadata block (SPEC 5)
  long has=f(4);
  for(int s2=0;s2<2;s2++) if(has&(8>>s2)){ long L=f(6); while(L--){ long cu=f(7); if(cu==127){ long cp=f(21); if(cp>0x10ffff||(cp>=0xd800&&cp<=0xdfff)) fail("metadata names an invalid Unicode scalar"); } else if(cu<32) fail("metadata has a control character"); } }
  if(has&2) f(10); if(has&1) f(10);
  ext();
  // Bagatelle settings (BAGATELLE 2)
  long C=f(5)+1, T=f(16), nr=f(8), rows=0; static long R[256][4];
  for(long i=0;i<nr;i++){ R[i][0]=f(16);R[i][1]=f(5);R[i][2]=f(20); long e=f(16); R[i][3]=e>=32768?e-65536:e; rows+=R[i][0]; }
  long lp=f(1), lrow=f(16), gain=f(10); f(12);
  long fl=f(5); int N=(fl&16)?32:16; long nw=f(4), wmax=0; for(long i=0;i<nw*N;i++){ long x=f(4); if(x>wmax) wmax=x; }
  long nv=f(5), vbad=0; for(long i=0;i<nv;i++){ long wv=f(4), dc=f(4); if(wv>=nw||dc>9) vbad=1; if(fl&1){ if(f(6)>35) vbad=1; if(f(6)>35) vbad=1; } if(fl&4){ if(f(4)>9) vbad=1; } }   /* vibrato depth: Bagatelle 0.2 */
  long nd=f(5), dmax=0; for(long i=0;i<nd*5;i++){ long x=f(4); if(x>dmax) dmax=x; }
  for(long q=0;q<C;q++) f(3);
  long pm=f(2); if(pm==1) for(long i=0;i<nv;i++) f(7); else if(pm==2) for(long q=0;q<C;q++) f(7);   /* programs mode (0.2) */
  if(f(1)) for(long i=0;i<nd;i++) f(7);   /* GM drum keys (0.2) */
  ext();
  // ranges, checked before the score is decoded (same order and rules as format/ref/decode.js checkSettings)
  int bad=0;
  if(C*T>MAX_DECISIONS) bad=1; if(T<1) bad=1; if(!nr||rows!=T) bad=1;
  for(long i=0;i<nr&&!bad;i++){ long n=R[i][0]; double fst=R[i][2]/256.0, lst=(R[i][2]+(n-1)*R[i][3])/256.0; if(n && (fmin(fst,lst)<1||fmax(fst,lst)>=4096)) bad=1; }
  if(!bad){ double E=0; for(long i=0;i<nr;i++){ double d=R[i][2]/256.0; for(long j=0;j<R[i][0];j++,d+=R[i][3]/256.0) for(long z=R[i][1];z--;) E+=d; } if(floor(E)+9>33554432.0) bad=1; }
  if(lp? lrow>=T : lrow!=0) bad=1;
  if(nw>10||wmax>9||nv>16||vbad||nd>28||dmax>9||gain<1||pm==3) bad=1;
  if(bad) fail("settings out of range");
  size_t setEntries=HN; memset(H,0,HC*sizeof(Ent)); HN=0;
  int Q=8; while(Q<8*nv) Q*=2;
  St st={0,1,(size_t)S}; long *Sc=calloc(C*T,sizeof(long)); long *l=malloc(sizeof(long)*(T+1)); static char X[14][512];
  for(long q=0;q<C;q++){ long *e=Sc+q*T, *u=q?Sc+(q-1)*T:e; long nl=0,o=0,w=0,A=0;
    for(long t=0;t<T;t++){ long g=t-o; int fr; char *p;
      // e defined for indices < t; u (prev channel) defined for < T, or < t if q==0
      long ul = q? T : t;
      long tmp[32]; char df[32]; int k;
      // 0: e.slice(-16)
      k=0; for(long i=(t>16?t-16:0);i<t;i++){tmp[k]=e[i];df[k++]=1;} fr=1; cat(X[0],tmp,df,k,&fr);
      // helper for [l.slice(-n), g]
      // [l.slice(-n), g]: JS turns [[], g] into ",g"
      #define LSG(ix,nn) { k=0; for(long i=(nl>nn?nl-nn:0);i<nl;i++){tmp[k]=l[i];df[k++]=1;} fr=1; p=cat(X[ix],tmp,df,k,&fr); sprintf(p,",%ld",g); }
      LSG(1,3); LSG(2,6);
      k=0; for(long i=(nl>16?nl-16:0);i<nl;i++){tmp[k]=l[i];df[k++]=1;} fr=1; cat(X[3],tmp,df,k,&fr);
      tmp[0]=t>=256?e[t-256]:0; df[0]=t>=256; tmp[1]=t>=128?e[t-128]:0; df[1]=t>=128; fr=1; cat(X[4],tmp,df,2,&fr);
      // [u[t], l.slice(-1)]
      { char *pp=X[5]; if(t<ul) pp+=sprintf(pp,"%ld",u[t]); *pp++=','; *pp=0; if(nl) sprintf(pp,"%ld",l[nl-1]); }
      sprintf(X[6],"%ld,%ld,%ld",g,w,t&15);
      k=0; for(long i=(t>24?t-24:0);i<t;i++){tmp[k]=e[i];df[k++]=1;} fr=1; cat(X[7],tmp,df,k,&fr);
      LSG(8,8);
      tmp[0]=t<ul?u[t]:0; df[0]=t<ul; tmp[1]=(t-1>=0&&t-1<ul)?u[t-1]:0; df[1]=(t-1>=0&&t-1<ul); tmp[2]=t+1<ul?u[t+1]:0; df[2]=t+1<ul; fr=1; cat(X[9],tmp,df,3,&fr);
      sprintf(X[10],"%ld,%ld",q,t>>6);
      { char *pp=X[11]; if(t<ul) pp+=sprintf(pp,"%ld",u[t]); sprintf(pp,",%ld",g); }
      { char *pp=X[12]; if(nl) pp+=sprintf(pp,"%ld",l[nl-1]); sprintf(pp,",%ld",g); }
      tmp[0]=t>=64?e[t-64]:0; df[0]=t>=64; tmp[1]=t>=65?e[t-65]:0; df[1]=t>=65; fr=1; cat(X[13],tmp,df,2,&fr);
      long y=0;
      if(B(&st,X,14,0,(t>0&&e[t-1]>0)?"0.1":"0.2")){
        for(y=1;y<128;) y+=y+B(&st,X,14,y,"0.3");
        y-=128; l[nl++]=y; w=g; o=t;
        if(y>1){ sprintf(X[0],"%ld",A); for(A=1;A<Q;) A+=A+B(&st,X,14,-A,"0.5"); A-=Q; y+=A*128; }
      }
      e[t]=y;
    } }
  for(long i=0;i<C*T;i++){ long c=Sc[i], n=c&127; if((n>=2&&n<=99&&(c>>10)>=nv)||(n>=100&&n-100>=nd)) fail("a score cell names a voice or drum that isn't in the settings"); }
  double secs=(double)(clock()-t0)/CLOCKS_PER_SEC;
  fprintf(stderr,"C %ld T %ld settingsCtx %zu scoreCtx %zu time %.2fs\n",C,T,setEntries,HN,secs);
  for(long i=0;i<C*T;i++) printf("%ld\n",Sc[i]); return 0; }
