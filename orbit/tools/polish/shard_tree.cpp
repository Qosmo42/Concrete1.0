// Spatial indices fixed to the steel. Every query can rotate and translate
// into the local coordinates of an individual fragment. The triangle set
// is exactly the one used by the rasterizer. No refit at camera speed.
#define VISIBILITY_LIBRARY
#include "visibility.cpp"
struct Accum {
    Box bound;
    int count=0;
    void add(Box a,int n=1){if(n){bound.add(a);count+=n;}}
    float cost() const{
        if(!count)return 0.f;
        V e=bound.hi-bound.lo;
        return count*(e.x*e.y+e.x*e.z+e.y*e.z);
    }
};
struct Tree {
    vector<Box> leaves,nodes;
    vector<int> ids;
    vector<V> centers;
    static constexpr int bins=14;
    int divide(int a,int b){
        Box bound,span;
        for(int i=a;i<b;i++){bound.add(leaves[ids[i]]);span.add(centers[ids[i]]);}
        int j=int(nodes.size());
        nodes.push_back(bound);
        auto group=[&](int k,int axis)->int{
            float x=(centers[k][axis]-span.lo[axis]);
            return std::clamp(int(bins*x/(span.hi[axis]-span.lo[axis]+1.e-17f)),0,bins-1);
        };
        float best=infinity;
        int pos=-1,ax=-1;
        if(b-a>3){
            for(int axis=0;axis<3;axis++){
                if(span.hi[axis]-span.lo[axis]<1.e-6f)continue;
                Accum buckets[bins],front,back;
                for(int i=a;i<b;i++){
                    int k=ids[i];
                    buckets[group(k,axis)].add(leaves[k]);
                }
                float costs[bins-1];
                for(int i=0;i<bins-1;i++){
                    front.add(buckets[i].bound,buckets[i].count);
                    costs[i]=front.count?front.cost():infinity;
                }
                for(int i=bins-1;i>0;i--){
                    back.add(buckets[i].bound,buckets[i].count);
                    float c=costs[i-1]+back.cost();
                    if(back.count&&c<best){best=c;ax=axis;pos=i;}
                }
            }
        }
        V e=bound.hi-bound.lo;
        float cost=(e.x*e.y+e.y*e.z+e.z*e.x);
        if(b-a<=3||(b-a<=7&&best>=((b-a)-1.17f)*cost)){
            nodes[j].lo.w=float(a);nodes[j].hi.w=float(b-a);
        }else{
            int cut=(a+b)/2;
            if(ax!=-1){
                cut=int(std::partition(ids.begin()+a,ids.begin()+b,[&](int k){return group(k,ax)<pos;})-ids.begin());
            }
            assert(cut>a&&cut<b);
            divide(a,cut);
            divide(cut,b);
            nodes[j].lo.w=-float(nodes.size()); // miss jumps beyond the whole subtree
            nodes[j].hi.w=0.f;
        }
        return j;
    }
};
int main(){
    Tree tree;
    int parts=integer(stdin);
    vector<int> roots;
    while(parts-->0){
        int n=integer(stdin);
        int a=int(tree.ids.size());
        vector<V> points;
        read(stdin,points,n*3);
        for(int j=0;j<n*3;j+=3){
            V x=points[j],y=points[j+1],z=points[j+2];
            tree.ids.push_back(int(tree.ids.size()));
            tree.leaves.push_back({low(low(x,y),z),high(high(x,y),z)});
            tree.centers.push_back((x+y+z)*(1.f/3.f));
        }
        int b=int(tree.ids.size());
        roots.push_back(tree.divide(a,b));
    }
    roots.push_back(int(tree.nodes.size()));
    fwrite(roots.data(),sizeof(int),roots.size(),stdout);
    fwrite(tree.ids.data(),sizeof(int),tree.ids.size(),stdout);
    fwrite(tree.nodes.data(),sizeof(Box),tree.nodes.size(),stdout);
}
