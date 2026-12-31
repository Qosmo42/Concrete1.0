// Displacement modes of the two recovered fields. Allocate the data just
// once, before exposing any live typed arrays to the renderer.
extern "C" unsigned char __heap_base;
namespace unloading {
struct Component{
    int length,rank;
    short *basis;
    float *weight,*delta;
    void init(unsigned char*& base,int count,int modes){
        length=count;rank=modes;
        weight=(float*)base;base+=sizeof(float)*((rank+7)&~7);
        delta=(float*)base;base+=sizeof(float)*((count+7)&~7);
        basis=(short*)base;base+=sizeof(short)*((count*modes+7)&~7);
    }
    void project() const{
        // The displacements are dominated by a few coherent modes.
        // Accumulate short rows while the whole target fits in L1.
        const int block=1024;
        for(int s=0;s<length;s+=block){
            int end=s+block>length?length:s+block;
            for(int i=s;i<end;i++)delta[i]=0;
            for(int k=0;k<rank;k++){
                const float f=weight[k];
                const short *__restrict b=basis+k*length;
                float *__restrict d=delta;
                for(int i=s;i<end;i++)d[i]+=float(b[i])*f;
            }
        }
    }
};
static Component units[2];
}
PUBLIC int reserve(int n0,int r0,int n1,int r1){
    unsigned char *base=&__heap_base;
    unloading::units[0].init(base,n0,r0);
    unloading::units[1].init(base,n1,r1);
    unsigned pages=((unsigned)base+65535)>>16;
    unsigned before=__builtin_wasm_memory_size(0);
    if(pages>before&&__builtin_wasm_memory_grow(0,pages-before)==__SIZE_MAX__)return 0;
    return 1;
}
PUBLIC void* vectorSlot(int k,int field){
    auto &c=unloading::units[k];
    if(field==0)return c.basis;
    if(field==1)return c.weight;
    return c.delta;
}
PUBLIC void applyModes(int k){unloading::units[k].project();}
