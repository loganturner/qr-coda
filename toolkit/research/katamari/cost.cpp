// Size-targeted lossy score reduction. Usage: optimize in.txt out.txt target_bytes seconds [seed]
// Every cut is priced from the per-cell bit costs of one context-mixing pass, so thousands of edits cost one pass
// instead of one pass each. Cut and restore phases alternate; the best score that fits is written.
#include <bits/stdc++.h>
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
typedef vector<vector<float>> F2;double EV,NO,OF,DR,PI;
double model(const M&s,F2&ce,F2&ca){CM z;static VI Z;Z.assign(T+PAD*2,0);ce.assign(C,vector<float>(T,0));ca=ce;
 for(int q=0;q<C;q++){const VI&S=s[q],&U=q?s[q-1]:Z;int l[20]={0},lt=PAD,la=0,g1=0;
  for(int t=PAD;t<T+PAD;t++){int g=t-lt;u32 x[K];auto hl=[&](int n){u32 f=0;for(int j=0;j<n;j++)f=f*131+l[j];return f;};
   u32 p=0;for(int j=1;j<=16;j++)p=HH(p,S[t-j]);x[0]=p;for(int j=17;j<=24;j++)p=HH(p,S[t-j]);x[1]=p;
   x[2]=hl(3)*9176u+g;x[3]=hl(6)*9176u+g;x[4]=hl(8)*9176u+g;x[5]=l[0]*9176u+g;x[6]=hl(16);x[7]=HH(S[t-256],S[t-128]);x[8]=HH(U[t],l[0]);x[9]=(g*9176u+g1)*64+(t&15);x[10]=HH(HH(U[t],U[t-1]),U[t+1]);x[11]=q*64+((t-PAD)>>6);x[12]=HH(U[t],g+99);x[13]=HH(S[t-64],S[t-65]);
   int y=S[t]&127,av=S[t]>>7;double b0=z.bits;z.bit(x,1,S[t-1]>0,y>0);(y?EV:NO)+=z.bits-b0;double bp=z.bits;
   if(y){int pre=1;for(int i=6;i>=0;i--){int b=y>>i&1;z.bit(x,pre+1000,3,b);pre=pre*2+b;}
    (y==1?OF:y>99?DR:PI)+=z.bits-bp;if(y>1){double b1=z.bits;u32 sv=x[0];x[0]=la+7777;int p2=1;for(int i=NB-1;i>=0;i--){int b=av>>i&1;z.bit(x,p2+3000,4,b);p2=p2*2+b;}x[0]=sv;la=av;ca[q][t-PAD]=z.bits-b1;}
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
float row(int t,int q,short p,char v,float a){float d=0;static thread_local float ba[128],bb[128];static thread_local char xv[64];static thread_local float xo[64];static thread_local short xq[64];int n=0;static thread_local short ps[64];
 // ba: loudest candidate amplitude per pitch; class table for octave credit
 float cl[12]={0};for(int c=0;c<C;c++){short pp=c==q?p:X[c].p[t];float aa=c==q?a:X[c].a[t];xq[c]=pp;xo[c]=aa;xv[c]=c==q?v:X[c].v[t];if(pp){if(ba[pp]<aa)ba[pp]=aa;ps[n++]=pp;if(pp<100&&cl[pp%12]<aa)cl[pp%12]=aa;}}
 for(auto&o:OE[t]){float cr=0;int c=o.c;if(xq[c]==o.p){float b=xo[c];cr=(xv[c]==o.v?1:.85f)*(b>o.a?sqrtf(o.a/b):b/o.a);}if(cr<.6f&&ba[o.p]>0)cr=max(cr,.6f*min(1.f,ba[o.p]/o.a));if(cr<.25f&&o.p<100&&cl[o.p%12]>0)cr=max(cr,.25f*min(1.f,cl[o.p%12]/o.a));d+=o.a*(1-cr)*o.w;}
 for(int c=0;c<C;c++)if(xq[c]&&!(OB[t][xq[c]>>6]>>(xq[c]&63)&1))d+=1.2f*xo[c];
 while(n)ba[ps[--n]]=0;
 d/=nor[t];return d*sqrtf(sqrtf(d))*dur[t]*16;}
double now(){timeval t;gettimeofday(&t,0);return t.tv_sec+t.tv_usec*1e-6;}
struct Mv{float dD,sv,r;int q,b,e;VI c;int ty=0;};
int main(int c,char**v){ifstream f(v[1]);f>>T>>C>>NB;M s(C,VI(T+PAD*2,0));for(auto&r:s)for(int t=0;t<T;t++)f>>r[t+PAD];F2 a,b;double B=model(s,a,b);double at=0;for(auto&r:b)for(float x:r)at+=x;
printf("total %.0f | when: hit %.0f + silence %.0f | which note: pitch %.0f drum %.0f off %.0f | attributes %.0f\n",B,EV/8,NO/8,PI/8,DR/8,OF/8,at/8);}