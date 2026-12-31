#include <node_api.h>
#include "copper.cpp"
static napi_value run(napi_env env,napi_callback_info info){
    size_t n=8;
    napi_value a[8],v;double d[8]={};
    napi_get_cb_info(env,info,&n,a,nullptr,nullptr);
    for(int i=0;i<n;i++)napi_get_value_double(env,a[i],&d[i]);
    double r=0;
    switch(int(d[0])){
    case 1:init();break;
    case 2:snapshot();break;
    case 3:r=ring(d[1],d[2]);break;
    case 4:r=step(d[1],d[2],d[3],d[4],d[5],d[6]);break;
    default:{
       const int id=int(d[1]);
       const size_t limits[]={sizeof(rolling::choices),sizeof(rolling::stats),sizeof(rolling::pose),0,0,sizeof(rolling::acoustic::result)};
       if(id<0||id>5||!(d[2]>0&&d[2]<=limits[id])){
           napi_throw_range_error(env,nullptr,"Invalid copper solver buffer");return nullptr;
       }
       void *p=id==5?(void*)spectrum():data(id);
       napi_create_external_arraybuffer(env,p,d[2],nullptr,nullptr,&v);return v;
    }}
    napi_create_double(env,r,&v);return v;
}
NAPI_MODULE_INIT(){
    napi_value v;
    napi_create_function(env,"solver",NAPI_AUTO_LENGTH,run,nullptr,&v);return v;
}
