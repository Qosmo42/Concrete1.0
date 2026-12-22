import React, { useEffect, useState } from 'react';
import { Loader2, MapPin, Search, X } from 'lucide-react';
import {
  LEAD_PRIORITIES,
  LEAD_SOURCES,
  LEAD_STATUSES,
  SERVICE_OPTIONS,
  type AppSettings,
  type Lead,
  type LeadPriority,
  type LeadStatus,
} from '../types';
import { LeadMap } from './LeadMap';

interface LeadFormModalProps {
  open: boolean;
  editingLead: Lead | null;
  settings: AppSettings;
  onClose: () => void;
  onSave: (payload: Partial<Lead>, leadId?: string) => Promise<void>;
}

export const LeadFormModal: React.FC<LeadFormModalProps> = ({
  open,
  editingLead,
  settings,
  onClose,
  onSave,
}) => {
  const [name, setName] = useState('');
  const [company, setCompany] = useState('');
  const [phone, setPhone] = useState('');
  const [whatsapp, setWhatsapp] = useState('');
  const [email, setEmail] = useState('');
  const [address, setAddress] = useState('');
  const [city, setCity] = useState('');
  const [lat, setLat] = useState<string>('');
  const [lng, setLng] = useState<string>('');
  const [status, setStatus] = useState<LeadStatus>('New');
  const [priority, setPriority] = useState<LeadPriority>('Warm');
  const [source, setSource] = useState('Website');
  const [serviceInterest, setServiceInterest] = useState(
    'Full Digital Marketing'
  );
  const [nextFollowUp, setNextFollowUp] = useState('');
  const [notes, setNotes] = useState('');
  const [googleMapsUrl, setGoogleMapsUrl] = useState('');
  const [preparedWebsiteUrl, setPreparedWebsiteUrl] = useState('');

  const [saving, setSaving] = useState(false);
  const [geocoding, setGeocoding] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    if (editingLead) {
      setName(editingLead.name);
      setCompany(editingLead.company);
      setPhone(editingLead.phone);
      setWhatsapp(editingLead.whatsapp);
      setEmail(editingLead.email);
      setAddress(editingLead.address);
      setCity(editingLead.city);
      setLat(editingLead.lat !== null ? String(editingLead.lat) : '');
      setLng(editingLead.lng !== null ? String(editingLead.lng) : '');
      setStatus(editingLead.status);
      setPriority(editingLead.priority);
      setSource(editingLead.source);
      setServiceInterest(editingLead.serviceInterest);
      setNextFollowUp(editingLead.nextFollowUp || '');
      setNotes(editingLead.notes || '');
      setGoogleMapsUrl(editingLead.googleMapsUrl || '');
      setPreparedWebsiteUrl(editingLead.preparedWebsiteUrl || '');
    } else {
      setName('');
      setCompany('');
      setPhone('');
      setWhatsapp('');
      setEmail('');
      setAddress('');
      setCity('');
      setLat('');
      setLng('');
      setStatus('New');
      setPriority('Warm');
      setSource('Website');
      setServiceInterest('Full Digital Marketing');
      setNextFollowUp('');
      setNotes('');
      setGoogleMapsUrl('');
      setPreparedWebsiteUrl('');
    }
  }, [open, editingLead]);

  if (!open) return null;

  const parsedLat = lat.trim() !== '' && Number.isFinite(Number(lat)) ? Number(lat) : null;
  const parsedLng = lng.trim() !== '' && Number.isFinite(Number(lng)) ? Number(lng) : null;

  const handleGeocodeAddress = async () => {
    const query = [address, city].filter(Boolean).join(', ').trim();
    if (!query) {
      setError('Enter an address or city first to locate on the map.');
      return;
    }
    setGeocoding(true);
    setError(null);
    try {
      const res = await fetch(
        `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(
          query
        )}`
      );
      const data = await res.json();
      if (Array.isArray(data) && data.length > 0) {
        setLat(Number(data[0].lat).toFixed(6));
        setLng(Number(data[0].lon).toFixed(6));
      } else {
        setError('Address not found on map. Click directly on the map below to drop a pin.');
      }
    } catch {
      setError('Could not geocode address. You can click on the map to set the pin.');
    } finally {
      setGeocoding(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!name.trim() || !phone.trim()) {
      setError('Lead Name and Phone Number are required.');
      return;
    }

    setSaving(true);
    try {
      await onSave(
        {
          name: name.trim(),
          company: company.trim(),
          phone: phone.trim(),
          whatsapp: whatsapp.trim() || phone.trim(),
          email: email.trim(),
          address: address.trim(),
          city: city.trim(),
          lat: parsedLat,
          lng: parsedLng,
          status,
          priority,
          source,
          serviceInterest,
          nextFollowUp,
          notes: notes.trim(),
          googleMapsUrl: googleMapsUrl.trim(),
          preparedWebsiteUrl: preparedWebsiteUrl.trim(),
        },
        editingLead?.id
      );
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Failed to save lead');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 backdrop-blur-xs sm:items-center sm:p-4">
      <div className="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-t-3xl bg-white shadow-2xl sm:rounded-3xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-100 bg-[#0B2545] px-5 py-4 text-white">
          <div>
            <h2 className="text-lg font-bold">
              {editingLead ? `Modify Lead — ${editingLead.name}` : 'Add New Lead'}
            </h2>
            <p className="text-xs text-sky-200">
              Big Boss Digital Marketing • Lead & Map Pin Details
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl p-2 text-slate-300 hover:bg-white/10 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-5 space-y-4">
          {error && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-medium text-rose-700">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Full Name *
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Rahul Verma"
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Business / Company
              </label>
              <input
                type="text"
                value={company}
                onChange={(e) => setCompany(e.target.value)}
                placeholder="e.g. Verma Dental Care"
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Phone Number (Call) *
              </label>
              <input
                type="tel"
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+91 98765 43210"
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                WhatsApp Number
              </label>
              <input
                type="tel"
                value={whatsapp}
                onChange={(e) => setWhatsapp(e.target.value)}
                placeholder="Same as phone if blank"
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Email
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="client@company.com"
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Service Interest
              </label>
              <select
                value={serviceInterest}
                onChange={(e) => setServiceInterest(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
              >
                {SERVICE_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Pipeline Status
              </label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as LeadStatus)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
              >
                {LEAD_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Priority
              </label>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value as LeadPriority)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
              >
                {LEAD_PRIORITIES.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Lead Source
              </label>
              <select
                value={source}
                onChange={(e) => setSource(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
              >
                {LEAD_SOURCES.map((src) => (
                  <option key={src} value={src}>
                    {src}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Next Follow-up
              </label>
              <input
                type="date"
                value={nextFollowUp}
                onChange={(e) => setNextFollowUp(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
              />
            </div>
          </div>

          {/* Location & Map Picker */}
          <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3.5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
                <MapPin className="h-4 w-4 text-blue-600" />
                Location for Google Map
              </span>
              <button
                type="button"
                onClick={handleGeocodeAddress}
                disabled={geocoding}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
              >
                {geocoding ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Search className="h-3.5 w-3.5" />
                )}
                Find Address on Map
              </button>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <input
                type="text"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="Street / Area / Landmark"
                className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm outline-none focus:border-blue-500"
              />
              <input
                type="text"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                placeholder="City (e.g. Mumbai)"
                className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm outline-none focus:border-blue-500"
              />
              <input
                type="text"
                value={lat}
                onChange={(e) => setLat(e.target.value)}
                placeholder="Latitude (click map below)"
                className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-mono outline-none focus:border-blue-500"
              />
              <input
                type="text"
                value={lng}
                onChange={(e) => setLng(e.target.value)}
                placeholder="Longitude (click map below)"
                className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-mono outline-none focus:border-blue-500"
              />
            </div>

            <p className="text-[11px] text-slate-500">
              Tip: Click anywhere on the map below to drop/move the lead pin.
            </p>

            <LeadMap
              leads={[]}
              settings={settings}
              pickerMode
              pickedCoords={
                parsedLat !== null && parsedLng !== null
                  ? { lat: parsedLat, lng: parsedLng }
                  : null
              }
              onPickCoords={(c) => {
                setLat(String(c.lat));
                setLng(String(c.lng));
              }}
              heightClass="h-48"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Shop Google Map Link
              </label>
              <input
                type="url"
                value={googleMapsUrl}
                onChange={(e) => setGoogleMapsUrl(e.target.value)}
                placeholder="https://maps.app.goo.gl/..."
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Prepared Website Link
              </label>
              <input
                type="url"
                value={preparedWebsiteUrl}
                onChange={(e) => setPreparedWebsiteUrl(e.target.value)}
                placeholder="https://bigbossdigitalbusiness-ux.github.io/..."
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Notes & Requirements
            </label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Client goals, budget details, campaign requirements..."
              className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
            />
          </div>

          {/* Footer */}
          <div className="flex items-center justify-end gap-3 border-t border-slate-100 pt-3">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-600 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 rounded-xl bg-[#0B2545] px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-[#133866] disabled:opacity-60"
            >
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              {editingLead ? 'Save Changes' : 'Create Lead'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
