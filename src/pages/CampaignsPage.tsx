import { useEffect, useState } from 'react';
import { DashboardLayout } from '../layouts/DashboardLayout';
import { StatusBadge } from '../components/ui/StatusBadge';
import { Toast, ToastMessage } from '../components/ui/Toast';
import { api, extractErrorMessage } from '../services/api';

interface Campaign {
  id: number;
  name: string;
  channel: string;
  lead_source: string;
  budget: number;
  target_applicants: number;
  leads_generated: number;
  conversions: number;
  status: string;
  start_date: string;
  end_date: string;
}

interface Lead {
  id: number;
  full_name: string;
  email: string;
  program_interest: string;
  lead_source: string;
  campaign_name?: string;
  engagement_score: number;
  stage: string;
}

export function CampaignsPage() {
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [leads, setLeads] = useState<Lead[]>([]);
  const [campForm, setCampForm] = useState({
    name: '',
    channel: 'Digital Search',
    lead_source: 'Search Engine',
    budget: '10000',
    target_applicants: '120',
    start_date: '2026-06-01',
    end_date: '2026-09-01',
  });
  const [leadForm, setLeadForm] = useState({ full_name: '', email: '', program_interest: '', lead_source: 'School Referral' });
  const [toast, setToast] = useState<ToastMessage | null>(null);

  const loadAll = async () => {
    try {
      const [cRes, lRes] = await Promise.all([
        api.get<Campaign[]>('/engagement/campaigns'),
        api.get<Lead[]>('/engagement/leads'),
      ]);
      setCampaigns(cRes.data);
      setLeads(lRes.data);
    } catch (err) {
      setToast({ type: 'error', text: extractErrorMessage(err) });
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const createCampaign = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.post('/engagement/campaigns', {
        ...campForm,
        budget: Number(campForm.budget),
        target_applicants: Number(campForm.target_applicants),
      });
      setToast({ type: 'success', text: 'Admission campaign created.' });
      setCampForm({ name: '', channel: 'Digital Search', lead_source: 'Search Engine', budget: '10000', target_applicants: '120', start_date: '2026-06-01', end_date: '2026-09-01' });
      loadAll();
    } catch (err) {
      setToast({ type: 'error', text: extractErrorMessage(err) });
    }
  };

  const addLead = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.post('/engagement/leads', leadForm);
      setToast({ type: 'success', text: 'Prospective lead added.' });
      setLeadForm({ full_name: '', email: '', program_interest: '', lead_source: 'School Referral' });
      loadAll();
    } catch (err) {
      setToast({ type: 'error', text: extractErrorMessage(err) });
    }
  };

  const updateLeadStage = async (id: number, stage: string) => {
    try {
      await api.patch(`/engagement/leads/${id}`, { stage });
      setToast({ type: 'success', text: 'Lead stage updated.' });
      loadAll();
    } catch (err) {
      setToast({ type: 'error', text: extractErrorMessage(err) });
    }
  };

  return (
    <DashboardLayout title="Recruitment Campaigns & CRM">
      <div className="space-y-6">
        <div className="grid lg:grid-cols-2 gap-6">
          <form onSubmit={createCampaign} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-3">
            <h2 className="text-base font-semibold">Launch Admission Campaign</h2>
            <input required placeholder="Campaign Name" value={campForm.name} onChange={(e) => setCampForm({ ...campForm, name: e.target.value })} className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
            <div className="grid sm:grid-cols-2 gap-3">
              <input required placeholder="Channel" value={campForm.channel} onChange={(e) => setCampForm({ ...campForm, channel: e.target.value })} className="px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
              <input required placeholder="Lead Source" value={campForm.lead_source} onChange={(e) => setCampForm({ ...campForm, lead_source: e.target.value })} className="px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
              <input type="number" placeholder="Budget ($)" value={campForm.budget} onChange={(e) => setCampForm({ ...campForm, budget: e.target.value })} className="px-3 py-2 text-sm font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
              <input type="number" placeholder="Target Applicants" value={campForm.target_applicants} onChange={(e) => setCampForm({ ...campForm, target_applicants: e.target.value })} className="px-3 py-2 text-sm font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
              <input type="date" value={campForm.start_date} onChange={(e) => setCampForm({ ...campForm, start_date: e.target.value })} className="px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
              <input type="date" value={campForm.end_date} onChange={(e) => setCampForm({ ...campForm, end_date: e.target.value })} className="px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
            </div>
            <button type="submit" className="px-4 py-2 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg">Create Campaign</button>
          </form>

          <form onSubmit={addLead} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-3">
            <h2 className="text-base font-semibold">Add Prospective Student Lead</h2>
            <input required placeholder="Full Name" value={leadForm.full_name} onChange={(e) => setLeadForm({ ...leadForm, full_name: e.target.value })} className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
            <input required type="email" placeholder="Email Address" value={leadForm.email} onChange={(e) => setLeadForm({ ...leadForm, email: e.target.value })} className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
            <div className="grid sm:grid-cols-2 gap-3">
              <input placeholder="Program Interest" value={leadForm.program_interest} onChange={(e) => setLeadForm({ ...leadForm, program_interest: e.target.value })} className="px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
              <select value={leadForm.lead_source} onChange={(e) => setLeadForm({ ...leadForm, lead_source: e.target.value })} className="px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950">
                <option value="School Referral">School Referral</option>
                <option value="Search Engine">Search Engine</option>
                <option value="Partner Network">Partner Network</option>
                <option value="Campus Event">Campus Event</option>
              </select>
            </div>
            <button type="submit" className="px-4 py-2 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg">Add Lead</button>
          </form>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
            <h2 className="text-sm font-semibold">Marketing Campaigns Performance</h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 dark:bg-slate-800/50 text-xs text-slate-500">
                <tr>
                  <th className="text-left px-5 py-3 font-medium">Campaign</th>
                  <th className="text-left px-5 py-3 font-medium">Lead Source</th>
                  <th className="text-right px-5 py-3 font-medium">Budget</th>
                  <th className="text-right px-5 py-3 font-medium">Leads</th>
                  <th className="text-right px-5 py-3 font-medium">Conversions</th>
                  <th className="text-right px-5 py-3 font-medium">Rate</th>
                  <th className="text-left px-5 py-3 font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {campaigns.map((c) => (
                  <tr key={c.id}>
                    <td className="px-5 py-3">
                      <div className="font-medium">{c.name}</div>
                      <div className="text-xs text-slate-500">{c.channel}</div>
                    </td>
                    <td className="px-5 py-3 text-xs">{c.lead_source}</td>
                    <td className="px-5 py-3 text-right font-mono tabular-nums">${Number(c.budget).toLocaleString()}</td>
                    <td className="px-5 py-3 text-right font-mono tabular-nums">{c.leads_generated}</td>
                    <td className="px-5 py-3 text-right font-mono tabular-nums">{c.conversions}</td>
                    <td className="px-5 py-3 text-right font-mono tabular-nums">
                      {c.leads_generated > 0 ? `${((c.conversions / c.leads_generated) * 100).toFixed(1)}%` : '0%'}
                    </td>
                    <td className="px-5 py-3"><StatusBadge status={c.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
            <h2 className="text-sm font-semibold">Prospective Students Pipeline</h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 dark:bg-slate-800/50 text-xs text-slate-500">
                <tr>
                  <th className="text-left px-5 py-3 font-medium">Name</th>
                  <th className="text-left px-5 py-3 font-medium">Interest</th>
                  <th className="text-left px-5 py-3 font-medium">Source</th>
                  <th className="text-left px-5 py-3 font-medium">Stage</th>
                  <th className="text-right px-5 py-3 font-medium">Move Stage</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {leads.map((l) => (
                  <tr key={l.id}>
                    <td className="px-5 py-3">
                      <div className="font-medium">{l.full_name}</div>
                      <div className="text-xs text-slate-500">{l.email}</div>
                    </td>
                    <td className="px-5 py-3 text-xs">{l.program_interest || 'Undecided'}</td>
                    <td className="px-5 py-3 text-xs">{l.lead_source}</td>
                    <td className="px-5 py-3"><StatusBadge status={l.stage} /></td>
                    <td className="px-5 py-3 text-right">
                      <select
                        value={l.stage}
                        onChange={(e) => updateLeadStage(l.id, e.target.value)}
                        className="px-2 py-1 text-xs rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                      >
                        {['New', 'Contacted', 'Event Attended', 'Applied', 'Enrolled'].map((st) => (
                          <option key={st} value={st}>{st}</option>
                        ))}
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
      <Toast toast={toast} onClose={() => setToast(null)} />
    </DashboardLayout>
  );
}
