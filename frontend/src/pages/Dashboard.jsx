import React, { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Bell, CalendarDays, FileCheck2, Heart } from 'lucide-react';
import DashboardLayout, { DASHBOARD_TABS } from '../layouts/DashboardLayout';
import StatCard from '../components/StatCard';
import OpportunityCard from '../components/OpportunityCard';
import Badge from '../components/ui/Badge';
import Button from '../components/ui/Button';
import EmptyState from '../components/ui/EmptyState';
import { useApp } from '../context/AppContext';
import { ACTIVITY_CHART_DATA } from '../data/mockData';
import { formatDate, getRelativeTime } from '../utils/helpers';

const inputCls = 'mt-1.5 w-full rounded-2xl border border-cream-300 bg-white px-4 py-2.5 text-sm focus:outline-none focus:border-forest';
const Panel = ({ title, children }) => (
  <section className="rounded-3xl bg-white border border-cream-300 p-6 shadow-card">
    {title && <h2 className="font-display text-lg font-bold text-charcoal mb-4">{title}</h2>}
    {children}
  </section>
);

function ShiftRow({ opp, app, onWithdraw }) {
  return (
    <li className="flex items-center gap-4 py-3">
      <img src={opp.image} alt="" className="h-14 w-14 rounded-2xl object-cover" />
      <div className="flex-1 min-w-0">
        <Link to={`/opportunities/${opp.id}`} className="block truncate font-semibold text-charcoal hover:text-forest">{opp.title}</Link>
        <p className="text-xs text-charcoal-400">{formatDate(opp.date)} · {opp.time.split('–')[0].trim()} · {opp.location}</p>
      </div>
      {app && <Badge tone={app.status === 'Confirmed' ? 'emerald' : 'amber'} size="xs">{app.status}</Badge>}
      {onWithdraw && <Button size="sm" variant="danger" onClick={() => onWithdraw(opp.id)}>Withdraw</Button>}
    </li>
  );
}

function ProfileForm() {
  const { user, updateProfile } = useApp();
  const [form, setForm] = useState({
    name: user.name || '', location: user.location || '', phone: user.phone || '',
    availability: user.availability || '', bio: user.bio || '', skills: (user.skills || []).join(', '),
  });
  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));
  const submit = (e) => {
    e.preventDefault();
    if (!form.name.trim()) return;
    updateProfile({ ...form, name: form.name.trim(), skills: form.skills.split(',').map((s) => s.trim()).filter(Boolean) });
  };
  return (
    <Panel title="Profile settings">
      <form onSubmit={submit} className="grid sm:grid-cols-2 gap-4">
        {[['name', 'Full name'], ['location', 'City'], ['phone', 'Phone'], ['availability', 'Availability']].map(([key, label]) => (
          <label key={key} className="block text-sm font-medium text-charcoal-600">{label}
            <input value={form[key]} onChange={set(key)} className={inputCls} required={key === 'name'} />
          </label>
        ))}
        <label className="sm:col-span-2 block text-sm font-medium text-charcoal-600">Skills (comma separated)
          <input value={form.skills} onChange={set('skills')} className={inputCls} />
        </label>
        <label className="sm:col-span-2 block text-sm font-medium text-charcoal-600">About you
          <textarea rows={4} value={form.bio} onChange={set('bio')} className={inputCls} />
        </label>
        <div className="sm:col-span-2"><Button type="submit">Save changes</Button></div>
      </form>
    </Panel>
  );
}

export default function Dashboard() {
  const { user, opportunities, applications, savedIds, notifications, unreadCount, withdrawApplication, markNotificationRead, markAllNotificationsRead } = useApp();
  const [params, setParams] = useSearchParams();
  const requested = params.get('tab');
  const activeTab = DASHBOARD_TABS.some((t) => t.id === requested) ? requested : 'overview';
  const changeTab = (id) => setParams(id === 'overview' ? {} : { tab: id });

  const shifts = useMemo(() => {
    const byId = new Map(opportunities.map((o) => [o.id, o]));
    return applications
      .map((app) => ({ app, opp: byId.get(app.opportunityId) }))
      .filter((s) => s.opp)
      .sort((a, b) => a.opp.date.localeCompare(b.opp.date));
  }, [applications, opportunities]);
  const saved = opportunities.filter((o) => savedIds.includes(o.id));

  let content;
  if (activeTab === 'upcoming' || activeTab === 'applications') {
    const isApps = activeTab === 'applications';
    content = shifts.length ? (
      <Panel title={isApps ? 'Your applications' : 'Upcoming events'}>
        <ul className="divide-y divide-cream-200">
          {shifts.map(({ app, opp }) => <ShiftRow key={app.id} opp={opp} app={isApps ? app : undefined} onWithdraw={isApps ? withdrawApplication : undefined} />)}
        </ul>
      </Panel>
    ) : (
      <EmptyState icon={isApps ? FileCheck2 : CalendarDays} title="Nothing booked yet" description="Browse local shifts and reserve your first spot." actionLabel="Find opportunities" actionTo="/opportunities" />
    );
  } else if (activeTab === 'saved') {
    content = saved.length ? (
      <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-6">{saved.map((o) => <OpportunityCard key={o.id} opportunity={o} />)}</div>
    ) : (
      <EmptyState icon={Heart} title="Your wishlist is empty" description="Tap the heart on any opportunity to save it here." actionLabel="Explore shifts" actionTo="/opportunities" />
    );
  } else if (activeTab === 'notifications') {
    content = notifications.length ? (
      <Panel>
        <div className="flex items-center justify-between mb-2">
          <h2 className="font-display text-lg font-bold text-charcoal">Notifications</h2>
          <Button size="sm" variant="ghost" disabled={!unreadCount} onClick={markAllNotificationsRead}>Mark all read</Button>
        </div>
        <ul className="divide-y divide-cream-200">
          {notifications.map((n) => (
            <li key={n.id} className="py-3 flex items-start gap-3">
              <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${n.read ? 'bg-cream-300' : 'bg-peach-500'}`} />
              <div className="flex-1">
                <p className="text-sm font-semibold text-charcoal">{n.title}</p>
                <p className="text-sm text-charcoal-400">{n.message}</p>
                <p className="mt-0.5 text-xs text-charcoal-300">{getRelativeTime(n.time)}</p>
              </div>
              {!n.read && <Button size="sm" variant="ghost" onClick={() => markNotificationRead(n.id)}>Mark read</Button>}
            </li>
          ))}
        </ul>
      </Panel>
    ) : (
      <EmptyState icon={Bell} title="You're all caught up" description="New shift reminders and updates will show up here." />
    );
  } else if (activeTab === 'profile') {
    content = <ProfileForm />;
  } else {
    content = (
      <div className="space-y-6">
        <div>
          <h2 className="font-display text-2xl font-extrabold text-forest">Hello, {(user.name || 'Volunteer').split(' ')[0]} 👋</h2>
          <p className="text-sm text-charcoal-400">Here's your impact at a glance.</p>
        </div>
        <div className="grid grid-cols-2 xl:grid-cols-4 gap-4">
          <StatCard value={Number(user.hoursLogged) || 0} label="Hours logged" />
          <StatCard value={applications.length} label="Shifts booked" />
          <StatCard value={savedIds.length} label="Saved" />
          <StatCard value={unreadCount} label="Unread alerts" />
        </div>
        <div className="grid xl:grid-cols-5 gap-6">
          <div className="xl:col-span-3">
            <Panel title="Monthly volunteer hours">
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={ACTIVITY_CHART_DATA}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E8E4D6" />
                    <XAxis dataKey="month" tickLine={false} axisLine={false} fontSize={12} />
                    <YAxis tickLine={false} axisLine={false} fontSize={12} width={28} />
                    <Tooltip cursor={{ fill: '#F3F1E8' }} />
                    <Bar dataKey="hours" name="Hours" fill="#174C3C" radius={[8, 8, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Panel>
          </div>
          <div className="xl:col-span-2">
            <Panel title="Next shifts">
              {shifts.length ? (
                <ul className="divide-y divide-cream-200">{shifts.slice(0, 3).map(({ app, opp }) => <ShiftRow key={app.id} opp={opp} />)}</ul>
              ) : <p className="text-sm text-charcoal-400">No shifts booked yet.</p>}
            </Panel>
          </div>
        </div>
      </div>
    );
  }

  return <DashboardLayout activeTab={activeTab} onTabChange={changeTab}>{content}</DashboardLayout>;
}
