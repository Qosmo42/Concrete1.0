import { useQuery } from '@tanstack/react-query';
import { Trophy, Award, MapPin, ShieldCheck, Sparkles } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Progress } from '@/components/ui/progress';
import PageHeader from '@/components/shared/PageHeader';
import api from '@/api/apiClient';

export default function LeaderboardPage() {
  const { data: leaders = [], isLoading } = useQuery({
    queryKey: ['leaderboard'],
    queryFn: () => api.leaderboard.list(),
  });

  const { data: rules } = useQuery({
    queryKey: ['gamification-rules'],
    queryFn: async () => {
      const res = await fetch(`${api.API_BASE || 'http://localhost:8787/api'}/gamification/rules`).catch(() => null);
      return res?.ok ? res.json() : null;
    },
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Hyderabad Civic Leaderboard"
        subtitle="Top citizens and road guardians earning XP by reporting hazards, verifying issues, and strengthening road accountability."
        icon={Trophy}
      />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-3">
          {isLoading ? (
            <Card><CardContent className="p-8 text-center text-muted-foreground">Loading leaderboard...</CardContent></Card>
          ) : (
            leaders.map((u) => (
              <Card key={u.id} className="border-border/60">
                <CardContent className="p-4 flex items-center justify-between gap-4">
                  <div className="flex items-center gap-4 min-w-0">
                    <div className={`w-10 h-10 rounded-xl flex items-center justify-center font-bold text-sm shrink-0 ${
                      u.rank === 1 ? 'bg-amber-100 text-amber-700' :
                      u.rank === 2 ? 'bg-slate-200 text-slate-700' :
                      u.rank === 3 ? 'bg-orange-100 text-orange-700' :
                      'bg-muted text-muted-foreground'
                    }`}>
                      #{u.rank}
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-semibold text-foreground truncate">{u.full_name}</span>
                        <Badge variant="secondary" className="text-xs">{u.level}</Badge>
                      </div>
                      <div className="flex items-center gap-2 text-xs text-muted-foreground mt-0.5">
                        <MapPin className="w-3 h-3" />
                        <span>{u.ward}, {u.zone} Zone</span>
                      </div>
                      {u.progress && (
                        <div className="mt-2 w-48 max-w-full">
                          <Progress value={u.progress.progressPercent} className="h-1.5" />
                        </div>
                      )}
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-lg font-bold text-primary font-sora">{u.xp.toLocaleString()} XP</div>
                    <div className="text-[11px] text-muted-foreground capitalize">{u.role.replace('_', ' ')}</div>
                  </div>
                </CardContent>
              </Card>
            ))
          )}
        </div>

        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-base flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-primary" /> How XP Works
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2.5 text-sm">
              <div className="flex justify-between"><span>File a complaint</span><Badge variant="outline">+50 XP</Badge></div>
              <div className="flex justify-between"><span>AI-verified report</span><Badge variant="outline">+30 XP</Badge></div>
              <div className="flex justify-between"><span>Community verification</span><Badge variant="outline">+20 XP</Badge></div>
              <div className="flex justify-between"><span>Complaint resolved</span><Badge variant="outline">+100 XP</Badge></div>
              <div className="flex justify-between"><span>Write governance post</span><Badge variant="outline">+25 XP</Badge></div>
              <div className="flex justify-between"><span>Reply upvoted</span><Badge variant="outline">+10 XP</Badge></div>
              <div className="flex justify-between"><span>Upvote a post</span><Badge variant="outline">+5 XP</Badge></div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base flex items-center gap-2">
                <Award className="w-4 h-4 text-amber-500" /> Civic Levels
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-sm">
              {(rules?.levels || [
                { name: 'Road Scout', minXp: 0, maxXp: 499 },
                { name: 'Road Reporter', minXp: 500, maxXp: 1999 },
                { name: 'Road Guardian', minXp: 2000, maxXp: 4999 },
                { name: 'Road Inspector', minXp: 5000, maxXp: 14999 },
                { name: 'Road Champion', minXp: 15000, maxXp: null },
              ]).map((lvl) => (
                <div key={lvl.name} className="flex items-center justify-between py-1 border-b border-border/40 last:border-0">
                  <span className="font-medium flex items-center gap-1.5">
                    <ShieldCheck className="w-3.5 h-3.5 text-primary" /> {lvl.name}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {lvl.maxXp && lvl.maxXp < 1000000 ? `${lvl.minXp}–${lvl.maxXp} XP` : `${lvl.minXp}+ XP`}
                  </span>
                </div>
              ))}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
