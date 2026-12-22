import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CalendarCheck,
  Camera,
  CheckCircle2,
  Clock,
  ExternalLink,
  LogIn,
  LogOut,
  MapPin,
  RefreshCw,
  RotateCcw,
  Store,
  Upload,
  UserCheck,
} from 'lucide-react';
import { api, resolveAssetUrl } from '../api';
import {
  ATTENDANCE_COLORS,
  ATTENDANCE_STATUSES,
  haversineMeters,
  type AttendanceRecord,
  type AttendanceStatus,
  type EmployeeProfile,
  type Lead,
} from '../types';

interface AttendanceViewProps {
  leads: Lead[];
  preselectedShopId?: string;
  currentEmployee?: EmployeeProfile | null;
  onToast: (msg: string) => void;
}

export const AttendanceView: React.FC<AttendanceViewProps> = ({
  leads,
  preselectedShopId = '',
  currentEmployee = null,
  onToast,
}) => {
  const today = new Date().toISOString().slice(0, 10);
  const [month, setMonth] = useState(today.slice(0, 7));
  const [employeeName, setEmployeeName] = useState(
    () =>
      currentEmployee?.name ||
      localStorage.getItem('bb_staff_name') ||
      'Dipankar'
  );
  const [status, setStatus] = useState<AttendanceStatus>('Present');
  const [selectedShopId, setSelectedShopId] = useState(preselectedShopId);
  const [notes, setNotes] = useState('');
  const [location, setLocation] = useState('');
  const [gpsCoords, setGpsCoords] = useState<{
    lat: number;
    lng: number;
    accuracy?: number;
  } | null>(null);
  const [gpsStatus, setGpsStatus] = useState<string>('Detecting GPS...');

  // Camera / Selfie state
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const mobileCamInputRef = useRef<HTMLInputElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [selfieBlob, setSelfieBlob] = useState<Blob | null>(null);
  const [selfiePreview, setSelfiePreview] = useState<string | null>(null);
  const canUseWebCam =
    typeof window !== 'undefined' &&
    Boolean(window.isSecureContext && navigator.mediaDevices?.getUserMedia);

  const [records, setRecords] = useState<AttendanceRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [draftRemarks, setDraftRemarks] = useState<Record<string, string>>({});
  const [savingRemarkId, setSavingRemarkId] = useState<string | null>(null);

  const loadAttendance = useCallback(async () => {
    try {
      const res = await api.getAttendance({ month });
      setRecords(res.records);
    } catch (err) {
      console.error('Failed to load attendance:', err);
    } finally {
      setLoading(false);
    }
  }, [month]);

  const captureLiveGps = useCallback(() => {
    if (!navigator.geolocation) {
      setGpsStatus('GPS not supported in this browser');
      return;
    }
    setGpsStatus('Fetching live GPS...');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(6));
        const lng = Number(pos.coords.longitude.toFixed(6));
        const accuracy = Math.round(pos.coords.accuracy || 0);
        setGpsCoords({ lat, lng, accuracy });
        setLocation(`${lat}, ${lng}`);
        setGpsStatus(`Live GPS locked (±${accuracy}m)`);
      },
      () => {
        setGpsStatus('GPS permission denied or unavailable');
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  }, []);

  useEffect(() => {
    if (currentEmployee?.name) {
      setEmployeeName(currentEmployee.name);
    }
  }, [currentEmployee?.name]);

  useEffect(() => {
    if (preselectedShopId) {
      setSelectedShopId(preselectedShopId);
    }
  }, [preselectedShopId]);

  useEffect(() => {
    loadAttendance();
    captureLiveGps();
  }, [loadAttendance, captureLiveGps]);

  const selectedShop = useMemo(
    () => leads.find((l) => l.id === selectedShopId) || null,
    [leads, selectedShopId]
  );

  const shopDistanceMeters = useMemo(() => {
    if (
      !selectedShop ||
      !gpsCoords ||
      selectedShop.lat === null ||
      selectedShop.lng === null
    ) {
      return null;
    }
    return haversineMeters(
      gpsCoords.lat,
      gpsCoords.lng,
      selectedShop.lat,
      selectedShop.lng
    );
  }, [selectedShop, gpsCoords]);

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraOpen(false);
  }, []);

  useEffect(() => {
    if (cameraOpen && videoRef.current && streamRef.current) {
      videoRef.current.srcObject = streamRef.current;
      videoRef.current.play().catch(() => {});
    }
  }, [cameraOpen]);

  useEffect(() => {
    return () => stopCamera();
  }, [stopCamera]);

  const handleOpenCamera = async () => {
    if (!canUseWebCam) {
      mobileCamInputRef.current?.click();
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
        audio: false,
      });
      streamRef.current = stream;
      setCameraOpen(true);
    } catch {
      mobileCamInputRef.current?.click();
    }
  };

  const handleCaptureSelfie = () => {
    const video = videoRef.current;
    if (!video) return;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth || 640;
    canvas.height = video.videoHeight || 480;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    canvas.toBlob(
      (blob) => {
        if (!blob) return;
        setSelfieBlob(blob);
        setSelfiePreview(URL.createObjectURL(blob));
        stopCamera();
      },
      'image/jpeg',
      0.85
    );
  };

  const handleFileSelfie = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setSelfieBlob(file);
    setSelfiePreview(URL.createObjectURL(file));
    stopCamera();
  };

  const todayRecord = useMemo(
    () =>
      records.find(
        (r) =>
          r.date === today &&
          r.employeeName.toLowerCase() === employeeName.trim().toLowerCase() &&
          (r.shopId || '') === (selectedShopId || '')
      ),
    [records, today, employeeName, selectedShopId]
  );

  const stats = useMemo(() => {
    const counts: Record<AttendanceStatus, number> = {
      Present: 0,
      WFH: 0,
      'Half Day': 0,
      Leave: 0,
      Absent: 0,
    };
    for (const r of records) {
      if (r.status in counts) counts[r.status]++;
    }
    return counts;
  }, [records]);

  const handleCheckIn = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = employeeName.trim();
    if (!cleanName) {
      onToast('Please enter your name first');
      return;
    }
    localStorage.setItem('bb_staff_name', cleanName);
    setSubmitting(true);
    try {
      let uploadedSelfieUrl = '';
      if (selfieBlob) {
        const up = await api.uploadAttendanceSelfie(
          selfieBlob,
          `selfie-${cleanName.replace(/\s+/g, '-')}-${Date.now()}.jpg`
        );
        uploadedSelfieUrl = up.selfieUrl;
      }

      await api.checkInAttendance({
        employeeId: currentEmployee?.id || '',
        employeeName: cleanName,
        status,
        notes: notes.trim(),
        location: location.trim(),
        lat: gpsCoords?.lat ?? null,
        lng: gpsCoords?.lng ?? null,
        selfieUrl: uploadedSelfieUrl,
        shopId: selectedShop?.id || '',
        shopName: selectedShop?.name || '',
        distanceMeters: shopDistanceMeters,
        date: today,
      });

      setNotes('');
      setSelfieBlob(null);
      setSelfiePreview(null);
      onToast(`Live attendance marked (${status}) for ${cleanName}`);
      await loadAttendance();
    } catch (err: any) {
      onToast(err?.message || 'Failed to mark attendance');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCheckOut = async () => {
    const cleanName = employeeName.trim();
    if (!cleanName) return;
    setSubmitting(true);
    try {
      await api.checkOutAttendance({ employeeName: cleanName, date: today });
      onToast(`Checked out for ${cleanName}`);
      await loadAttendance();
    } catch (err: any) {
      onToast(err?.message || 'Failed to check out');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSaveRemarks = async (rec: AttendanceRecord) => {
    const text = (draftRemarks[rec.id] ?? rec.notes ?? '').trim();
    setSavingRemarkId(rec.id);
    try {
      await api.updateAttendance(rec.id, { notes: text });
      setDraftRemarks((prev) => {
        const copy = { ...prev };
        delete copy[rec.id];
        return copy;
      });
      onToast('Visit remarks saved & synced!');
      await loadAttendance();
    } catch (err: any) {
      onToast(err?.message || 'Failed to save remarks');
    } finally {
      setSavingRemarkId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & Mark Today's Live Attendance */}
      <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h1 className="flex items-center gap-2 text-lg font-extrabold text-[#0B2545]">
              <CalendarCheck className="h-5 w-5 text-[#1E88E5]" />
              Live Attendance (GPS + Selfie)
            </h1>
            <p className="text-xs text-slate-500">
              Today: <strong>{new Date().toDateString()}</strong> • Syncs automatically to Google Sheet
            </p>
          </div>

          {todayRecord && (
            <span
              className={`rounded-full border px-3 py-1 text-xs font-bold ${
                ATTENDANCE_COLORS[todayRecord.status]
              }`}
            >
              Today: {todayRecord.status} (In: {todayRecord.checkInTime}
              {todayRecord.checkOutTime
                ? ` • Out: ${todayRecord.checkOutTime}`
                : ''}
              )
            </span>
          )}
        </div>

        <form onSubmit={handleCheckIn} className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Your Name *
              </label>
              <input
                type="text"
                required
                value={employeeName}
                onChange={(e) => setEmployeeName(e.target.value)}
                placeholder="Enter staff name"
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-blue-500"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Attendance Status
              </label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as AttendanceStatus)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm font-semibold outline-none focus:border-blue-500"
              >
                {ATTENDANCE_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 flex items-center gap-1 text-xs font-semibold text-slate-700">
                <Store className="h-3.5 w-3.5 text-blue-600" />
                Shop Reached (On-Location)
              </label>
              <select
                value={selectedShopId}
                onChange={(e) => setSelectedShopId(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-semibold outline-none focus:border-blue-500"
              >
                <option value="">Office / General Attendance</option>
                {leads.map((l) => (
                  <option key={l.id} value={l.id}>
                    #{l.id} {l.name} ({l.city || 'Shop'})
                  </option>
                ))}
              </select>
              {selectedShop && (
                <div className="mt-1 flex items-center justify-between text-[11px]">
                  {shopDistanceMeters !== null ? (
                    shopDistanceMeters <= 300 ? (
                      <span className="inline-flex items-center gap-1 font-bold text-emerald-700">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Reached Shop ({shopDistanceMeters}m)
                      </span>
                    ) : (
                      <span className="font-semibold text-amber-700">
                        Distance:{' '}
                        {shopDistanceMeters >= 1000
                          ? `${(shopDistanceMeters / 1000).toFixed(1)} km`
                          : `${shopDistanceMeters} m`}
                      </span>
                    )
                  ) : (
                    <span className="text-slate-500">
                      Detecting GPS distance...
                    </span>
                  )}
                  <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                    +₹100 Visit Bonus
                  </span>
                </div>
              )}
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Live GPS Location
              </label>
              <div className="flex gap-1.5">
                <input
                  type="text"
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  placeholder="Auto-capturing GPS..."
                  className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-xs font-mono outline-none focus:border-blue-500"
                />
                <button
                  type="button"
                  onClick={captureLiveGps}
                  title="Refresh Live GPS"
                  className="shrink-0 rounded-xl border border-slate-200 bg-slate-50 px-3 text-blue-600 hover:bg-slate-100"
                >
                  <RefreshCw className="h-4 w-4" />
                </button>
              </div>
              <div className="mt-1 flex items-center justify-between text-[11px]">
                <span
                  className={
                    gpsCoords ? 'font-medium text-emerald-700' : 'text-slate-500'
                  }
                >
                  {gpsStatus}
                </span>
                {gpsCoords && (
                  <a
                    href={`https://www.google.com/maps?q=${gpsCoords.lat},${gpsCoords.lng}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-0.5 font-semibold text-blue-600 hover:underline"
                  >
                    Map <ExternalLink className="h-3 w-3" />
                  </a>
                )}
              </div>
            </div>
          </div>

          {/* Live Selfie Capture */}
          <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
                <Camera className="h-4 w-4 text-[#1E88E5]" />
                Take Live Selfie
              </span>
              <div className="flex flex-wrap gap-2">
                {!cameraOpen && (
                  <button
                    type="button"
                    onClick={handleOpenCamera}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#0B2545] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#133866]"
                  >
                    <Camera className="h-3.5 w-3.5" />
                    {selfiePreview ? 'Retake Live Selfie' : 'Take Live Selfie'}
                  </button>
                )}
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100">
                  <Upload className="h-3.5 w-3.5" />
                  Mobile Camera / Photo
                  <input
                    ref={mobileCamInputRef}
                    type="file"
                    accept="image/*"
                    capture="user"
                    onChange={handleFileSelfie}
                    className="hidden"
                  />
                </label>
              </div>
            </div>

            {cameraOpen && (
              <div className="space-y-2">
                <video
                  ref={videoRef}
                  autoPlay
                  playsInline
                  muted
                  className="mx-auto max-h-64 w-full max-w-sm rounded-2xl border border-slate-300 bg-black object-cover"
                />
                <div className="flex justify-center gap-2">
                  <button
                    type="button"
                    onClick={handleCaptureSelfie}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700"
                  >
                    <Camera className="h-4 w-4" />
                    Capture Selfie
                  </button>
                  <button
                    type="button"
                    onClick={stopCamera}
                    className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-600"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}

            {selfiePreview && !cameraOpen && (
              <div className="flex items-center gap-3">
                <img
                  src={selfiePreview}
                  alt="Selfie Preview"
                  className="h-20 w-20 rounded-2xl border border-slate-200 object-cover shadow-xs"
                />
                <div>
                  <p className="text-xs font-bold text-emerald-700">
                    Selfie ready for check-in
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setSelfieBlob(null);
                      setSelfiePreview(null);
                    }}
                    className="mt-1 inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500 hover:text-rose-600"
                  >
                    <RotateCcw className="h-3 w-3" />
                    Remove
                  </button>
                </div>
              </div>
            )}
          </div>

          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Work note / field visit area (optional)..."
              className="flex-1 rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-blue-500"
            />
            <div className="flex gap-2">
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-[#0B2545] px-5 py-2.5 text-xs font-bold text-white shadow-xs hover:bg-[#133866] disabled:opacity-60 sm:flex-none"
              >
                <LogIn className="h-4 w-4" />
                {submitting
                  ? 'Saving...'
                  : todayRecord
                    ? 'Update Attendance'
                    : 'Mark Live Check-In'}
              </button>
              {todayRecord && !todayRecord.checkOutTime && (
                <button
                  type="button"
                  disabled={submitting}
                  onClick={handleCheckOut}
                  className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-bold text-white shadow-xs hover:bg-emerald-700 disabled:opacity-60"
                >
                  <LogOut className="h-4 w-4" />
                  Check Out
                </button>
              )}
            </div>
          </div>
        </form>
      </div>

      {/* Monthly Summary */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        {ATTENDANCE_STATUSES.map((st) => (
          <div
            key={st}
            className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xs"
          >
            <span className="text-[11px] font-semibold text-slate-500">
              {st}
            </span>
            <p className="mt-1 text-xl font-extrabold text-slate-900">
              {stats[st]}
            </p>
          </div>
        ))}
      </div>

      {/* Attendance Log */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <UserCheck className="h-4 w-4 text-blue-600" />
            Attendance Register ({records.length})
          </h2>
          <input
            type="month"
            value={month}
            onChange={(e) => setMonth(e.target.value)}
            className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 outline-none focus:border-blue-500"
          />
        </div>

        {loading ? (
          <p className="text-xs text-slate-400">Loading attendance records...</p>
        ) : records.length === 0 ? (
          <p className="rounded-xl border border-dashed border-slate-200 p-6 text-center text-xs text-slate-500">
            No attendance marked for {month} yet. Use the form above to mark today&apos;s live attendance.
          </p>
        ) : (
          <div className="space-y-2.5">
            {records.map((rec) => {
              const remarkValue = draftRemarks[rec.id] ?? rec.notes ?? '';
              const remarkDirty =
                draftRemarks[rec.id] !== undefined &&
                draftRemarks[rec.id] !== (rec.notes ?? '');
              return (
                <div
                  key={rec.id}
                  className="rounded-xl border border-slate-100 bg-slate-50/70 px-4 py-3 space-y-2.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      {rec.selfieUrl ? (
                        <a
                          href={resolveAssetUrl(rec.selfieUrl)}
                          target="_blank"
                          rel="noreferrer"
                          title="View Selfie"
                        >
                          <img
                            src={resolveAssetUrl(rec.selfieUrl)}
                            alt={`${rec.employeeName} selfie`}
                            className="h-12 w-12 rounded-xl border border-slate-200 object-cover shadow-xs"
                          />
                        </a>
                      ) : (
                        <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-400">
                          <Camera className="h-5 w-5" />
                        </div>
                      )}

                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-bold text-slate-900">
                            {rec.employeeName}
                          </span>
                          <span
                            className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${
                              ATTENDANCE_COLORS[rec.status]
                            }`}
                          >
                            {rec.status}
                          </span>
                        </div>
                        <p className="mt-0.5 text-xs text-slate-500">
                          {rec.date}
                          {rec.shopName
                            ? ` • Shop: ${rec.shopName}${
                                rec.distanceMeters !== null
                                  ? ` (${rec.distanceMeters}m)`
                                  : ''
                              }`
                            : ''}
                          {rec.location ? ` • ${rec.location}` : ''}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-3 text-xs font-semibold text-slate-700">
                      {rec.lat !== null && rec.lng !== null && (
                        <a
                          href={`https://www.google.com/maps?q=${rec.lat},${rec.lng}`}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 text-[11px] font-bold text-amber-800 hover:bg-amber-100"
                        >
                          <MapPin className="h-3.5 w-3.5" />
                          GPS Map
                        </a>
                      )}
                      <span className="inline-flex items-center gap-1">
                        <Clock className="h-3.5 w-3.5 text-emerald-600" />
                        In: {rec.checkInTime || '-'}
                      </span>
                      {rec.checkOutTime && (
                        <span className="inline-flex items-center gap-1 text-slate-500">
                          Out: {rec.checkOutTime}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Post-Visit Remarks & Save */}
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                    <input
                      type="text"
                      value={remarkValue}
                      onChange={(e) =>
                        setDraftRemarks((prev) => ({
                          ...prev,
                          [rec.id]: e.target.value,
                        }))
                      }
                      placeholder="Add visit remarks (e.g. Met owner, interested in website, follow-up date)..."
                      className="flex-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs outline-none focus:border-blue-500"
                    />
                    <button
                      type="button"
                      disabled={savingRemarkId === rec.id || !remarkDirty}
                      onClick={() => handleSaveRemarks(rec)}
                      className="inline-flex items-center justify-center rounded-xl bg-[#0B2545] px-3.5 py-1.5 text-xs font-bold text-white hover:bg-[#133866] disabled:opacity-40"
                    >
                      {savingRemarkId === rec.id ? 'Saving...' : 'Save Remarks'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
