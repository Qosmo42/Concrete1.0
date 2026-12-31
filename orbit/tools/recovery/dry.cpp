#define RELEASE_TEST
#include "../ream/press.cpp"
#include "limits.h"
int main(int argc,char**argv){
  auto cuts=branch::cuts(argc,argv);
  FILE *in=fopen(argv[1],"rb");
  if(!in)return 1;
  Stack job;job.init(in);fclose(in);
  int pick=0;
  for(int i=0;i<=cuts.back();i++){
    if(i!=cuts[pick]){job.step(job.stop[i],i,nullptr);continue;}
    Stack frame=job;
    FILE *fp=branch::output(i);
    job.step(job.stop[i],i,nullptr);
    printf("branch %d height %.4f\n",i,job.stop[i]);fflush(stdout);
    for(int j=0;j<=branch::length;j++){
      double h=branch::lift(j);
      auto f=branch::keep(j)?fp:nullptr;
      if(f){fwrite(&j,sizeof(j),1,fp);fwrite(&h,sizeof(h),1,fp);}
      frame.step(job.stop[i]+(std::getenv("HOLD_STILL")?0.:h),i+j,f);
    }
    fclose(fp);pick++;
  }
}
