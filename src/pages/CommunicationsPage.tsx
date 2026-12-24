import { useEffect, useState } from 'react';
import { Send, Calendar } from 'lucide-react';
import { DashboardLayout } from '../layouts/DashboardLayout';
import { StatusBadge } from '../components/ui/StatusBadge';
import { Toast, ToastMessage } from '../components/ui/Toast';
import { api, extractErrorMessage } from '../services/api';
import { useAuth } from '../context/AuthContext';

interface MessageRow {
  id: number;
  sender_id: number;
  sender_name: string;
  recipient_name: string;
  subject: string;
  body: string;
  template_used: string;
  is_read: number;
  sent_at: string;
}

interface Template {
  id: number;
  name: string;
  subject: string;
  body: string;
}

interface DirectoryUser {
  id: number;
  full_name: string;
  role: string;
  email: string;
}

interface Appointment {
  id: number;
  applicant_name: string;
  officer_name: string;
  appointment_date: string;
  topic: string;
  meeting_mode: string;
  status: string;
}

export function CommunicationsPage() {
  const { user } = useAuth();
  const [messages, setMessages] = useState<MessageRow[]>([]);
  const [templates, setTemplates] = useState<Template[]>([]);
  const [directory, setDirectory] = useState<DirectoryUser[]>([]);
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [msgForm, setMsgForm] = useState({ recipient_id: '', subject: '', body: '', template_used: '' });
  const [apptForm, setApptForm] = useState({ appointment_date: '2026-06-18 14:00', topic: '', meeting_mode: 'Video Call' });
  const [toast, setToast] = useState<ToastMessage | null>(null);

  const loadAll = async () => {
    try {
      const [mRes, tRes, uRes, aRes] = await Promise.all([
        api.get<MessageRow[]>('/engagement/messages'),
        api.get<Template[]>('/engagement/templates'),
        api.get<DirectoryUser[]>('/auth/users'),
        api.get<Appointment[]>('/engagement/appointments'),
      ]);
      setMessages(mRes.data);
      setTemplates(tRes.data);
      setDirectory(uRes.data.filter((u) => u.id !== user?.id));
      setAppointments(aRes.data);
    } catch (err) {
      setToast({ type: 'error', text: extractErrorMessage(err) });
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const applyTemplate = (name: string) => {
    const t = templates.find((x) => x.name === name);
    if (!t) return;
    setMsgForm((prev) => ({
      ...prev,
      subject: t.subject,
      body: t.body.replace('{{name}}', 'Applicant'),
      template_used: t.name,
    }));
  };

  const sendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.post('/engagement/messages', {
        ...msgForm,
        recipient_id: Number(msgForm.recipient_id),
      });
      setToast({ type: 'success', text: 'Message sent.' });
      setMsgForm({ recipient_id: '', subject: '', body: '', template_used: '' });
      loadAll();
    } catch (err) {
      setToast({ type: 'error', text: extractErrorMessage(err) });
    }
  };

  const scheduleAppt = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.post('/engagement/appointments', apptForm);
      setToast({ type: 'success', text: 'Appointment scheduled.' });
      setApptForm({ appointment_date: '2026-06-18 14:00', topic: '', meeting_mode: 'Video Call' });
      loadAll();
    } catch (err) {
      setToast({ type: 'error', text: extractErrorMessage(err) });
    }
  };

  const updateAppt = async (id: number, status: string) => {
    try {
      await api.patch(`/engagement/appointments/${id}`, { status });
      setToast({ type: 'success', text: `Appointment marked ${status}.` });
      loadAll();
    } catch (err) {
      setToast({ type: 'error', text: extractErrorMessage(err) });
    }
  };

  return (
    <DashboardLayout title="Communication Center & Appointments">
      <div className="space-y-6">
        <div className="grid lg:grid-cols-12 gap-6">
          <form onSubmit={sendMessage} className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
            <h2 className="text-base font-semibold">Compose Message</h2>
            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium mb-1">Recipient</label>
                <select required value={msgForm.recipient_id} onChange={(e) => setMsgForm({ ...msgForm, recipient_id: e.target.value })} className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950">
                  <option value="">Select recipient</option>
                  {directory.map((u) => (
                    <option key={u.id} value={u.id}>{u.full_name} ({u.role})</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Use Template (optional)</label>
                <select value={msgForm.template_used} onChange={(e) => applyTemplate(e.target.value)} className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950">
                  <option value="">Custom message</option>
                  {templates.map((t) => (
                    <option key={t.id} value={t.name}>{t.name}</option>
                  ))}
                </select>
              </div>
            </div>
            <input required placeholder="Subject" value={msgForm.subject} onChange={(e) => setMsgForm({ ...msgForm, subject: e.target.value })} className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
            <textarea required rows={4} placeholder="Write your message..." value={msgForm.body} onChange={(e) => setMsgForm({ ...msgForm, body: e.target.value })} className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
            <button type="submit" className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg">
              <Send className="w-4 h-4" />
              Send Message
            </button>
          </form>

          <form onSubmit={scheduleAppt} className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
            <h2 className="text-base font-semibold flex items-center gap-2">
              <Calendar className="w-4 h-4 text-blue-700 dark:text-blue-400" />
              Schedule Advising Appointment
            </h2>
            <input required placeholder="Topic (e.g. Financial Aid Review)" value={apptForm.topic} onChange={(e) => setApptForm({ ...apptForm, topic: e.target.value })} className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
            <input required placeholder="YYYY-MM-DD HH:MM" value={apptForm.appointment_date} onChange={(e) => setApptForm({ ...apptForm, appointment_date: e.target.value })} className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
            <select value={apptForm.meeting_mode} onChange={(e) => setApptForm({ ...apptForm, meeting_mode: e.target.value })} className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950">
              <option value="Video Call">Video Call</option>
              <option value="In-Person">In-Person</option>
              <option value="Phone">Phone</option>
            </select>
            <button type="submit" className="w-full py-2 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg">
              Book Appointment
            </button>
          </form>
        </div>

        <div className="grid lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
              <h2 className="text-sm font-semibold">Message Thread History</h2>
            </div>
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {messages.length === 0 ? (
                <div className="p-6 text-sm text-slate-500 text-center">No messages yet.</div>
              ) : (
                messages.map((m) => (
                  <div key={m.id} className="p-5">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <div className="text-sm font-semibold">{m.subject}</div>
                        <div className="text-xs text-slate-500 mt-0.5">
                          From {m.sender_name} to {m.recipient_name} {m.template_used ? `· Template: ${m.template_used}` : ''}
                        </div>
                      </div>
                      <span className="text-xs font-mono text-slate-400 whitespace-nowrap">{m.sent_at.slice(0, 16)}</span>
                    </div>
                    <p className="text-sm text-slate-600 dark:text-slate-300 mt-2 whitespace-pre-wrap">{m.body}</p>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
              <h2 className="text-sm font-semibold">Scheduled Appointments</h2>
            </div>
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {appointments.map((a) => (
                <div key={a.id} className="p-4 flex items-center justify-between gap-3">
                  <div>
                    <div className="text-sm font-medium">{a.topic}</div>
                    <div className="text-xs text-slate-500">{a.applicant_name} · {a.officer_name}</div>
                    <div className="text-xs font-mono text-slate-400 mt-0.5">{a.appointment_date} · {a.meeting_mode}</div>
                  </div>
                  <div className="flex flex-col items-end gap-1.5">
                    <StatusBadge status={a.status} />
                    {a.status === 'Scheduled' && (
                      <button onClick={() => updateAppt(a.id, 'Completed')} className="text-xs text-blue-700 dark:text-blue-400 hover:underline">
                        Complete
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
      <Toast toast={toast} onClose={() => setToast(null)} />
    </DashboardLayout>
  );
}
