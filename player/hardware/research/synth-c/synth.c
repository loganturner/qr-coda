// Bagatelle 0.2 renderer in C, two ways (see README.md):
//   exact  a line-by-line port of format/ref/render.js: binary64 state, binary32 buffer
//   fixed  what a 133 MHz ARM9 without an FPU (Nintendo DSi) could run per sample: 64-bit integer phase,
//          Q15 wavetables, Q30 volume with a Q31 decay multiply, integer noise and filter, table sine.
//          Doubles are used only once per tick or note, where a software float library is affordable.
// usage: synth exact|fixed song.txt out.f32   (song.txt from song.mjs; out is mono float32 at 44,100 Hz)
// Prints the song length and the rendered channel-samples, ticks and notes on stderr.
#include <stdio.h>
#include <stdlib.h>
#include <stdint.h>
#include <string.h>
#include <math.h>

static long C,T,gain,tune,fl,nr,nw,nv,nd; static long R[256][4]; static long WV[16][32]; static long VO[16][5]; static long DR[32][5];
static long *ne; static long **et,**ec;
static long rd(FILE*f){ long x; if(fscanf(f,"%ld",&x)!=1){fprintf(stderr,"bad input\n");exit(1);} return x; }

static unsigned long long CS=0, TICKS=0, NOTES=0;
int main(int argc,char**argv){
  int fixed=!strcmp(argv[1],"fixed"); FILE*f=fopen(argv[2],"r");
  C=rd(f);T=rd(f);gain=rd(f);tune=rd(f);fl=rd(f);
  nr=rd(f); for(long i=0;i<nr;i++) for(int j=0;j<4;j++) R[i][j]=rd(f);
  int N=(fl&16)?32:16, LN=(fl&16)?5:4;
  nw=rd(f); for(long i=0;i<nw;i++) for(int j=0;j<N;j++) WV[i][j]=rd(f);
  nv=rd(f); for(long i=0;i<nv;i++) for(int j=0;j<5;j++) VO[i][j]=rd(f);
  nd=rd(f); for(long i=0;i<nd;i++) for(int j=0;j<5;j++) DR[i][j]=rd(f);
  ne=calloc(C,sizeof(long)); et=calloc(C,sizeof(long*)); ec=calloc(C,sizeof(long*));
  for(long q=0;q<C;q++){ ne[q]=rd(f); et[q]=malloc(sizeof(long)*(ne[q]+1)); ec[q]=malloc(sizeof(long)*(ne[q]+1)); for(long k=0;k<ne[q];k++){ et[q][k]=rd(f); ec[q][k]=rd(f);} }
  int glide=fl&2, arps=fl&1, vibf=fl&4, interp=fl&8;
  // row table and length, exactly as render.js
  long *rk=malloc(sizeof(long)*T); double *rdd=malloc(sizeof(double)*T); long t0=0;
  for(long r=0;r<nr;r++){ double d=R[r][2]/256.0; for(long i=0;i<R[r][0];i++,d+=R[r][3]/256.0){ rk[t0]=R[r][1]; rdd[t0]=d; t0++; } }
  double E0=0; for(long t=0;t<T;t++) for(long z=0;z<rk[t];z++) E0+=rdd[t];
  long len=(long)floor(E0)+9;
  double W[16][32]; for(long i=0;i<nw;i++) for(int j=0;j<N;j++) W[i][j]=WV[i][j]/4.5-1;
  int16_t Wq[16][33]; for(long i=0;i<nw;i++){ for(int j=0;j<N;j++) Wq[i][j]=(int16_t)lrint(W[i][j]*32767); Wq[i][N]=Wq[i][0]; }
  static int16_t SIN[4097]; for(int k=0;k<=4096;k++) SIN[k]=(int16_t)lrint(sin(2*M_PI*k/4096)*32767);
  double f0=440*pow(2,tune/1200.0)/44100, gn=gain/1024.0;
  int tonal=nw>0, drums=nd>0;
  float *b=calloc(len,sizeof(float)); int32_t *bq=calloc(len,sizeof(int32_t));
  for(long q=0;q<C;q++){
    double E=0,f=0; long o=0; uint32_t x32=2463534242u; long i=0,note=0; double P=0,V=0,K=0,F=0; double *wave=NULL; int wi=0; double arp[3]={0,0,0}, vib=0;
    long I=0; double L=0,G=0,H=0,J=0,Tt=0; long hg1=0; long sI=-1,sbase=0; uint32_t sph=0,sdph=0;
    // fixed-point state
    uint64_t Pq=0,Fq=0; long nsil=0, rs=0; int32_t Vq=0; uint32_t Kq=0; int64_t Lq=0;
    long k_ev=0;
    for(long t=0;t<T;t++){
      long c=0; if(k_ev<ne[q] && et[q][k_ev]==t){ c=ec[q][k_ev]; k_ev++; }
      long h=rk[t]; double d=rdd[t]; long n=c&127;
      if(n){
        if(glide) f = (n<100 && note>1 && note<100 && t-o<3 && (double)(n-note)*(n-note)<9) ? (double)(note-n) : 0;
        if(note!=n) o=t;
        note=n;
        V=gn*pow(2,-(double)((c>>7)&7)/2);
        int drumHit = (tonal&&drums) ? note>99 : !tonal;
        if((tonal&&drums) ? 1 : note>1){
          if(drumHit){ long *g=DR[note-100]; I=i; L=0; H=pow(2,-(double)g[1]); hg1=g[1]; K=g[2]*6+2;
            G= g[0]>0 ? pow(2,g[0]/2.0-3.5) : 0; J = g[3]>0 ? pow(2,g[3]/2.0-3.5) : 0; Tt=g[4]*0.0952; Lq=0; }
          else { long *v=VO[c>>10]; K=0.3*pow(2,(double)v[1]); if(arps){arp[0]=0;arp[1]=v[2];arp[2]=v[3];} wave=W[v[0]]; wi=v[0]; if(vibf) vib=v[4]*0.055; }
        }
        K=exp(-K/44100); NOTES++;
        Vq=(int32_t)llrint(V*1073741824.0); { double kk=K*2147483648.0; Kq= kk>=4294967295.0?4294967295u:(uint32_t)llrint(kk); }
        // samples until the reference's V drops under 1e-4 (computed once per note; the per-sample decay is integer)
        nsil = V<1e-4 ? 0 : (long)floor(log(1e-4/V)/log(K))+1; rs=0;
      }
      for(long k=h-1;k>=0;k--){
        TICKS++;
        if(tonal){ double p=note; if(glide) p+=f; if(arps) p+=arp[(h-k-1)%3]; if(vibf) p+= t-o>1 ? vib*sin(i/919.0) : 0;
          F=pow(2,(p-50)/12)*f0; Fq=(uint64_t)llrint(F*18446744073709551616.0/4096.0)<<12; }
        E+=d; int32_t m=(int32_t)(int64_t)(E-i);
        if(note<2 || (fixed ? rs>=nsil : V<1e-4)){ i+=m; }
        else if(!fixed){
          for(;m--;V*=K){ long at=i++; double y;
            if(tonal && (!drums || note<=99)){ P+=F; if(interp){ double x=fmod(P,1)*N; double r=wave[(int32_t)x]; y=r+(wave[((int32_t)(x+1))&(N-1)]-r)*fmod(x,1); } else y=wave[(int32_t)(fmod(P,1)*N)]; }
            else { x32^=x32<<13; x32^=x32>>17; x32^=x32<<5; double r=x32/2147483648.0-1; L+=(r-L)*H; y=G*(r-L) + (J!=0 ? J*sin(Tt*sqrt((double)(i-I))) : 0); }
            if(at<len) b[at]=(float)((double)b[at]+V*y);
          }
        } else {
          // V < 1e-4 test stays per tick, as in the reference
          int64_t Gq=(int64_t)llrint(G*16777216.0), Jq=(int64_t)llrint(J*16777216.0);   // Q24
          for(;m--;Vq=(int32_t)(((int64_t)Vq*Kq+(1LL<<30))>>31)){ long at=i++; int32_t y; rs++; CS++;   // y in Q15
            if(tonal && (!drums || note<=99)){ Pq+=Fq;
              uint32_t idx=(uint32_t)(Pq>>(64-LN));
              if(interp){ int32_t fr=(int32_t)((Pq<<LN)>>49); int32_t r=Wq[wi][idx]; y=r+(((Wq[wi][idx+1]-r)*fr)>>15); }
              else y=Wq[wi][idx];
            } else {
              x32^=x32<<13; x32^=x32>>17; x32^=x32<<5;
              int64_t r=(int32_t)(x32^0x80000000u);        // Q31
              Lq+=(r-Lq)>>hg1;
              int64_t yy=(Gq*(r-Lq))>>31;                   // Q24
              if(Jq){ // sine tone sin(T*sqrt(n)): phase exact every 32 samples (every sample for n<256), integer steps between
                long nn=i-I;
                if(sI!=I || nn<256 || nn-sbase>=32){ sI=I; sbase=nn; double th=Tt*sqrt((double)nn); sph=(uint32_t)(int64_t)(fmod(th/(2*M_PI),1.0)*4294967296.0);
                  sdph=(uint32_t)(int64_t)llrint(Tt/(2*sqrt((double)nn+16))/(2*M_PI)*4294967296.0); }   // slope at mid-block
                else sph+=sdph;
                uint32_t si=sph>>20, sf=(sph>>4)&0xffff; int32_t s0=SIN[si], s1=SIN[si+1]; int32_t sv=s0+(int32_t)(((int64_t)(s1-s0)*sf)>>16);
                yy+=(Jq*sv)>>15;
              }
              y=(int32_t)(yy>>9);                          // Q15
            }
            if(at<len) bq[at]+=(int32_t)(((int64_t)Vq*y)>>21);       // Q30*Q15 -> Q24
          }
          V=Vq/1073741824.0;
        }
        if(glide) f-= (f>0)-(f<0);
      }
    }
  }
  fprintf(stderr,"len %ld channel-samples %llu ticks %llu notes %llu\n",len,CS,TICKS,NOTES);
  FILE*o=fopen(argv[3],"wb");
  if(fixed){ for(long k=0;k<len;k++) b[k]=bq[k]/16777216.0f; }
  fwrite(b,sizeof(float),len,o); fclose(o);
  return 0;
}
