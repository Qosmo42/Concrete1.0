#pragma once
#include <cstdio>
#include <cstdlib>
#include <cmath>
#include <vector>
namespace branch {
constexpr int length=135;
static constexpr double speed=137.;
inline double lift(int f,int hz=120){
    // Accelerate before detaching, then maintain the measured return speed.
    double t=f/double(hz),r=.037;
    return speed*(t<r?.5*t*t/r:t-r*.5);
}
inline std::vector<int> cuts(int argc,char**argv){
    std::vector<int> result;
    for(int i=2;i<argc;i++){
        int k=std::atoi(argv[i]);
        if(!result.empty()&&result.back()>=k)std::abort();
        result.push_back(k);
    }
    if(result.empty())std::abort();
    return result;
}
inline FILE *output(int k){
    char name[64];std::snprintf(name,sizeof(name),"release%04d.bin",k);
    FILE *stream=std::fopen(name,"wb");
    if(!stream)std::abort();
    return stream;
}
inline bool keep(int j){return j<9||j<27&&((j-9)%2==0)||j>=27&&j<=99&&((j-27)%4==0)||j==106||j==118||j==length;}
}
