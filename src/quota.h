#pragma once
#include <string>
#include <ctime>

namespace quota {
struct Meter {
    double fraction=-1;
    time_t reset=0;
    time_t observed=0;
    double left() const {return fraction;}
    bool expired() const {return reset>0 && reset<=time(nullptr);}
    std::wstring percent() const;
};
struct Reading {
    Meter shortTerm, week;
    time_t stamp=0;
    bool failed=false;
    Meter daily;
    bool unlimited=false, complete=false;
    int windows() const {return int(shortTerm.fraction>=0)+int(week.fraction>=0)+int(daily.fraction>=0);}
    const Meter& primary() const {return shortTerm.fraction>=0?shortTerm:daily.fraction>=0?daily:week;}
    std::wstring label() const {return unlimited?L"∞":primary().percent();}
    bool cached() const {
        return stamp && (failed || time(nullptr)-stamp>900 || shortTerm.expired() || week.expired() || daily.expired() || (daily.observed && daily.observed<stamp)
            || (shortTerm.observed && shortTerm.observed<stamp) || (week.observed && week.observed<stamp));
    }
};
constexpr int PlatformCount=3;
int AcceptClaude(bool dryRun);
void CopyClaudeConfig();
bool Enabled(int id);
bool Paused();
int Count();
int At(int slot);
const Reading& Get(int id);
void Toggle(int id);
void Pause();
void Stop();
void Refresh();
const char* AccountStatus();
bool ShowCacheDot();
void ToggleCacheDot();
bool Tick(bool automatic=true);
void Open(int id);
std::wstring Tip();
void Check(const std::wstring& path);
}
