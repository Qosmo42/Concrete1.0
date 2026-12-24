import { useEffect, useState } from 'react';
import { Calendar, MapPin, QrCode } from 'lucide-react';
import { DashboardLayout } from '../layouts/DashboardLayout';
import { StatusBadge } from '../components/ui/StatusBadge';
import { SafeImage } from '../components/ui/SafeImage';
import { Toast, ToastMessage } from '../components/ui/Toast';
import { api, extractErrorMessage } from '../services/api';
import { useAuth } from '../context/AuthContext';

interface EventRow {
  id: number;
  title: string;
  category: string;
  description: string;
  event_date: string;
  location: string;
  mode: string;
  capacity: number;
  registration_count: number;
  image_url: string;
}

interface Registration {
  id: number;
  event_id: number;
  title: string;
  event_date: string;
  location: string;
  mode: string;
  check_in_code: string;
  attendance_status: string;
}

export function EventsPage() {
  const { user } = useAuth();
  const canManage = user?.role === 'Admin' || user?.role === 'Admission Officer';
  const [events, setEvents] = useState<EventRow[]>([]);
  const [myRegs, setMyRegs] = useState<Registration[]>([]);
  const [checkInCode, setCheckInCode] = useState('');
  const [newEvent, setNewEvent] = useState({
    title: '',
    category: 'Open House',
    description: '',
    event_date: '2026-06-25 10:00',
    location: '',
    mode: 'In-Person',
    capacity: 100,
  });
  const [toast, setToast] = useState<ToastMessage | null>(null);

  const loadData = async () => {
    try {
      const [evRes, regRes] = await Promise.all([
        api.get<EventRow[]>('/engagement/events'),
        api.get<Registration[]>('/engagement/my-registrations'),
      ]);
      setEvents(evRes.data);
      setMyRegs(regRes.data);
    } catch (err) {
      setToast({ type: 'error', text: extractErrorMessage(err) });
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const registerEvent = async (ev: EventRow) => {
    try {
      const { data } = await api.post(`/engagement/events/${ev.id}/register`, {
        attendee_name: user?.full_name,
        attendee_email: user?.email,
      });
      setToast({ type: 'success', text: `Registered! Check-in code: ${data.check_in_code}` });
      loadData();
    } catch (err) {
      setToast({ type: 'error', text: extractErrorMessage(err) });
    }
  };

  const createEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.post('/engagement/events', { ...newEvent, capacity: Number(newEvent.capacity) });
      setToast({ type: 'success', text: 'Event published.' });
      setNewEvent({ title: '', category: 'Open House', description: '', event_date: '2026-06-25 10:00', location: '', mode: 'In-Person', capacity: 100 });
      loadData();
    } catch (err) {
      setToast({ type: 'error', text: extractErrorMessage(err) });
    }
  };

  const performCheckIn = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const { data } = await api.post('/engagement/events/check-in', { check_in_code: checkInCode });
      setToast({ type: 'success', text: `${data.attendee_name} checked in successfully.` });
      setCheckInCode('');
      loadData();
    } catch (err) {
      setToast({ type: 'error', text: extractErrorMessage(err) });
    }
  };

  const registeredEventIds = new Set(myRegs.map((r) => r.event_id));

  return (
    <DashboardLayout title="Events Management & Check-In">
      <div className="space-y-6">
        {canManage && (
          <div className="grid lg:grid-cols-12 gap-6">
            <form onSubmit={createEvent} className="lg:col-span-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
              <h2 className="text-base font-semibold">Create Admissions Event</h2>
              <div className="grid sm:grid-cols-2 gap-3">
                <input required placeholder="Event Title" value={newEvent.title} onChange={(e) => setNewEvent({ ...newEvent, title: e.target.value })} className="px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
                <input required placeholder="Location or Broadcast Link" value={newEvent.location} onChange={(e) => setNewEvent({ ...newEvent, location: e.target.value })} className="px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
                <input required placeholder="YYYY-MM-DD HH:MM" value={newEvent.event_date} onChange={(e) => setNewEvent({ ...newEvent, event_date: e.target.value })} className="px-3 py-2 text-sm font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
                <div className="grid grid-cols-2 gap-2">
                  <select value={newEvent.mode} onChange={(e) => setNewEvent({ ...newEvent, mode: e.target.value })} className="px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950">
                    <option value="In-Person">In-Person</option>
                    <option value="Virtual">Virtual</option>
                    <option value="Hybrid">Hybrid</option>
                  </select>
                  <input type="number" value={newEvent.capacity} onChange={(e) => setNewEvent({ ...newEvent, capacity: Number(e.target.value) })} className="px-3 py-2 text-sm font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" placeholder="Cap" />
                </div>
              </div>
              <input placeholder="Short description" value={newEvent.description} onChange={(e) => setNewEvent({ ...newEvent, description: e.target.value })} className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
              <button type="submit" className="px-4 py-2 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg">Publish Event</button>
            </form>

            <form onSubmit={performCheckIn} className="lg:col-span-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 flex flex-col justify-between gap-4">
              <div>
                <h2 className="text-base font-semibold flex items-center gap-2">
                  <QrCode className="w-4 h-4 text-blue-700 dark:text-blue-400" />
                  Event Check-In Desk
                </h2>
                <p className="text-xs text-slate-500 mt-1">Verify an attendee using their unique registration check-in code (e.g. EVT-CHK-1002).</p>
                <input
                  required
                  value={checkInCode}
                  onChange={(e) => setCheckInCode(e.target.value)}
                  placeholder="EVT-CHK-XXXX"
                  className="w-full mt-4 px-3 py-2 text-sm font-mono uppercase rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <button type="submit" className="w-full py-2 text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg">
                Mark Checked In
              </button>
            </form>
          </div>
        )}

        <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6">
          {events.map((ev) => {
            const isRegistered = registeredEventIds.has(ev.id);
            return (
              <div key={ev.id} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden flex flex-col">
                <div className="h-40 overflow-hidden bg-slate-100 dark:bg-slate-800">
                  <SafeImage src={ev.image_url} alt={ev.title} fallbackLabel={ev.title} />
                </div>
                <div className="p-5 flex-1 flex flex-col">
                  <div className="text-xs text-slate-500">{ev.category} · {ev.mode}</div>
                  <h3 className="text-lg font-semibold mt-1">{ev.title}</h3>
                  <p className="text-sm text-slate-600 dark:text-slate-300 mt-2 flex-1">{ev.description}</p>
                  <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-400 space-y-1">
                    <div className="flex items-center gap-1.5"><Calendar className="w-3.5 h-3.5" />{ev.event_date}</div>
                    <div className="flex items-center gap-1.5"><MapPin className="w-3.5 h-3.5" />{ev.location}</div>
                    <div className="font-mono tabular-nums">{ev.registration_count} / {ev.capacity} registered</div>
                  </div>
                  <button
                    disabled={isRegistered}
                    onClick={() => registerEvent(ev)}
                    className={`mt-4 w-full py-2 text-xs font-semibold rounded-lg transition-colors ${
                      isRegistered
                        ? 'bg-slate-100 dark:bg-slate-800 text-slate-500 cursor-default'
                        : 'bg-blue-700 hover:bg-blue-800 text-white'
                    }`}
                  >
                    {isRegistered ? 'Registered' : 'Register for Event'}
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        {myRegs.length > 0 && (
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
              <h2 className="text-sm font-semibold">My Event Passes &amp; Check-In Codes</h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 dark:bg-slate-800/50 text-xs text-slate-500">
                  <tr>
                    <th className="text-left px-5 py-3 font-medium">Event</th>
                    <th className="text-left px-5 py-3 font-medium">Date</th>
                    <th className="text-left px-5 py-3 font-medium">Location</th>
                    <th className="text-left px-5 py-3 font-medium">Check-In Code</th>
                    <th className="text-left px-5 py-3 font-medium">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {myRegs.map((r) => (
                    <tr key={r.id}>
                      <td className="px-5 py-3 font-medium">{r.title}</td>
                      <td className="px-5 py-3 text-xs font-mono">{r.event_date}</td>
                      <td className="px-5 py-3 text-xs">{r.location}</td>
                      <td className="px-5 py-3 font-mono text-xs font-semibold text-blue-700 dark:text-blue-400">{r.check_in_code}</td>
                      <td className="px-5 py-3"><StatusBadge status={r.attendance_status} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
      <Toast toast={toast} onClose={() => setToast(null)} />
    </DashboardLayout>
  );
}
