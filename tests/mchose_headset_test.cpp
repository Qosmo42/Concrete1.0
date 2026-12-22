#include "../src/drivers/drivers.h"
#include <cassert>
#include <cstdio>
#include <fstream>

using Frame = std::vector<BYTE>;
static std::vector<Frame> inputs;
static Frame expected;
static int writes;
static Frame frame(Frame bytes) { bytes.resize(64); return bytes; }
static HidColl receiver() {
    HidColl c;
    c.vid=0x291D; c.pid=0x385D; c.iface=0;
    c.caps.UsagePage=0xFF90; c.caps.Usage=1;
    c.caps.InputReportByteLength=c.caps.OutputReportByteLength=64;
    return c;
}
bool HidDev::Open(const HidColl& c) {
    assert(c.page()==0xFF90 || c.page()==0xFF07);
    c_=c; return true;
}
void HidDev::Close() {}
void HidDev::Flush() {}
bool HidDev::Write(const Frame& bytes,int) {
    Frame sent=bytes; sent.resize(c_.outLen());
    if(c_.page()==0xFF90) assert(sent==expected);
    else assert(sent==frame({0x55,0xaa,1,0,1,0,1,0xb,0}));
    ++writes;
    return true;
}
int HidDev::Read(Frame& out,int timeout) {
    assert(timeout>0 && timeout<=1000);
    if(inputs.empty())return -1;
    out=inputs.front();inputs.erase(inputs.begin());return int(out.size());
}
std::wstring HidProduct(const HidColl&) {return {};}
static PollContext scan(std::vector<Frame> data) {
    PollContext ctx;
    auto other=receiver();other.caps.UsagePage=0xFF82;
    ctx.colls={other,receiver(),receiver()};
    writes=0;inputs=data;
    PollMchoseHeadset(ctx);
    if(!ctx.out.empty()){
        PollMchoseHeadset(ctx);
        assert(writes==1 && ctx.out.size()==1 && ctx.IsClaimed(0x291D,0x385D));
    }
    return ctx;
}
int main(int argc,char** argv){
    std::ifstream captured;
    if(argc>1)captured.open(argv[1],std::ios::binary);
    for(int i=0;i<3;i++){
        expected=frame({0x55,0x65,1});
        auto rx=frame({0x55,0x65,60,2});
        if(argc>1){
            captured.read((char*)expected.data(),64);
            captured.read((char*)rx.data(),64);
            assert(captured);
        }
        auto s=scan({rx}).out.at(0);
        assert(s.kind==DeviceKind::Headset && s.key==L"mchose:v9pro" && s.connected);
        assert(s.percent==60 && !s.charging && !s.full && !s.asleep);
    }
    auto next=scan({frame({0x55,0x64}),frame({0x55,0x65,59,2})}).out.at(0);
    assert(next.percent==59);
    assert(scan({frame({0x55,0x65,0,2})}).out.at(0).percent==0);
    assert(scan({frame({0x55,0x65,71,3})}).out.at(0).charging);
    assert(scan({frame({0x55,0x65,100,4})}).out.at(0).full);
    auto sleep=scan({frame({0x55,0x65,255,26})}).out.at(0);
    assert(sleep.asleep && sleep.percent==-1);
    assert(scan({}).out.empty());
    assert(scan({{0x55,0x65,60,2},frame({0x55,0x65,101,2}),expected,
                 frame({0x54,0x65,60,2}),frame({0x55,0x65,60,9})}).out.empty());
    auto c=receiver();c.pid++;
    auto wrong=receiver();wrong.caps.InputReportByteLength=63;
    PollContext ctx;ctx.colls={c,wrong};writes=0;PollMchoseHeadset(ctx);
    assert(!writes && ctx.out.empty());
    auto gen2=receiver();gen2.vid=0x3837;gen2.pid=0x6011;
    gen2.caps.UsagePage=0xFF07;gen2.caps.Usage=0x0222;
    ctx.colls={receiver(),gen2};
    inputs={frame({0x55,0x65,60,2}),frame({0x55,0xaa,1,0,3,0,1,0xb,1,77,0})};
    PollMchoseHeadset(ctx);
    assert(ctx.out.size()==2 && ctx.out[1].key==L"mchose:v9pro2" && ctx.out[1].percent==77);
    puts("PASS V9 PRO: 3 samples, refresh, states, invalid replies, timeout, collection filtering, V9 Pro 2 coexistence");
}
