import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Camera, MapPin, CheckCircle, Zap, Upload, AlertCircle, X, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import api, { resolveMediaUrl } from '@/api/apiClient';
import { queueOfflineReport } from '@/services/offlineSync';
import { motion, AnimatePresence } from 'framer-motion';
import { MapContainer, TileLayer, Marker, useMapEvents } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

const HYDERABAD_CENTER = [17.3850, 78.4867];

const pinIcon = L.divIcon({
  className: '',
  html: `<div style="width:22px;height:22px;border-radius:50%;background:#ef4444;border:3px solid white;box-shadow:0 2px 6px rgba(0,0,0,0.35);"></div>`,
  iconSize: [22, 22],
  iconAnchor: [11, 11],
});

function LocationPicker({ position, setPosition }) {
  useMapEvents({
    click(e) {
      setPosition(e.latlng.lat, e.latlng.lng);
    },
  });
  return position ? <Marker position={position} icon={pinIcon} /> : null;
}

const CATEGORIES = ['Pothole', 'Crack', 'Waterlogging', 'Broken Road', 'Missing Signage', 'Unsafe Construction', 'Drainage Issue', 'Other'];
const SEVERITIES = ['Low', 'Medium', 'High', 'Critical'];

const steps = [
  { id: 1, label: 'Details' },
  { id: 2, label: 'Location' },
  { id: 3, label: 'Media' },
  { id: 4, label: 'AI Review' },
];

export default function ReportPage() {
  const [step, setStep] = useState(1);
  const [wards, setWards] = useState([]);
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [submittedData, setSubmittedData] = useState(null);
  const [offlineQueued, setOfflineQueued] = useState(false);
  const [aiAnalyzing, setAiAnalyzing] = useState(false);
  const [aiResult, setAiResult] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');

  const [form, setForm] = useState({
    title: '',
    category: 'Pothole',
    severity: 'Medium',
    description: '',
    address: '',
    ward: 'Madhapur',
    zone: 'Serilingampally',
    district: 'Rangareddy',
    state: 'Telangana',
    lat: 17.4486,
    lng: 78.3908,
    media: [], // { name, url, previewUrl, file }
  });

  useEffect(() => {
    api.geo.hierarchy().then((res) => {
      if (res?.wards) setWards(res.wards);
    }).catch(() => {});
  }, []);

  const update = (k, v) => setForm((p) => ({ ...p, [k]: v }));

  const assignNearestWard = async (lat, lng) => {
    if (!wards.length) return;
    let best = wards[0];
    let bestDist = Infinity;
    for (const w of wards) {
      const d = Math.hypot(w.lat - lat, w.lng - lng);
      if (d < bestDist) {
        bestDist = d;
        best = w;
      }
    }

    let resolvedAddress = `${best.name}, ${best.zone} Zone, Hyderabad`;
    const gmapsKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY;
    if (gmapsKey && navigator.onLine) {
      try {
        const res = await fetch(
          `https://maps.googleapis.com/maps/api/geocode/json?latlng=${lat},${lng}&key=${encodeURIComponent(gmapsKey)}`
        );
        const data = await res.json();
        if (data?.results?.[0]?.formatted_address) {
          resolvedAddress = data.results[0].formatted_address;
        }
      } catch {
        // Fallback to nearest ward address
      }
    }

    setForm((prev) => ({
      ...prev,
      lat: Number(lat.toFixed(6)),
      lng: Number(lng.toFixed(6)),
      ward: best.name,
      zone: best.zone,
      district: best.district,
      state: 'Telangana',
      address: resolvedAddress,
    }));
  };

  const detectLocation = () => {
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        assignNearestWard(pos.coords.latitude, pos.coords.longitude);
      },
      () => {
        setError('Could not access GPS. Tap the Hyderabad map to place the pin.');
      }
    );
  };

  const handleFiles = async (files) => {
    if (!files?.length) return;
    setError('');
    setUploading(true);
    try {
      const uploaded = [];
      for (const file of Array.from(files)) {
        const previewUrl = URL.createObjectURL(file);
        if (navigator.onLine) {
          const res = await api.integrations.Core.UploadFile({ file });
          uploaded.push({ name: file.name, url: res.file_url, previewUrl, file });
        } else {
          uploaded.push({ name: file.name, url: previewUrl, previewUrl, file });
        }
      }
      setForm((prev) => ({ ...prev, media: [...prev.media, ...uploaded] }));
    } catch (err) {
      setError(err.message || 'Upload failed');
    } finally {
      setUploading(false);
    }
  };

  const runAiAnalysis = async () => {
    setAiAnalyzing(true);
    try {
      const first = form.media[0];
      const res = await api.ai.analyze({
        file: first?.file,
        image_url: first?.url,
        category: form.category,
        severity: form.severity,
        lat: form.lat,
        lng: form.lng,
      });
      setAiResult(res);
    } catch {
      setAiResult({
        confidence: 84,
        severity_score: 6.2,
        issue_type: form.category,
        duplicate: false,
        source: 'fallback',
      });
    } finally {
      setAiAnalyzing(false);
    }
  };

  const handleNext = async () => {
    setError('');
    if (step === 1 && (!form.title.trim() || !form.description.trim())) {
      setError('Please enter a title and description.');
      return;
    }
    if (step === 3) {
      if (form.media.length === 0) {
        setError('A photo or video is mandatory before proceeding.');
        return;
      }
      await runAiAnalysis();
    }
    setStep((s) => s + 1);
  };

  const handleSubmit = async () => {
    setSubmitting(true);
    setError('');
    const payload = {
      title: form.title,
      description: form.description,
      category: form.category,
      severity: form.severity,
      lat: form.lat,
      lng: form.lng,
      address: form.address || `${form.ward}, ${form.zone} Zone, Hyderabad`,
      ward: form.ward,
      zone: form.zone,
      district: form.district,
      media_urls: form.media.map((m) => m.url),
      ai_confidence: aiResult?.confidence ?? 84,
      ai_severity_score: aiResult?.severity_score ?? 6.0,
      ai_issue_type: aiResult?.issue_type || form.category,
      ai_source: aiResult?.source || 'fallback',
    };

    try {
      if (!navigator.onLine) {
        await queueOfflineReport(payload);
        setOfflineQueued(true);
        setSubmitted(true);
      } else {
        const created = await api.entities.Complaint.create(payload);
        setSubmittedData(created);
        setSubmitted(true);
      }
    } catch (err) {
      setError(err.message || 'Failed to submit complaint');
    } finally {
      setSubmitting(false);
    }
  };

  if (submitted) {
    return (
      <div className="max-w-md mx-auto px-4 py-12 text-center">
        <div className="w-20 h-20 rounded-full bg-green-100 flex items-center justify-center mx-auto mb-6">
          <CheckCircle className="w-10 h-10 text-green-600" />
        </div>
        <h1 className="text-2xl font-bold font-sora mb-2">
          {offlineQueued ? 'Saved to Offline Queue!' : 'Complaint Filed!'}
        </h1>
        <p className="text-muted-foreground text-sm mb-4">
          {offlineQueued
            ? 'You are offline. Your report is stored in IndexedDB and will sync automatically when you reconnect.'
            : `Routed to ${submittedData?.authority || 'GHMC Engineering Department'} (+50 XP awarded).`}
        </p>
        {submittedData?.is_duplicate && (
          <div className="p-3 mb-4 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs">
            Flagged as a duplicate of an existing report within 50 m ({submittedData.duplicate_of_id}).
          </div>
        )}
        <div className="flex flex-col gap-2">
          {submittedData?.id && (
            <Link to={`/complaints/${submittedData.id}`}>
              <Button className="w-full gradient-primary border-0 text-white">View Complaint Detail</Button>
            </Link>
          )}
          <Link to="/complaints">
            <Button variant="outline" className="w-full">Go to Complaints Feed</Button>
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-xl mx-auto px-4 py-6">
      <Link to="/complaints" className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground mb-4">
        <ArrowLeft className="w-4 h-4" /> Back
      </Link>

      <h1 className="text-2xl font-bold font-sora mb-1">Report a Road Issue</h1>
      <p className="text-sm text-muted-foreground mb-6">Hyderabad Pilot · Auto-routed to GHMC / HMWSSB / R&B / HMDA</p>

      {/* Stepper */}
      <div className="flex items-center justify-between mb-6">
        {steps.map((s) => (
          <div key={s.id} className="flex items-center gap-2">
            <div className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold ${
              step === s.id ? 'gradient-primary text-white' : step > s.id ? 'bg-green-500 text-white' : 'bg-secondary text-muted-foreground'
            }`}>
              {step > s.id ? <CheckCircle className="w-4 h-4" /> : s.id}
            </div>
            <span className="text-xs font-medium hidden sm:inline">{s.label}</span>
          </div>
        ))}
      </div>

      {error && (
        <div className="p-3 mb-4 rounded-xl bg-destructive/10 text-destructive text-xs font-medium">{error}</div>
      )}

      <AnimatePresence mode="wait">
        {step === 1 && (
          <motion.div key={1} initial={{ opacity: 0, x: 12 }} animate={{ opacity: 1, x: 0 }} className="bg-card rounded-2xl border border-border/60 p-5 space-y-4">
            <div>
              <label className="block text-sm font-medium mb-1.5">Issue Title *</label>
              <Input placeholder="e.g. Deep pothole near Madhapur Metro" value={form.title} onChange={(e) => update('title', e.target.value)} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-sm font-medium mb-1.5">Category *</label>
                <Select value={form.category} onValueChange={(v) => update('category', v)}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>{CATEGORIES.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div>
                <label className="block text-sm font-medium mb-1.5">Severity</label>
                <Select value={form.severity} onValueChange={(v) => update('severity', v)}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>{SEVERITIES.map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}</SelectContent>
                </Select>
              </div>
            </div>
            <div>
              <label className="block text-sm font-medium mb-1.5">Description *</label>
              <Textarea rows={4} placeholder="Describe the road hazard, traffic impact, or landmark..." value={form.description} onChange={(e) => update('description', e.target.value)} />
            </div>
          </motion.div>
        )}

        {step === 2 && (
          <motion.div key={2} initial={{ opacity: 0, x: 12 }} animate={{ opacity: 1, x: 0 }} className="bg-card rounded-2xl border border-border/60 p-5 space-y-4">
            <Button type="button" variant="outline" className="w-full gap-2" onClick={detectLocation}>
              <MapPin className="w-4 h-4" /> Auto-Detect My GPS Location
            </Button>

            <div className="h-52 w-full rounded-xl overflow-hidden border border-border/60">
              <MapContainer center={[form.lat || HYDERABAD_CENTER[0], form.lng || HYDERABAD_CENTER[1]]} zoom={12} className="w-full h-full">
                <TileLayer url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
                <LocationPicker position={[form.lat, form.lng]} setPosition={(lat, lng) => assignNearestWard(lat, lng)} />
              </MapContainer>
            </div>
            <p className="text-xs text-muted-foreground">Tap anywhere on the Hyderabad map to auto-fill the nearest GHMC Zone and Locality.</p>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium mb-1">GHMC Zone</label>
                <Input value={form.zone} onChange={(e) => update('zone', e.target.value)} />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Ward / Locality</label>
                <Input value={form.ward} onChange={(e) => update('ward', e.target.value)} />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">District</label>
                <Input value={form.district} onChange={(e) => update('district', e.target.value)} />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">State</label>
                <Input value={form.state} onChange={(e) => update('state', e.target.value)} />
              </div>
            </div>
          </motion.div>
        )}

        {step === 3 && (
          <motion.div key={3} initial={{ opacity: 0, x: 12 }} animate={{ opacity: 1, x: 0 }} className="bg-card rounded-2xl border border-border/60 p-5 space-y-4">
            <label className="block border-2 border-dashed border-border rounded-2xl p-8 text-center cursor-pointer hover:border-primary transition-colors">
              <input type="file" accept="image/*,video/*" className="hidden" onChange={(e) => handleFiles(e.target.files)} />
              <Camera className="w-8 h-8 text-muted-foreground mx-auto mb-2" />
              <div className="font-medium text-sm">Upload Photo or Video (Photo Mandatory)</div>
              <div className="text-xs text-muted-foreground mt-1">Stored securely on server under /uploads</div>
              {uploading && <div className="mt-2 text-xs text-primary flex items-center justify-center gap-1"><Loader2 className="w-3 h-3 animate-spin" /> Uploading...</div>}
            </label>

            {form.media.length > 0 && (
              <div className="grid grid-cols-2 gap-3">
                {form.media.map((m, idx) => (
                  <div key={idx} className="relative rounded-xl overflow-hidden border border-border">
                    <img src={m.previewUrl || resolveMediaUrl(m.url)} alt={m.name} className="w-full h-28 object-cover" />
                    <button
                      type="button"
                      onClick={() => update('media', form.media.filter((_, i) => i !== idx))}
                      className="absolute top-1.5 right-1.5 w-6 h-6 rounded-full bg-black/60 text-white flex items-center justify-center"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </motion.div>
        )}

        {step === 4 && (
          <motion.div key={4} initial={{ opacity: 0, x: 12 }} animate={{ opacity: 1, x: 0 }} className="bg-card rounded-2xl border border-border/60 p-5 space-y-4">
            <h3 className="font-semibold text-base">Review & AI Verification</h3>
            {aiAnalyzing ? (
              <div className="p-6 text-center text-sm text-muted-foreground flex items-center justify-center gap-2">
                <Loader2 className="w-4 h-4 animate-spin text-primary" /> Running YOLOv8 road damage analysis...
              </div>
            ) : aiResult ? (
              <div className="p-4 rounded-xl bg-purple-50 border border-purple-200 space-y-2 text-sm">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-purple-900 flex items-center gap-1.5"><Zap className="w-4 h-4" /> AI Verification</span>
                  <span className="text-xs px-2 py-0.5 rounded bg-purple-200/70 text-purple-900">Source: {aiResult.source}</span>
                </div>
                <div className="grid grid-cols-3 gap-2 pt-1 text-center">
                  <div className="bg-white rounded-lg p-2">
                    <div className="text-xs text-muted-foreground">Confidence</div>
                    <div className="font-bold text-purple-700">{aiResult.confidence}%</div>
                  </div>
                  <div className="bg-white rounded-lg p-2">
                    <div className="text-xs text-muted-foreground">Severity</div>
                    <div className="font-bold text-orange-600">{aiResult.severity_score}/10</div>
                  </div>
                  <div className="bg-white rounded-lg p-2">
                    <div className="text-xs text-muted-foreground">Duplicate</div>
                    <div className="font-bold">{aiResult.duplicate ? 'Yes (≤50m)' : 'No'}</div>
                  </div>
                </div>
              </div>
            ) : null}

            <div className="text-xs space-y-1 text-muted-foreground border-t pt-3">
              <div><strong className="text-foreground">Title:</strong> {form.title}</div>
              <div><strong className="text-foreground">Location:</strong> {form.ward}, {form.zone} Zone, {form.district}</div>
              <div><strong className="text-foreground">Category / Severity:</strong> {form.category} · {form.severity}</div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <div className="flex justify-between mt-6">
        <Button variant="outline" onClick={() => setStep((s) => s - 1)} disabled={step === 1}>
          <ArrowLeft className="w-4 h-4 mr-1" /> Previous
        </Button>
        {step < 4 ? (
          <Button onClick={handleNext} disabled={uploading} className="gradient-primary border-0 text-white">
            Next <ArrowRight className="w-4 h-4 ml-1" />
          </Button>
        ) : (
          <Button onClick={handleSubmit} disabled={submitting || aiAnalyzing} className="gradient-primary border-0 text-white">
            {submitting ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : <Upload className="w-4 h-4 mr-2" />}
            Submit Report
          </Button>
        )}
      </div>
    </div>
  );
}
