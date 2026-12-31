#define ONLY_ELEMENT
#include "indent.cpp"
int main(){
    Cell A=revolved(0,0,4,7.2,7.63,.13,.52);
    array<double,8> p={7.2,.13,7.63,.13,7.2,.52,7.63,.52};
    Stats st;
    for(double load:{0.,.00001,.037,.11,.156,.176,.176003,.112,.11202}){
        array<double,8> q=p;
        for(int i=0;i<4;i++){
            q[2*i]+=load*(i%2*.27+i/2*.017);
            q[2*i+1]-=load*(i/2*.286+i%2*.072);
        }
        Jet a;bool ok=element<true,false>(A,q.data(),a,st);assert(ok);
        double energy=0.,modulus=0.,kn=0.,gn=0.;
        const double e=3.e-7;
        for(int i=0;i<8;i++){
            auto x=q,y=q;
            x[i]+=e;y[i]-=e;
            Jet left,right;
            element<true,false>(A,x.data(),right,st);element<true,false>(A,y.data(),left,st);
            energy=max(energy,abs((right.psi-left.psi)*.5/e-a.g[i]));
            gn=max(gn,abs(a.g[i]));
            for(int j=0;j<8;j++){
                double v=a.K[max(i,j)][min(i,j)];
                modulus=max(modulus,abs((right.g[j]-left.g[j])*.5/e-v));
                kn=max(kn,abs(v));
            }
        }
        printf("strain %g, gradient error %.3g, modulus error %.3g\n",load,energy/max(1.,gn),modulus/kn);
        assert(energy/max(1.,gn)<.00002&&modulus/kn<1.e-6);
        Jet r;
        element<false,true>(A,q.data(),r,st);
        for(const State& s:{A.pt[0].last,A.pt[1].last,A.pt[2].last,A.pt[3].last})
            assert(abs((s.a*s.d-s.b*s.c)*s.h-1.)<1.e-9);
    }
}
