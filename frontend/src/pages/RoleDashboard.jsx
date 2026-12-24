import React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Users, HeartHandshake, ClipboardList, CalendarDays, LogOut, ArrowUpRight, ShieldCheck, PlusCircle, MapPin } from 'lucide-react';
import { useApp } from '../context/AppContext';
import BrandLogo from '../components/BrandLogo';
import Badge from '../components/ui/Badge';

function Metric({ label, value, icon: Icon, note }) {
  return <div className="rounded-3xl bg-white border border-cream-300 p-5 shadow-card">
    <div className="flex items-center justify-between"><span className="text-sm text-charcoal-500">{label}</span><span className="h-10 w-10 rounded-2xl bg-sage-50 text-forest flex items-center justify-center"><Icon className="h-5 w-5" /></span></div>
    <p className="mt-3 font-display text-3xl font-extrabold text-forest">{value}</p>
    <p className="mt-1 text-xs text-charcoal-400">{note}</p>
  </div>;
}

function Shell({ title, subtitle, children }) {
  const { user, logout } = useApp();
  const navigate = useNavigate();
  const signOut = () => { logout(); navigate('/'); };
  return <div className="min-h-screen bg-cream">
    <header className="bg-white border-b border-cream-300 px-5 sm:px-8 py-4 flex items-center justify-between">
      <BrandLogo />
      <div className="flex items-center gap-4">
        <span className="hidden sm:block text-sm text-charcoal-500">{user.name} · {user.role === 'admin' ? 'Administrator' : 'Help Seeker'}</span>
        <button onClick={signOut} className="inline-flex items-center gap-2 rounded-xl px-3 py-2 text-sm font-semibold text-red-600 hover:bg-red-50"><LogOut className="h-4 w-4"/> Sign out</button>
      </div>
    </header>
    <main className="max-w-7xl mx-auto px-5 sm:px-8 py-10">
      <div className="mb-8"><p className="text-xs uppercase tracking-[.18em] font-bold text-peach-600">HelpHands Portal</p><h1 className="mt-2 font-display text-3xl sm:text-4xl font-extrabold text-forest">{title}</h1><p className="mt-2 text-charcoal-400">{subtitle}</p></div>
      {children}
    </main>
  </div>;
}

export function HelpSeekerDashboard() {
  const { user, helpRequests } = useApp();
  const mine = helpRequests.filter((r) => r.requesterName === user.name);
  return <Shell title="Help Seeker Dashboard" subtitle="Create a request, follow its progress, and connect with people ready to support you.">
    <div className="grid sm:grid-cols-3 gap-4 mb-8">
      <Metric label="My Requests" value={mine.length} icon={ClipboardList} note="Requests submitted by you"/>
      <Metric label="People Supporting" value={mine.reduce((n, r) => n + (r.supporters || 0), 0)} icon={HeartHandshake} note="Community support pledges"/>
      <Metric label="Active Requests" value={mine.filter((r) => r.status === 'Active' || r.status === 'In Review').length} icon={CalendarDays} note="Currently being processed"/>
    </div>
    <div className="flex flex-wrap items-center justify-between gap-3 mb-4"><h2 className="font-display text-xl font-bold text-charcoal">Your help requests</h2><Link to="/help-request" className="inline-flex items-center gap-2 rounded-xl bg-forest px-4 py-2.5 text-sm font-semibold text-white hover:bg-forest-800"><PlusCircle className="h-4 w-4"/> Create request</Link></div>
    {mine.length ? <div className="grid md:grid-cols-2 gap-5">{mine.map((r) => <article key={r.id} className="rounded-3xl bg-white border border-cream-300 p-5 shadow-card">
      <div className="flex items-center justify-between gap-2"><Badge tone={r.urgency === 'High' ? 'red' : 'sage'}>{r.urgency} urgency</Badge><Badge tone="cream">{r.status}</Badge></div>
      <h3 className="mt-3 font-display text-lg font-bold text-charcoal">{r.title}</h3><p className="mt-2 text-sm text-charcoal-500 line-clamp-3">{r.description}</p>
      <p className="mt-3 flex items-center gap-1.5 text-xs text-charcoal-400"><MapPin className="h-3.5 w-3.5"/>{r.location}</p>
      <p className="mt-3 text-sm font-semibold text-forest">{r.supporters || 0} community members pledged support</p>
    </article>)}</div> : <div className="rounded-3xl bg-white border border-cream-300 p-10 text-center"><HeartHandshake className="mx-auto h-10 w-10 text-forest"/><h3 className="mt-3 font-display text-xl font-bold text-charcoal">No requests yet</h3><p className="mt-1 text-sm text-charcoal-400">Submit your first request to receive community support.</p><Link to="/help-request" className="inline-flex mt-5 rounded-xl bg-forest px-4 py-2.5 text-sm font-semibold text-white">Create a help request</Link></div>}
  </Shell>;
}

export function AdminDashboard() {
  const { user, opportunities, applications, helpRequests, updateHelpRequestStatus } = useApp();
  return <Shell title="Administrator Dashboard" subtitle="Monitor the HelpHands community and manage opportunities and help requests.">
    <div className="grid sm:grid-cols-2 xl:grid-cols-4 gap-4 mb-8">
      <Metric label="Opportunities" value={opportunities.length} icon={CalendarDays} note="Available volunteer activities"/>
      <Metric label="Applications" value={applications.length} icon={ClipboardList} note="Volunteer applications"/>
      <Metric label="Help Requests" value={helpRequests.length} icon={HeartHandshake} note="Community requests"/>
      <Metric label="Open Requests" value={helpRequests.filter((r) => r.status !== 'Completed').length} icon={Users} note="Requests needing attention"/>
    </div>
    <section className="rounded-3xl bg-white border border-cream-300 p-5 sm:p-7 shadow-card">
      <div className="flex items-center gap-2 mb-5"><ShieldCheck className="h-5 w-5 text-forest"/><h2 className="font-display text-xl font-bold text-charcoal">Manage help requests</h2></div>
      <div className="space-y-4">{helpRequests.map((r) => <div key={r.id} className="flex flex-col lg:flex-row lg:items-center gap-3 border-b border-cream-200 pb-4 last:border-0 last:pb-0">
        <div className="flex-1 min-w-0"><div className="flex flex-wrap items-center gap-2"><h3 className="font-semibold text-charcoal">{r.title}</h3><Badge tone="cream">{r.status}</Badge></div><p className="mt-1 text-xs text-charcoal-400">{r.requesterName} · {r.location} · {r.supporters || 0} supporters</p></div>
        <select aria-label={`Update status for ${r.title}`} value={r.status} onChange={(e) => updateHelpRequestStatus(r.id, e.target.value)} className="rounded-xl border border-cream-300 bg-white px-3 py-2 text-sm text-charcoal"><option>In Review</option><option>Active</option><option>Completed</option><option>Rejected</option></select>
      </div>)}</div>
    </section>
    <section className="mt-6 rounded-3xl bg-sage-50 border border-sage-100 p-5"><h2 className="font-display font-bold text-forest">Administrator tools</h2><p className="mt-1 text-sm text-charcoal-500">Review platform activity, update request statuses, and monitor volunteer applications. User and opportunity management can be connected when a backend is added.</p><Link to="/opportunities" className="inline-flex items-center gap-2 mt-3 text-sm font-semibold text-forest">View opportunities <ArrowUpRight className="h-4 w-4"/></Link></section>
  </Shell>;
}

export default function RoleDashboard() {
  const { user } = useApp();
  if (user.role === 'admin') return <AdminDashboard />;
  if (user.role === 'help-seeker') return <HelpSeekerDashboard />;
  return null;
}
