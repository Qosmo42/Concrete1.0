// Offline tests, no client calls or registry writes.
#include "../src/quota.cpp"
#include <cassert>
#include <iostream>
int main(int argc,char**){
    using namespace quota;
    if(argc>1){auto q=QueryAccount();std::cout<<AccountStatus()<<" windows="<<q.windows()<<std::endl;return q.stamp?0:1;}
    const time_t now=time(nullptr);
    Reading r;
    assert(!Merge(r,{}) && r.shortTerm.percent()==L"—");
    assert(Merge(r,{{.73,now+1000},{.91,now+200000},now-3}));
    i18n::Init();i18n::PreviewLanguage(L"zh-CN");
    auto row=TipRow(0,r);
    assert(row==L"Gemini·Antigravity：\n\u3000\u30005小时限额·剩余73%\n\u3000\u3000每周限额·剩余91%");
    assert(!wcscmp(T(L"GlanceBar"),L"余光"));
    assert(!wcscmp(T(L"Taskbar icon"),L"任务栏图标"));
    assert(!wcscmp(T(L"Battery history"),L"电量历史"));
    assert(!r.cached());
    auto persisted=Encode(r);
    assert(!Merge(r,{}) && r.cached() && Encode(r)==persisted);
    auto restored=Decode(persisted);
    assert(restored.cached() && restored.shortTerm.percent()==L"73%" && restored.week.percent()==L"91%");
    assert(Merge(restored,{{0,now+100},{},now-2}));
    assert(restored.shortTerm.percent()==L"0%" && restored.week.percent()==L"91%" && restored.cached());
    assert(!Merge(restored,{{.8,now+151},{.7,now+151},now-10}));
    assert(restored.shortTerm.percent()==L"0%" && restored.week.percent()==L"91%");
    assert(Merge(restored,{{.63,now-1},{1.,now+2000},now-1}));
    assert(restored.shortTerm.left()==.63 && restored.cached() && restored.week.percent()==L"100%");
    assert(TipRow(1,restored).find(L"已过重置时间")!=std::wstring::npos);
    assert(Merge(restored,{{1.,now+7200},{.99,now+2000},now}));
    assert(!restored.cached() && restored.shortTerm.percent()==L"100%");
    assert(Decode("invalid").stamp==0);
    i18n::PreviewLanguage(L"en");
    assert(!wcscmp(T(L"GlanceBar"),L"GlanceBar"));
    assert(TipRow(0,r).find(L"Weekly limit · 91% left")!=std::wstring::npos);
    auto weekly=GeminiResponse(Json::parse(R"({"response":{"groups":[{"displayName":"Gemini Models","buckets":[{"window":"weekly","remainingFraction":0.63}]}]}})"));
    assert(Merge(r,weekly)&&r.label()==L"63%"&&r.windows()==1);
    assert(TipRow(0,r).find(L"5-hour")==std::wstring::npos);
    auto daily=GeminiResponse(Json::parse(R"({"response":{"groups":[{"displayName":"Gemini","buckets":[{"window":"daily","remainingFraction":0.75}]}]}})"));
    assert(Merge(r,daily)&&r.label()==L"75%"&&r.windows()==1);
    assert(Decode(Encode(r)).daily.fraction==.75);
    auto pro=CodexEvent(R"({"timestamp":"2026-12-20T01:00:00Z","type":"event_msg","payload":{"type":"token_count","rate_limits":{"limit_id":"codex","plan_type":"pro","primary":{"used_percent":15,"window_minutes":10080},"secondary":null}}})");
    assert(pro.label()==L"85%"&&pro.week.left()==.85&&pro.windows()==1);
    auto live=AccountLimits(Json::parse(R"({"rateLimitsByLimitId":{"codex":{"primary":{"usedPercent":23,"windowDurationMins":300},"secondary":{"usedPercent":48,"windowDurationMins":10080}}}})"));
    assert(live.label()==L"77%" && live.week.percent()==L"52%");
    assert(!Merge(live,pro) && !live.cached() && live.label()==L"77%");
    assert(!AccountLimits(Json::parse(R"({"rateLimits":{"limitId":"other","primary":{"usedPercent":40,"windowDurationMins":300}}})")).stamp);
    assert(TipRow(1,live).find(L"Updated ")!=std::wstring::npos);
    auto root=fs::temp_directory_path()/("glance-test-"+std::to_string(GetCurrentProcessId()));
    auto day=root/"2020"/"01"/"01";
    assert(fs::create_directories(day));
    std::ofstream(day/"active.jsonl")<<R"({"timestamp":"2026-12-21T01:00:00Z","type":"event_msg","payload":{"type":"token_count","rate_limits":{"primary":{"used_percent":17,"window_minutes":300}}}})"<<"\n";
    assert(LatestLog(root).label()==L"83%");
    fs::remove(day/"active.jsonl");fs::remove(day);fs::remove(day.parent_path());fs::remove(day.parent_path().parent_path());fs::remove(root);
    paused=true;mask=4;
    Refresh();Tick(false);
    assert(providers[2].pending.valid() && providers[2].due && !accountTask.valid());
    providers[2].pending.wait();Tick(false);
    assert(!providers[2].pending.valid() && paused);
    std::wstring key=L"Software\\GlanceBarTestTemporary"+std::to_wstring(GetCurrentProcessId());
    prefs=key.c_str();
    bool original=ShowCacheDot();
    ToggleCacheDot();assert(ShowCacheDot()!=original);
    ToggleCacheDot();assert(ShowCacheDot()==original);
    RegDeleteKeyW(HKEY_CURRENT_USER,prefs);
    auto claude=ClaudeResponse(Json::parse(R"({"rate_limits":{"five_hour":{"used_percentage":40},"seven_day":{"used_percentage":9}}})"));
    assert(Merge(r,claude)&&r.windows()==2&&r.label()==L"60%"&&r.week.percent()==L"91%");
    assert(TipRow(2,r).find(L"Claude·Claude Code:")==0);
    assert(!Merge(r,ClaudeResponse(Json::parse(R"({"rate_limits":{}})")))&&r.label()==L"60%");
    Reading unlim{};unlim.unlimited=true;unlim.stamp=time(nullptr);
    assert(Merge(r,unlim)&&r.label()==L"∞"&&Decode(Encode(r)).unlimited);
    assert(TipRow(1,r).find(L"Unlimited")!=std::wstring::npos);
    for(auto& lang:i18n::Available())assert(lang.name.find_first_of(L"汉语中文简体繁") == std::wstring::npos);
    std::cout<<"OK: ZH + EN, single-window Pro, weekly, daily, unlimited, Claude, tooltip"<<std::endl;
    std::cout<<"OK: cache round trip, offline, partial, stale, expiry, restore, tooltip, zero and full"<<std::endl;
}
