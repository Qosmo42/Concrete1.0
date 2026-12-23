import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { motion } from 'framer-motion';
import { Map, Zap, Eye, Award, Users, Activity, ArrowRight, AlertTriangle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import Navbar from '@/components/layout/Navbar';
import BottomNav from '@/components/layout/BottomNav';
import api from '@/api/apiClient';

function formatInrCompact(amount = 0) {
  const num = Number(amount) || 0;
  if (num >= 10000000) return `₹${(num / 10000000).toFixed(1)} Cr`;
  if (num >= 100000) return `₹${(num / 100000).toFixed(1)} L`;
  return `₹${num.toLocaleString('en-IN')}`;
}

const features = [
  {
    icon: Zap,
    title: 'AI-Powered Verification',
    desc: 'YOLOv8 vision detects potholes and surface damage, scoring severity and checking duplicates automatically.',
    color: 'bg-purple-50 text-purple-600',
  },
  {
    icon: Map,
    title: 'Live Hyderabad Road Map',
    desc: 'Interactive Leaflet map of GHMC zones, wards, and corridors coloured by real-time road health.',
    color: 'bg-blue-50 text-blue-600',
  },
  {
    icon: Eye,
    title: 'Budget Transparency',
    desc: 'Track road-wise budget allocation, spending, and remaining funds across GHMC, R&B, and HMDA.',
    color: 'bg-green-50 text-green-600',
  },
  {
    icon: Award,
    title: 'Contractor Scorecards',
    desc: 'Public 0–100 accountability rankings combining road condition, resolution speed, and citizen ratings.',
    color: 'bg-orange-50 text-orange-600',
  },
  {
    icon: Users,
    title: 'Community Validation',
    desc: 'Citizens verify nearby reports and discuss ward infrastructure in the public governance forum.',
    color: 'bg-pink-50 text-pink-600',
  },
  {
    icon: Activity,
    title: 'Automatic Authority Routing',
    desc: 'Geotagged reports route automatically to the right GHMC Circle Office, HMWSSB, Telangana R&B, or HMDA.',
    color: 'bg-cyan-50 text-cyan-600',
  },
];

const steps = [
  { step: '01', title: 'Spot & Snap', desc: 'Capture a photo or video of a road hazard on your commute.' },
  { step: '02', title: 'AI Analyzes', desc: 'AI scores severity (0–10), confidence %, and checks 50 m duplicates.' },
  { step: '03', title: 'Auto-Routed', desc: 'Geotag resolves the exact GHMC zone, circle office, and department.' },
  { step: '04', title: 'Authority Acts', desc: 'Officers verify, inspect, and assign accountable contractors.' },
  { step: '05', title: 'Track & Earn XP', desc: 'Follow live repair progress and level up from Road Scout to Champion.' },
];

export default function LandingPage() {
  const { data: analytics } = useQuery({
    queryKey: ['landing-analytics'],
    queryFn: () => api.analytics.get(),
  });

  const totals = analytics?.totals || {};
  const wards = analytics?.ward_rankings || [];

  const stats = [
    { value: String(totals.complaints ?? '—'), label: 'Reports Filed', color: 'text-blue-600' },
    { value: totals.resolution_rate !== undefined ? `${totals.resolution_rate}%` : '—', label: 'Resolution Rate', color: 'text-green-600' },
    { value: String(totals.roads ?? '—'), label: 'Hyderabad Roads Tracked', color: 'text-purple-600' },
    { value: totals.budget_allocated ? formatInrCompact(totals.budget_allocated) : '—', label: 'Budget Monitored', color: 'text-orange-600' },
  ];

  return (
    <div className="bg-background min-h-screen">
      <Navbar />

      {/* Hero */}
      <section className="relative min-h-[82vh] flex flex-col justify-center items-center pt-24 pb-20 sm:pt-32 sm:pb-24 px-4 sm:px-6 overflow-hidden">
        <div className="absolute inset-0 pointer-events-none">
          <div className="absolute top-1/4 left-1/4 w-96 h-96 bg-blue-100 dark:bg-blue-950/30 rounded-full blur-3xl opacity-40" />
          <div className="absolute bottom-1/4 right-1/4 w-80 h-80 bg-indigo-100 dark:bg-indigo-950/30 rounded-full blur-3xl opacity-30" />
        </div>

        <div className="max-w-4xl mx-auto text-center relative z-10 w-full flex flex-col items-center justify-center my-auto">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-accent text-accent-foreground text-xs font-semibold mb-5">
            Piloting in Hyderabad, Telangana
          </div>

          <motion.h1
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.1, duration: 0.5 }}
            className="text-4xl sm:text-5xl lg:text-7xl font-bold font-sora text-foreground leading-tight mb-6 text-center"
          >
            Your road companion.<br />
            <span className="gradient-text">Roads made accountable.</span>
          </motion.h1>

          <motion.p
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.2, duration: 0.5 }}
            className="text-lg sm:text-xl text-muted-foreground max-w-2xl mx-auto mb-10 leading-relaxed text-center"
          >
            Sadak Saathi connects citizens, AI road-damage verification, and municipal accountability across Hyderabad — from pothole report to verified repair.
          </motion.p>

          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.3, duration: 0.5 }}
            className="flex flex-col sm:flex-row gap-4 justify-center items-center mb-14 w-full sm:w-auto"
          >
            <Link to="/map">
              <Button size="lg" className="gradient-primary border-0 text-white shadow-lg w-full sm:w-auto gap-2 px-6 h-12">
                <Map className="w-4 h-4" />
                View Live Road Map
              </Button>
            </Link>
            <Link to="/report">
              <Button size="lg" variant="outline" className="w-full sm:w-auto gap-2 px-6 h-12">
                <AlertTriangle className="w-4 h-4" />
                Report a Road Issue
              </Button>
            </Link>
          </motion.div>

          {/* Hero Stats (live from SQLite) */}
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.4, duration: 0.5 }}
            className="grid grid-cols-2 sm:grid-cols-4 gap-4 max-w-3xl mx-auto w-full"
          >
            {stats.map((s, i) => (
              <div key={i} className="bg-card/80 backdrop-blur-sm rounded-2xl border border-border/60 p-4 sm:p-5 text-center shadow-sm">
                <div className={`text-2xl sm:text-3xl font-bold font-sora ${s.color}`}>{s.value}</div>
                <div className="text-xs font-medium text-muted-foreground mt-1">{s.label}</div>
              </div>
            ))}
          </motion.div>
        </div>
      </section>

      {/* Live Hyderabad Locality Snapshot */}
      <section className="py-16 px-4 sm:px-6 bg-card border-y border-border/60">
        <div className="max-w-6xl mx-auto">
          <div className="text-center mb-10">
            <h2 className="text-2xl sm:text-3xl font-bold font-sora mb-2">Hyderabad Ward Health Snapshot</h2>
            <p className="text-muted-foreground">Live health scores across piloted GHMC zones and localities (demo data)</p>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {wards.slice(0, 8).map((w) => {
              const score = w.health_score || 0;
              const color =
                score >= 80 ? 'text-green-600 bg-green-50' :
                score >= 60 ? 'text-yellow-600 bg-yellow-50' :
                score >= 40 ? 'text-orange-600 bg-orange-50' :
                'text-red-600 bg-red-50';
              return (
                <Link
                  key={w.id}
                  to={`/wards/${w.id}`}
                  className="bg-background rounded-xl border border-border/60 p-4 hover:border-primary/50 transition-colors"
                >
                  <div className="font-semibold text-sm">{w.name}</div>
                  <div className="text-[11px] text-muted-foreground mb-2">{w.zone} Zone</div>
                  <div className={`text-2xl font-bold font-sora ${color.split(' ')[0]}`}>{score}</div>
                  <div className={`mt-2 h-1.5 rounded-full ${color.split(' ')[1]}`}>
                    <div className={`h-full rounded-full ${color.split(' ')[0].replace('text-', 'bg-')}`} style={{ width: `${score}%` }} />
                  </div>
                </Link>
              );
            })}
          </div>
        </div>
      </section>

      {/* Features */}
      <section className="py-20 px-4 sm:px-6">
        <div className="max-w-6xl mx-auto">
          <div className="text-center mb-12">
            <h2 className="text-2xl sm:text-3xl font-bold font-sora mb-3">A Complete Road Accountability Ecosystem</h2>
            <p className="text-muted-foreground max-w-2xl mx-auto">Built for transparency between citizens, municipal engineers, and contractors.</p>
          </div>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {features.map((f, i) => (
              <div key={i} className="bg-card rounded-2xl border border-border/60 p-6 card-hover">
                <div className={`w-12 h-12 rounded-xl flex items-center justify-center mb-4 ${f.color}`}>
                  <f.icon className="w-6 h-6" />
                </div>
                <h3 className="font-semibold text-foreground mb-2">{f.title}</h3>
                <p className="text-sm text-muted-foreground leading-relaxed">{f.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* How it Works */}
      <section className="py-20 px-4 sm:px-6 bg-card border-y border-border/60">
        <div className="max-w-5xl mx-auto">
          <div className="text-center mb-12">
            <h2 className="text-2xl sm:text-3xl font-bold font-sora mb-3">How Sadak Saathi Works</h2>
            <p className="text-muted-foreground">From citizen report to verified repair in 5 transparent steps</p>
          </div>
          <div className="grid sm:grid-cols-5 gap-4">
            {steps.map((s, i) => (
              <div key={i} className="text-center relative">
                <div className="relative w-12 h-12 rounded-full gradient-primary flex items-center justify-center text-white font-bold text-sm mx-auto mb-3">
                  {s.step}
                </div>
                <h3 className="font-semibold text-sm mb-1">{s.title}</h3>
                <p className="text-xs text-muted-foreground leading-relaxed">{s.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* CTA */}
      <section className="py-20 px-4 sm:px-6 bg-foreground">
        <div className="max-w-3xl mx-auto text-center">
          <img src="/logo.svg" alt="Sadak Saathi" className="w-16 h-16 rounded-2xl mx-auto mb-6" />
          <h2 className="text-3xl sm:text-4xl font-bold font-sora text-white mb-4">
            Help Make India&apos;s Roads Safer
          </h2>
          <p className="text-white/60 mb-8 text-lg">
            One report can fix a road. Shared accountability fixes the system.
          </p>
          <div className="flex flex-col sm:flex-row gap-3 justify-center">
            <Link to="/report">
              <Button size="lg" className="gradient-primary border-0 text-white w-full sm:w-auto gap-2">
                Report an Issue <ArrowRight className="w-4 h-4" />
              </Button>
            </Link>
            <Link to="/map">
              <Button size="lg" variant="outline" className="border-white/20 text-white hover:bg-white/10 w-full sm:w-auto">
                Explore Live Map
              </Button>
            </Link>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="bg-foreground border-t border-white/10 py-10 px-4 sm:px-6">
        <div className="max-w-6xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4">
          <Link to="/" className="flex items-center gap-2.5">
            <img src="/logo.svg" alt="Sadak Saathi" className="w-7 h-7 rounded-lg" />
            <span className="font-bold text-white font-sora">Sadak Saathi</span>
          </Link>
          <p className="text-white/50 text-sm text-center">
            Your road companion. Roads made accountable. · Hyderabad Pilot
          </p>
          <div className="flex items-center gap-4 text-sm text-white/60">
            <Link to="/map" className="hover:text-white transition-colors">Map</Link>
            <Link to="/complaints" className="hover:text-white transition-colors">Complaints</Link>
            <Link to="/analytics" className="hover:text-white transition-colors">Analytics</Link>
            <Link to="/leaderboard" className="hover:text-white transition-colors">Leaderboard</Link>
          </div>
        </div>
      </footer>
      <BottomNav />
    </div>
  );
}
