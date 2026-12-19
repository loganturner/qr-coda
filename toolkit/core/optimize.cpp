// Size-targeted lossy score reduction. Usage: optimize in.txt out.txt target_bytes seconds [seed]
// Every cut is priced from the per-cell bit costs of one context-mixing pass, so thousands of edits cost one pass
// instead of one pass each. Cut and restore phases alternate; the best score that fits is written.
#include <vector>
#include <array>
#include <map>
#include <random>
#include <fstream>
#include <algorithm>
#include <cmath>
#include <cstdio>
#include <cstdlib>
#ifdef _OPENMP
#define TL thread_local
#else
#define TL      // single-threaded builds (WebAssembly)
#endif
#include <sys/time.h>
using namespace std; typedef unsigned u32; typedef vector<int> VI; typedef vector<VI> M;
const double STEP=.02;
const int HB=21, PAD=512, K=14, LIM=3; const float LR=.01f, AD=1.1f, W0=.2f, EPS=.005f;
int T,C,NV,NB;
struct CM{vector<float>p;vector<unsigned char>k;vector<float>W;double bits=0;
 CM():p(1<<HB,.5f),k(1<<HB,0),W(K*(LIM+1)*6,W0){}
 inline void bit(const u32*c,u32 pre,int set,int b){float x[K];u32 ix[K];int wi[K];float d=0;for(int i=0;i<K;i++){u32 h=(c[i]*2654435761u+pre*0x9E3779B1u+i*0x7F4A7C15u);h^=h>>15;h*=0x85ebca6b;h^=h>>13;ix[i]=h>>(32-HB);float q=p[ix[i]];x[i]=logf(q/(1-q));wi[i]=(set*K+i)*(LIM+1)+k[ix[i]];d+=W[wi[i]]*x[i];}
  float q=1/(1+expf(-d));q=min(max(q,1e-5f),1-1e-5f);bits-=log2f(b?q:1-q);float e=(b-q)*LR,tb=b?1-EPS:EPS;
  for(int i=0;i<K;i++){W[wi[i]]+=e*x[i];float&r=p[ix[i]];auto&m=k[ix[i]];r+=(tb-r)/(m+AD);if(m<LIM)m++;}}};
#define HH(a,b) ((u32)(a)*40503u*31u+(u32)(b)*2971215073u+((u32)(a)>>7)*977u)
typedef vector<vector<float>> F2;
double model(const M&s,F2&ce,F2&ca){CM z;static VI Z;Z.assign(T+PAD*2,0);ce.assign(C,vector<float>(T,0));ca=ce;
 for(int q=0;q<C;q++){const VI&S=s[q],&U=q?s[q-1]:Z;int l[20]={0},lt=PAD,la=0,g1=0;
  for(int t=PAD;t<T+PAD;t++){int g=t-lt;u32 x[K];auto hl=[&](int n){u32 f=0;for(int j=0;j<n;j++)f=f*131+l[j];return f;};
   u32 p=0;for(int j=1;j<=16;j++)p=HH(p,S[t-j]);x[0]=p;for(int j=17;j<=24;j++)p=HH(p,S[t-j]);x[1]=p;
   x[2]=hl(3)*9176u+g;x[3]=hl(6)*9176u+g;x[4]=hl(8)*9176u+g;x[5]=l[0]*9176u+g;x[6]=hl(16);x[7]=HH(S[t-256],S[t-128]);x[8]=HH(U[t],l[0]);x[9]=(g*9176u+g1)*64+(t&15);x[10]=HH(HH(U[t],U[t-1]),U[t+1]);x[11]=q*64+((t-PAD)>>6);x[12]=HH(U[t],g+99);x[13]=HH(S[t-64],S[t-65]);
   int y=S[t]&127,av=S[t]>>7;double b0=z.bits;z.bit(x,1,S[t-1]>0,y>0);
   if(y){int pre=1;for(int i=6;i>=0;i--){int b=y>>i&1;z.bit(x,pre+1000,3,b);pre=pre*2+b;}
    if(y>1){double b1=z.bits;u32 sv=x[0];x[0]=la+7777;int p2=1;for(int i=NB-1;i>=0;i--){int b=av>>i&1;z.bit(x,p2+3000,4,b);p2=p2*2+b;}x[0]=sv;la=av;ca[q][t-PAD]=z.bits-b1;}
    for(int i=19;i;i--)l[i]=l[i-1];l[0]=y;g1=g;lt=t;}
   ce[q][t-PAD]=z.bits-b0;}}
 return z.bits/8;}
vector<float> rate,dur,pre; vector<float> loud; float GA[8],LF[128][2];
F2 WT;vector<vector<char>>PIN;
struct Snd{vector<short>p;vector<char>v;vector<float>a;};
// sounding state of rows [b,e) given channel content; continues until the next event after e0
void snd(const VI&S,int b,int e0,int&e,short*P,char*V,float*A){int s=0,at=0,on=0;for(int t=b-1;t>=0;t--)if(S[t+PAD]){if(S[t+PAD]>1){s=S[t+PAD]&127;at=S[t+PAD]>>7;on=t;}break;}
 double el=s?pre[b]-pre[on]:0;int t=b;for(;t<T;t++){int y=S[t+PAD];if(t>=e0&&y)break;if(y==1)s=0;else if(y){s=y&127;at=y>>7;on=t;el=0;}
  float a=0;if(s){if(s>99)a=t==on?2.2f*GA[at&7]:el<.12?.5f*GA[at&7]:0;else{a=GA[at&7]*LF[s][0]*loud[at>>3]*exp(-rate[at>>3]*el*.85);if(t==on)a*=1.4f;a/=1+el*.35;}if(a<.02f)a=0;}
  P[t-b]=a>0?s:0;V[t-b]=at>>3;A[t-b]=a;el+=dur[t];}
 e=t;}
vector<Snd>O,X;vector<float>nor;
// distortion of one row with channel q replaced by (p,v,a)
struct Ev{short p;char v,c;float a,w;};vector<vector<Ev>>OE;vector<array<unsigned long long,2>>OB;
float row(int t,int q,short p,char v,float a){float d=0;static TL float ba[128],bb[128];static TL char xv[64];static TL float xo[64];static TL short xq[64];int n=0;static TL short ps[64];
 // ba: loudest candidate amplitude per pitch; class table for octave credit
 float cl[12]={0};for(int c=0;c<C;c++){short pp=c==q?p:X[c].p[t];float aa=c==q?a:X[c].a[t];xq[c]=pp;xo[c]=aa;xv[c]=c==q?v:X[c].v[t];if(pp){if(ba[pp]<aa)ba[pp]=aa;ps[n++]=pp;if(pp<100&&cl[pp%12]<aa)cl[pp%12]=aa;}}
 for(auto&o:OE[t]){float cr=0;int c=o.c;if(xq[c]==o.p){float b=xo[c];cr=(xv[c]==o.v?1:.85f)*(b>o.a?sqrtf(o.a/b):b/o.a);}if(cr<.6f&&ba[o.p]>0)cr=max(cr,.6f*min(1.f,ba[o.p]/o.a));if(cr<.25f&&o.p<100&&cl[o.p%12]>0)cr=max(cr,.25f*min(1.f,cl[o.p%12]/o.a));d+=o.a*(1-cr)*o.w;}
 for(int c=0;c<C;c++)if(xq[c]&&!(OB[t][xq[c]>>6]>>(xq[c]&63)&1))d+=1.2f*xo[c];
 while(n)ba[ps[--n]]=0;
 d/=nor[t];return d*sqrtf(sqrtf(d))*dur[t]*16;}
double now(){timeval t;gettimeofday(&t,0);return t.tv_sec+t.tv_usec*1e-6;}
struct Mv{float dD,sv,r;int q,b,e;VI c;int ty=0;};
int main(int ac,char**av){ifstream f(av[1]);double target=atof(av[3])*8,tl=atof(av[4]);mt19937 rng(ac>5?atoi(av[5]):1);f>>T>>C>>NV>>NB;rate.resize(NV);loud.resize(NV);for(int i=0;i<NV;i++)f>>rate[i]>>loud[i];
 dur.resize(T);pre.assign(T+1,0);for(int t=0;t<T;t++){f>>dur[t];pre[t+1]=pre[t]+dur[t];}
 M s0(C,VI(T+PAD*2,0)),s;for(auto&r:s0)for(int t=0;t<T;t++)f>>r[t+PAD];s=s0;for(auto&r:s)for(int t=0;t<T;t++)f>>r[t+PAD];
 WT.assign(C,vector<float>(T));for(auto&r:WT)for(auto&v:r)f>>v;PIN.assign(C,vector<char>(T));for(auto&r:PIN)for(auto&v:r){int x;f>>x;v=x;}
 for(int i=0;i<8;i++)GA[i]=pow(2,-i/2.*.85);for(int y=0;y<128;y++)LF[y][0]=min(1.,max(.35,.45+(y-20)*.022));
 auto full=[&](const VI&S){Snd r;r.p.assign(T,0);r.v.assign(T,0);r.a.assign(T,0);int e;snd(S,0,T,e,r.p.data(),r.v.data(),r.a.data());return r;};
 for(int c=0;c<C;c++){O.push_back(full(s0[c]));X.push_back(full(s[c]));}
 vector<double>sum(T+1,0);for(int t=0;t<T;t++){double n=0;for(int c=0;c<C;c++)n+=O[c].a[t];sum[t+1]=sum[t]+n;}double med=sum[T]/T;nor.resize(T);for(int t=0;t<T;t++){int a=max(0,t-12),b=min(T,t+13);nor[t]=max(.15*med,(sum[b]-sum[a])/(b-a));}
 OE.resize(T);OB.assign(T,{0,0});for(int t=0;t<T;t++)for(int c=0;c<C;c++)if(O[c].a[t]>0){OE[t].push_back({O[c].p[t],O[c].v[t],(char)c,O[c].a[t],WT[c][t]});OB[t][O[c].p[t]>>6]|=1ull<<(O[c].p[t]&63);}vector<float>Dr(T);auto dall=[&]{double D=0;
  for(int t=0;t<T;t++){Dr[t]=row(t,0,X[0].p[t],X[0].v[t],X[0].a[t]);D+=Dr[t];}return D;};
 double D=dall();F2 ce,ca,c0,ca0;model(s0,c0,ca0);double B=model(s,ce,ca)*8,t0=now(),best=1e18;M bs=s;double bb=0;
 auto window=[&](int q,int b,int w,const VI&c,int&e){/* returns dD */static TL vector<short>P;static TL vector<char>V;static TL vector<float>A;P.resize(T);V.resize(T);A.resize(T);
  snd(c,b,w,e,P.data(),V.data(),A.data());double d=0;for(int t=b;t<e;t++)if(P[t-b]!=X[q].p[t]||A[t-b]!=X[q].a[t]||V[t-b]!=X[q].v[t])d+=row(t,q,P[t-b],V[t-b],A[t-b])-Dr[t];return d;};
 auto apply=[&](Mv&m){for(int t=m.b;t<m.e;t++)s[m.q][t+PAD]=m.c[t-m.b];};
 fprintf(stderr,"start %.0f bytes, target %.0f, loss %.1f\n",B/8,target/8,D);int cyc=0,stale=0;const double B0=B;const M sB=s;double eff=.8;double ef[32];for(double&x:ef)x=.7;struct Dn{int ty,q,b,e;double sv,lc;};vector<Dn>done;
 auto cut=[&](double want,double jit){double hard=B/target;vector<vector<Mv>>L(C);
  #pragma omp parallel for schedule(dynamic)
  for(int q=0;q<C;q++){mt19937 rg(rng()+q*7919);uniform_real_distribution<float>un(-jit,jit),un01(0,1);VI W(s[q]);
   for(int sz:{128,64,32,16,8,4,2,1}){if(hard>1.4&&sz<16)break;if(hard>1.12&&sz<4)break;float keep=sz>=32?1:sz>=16?.6:sz>=8?.35:sz>=4?.2:.12;for(int b=0;b<T;b+=sz){if(keep<1&&un01(rg)>keep)continue;int w=min(T,b+sz);bool any=false,off=false,pin=false;double c=0,cat=0;int nn=0;for(int t=b;t<w;t++){int y=s[q][t+PAD];any|=y>0;off|=y==1;nn+=y>1;c+=ce[q][t];cat+=ca[q][t];pin|=PIN[q][t];}
    if(!any||pin)continue;Mv bst;bst.r=1e9;int cls=min(7,(31-__builtin_clz(sz))),kind=0;
    auto tr=[&](double sv0){double sv=sv0*ef[cls*4+kind];if(sv<=.2)return;int e;double d=window(q,b,w,W,e);float r=max(d,1e-3)/sv*exp(un(rg));if(d<-.01)r=-1;if(r<bst.r)bst={(float)d,(float)sv,r,q,b,w,VI(W.begin()+b+PAD,W.begin()+w+PAD),cls*4+kind};};
    auto rst=[&]{for(int t=b;t<w;t++)W[t+PAD]=s[q][t+PAD];};
    double z=.03*(w-b);kind=0;
    for(int t=b;t<w;t++)W[t+PAD]=0;tr(c-z);W[b+PAD]=1;tr(c-z-4);rst();
    kind=1;if(off){double o=0;for(int t=b;t<w;t++)if(W[t+PAD]==1){W[t+PAD]=0;o+=ce[q][t]-.05;}tr(o);rst();}
    kind=2;if(sz>=16)for(int k:{32,64,128,256,512,384,16}){if(b<k)continue;double nc=z;bool df=false;for(int t=b;t<w;t++){int y=s[q][t+PAD-k];W[t+PAD]=y;df|=y!=s[q][t+PAD];nc+=y?.5:0;}if(df)tr(c-nc);}rst();
    kind=3;if(nn&&cat>1){int p=-1;for(int t=b-1;t>=0&&p<0;t--)if(s[q][t+PAD]>1)p=s[q][t+PAD]>>7;map<int,int>h;for(int t=b;t<w;t++)if(s[q][t+PAD]>1)h[s[q][t+PAD]>>7]++;int mv=0,mc=0;for(auto&x:h)if(x.second>mc)mc=x.second,mv=x.first;
     for(int at:{p,mv}){if(at<0)continue;bool df=false;for(int t=b;t<w;t++)if(s[q][t+PAD]>1){int y=s[q][t+PAD]&127;int nw=y+128*at;if(y>99)nw=y+128*(at&7);df|=nw!=s[q][t+PAD];W[t+PAD]=nw;}if(df)tr(cat-nn*.3);rst();}}
    if(bst.r<1e8)L[q].push_back(bst);}}}
  vector<Mv*>v;for(auto&l:L)for(auto&m:l)v.push_back(&m);sort(v.begin(),v.end(),[](Mv*a,Mv*b){return a->r<b->r;});vector<vector<char>>u(C,vector<char>(T,0));double g=0;float last=0;
  for(Mv*m:v){if(g>=want)break;bool ok=true;for(int t=m->b;t<m->e&&ok;t++)ok=!u[m->q][t];if(!ok)continue;for(int t=max(0,m->b-1);t<min(T,m->e+1);t++)u[m->q][t]=1;double lc=0;for(int t=m->b;t<min(T,m->e+32);t++)lc+=ce[m->q][t];done.push_back({m->ty,m->q,m->b,min(T,m->e+32),m->sv,lc});apply(*m);g+=m->sv;last=m->r;}
  return last;};
 auto add=[&](double bits,double jit){vector<Mv>L;uniform_real_distribution<float>un(-jit,jit);for(int q=0;q<C;q++){VI W(s[q]);for(int sz:{64,32,16,8,4})for(int b=0;b<T;b+=sz){int w=min(T,b+sz);bool df=false;double c=0;for(int t=b;t<w;t++){df|=s[q][t+PAD]!=s0[q][t+PAD];if(s0[q][t+PAD])c+=c0[q][t];W[t+PAD]=s0[q][t+PAD];c-=s[q][t+PAD]?ce[q][t]:0;}
    if(df){int e;double d=window(q,b,w,W,e);if(d<-1e-3){Mv m={(float)d,(float)max(c,1.),(float)(-d/max(c,1.)*exp(un(rng))),q,b,w,VI(W.begin()+b+PAD,W.begin()+w+PAD)};L.push_back(m);}}for(int t=b;t<w;t++)W[t+PAD]=s[q][t+PAD];}}
  sort(L.begin(),L.end(),[](const Mv&a,const Mv&b){return a.r>b.r;});vector<vector<char>>u(C,vector<char>(T,0));double g=0;for(auto&m:L){if(g>=bits)break;bool ok=true;for(int t=m.b;t<m.e&&ok;t++)ok=!u[m.q][t];if(!ok)continue;for(int t=m.b;t<m.e;t++)u[m.q][t]=1;apply(m);g+=m.sv;}};
 auto refresh=[&]{for(int c=0;c<C;c++)X[c]=full(s[c]);D=dall();B=model(s,ce,ca)*8;};
 while(now()-t0<tl){int it=0;while(B>target&&now()-t0<tl*1.6&&it++<400){double gap=B-target,want=min(gap*1.02+4,B*STEP),b0=B;done.clear();cut(want/eff,cyc&&B0<=target*1.15?.1:.03);refresh();double ls[32]={0},le[32]={0},L=0;for(auto&d:done){double c=0;for(int t=d.b;t<d.e;t++)c+=ce[d.q][t];ls[d.ty]+=d.lc-c;le[d.ty]+=d.sv;L+=d.lc-c;}for(int i=0;i<32;i++)if(le[i]>4){double r=min(2.,max(0.,ls[i]/le[i]));ef[i]=min(1.2,max(.03,ef[i]*(.6+.4*r)));}for(double&x:ef)x=min(1.2,x*1.01);if(L>1)eff=min(1.1,max(.4,eff*.7+.3*(b0-B)/L));}
  if(B<=target&&D<best){best=D;bs=s;bb=B;stale=0;}else stale++;
  cyc++;if(cyc%5==1)fprintf(stderr,"cycle %d  %.0f bytes  loss %.1f  best %.1f  %.0fs\n",cyc,B/8,D,best,now()-t0);
  if(cyc<3&&B0>target*1.15&&now()-t0<tl*.45){s=sB;refresh();for(double&x:ef)x=.7;eff=.8;continue;}   // a few independent descents, keep the best
  if(best>1e17)break;if(D>best*1.004||B>target){s=bs;refresh();}
  static const double am[]={.01,.02,.005,.04};add(max(0.,target-B)+target*am[cyc%4],.5);refresh();}
 int nn=0,n0=0;for(int c=0;c<C;c++)for(int t=0;t<T;t++)nn+=bs[c][t+PAD]>1,n0+=s0[c][t+PAD]>1;fprintf(stderr,"done %.0f bytes loss %.1f notes %d/%d cycles %d %.0fs\n",bb/8,best,nn,n0,cyc,now()-t0);
 ofstream o(av[2]);for(auto&r:bs){for(int t=0;t<T;t++)o<<r[t+PAD]<<' ';o<<'\n';}printf("%.1f %.2f %d %d\n",bb/8,best,nn,n0);}
