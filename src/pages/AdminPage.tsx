import { useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { collection, limit, onSnapshot, query } from 'firebase/firestore';
import {
  Building2,
  Copy,
  Database,
  Download,
  Image as ImageIcon,
  Loader2,
  LogOut,
  Pencil,
  Plus,
  RotateCcw,
  Shield,
  Sparkles,
  Trash2,
  Webhook,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { GalleryManager } from '../components/admin/GalleryManager.tsx';
import { VehicleImage } from '../components/VehicleImage.tsx';
import { Button, Input, Label, Select, Textarea } from '../components/ui/primitives.tsx';
import { SEED_CARS } from '../data/cars.ts';
import {
  auth,
  db,
  deleteBookingAndReleaseSlot,
  deleteCarImageOverride,
  deleteInventoryVehicle,
  deleteLead,
  handleFirestoreError,
  isValidCarImageUrl,
  OperationType,
  OWNER_EMAIL,
  releaseBookedSlot,
  saveCarImageOverride,
  saveInventoryVehicle,
  saveShowroomInfo,
  seedInventoryToFirestore,
  signInWithGoogle,
  signOutUser,
  updateBookingStatus,
  updateInventoryVehicleStatus,
  updateLeadStatus,
  type StoredBooking,
  type StoredInventoryItem,
  type StoredLead,
  type StoredShowroomInfo,
} from '../lib/firebase.ts';
import { usePageMeta } from '../lib/router.tsx';
import { useVehicleMedia } from '../lib/vehicle-media.tsx';
import type { BodyType, Car, FuelType, TransmissionType, VehicleStatus } from '../types/index.ts';

const BODY_TYPES: BodyType[] = ['SUV', 'Sedan', 'Hatchback', 'Coupe', 'Electric', 'Pickup'];
const FUEL_TYPES: FuelType[] = ['Petrol', 'Diesel', 'Hybrid', 'Electric'];
const TRANSMISSION_TYPES: TransmissionType[] = ['Automatic', 'Manual'];
const VEHICLE_STATUSES: VehicleStatus[] = ['Available', 'Reserved', 'Sold'];

interface VehicleFormState {
  id: string;
  make: string;
  model: string;
  trim: string;
  year: string;
  bodyType: BodyType;
  price: string;
  mileage: string;
  fuel: FuelType;
  transmission: TransmissionType;
  color: string;
  interiorColor: string;
  engine: string;
  horsepower: string;
  drivetrain: string;
  seats: string;
  acceleration: string;
  description: string;
  featuresText: string;
  featured: boolean;
  status: VehicleStatus;
  images: string[];
}

function suggestNextCarId(cars: Car[]): string {
  let maxNum = 0;
  for (const car of cars) {
    const match = car.id.match(/^AV-(\d+)$/i);
    if (match) {
      const n = Number(match[1]);
      if (Number.isFinite(n) && n > maxNum) maxNum = n;
    }
  }
  return `AV-${String(maxNum + 1).padStart(3, '0')}`;
}

function createEmptyVehicleForm(cars: Car[]): VehicleFormState {
  return {
    id: suggestNextCarId(cars),
    make: '',
    model: '',
    trim: '',
    year: String(new Date().getFullYear()),
    bodyType: 'SUV',
    price: '',
    mileage: '0',
    fuel: 'Petrol',
    transmission: 'Automatic',
    color: '',
    interiorColor: '',
    engine: '',
    horsepower: '',
    drivetrain: '',
    seats: '5',
    acceleration: '',
    description: '',
    featuresText: '',
    featured: false,
    status: 'Available',
    images: [],
  };
}

function mirrorInventoryToWebhook(action: 'upsert' | 'delete', car: Omit<StoredInventoryItem, 'updatedAt'>) {
  void fetch('/api/inventory-sync', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action, car }),
  }).catch(() => {
    // Non-blocking background mirror to Google Sheets via n8n
  });
}

function downloadCsv(filename: string, headers: string[], rows: string[][]) {
  const escape = (v: string) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const csv = [headers.map(escape).join(','), ...rows.map((r) => r.map(escape).join(','))].join(
    '\r\n',
  );
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function AdminPage() {
  usePageMeta(
    'Owner Inbox – AutoVista Motors',
    'View and manage real customer leads and test drive bookings saved in AutoVista Motors.',
  );

  const {
    allCars,
    hiddenSeedCars,
    overrides,
    inventoryMap,
    showroomInfo,
    isSeedVehicle,
    getPrimaryImage,
    getGalleryImages,
    getEffectiveStatus,
    getImageSourceLabel,
    setLocalOverride,
    removeLocalOverride,
    setLocalInventoryStatus,
    upsertLocalInventoryItem,
    removeLocalInventoryItem,
    setLocalShowroomInfo,
    refreshInventory,
  } = useVehicleMedia();
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [tab, setTab] = useState<'leads' | 'bookings' | 'photos' | 'showroom'>('leads');
  const [leads, setLeads] = useState<StoredLead[]>([]);
  const [bookings, setBookings] = useState<StoredBooking[]>([]);
  const [signingIn, setSigningIn] = useState(false);
  const [photoDrafts, setPhotoDrafts] = useState<Record<string, string>>({});
  const [savingCarId, setSavingCarId] = useState<string | null>(null);
  const [seedingInventory, setSeedingInventory] = useState(false);
  const [restoringHidden, setRestoringHidden] = useState(false);
  const [editorMode, setEditorMode] = useState<'closed' | 'create' | 'edit'>('closed');
  const [vehicleForm, setVehicleForm] = useState<VehicleFormState>(() =>
    createEmptyVehicleForm(SEED_CARS),
  );
  const [formError, setFormError] = useState<string | null>(null);
  const [savingVehicle, setSavingVehicle] = useState(false);
  const [aiLoadingMode, setAiLoadingMode] = useState<'full' | 'description' | 'features' | 'specs' | null>(null);
  const [cloudinaryConfigured, setCloudinaryConfigured] = useState<boolean | null>(null);
  const [geminiConfigured, setGeminiConfigured] = useState<boolean | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingCarId, setDeletingCarId] = useState<string | null>(null);
  const [infoForm, setInfoForm] = useState<Omit<StoredShowroomInfo, 'updatedAt'>>(showroomInfo);
  const [savingInfo, setSavingInfo] = useState(false);
  const [confirmDeleteLeadId, setConfirmDeleteLeadId] = useState<string | null>(null);
  const [confirmDeleteBookingId, setConfirmDeleteBookingId] = useState<string | null>(null);
  const [testingWebhook, setTestingWebhook] = useState(false);
  const [webhookStatus, setWebhookStatus] = useState<{
    configured: boolean;
    delivered: boolean;
    message: string;
  } | null>(null);
  const editorRef = useRef<HTMLFormElement | null>(null);

  useEffect(() => {
    setInfoForm(showroomInfo);
  }, [showroomInfo]);

  useEffect(() => {
    let active = true;
    fetch('/api/integrations/status')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { cloudinaryConfigured?: boolean; geminiConfigured?: boolean } | null) => {
        if (!active || !data) return;
        setCloudinaryConfigured(Boolean(data.cloudinaryConfigured));
        setGeminiConfigured(Boolean(data.geminiConfigured));
      })
      .catch(() => {
        if (active) {
          setCloudinaryConfigured(false);
          setGeminiConfigured(false);
        }
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
    });
    return unsub;
  }, []);

  const isOwner =
    Boolean(user) &&
    user?.emailVerified === true &&
    user?.email?.toLowerCase() === OWNER_EMAIL.toLowerCase();

  useEffect(() => {
    if (!authReady || !isOwner) {
      setLeads([]);
      setBookings([]);
      return;
    }

    const leadsQuery = query(collection(db, 'leads'), limit(100));
    const unsubLeads = onSnapshot(
      leadsQuery,
      (snap) => {
        const next: StoredLead[] = [];
        snap.forEach((d) => next.push(d.data() as StoredLead));
        next.sort((a, b) => (b.date + b.id).localeCompare(a.date + a.id));
        setLeads(next);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'leads'),
    );

    const bookingsQuery = query(collection(db, 'bookings'), limit(100));
    const unsubBookings = onSnapshot(
      bookingsQuery,
      (snap) => {
        const next: StoredBooking[] = [];
        snap.forEach((d) => next.push(d.data() as StoredBooking));
        next.sort((a, b) => (b.date + b.slot).localeCompare(a.date + a.slot));
        setBookings(next);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'bookings'),
    );

    return () => {
      unsubLeads();
      unsubBookings();
    };
  }, [authReady, isOwner]);

  const handleLogin = async () => {
    setSigningIn(true);
    try {
      await signInWithGoogle();
    } catch {
      toast.error('Google sign-in was cancelled or blocked.');
    } finally {
      setSigningIn(false);
    }
  };

  if (!authReady) {
    return (
      <div className="pt-36 pb-24 text-center text-sm text-zinc-400">
        Checking showroom session…
      </div>
    );
  }

  if (!user) {
    return (
      <div className="pt-36 pb-24 mx-auto max-w-md px-4">
        <div className="glass-panel rounded-2xl p-8 text-center space-y-5">
          <div className="mx-auto h-12 w-12 rounded-xl bg-[#E11D2E]/15 border border-[#E11D2E]/35 flex items-center justify-center">
            <Shield className="h-5 w-5 text-[#E11D2E]" aria-hidden="true" />
          </div>
          <div>
            <h1 className="font-display text-2xl font-bold text-white">Owner Inbox</h1>
            <p className="mt-2 text-sm text-zinc-400">
              Sign in with the authorized showroom Google account to view real customer leads and
              test drive bookings.
            </p>
          </div>
          <Button onClick={handleLogin} disabled={signingIn} className="w-full">
            {signingIn ? 'Signing in…' : 'Sign in with Google'}
          </Button>
        </div>
      </div>
    );
  }

  if (!isOwner) {
    return (
      <div className="pt-36 pb-24 mx-auto max-w-md px-4">
        <div className="glass-panel rounded-2xl p-8 text-center space-y-5">
          <h1 className="font-display text-2xl font-bold text-white">Access Restricted</h1>
          <p className="text-sm text-zinc-400">
            Signed in as <span className="text-white">{user.email}</span>. Customer inquiries and
            bookings are restricted to the verified showroom owner.
          </p>
          <Button variant="outline" onClick={() => signOutUser()} className="w-full">
            <LogOut className="h-4 w-4" aria-hidden="true" />
            Sign Out
          </Button>
        </div>
      </div>
    );
  }

  const exportLeadsCsv = () => {
    downloadCsv(
      'autovista-leads.csv',
      ['Date', 'Name', 'Phone', 'Email', 'InterestedCar', 'Budget', 'Notes', 'Status'],
      leads.map((l) => [l.date, l.name, l.phone, l.email, l.interestedCar, l.budget, l.notes, l.status]),
    );
  };

  const exportBookingsCsv = () => {
    downloadCsv(
      'autovista-bookings.csv',
      ['Id', 'CarId', 'Vehicle', 'Date', 'Slot', 'Name', 'Phone', 'Email', 'Notes', 'Status'],
      bookings.map((b) => [b.id, b.carId, b.carLabel, b.date, b.slot, b.name, b.phone, b.email, b.notes, b.status]),
    );
  };

  const availableVehiclesCount = allCars.filter((c) => getEffectiveStatus(c) === 'Available').length;
  const openLeadsCount = leads.filter((l) => l.status !== 'Closed').length;
  const confirmedBookingsCount = bookings.filter((b) => b.status === 'Confirmed').length;

  const jumpToAddVehicle = () => {
    setTab('photos');
    setFormError(null);
    setVehicleForm(createEmptyVehicleForm(allCars));
    setEditorMode('create');
    setTimeout(() => {
      editorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 60);
  };

  return (
    <div className="pt-28 pb-24 mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm font-medium text-[#E11D2E]">Live Cloud Database</p>
          <h1 className="mt-1 font-display text-3xl sm:text-4xl font-bold text-white">
            Admin Dashboard
          </h1>
          <p className="mt-1 text-sm text-zinc-400">
            Signed in as {user.email} · Manage cars, showroom info, leads, and bookings live
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <Button size="sm" onClick={jumpToAddVehicle} className="whitespace-nowrap">
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            Add New Car
          </Button>
          {tab !== 'photos' && tab !== 'showroom' && (
            <Button
              variant="outline"
              size="sm"
              onClick={tab === 'leads' ? exportLeadsCsv : exportBookingsCsv}
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              Export CSV
            </Button>
          )}
          <Button variant="ghost" size="sm" onClick={() => signOutUser()}>
            <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
            Sign Out
          </Button>
        </div>
      </div>

      {/* Live Firestore KPI Summary */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <button
          type="button"
          onClick={() => setTab('photos')}
          className="glass-panel rounded-xl p-4 text-left hover:border-white/25 transition-colors cursor-pointer min-w-0"
        >
          <p className="text-xs text-zinc-400 truncate">Total Vehicles</p>
          <p className="mt-1.5 font-display text-2xl font-bold text-white tabular-nums">
            {allCars.length}
          </p>
        </button>
        <button
          type="button"
          onClick={() => setTab('photos')}
          className="glass-panel rounded-xl p-4 text-left hover:border-white/25 transition-colors cursor-pointer min-w-0"
        >
          <p className="text-xs text-zinc-400 truncate">Available Now</p>
          <p className="mt-1.5 font-display text-2xl font-bold text-white tabular-nums">
            {availableVehiclesCount}
          </p>
        </button>
        <button
          type="button"
          onClick={() => setTab('leads')}
          className="glass-panel rounded-xl p-4 text-left hover:border-white/25 transition-colors cursor-pointer min-w-0"
        >
          <p className="text-xs text-zinc-400 truncate">Open Leads</p>
          <p className="mt-1.5 font-display text-2xl font-bold text-white tabular-nums">
            {openLeadsCount}
          </p>
        </button>
        <button
          type="button"
          onClick={() => setTab('bookings')}
          className="glass-panel rounded-xl p-4 text-left hover:border-white/25 transition-colors cursor-pointer min-w-0"
        >
          <p className="text-xs text-zinc-400 truncate">Confirmed Bookings</p>
          <p className="mt-1.5 font-display text-2xl font-bold text-white tabular-nums">
            {confirmedBookingsCount}
          </p>
        </button>
      </div>

      {/* Tabs */}
      <div className="flex sm:inline-flex items-center gap-1.5 p-1 rounded-xl bg-white/[0.04] border border-white/[0.08] overflow-x-auto no-scrollbar max-w-full">
        <button
          type="button"
          onClick={() => setTab('leads')}
          className={`h-10 px-4 rounded-lg text-sm font-medium tabular-nums transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
            tab === 'leads' ? 'bg-[#E11D2E] text-white' : 'text-zinc-400 hover:text-white'
          }`}
        >
          Leads ({leads.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('bookings')}
          className={`h-10 px-4 rounded-lg text-sm font-medium tabular-nums transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
            tab === 'bookings' ? 'bg-[#E11D2E] text-white' : 'text-zinc-400 hover:text-white'
          }`}
        >
          Bookings ({bookings.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('photos')}
          className={`inline-flex items-center gap-2 h-10 px-4 rounded-lg text-sm font-medium tabular-nums transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
            tab === 'photos' ? 'bg-[#E11D2E] text-white' : 'text-zinc-400 hover:text-white'
          }`}
        >
          <ImageIcon className="h-3.5 w-3.5" aria-hidden="true" />
          Photos & Stock ({allCars.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('showroom')}
          className={`inline-flex items-center gap-2 h-10 px-4 rounded-lg text-sm font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
            tab === 'showroom' ? 'bg-[#E11D2E] text-white' : 'text-zinc-400 hover:text-white'
          }`}
        >
          <Building2 className="h-3.5 w-3.5" aria-hidden="true" />
          Showroom Info
        </button>
      </div>

      {/* Leads Table */}
      {tab === 'leads' && (
        <div className="glass-panel rounded-2xl overflow-hidden">
          {leads.length === 0 ? (
            <p className="p-12 text-center text-sm text-zinc-400">
              No inquiries submitted yet. Any message sent via the Contact page will appear here
              instantly.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[900px] text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-white/[0.08] text-xs text-zinc-400">
                    <th className="p-4 font-medium">Date</th>
                    <th className="p-4 font-medium">Name</th>
                    <th className="p-4 font-medium">Phone</th>
                    <th className="p-4 font-medium">Email</th>
                    <th className="p-4 font-medium">Interested Car</th>
                    <th className="p-4 font-medium">Budget</th>
                    <th className="p-4 font-medium">Notes</th>
                    <th className="p-4 font-medium">Status</th>
                    <th className="p-4 font-medium text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06]">
                  {leads.map((lead) => (
                    <tr key={lead.id} className="hover:bg-white/[0.02] align-top">
                      <td className="p-4 tabular-nums text-zinc-400 whitespace-nowrap">
                        {lead.date}
                      </td>
                      <td className="p-4 font-medium text-white whitespace-nowrap">{lead.name}</td>
                      <td className="p-4 tabular-nums text-zinc-300 whitespace-nowrap">
                        {lead.phone || '—'}
                      </td>
                      <td className="p-4 text-zinc-300">{lead.email}</td>
                      <td className="p-4 text-zinc-300">{lead.interestedCar || '—'}</td>
                      <td className="p-4 tabular-nums text-zinc-300 whitespace-nowrap">
                        {lead.budget || '—'}
                      </td>
                      <td className="p-4 text-zinc-400 max-w-xs">{lead.notes}</td>
                      <td className="p-4">
                        <select
                          aria-label={`Status for ${lead.name}`}
                          value={lead.status}
                          onChange={async (e) => {
                            try {
                              await updateLeadStatus(
                                lead.id,
                                e.target.value as StoredLead['status'],
                              );
                              toast.success('Lead status updated');
                            } catch {
                              toast.error('Could not update status');
                            }
                          }}
                          className="h-8 rounded-md bg-[#0E0E14] border border-white/15 px-2 text-xs text-white cursor-pointer"
                        >
                          <option value="New">New</option>
                          <option value="Contacted">Contacted</option>
                          <option value="Closed">Closed</option>
                        </select>
                      </td>
                      <td className="p-4 text-right whitespace-nowrap">
                        {confirmDeleteLeadId === lead.id ? (
                          <div className="inline-flex items-center gap-1.5">
                            <Button
                              size="sm"
                              onClick={async () => {
                                try {
                                  await deleteLead(lead.id);
                                  setConfirmDeleteLeadId(null);
                                  toast.success('Lead removed');
                                } catch {
                                  toast.error('Could not delete lead');
                                }
                              }}
                              className="h-7 px-2 text-xs bg-red-600 hover:bg-red-500 text-white"
                            >
                              Delete
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => setConfirmDeleteLeadId(null)}
                              className="h-7 px-2 text-xs"
                            >
                              Cancel
                            </Button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            aria-label={`Delete lead ${lead.name}`}
                            onClick={() => setConfirmDeleteLeadId(lead.id)}
                            className="inline-flex h-8 w-8 items-center justify-center rounded-md text-zinc-500 hover:text-red-400 hover:bg-white/[0.05] cursor-pointer transition-colors"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Bookings Table */}
      {tab === 'bookings' && (
        <div className="glass-panel rounded-2xl overflow-hidden">
          {bookings.length === 0 ? (
            <p className="p-12 text-center text-sm text-zinc-400">
              No test drive bookings yet. Reservations submitted via Book a Test Drive will appear
              here in real time.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[960px] text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-white/[0.08] text-xs text-zinc-400">
                    <th className="p-4 font-medium">Date</th>
                    <th className="p-4 font-medium">Slot</th>
                    <th className="p-4 font-medium">Car ID</th>
                    <th className="p-4 font-medium">Vehicle</th>
                    <th className="p-4 font-medium">Name</th>
                    <th className="p-4 font-medium">Phone</th>
                    <th className="p-4 font-medium">Email</th>
                    <th className="p-4 font-medium">Notes</th>
                    <th className="p-4 font-medium">Status</th>
                    <th className="p-4 font-medium text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06]">
                  {bookings.map((b) => (
                    <tr key={b.id} className="hover:bg-white/[0.02] align-top">
                      <td className="p-4 tabular-nums text-zinc-300 whitespace-nowrap">{b.date}</td>
                      <td className="p-4 tabular-nums text-white font-medium whitespace-nowrap">
                        {b.slot}
                      </td>
                      <td className="p-4 tabular-nums text-zinc-400 whitespace-nowrap">
                        {b.carId}
                      </td>
                      <td className="p-4 text-zinc-300">{b.carLabel}</td>
                      <td className="p-4 font-medium text-white whitespace-nowrap">{b.name}</td>
                      <td className="p-4 tabular-nums text-zinc-300 whitespace-nowrap">
                        {b.phone}
                      </td>
                      <td className="p-4 text-zinc-300">{b.email}</td>
                      <td className="p-4 text-zinc-400 max-w-xs">{b.notes || '—'}</td>
                      <td className="p-4">
                        <select
                          aria-label={`Status for ${b.id}`}
                          value={b.status}
                          onChange={async (e) => {
                            const nextStatus = e.target.value as StoredBooking['status'];
                            try {
                              await updateBookingStatus(b.id, nextStatus);
                              if (nextStatus === 'Cancelled' && b.slotKey) {
                                await releaseBookedSlot(b.slotKey).catch(() => {});
                                toast.success('Booking cancelled & time slot reopened');
                              } else {
                                toast.success('Booking status updated');
                              }
                            } catch {
                              toast.error('Could not update status');
                            }
                          }}
                          className="h-8 rounded-md bg-[#0E0E14] border border-white/15 px-2 text-xs text-white cursor-pointer"
                        >
                          <option value="Confirmed">Confirmed</option>
                          <option value="Completed">Completed</option>
                          <option value="Cancelled">Cancelled</option>
                        </select>
                      </td>
                      <td className="p-4 text-right whitespace-nowrap">
                        {confirmDeleteBookingId === b.id ? (
                          <div className="inline-flex items-center gap-1.5">
                            <Button
                              size="sm"
                              onClick={async () => {
                                try {
                                  await deleteBookingAndReleaseSlot(b.id, b.slotKey);
                                  setConfirmDeleteBookingId(null);
                                  toast.success('Booking deleted & time slot reopened');
                                } catch {
                                  toast.error('Could not delete booking');
                                }
                              }}
                              className="h-7 px-2 text-xs bg-red-600 hover:bg-red-500 text-white"
                            >
                              Delete
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => setConfirmDeleteBookingId(null)}
                              className="h-7 px-2 text-xs"
                            >
                              Cancel
                            </Button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            aria-label={`Delete booking ${b.id}`}
                            onClick={() => setConfirmDeleteBookingId(b.id)}
                            className="inline-flex h-8 w-8 items-center justify-center rounded-md text-zinc-500 hover:text-red-400 hover:bg-white/[0.05] cursor-pointer transition-colors"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
      {/* Vehicle Photos & Firestore Stock Manager */}
      {tab === 'photos' && (() => {
        const openCreateForm = () => {
          setFormError(null);
          setVehicleForm(createEmptyVehicleForm([...allCars, ...hiddenSeedCars]));
          setEditorMode('create');
          requestAnimationFrame(() => {
            editorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
          });
        };

        const openEditForm = (car: Car) => {
          const live = inventoryMap[car.id];
          setFormError(null);
          setVehicleForm({
            id: car.id,
            make: live?.make ?? car.make,
            model: live?.model ?? car.model,
            trim: live?.trim ?? car.trim,
            year: String(live?.year ?? car.year),
            bodyType: live?.bodyType ?? car.bodyType,
            price: String(live?.price ?? car.price),
            mileage: String(live?.mileage ?? car.mileage),
            fuel: live?.fuel ?? car.fuel,
            transmission: live?.transmission ?? car.transmission,
            color: live?.color ?? car.color,
            interiorColor: live?.interiorColor ?? car.interiorColor,
            engine: live?.engine ?? car.engine,
            horsepower: String(live?.horsepower ?? car.horsepower ?? ''),
            drivetrain: live?.drivetrain ?? car.drivetrain,
            seats: String(live?.seats ?? car.seats ?? 5),
            acceleration: live?.acceleration ?? car.acceleration,
            description: live?.description ?? car.description,
            featuresText: (live?.features ?? car.features ?? []).join('\n'),
            featured: Boolean(live?.featured ?? car.featured),
            status: live?.status ?? getEffectiveStatus(car),
            images: getGalleryImages(car),
          });
          setEditorMode('edit');
          requestAnimationFrame(() => {
            editorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
          });
        };

        const openDuplicateForm = (car: Car) => {
          setFormError(null);
          const nextId = suggestNextCarId([...allCars, ...hiddenSeedCars]);
          setVehicleForm({
            id: nextId,
            make: car.make,
            model: car.model,
            trim: car.trim,
            year: String(car.year),
            bodyType: car.bodyType,
            price: String(car.price),
            mileage: String(car.mileage),
            fuel: car.fuel,
            transmission: car.transmission,
            color: car.color,
            interiorColor: car.interiorColor,
            engine: car.engine,
            horsepower: String(car.horsepower ?? ''),
            drivetrain: car.drivetrain,
            seats: String(car.seats ?? 5),
            acceleration: car.acceleration,
            description: car.description,
            featuresText: (car.features ?? []).join('\n'),
            featured: false,
            status: 'Available',
            images: getGalleryImages(car),
          });
          setEditorMode('create');
          toast.info(`Duplicated into new draft ${nextId}`);
          requestAnimationFrame(() => {
            editorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
          });
        };

        const callAiSuggest = async (mode: 'full' | 'description' | 'features' | 'specs') => {
          setFormError(null);
          const make = vehicleForm.make.trim();
          const model = vehicleForm.model.trim();
          if (!make || !model) {
            setFormError('Enter Make and Model first so AI can suggest accurate details.');
            toast.error('Enter Make and Model first');
            return;
          }
          setAiLoadingMode(mode);
          try {
            const res = await fetch('/api/ai/suggest-car', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                mode,
                make,
                model,
                year: vehicleForm.year ? Number(vehicleForm.year) : undefined,
                bodyType: vehicleForm.bodyType,
                fuel: vehicleForm.fuel,
                transmission: vehicleForm.transmission,
                color: vehicleForm.color,
                mileage: vehicleForm.mileage ? Number(vehicleForm.mileage) : undefined,
                price: vehicleForm.price ? Number(vehicleForm.price) : undefined,
                trim: vehicleForm.trim,
              }),
            });
            const json = (await res.json()) as {
              error?: string;
              suggestion?: {
                trim?: string;
                bodyType?: BodyType;
                fuel?: FuelType;
                transmission?: TransmissionType;
                engine?: string;
                horsepower?: number;
                drivetrain?: string;
                seats?: number;
                acceleration?: string;
                interiorColor?: string;
                suggestedPrice?: number;
                description?: string;
                features?: string[];
              };
            };
            if (!res.ok || !json.suggestion) {
              throw new Error(json.error || 'Could not generate AI suggestions.');
            }
            const s = json.suggestion;
            setVehicleForm((prev) => ({
              ...prev,
              ...(mode === 'full' || mode === 'specs'
                ? {
                    trim: s.trim || prev.trim,
                    bodyType: BODY_TYPES.includes(s.bodyType as BodyType)
                      ? (s.bodyType as BodyType)
                      : prev.bodyType,
                    fuel: FUEL_TYPES.includes(s.fuel as FuelType)
                      ? (s.fuel as FuelType)
                      : prev.fuel,
                    transmission: TRANSMISSION_TYPES.includes(s.transmission as TransmissionType)
                      ? (s.transmission as TransmissionType)
                      : prev.transmission,
                    engine: s.engine || prev.engine,
                    horsepower:
                      typeof s.horsepower === 'number' && s.horsepower > 0
                        ? String(Math.round(s.horsepower))
                        : prev.horsepower,
                    drivetrain: s.drivetrain || prev.drivetrain,
                    seats:
                      typeof s.seats === 'number' && s.seats >= 1
                        ? String(Math.round(s.seats))
                        : prev.seats,
                    acceleration: s.acceleration || prev.acceleration,
                    interiorColor: s.interiorColor || prev.interiorColor,
                    price:
                      !prev.price.trim() &&
                      typeof s.suggestedPrice === 'number' &&
                      s.suggestedPrice > 0
                        ? String(Math.round(s.suggestedPrice))
                        : prev.price,
                  }
                : {}),
              ...(mode === 'full' || mode === 'description'
                ? { description: s.description || prev.description }
                : {}),
              ...(mode === 'full' || mode === 'features'
                ? {
                    featuresText:
                      Array.isArray(s.features) && s.features.length > 0
                        ? s.features.join('\n')
                        : prev.featuresText,
                  }
                : {}),
            }));
            toast.success(
              mode === 'full'
                ? 'AI filled specs, description, and features'
                : mode === 'description'
                  ? 'AI generated showroom description'
                  : mode === 'features'
                    ? 'AI suggested key features'
                    : 'AI filled technical specifications',
            );
          } catch (err) {
            const msg = err instanceof Error ? err.message : 'AI suggestion failed.';
            setFormError(msg);
            toast.error(msg);
          } finally {
            setAiLoadingMode(null);
          }
        };

        const handleSaveVehicle = async (e: React.FormEvent) => {
          e.preventDefault();
          setFormError(null);

          const cleanId = vehicleForm.id.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
          const cleanMake = vehicleForm.make.trim();
          const cleanModel = vehicleForm.model.trim();
          const cleanColor = vehicleForm.color.trim();
          const cleanImages = vehicleForm.images
            .map((u) => u.trim())
            .filter((u) => u && isValidCarImageUrl(u))
            .slice(0, 6);
          const primaryImage = cleanImages[0] ?? '';
          const yearNum = Number(vehicleForm.year);
          const priceNum = Number(vehicleForm.price);
          const mileageNum = Number(vehicleForm.mileage);
          const hpNum = vehicleForm.horsepower.trim() ? Number(vehicleForm.horsepower) : undefined;
          const seatsNum = vehicleForm.seats.trim() ? Number(vehicleForm.seats) : undefined;
          const featuresArr = vehicleForm.featuresText
            .split('\n')
            .map((f) => f.trim())
            .filter(Boolean)
            .slice(0, 12);

          if (cleanId.length < 2 || cleanId.length > 32) {
            setFormError('Car ID must be 2–32 characters (letters, numbers, hyphen).');
            return;
          }
          if (editorMode === 'create' && allCars.some((c) => c.id.toUpperCase() === cleanId)) {
            setFormError(`Car ID "${cleanId}" already exists. Use Edit on that card or pick another ID.`);
            return;
          }
          if (!cleanMake || !cleanModel || !cleanColor) {
            setFormError('Make, Model, and Color are required.');
            return;
          }
          if (!Number.isInteger(yearNum) || yearNum < 1990 || yearNum > 2035) {
            setFormError('Year must be a whole number between 1990 and 2035.');
            return;
          }
          if (!Number.isFinite(priceNum) || priceNum < 0 || vehicleForm.price.trim() === '') {
            setFormError('Price must be 0 or higher.');
            return;
          }
          if (!Number.isFinite(mileageNum) || mileageNum < 0 || vehicleForm.mileage.trim() === '') {
            setFormError('Mileage must be 0 or higher.');
            return;
          }

          setSavingVehicle(true);
          try {
            const saved = await saveInventoryVehicle({
              id: cleanId,
              make: cleanMake,
              model: cleanModel,
              trim: vehicleForm.trim.trim() || undefined,
              year: yearNum,
              bodyType: vehicleForm.bodyType,
              price: priceNum,
              mileage: mileageNum,
              fuel: vehicleForm.fuel,
              transmission: vehicleForm.transmission,
              color: cleanColor,
              interiorColor: vehicleForm.interiorColor.trim() || undefined,
              engine: vehicleForm.engine.trim() || undefined,
              horsepower: hpNum !== undefined && Number.isFinite(hpNum) ? hpNum : undefined,
              drivetrain: vehicleForm.drivetrain.trim() || undefined,
              seats: seatsNum !== undefined && Number.isFinite(seatsNum) ? seatsNum : undefined,
              acceleration: vehicleForm.acceleration.trim() || undefined,
              description: vehicleForm.description.trim() || undefined,
              features: featuresArr.length > 0 ? featuresArr : undefined,
              featured: vehicleForm.featured,
              hidden: false,
              status: vehicleForm.status,
              imageUrl: primaryImage,
              images: cleanImages,
            });
            upsertLocalInventoryItem(saved);

            if (primaryImage) {
              if (overrides[cleanId] !== primaryImage) {
                try {
                  const savedUrl = await saveCarImageOverride(cleanId, primaryImage);
                  setLocalOverride(cleanId, savedUrl);
                  setPhotoDrafts((prev) => ({ ...prev, [cleanId]: savedUrl }));
                } catch {
                  // inventory document already holds imageUrl & images
                }
              }
            } else if (overrides[cleanId]) {
              try {
                await deleteCarImageOverride(cleanId);
                removeLocalOverride(cleanId);
                setPhotoDrafts((prev) => {
                  const next = { ...prev };
                  delete next[cleanId];
                  return next;
                });
              } catch {
                // non-blocking cleanup
              }
            }

            mirrorInventoryToWebhook('upsert', saved);
            toast.success(
              editorMode === 'create'
                ? `Added ${saved.id} (${saved.year} ${saved.make} ${saved.model})`
                : `Updated ${saved.id} (${saved.year} ${saved.make} ${saved.model})`,
            );
            setEditorMode('closed');
          } catch (err) {
            setFormError(err instanceof Error ? err.message : 'Could not save vehicle to Firestore.');
          } finally {
            setSavingVehicle(false);
          }
        };

        const handleDeleteVehicle = async (car: Car) => {
          setDeletingCarId(car.id);
          try {
            if (isSeedVehicle(car.id)) {
              const live = inventoryMap[car.id];
              const hiddenItem = await saveInventoryVehicle({
                id: car.id,
                make: live?.make ?? car.make,
                model: live?.model ?? car.model,
                year: live?.year ?? car.year,
                bodyType: live?.bodyType ?? car.bodyType,
                price: live?.price ?? car.price,
                mileage: live?.mileage ?? car.mileage,
                fuel: live?.fuel ?? car.fuel,
                transmission: live?.transmission ?? car.transmission,
                color: live?.color ?? car.color,
                status: live?.status ?? getEffectiveStatus(car),
                imageUrl: live?.imageUrl ?? overrides[car.id] ?? car.images[0] ?? '',
                images: live?.images ?? getGalleryImages(car),
                hidden: true,
              });
              upsertLocalInventoryItem(hiddenItem);
              mirrorInventoryToWebhook('delete', hiddenItem);
            } else {
              await deleteInventoryVehicle(car.id);
              removeLocalInventoryItem(car.id);
              if (overrides[car.id]) {
                try {
                  await deleteCarImageOverride(car.id);
                  removeLocalOverride(car.id);
                } catch {
                  // non-blocking override cleanup
                }
              }
              mirrorInventoryToWebhook('delete', {
                id: car.id,
                make: car.make,
                model: car.model,
                year: car.year,
                bodyType: car.bodyType,
                price: car.price,
                mileage: car.mileage,
                fuel: car.fuel,
                transmission: car.transmission,
                color: car.color,
                status: getEffectiveStatus(car),
                imageUrl: overrides[car.id] || inventoryMap[car.id]?.imageUrl || '',
              });
            }
            setConfirmDeleteId(null);
            toast.success(`Removed ${car.id} (${car.make} ${car.model})`);
          } catch {
            toast.error('Could not remove vehicle from Firestore');
          } finally {
            setDeletingCarId(null);
          }
        };

        const handleRestoreHiddenSeeds = async () => {
          setRestoringHidden(true);
          try {
            const batchPayload = hiddenSeedCars.map((seed) => {
              const live = inventoryMap[seed.id];
              return {
                id: seed.id,
                make: live?.make ?? seed.make,
                model: live?.model ?? seed.model,
                year: live?.year ?? seed.year,
                bodyType: live?.bodyType ?? seed.bodyType,
                price: live?.price ?? seed.price,
                mileage: live?.mileage ?? seed.mileage,
                fuel: live?.fuel ?? seed.fuel,
                transmission: live?.transmission ?? seed.transmission,
                color: live?.color ?? seed.color,
                status: live?.status ?? seed.status,
                imageUrl: live?.imageUrl || seed.images[0] || '',
                images: live?.images && live.images.length > 0 ? live.images : seed.images,
                hidden: false,
              };
            });
            await seedInventoryToFirestore(batchPayload);
            await refreshInventory();
            toast.success(`Restored ${batchPayload.length} hidden default vehicle(s)`);
          } catch {
            toast.error('Could not restore hidden vehicles');
          } finally {
            setRestoringHidden(false);
          }
        };

        const syncedCount = Object.keys(inventoryMap).length;

        return (
          <div className="space-y-5">
            <div className="glass-panel rounded-xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div className="space-y-1">
                <h2 className="font-display text-base font-semibold text-white">
                  Live Firestore Inventory ({syncedCount} synced · {allCars.length} active)
                </h2>
                <p className="text-xs text-zinc-400 max-w-2xl">
                  Add, edit, duplicate, reorder up to 6 photos per car, or delete any vehicle. Use
                  AI Assist inside the form to auto-fill specs, descriptions, and features instantly.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                <Button size="sm" onClick={openCreateForm} className="whitespace-nowrap">
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  Add Vehicle
                </Button>
                {hiddenSeedCars.length > 0 && (
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={restoringHidden}
                    onClick={handleRestoreHiddenSeeds}
                    className="whitespace-nowrap"
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    {restoringHidden
                      ? 'Restoring…'
                      : `Restore Hidden (${hiddenSeedCars.length})`}
                  </Button>
                )}
                <Button
                  variant="outline"
                  size="sm"
                  disabled={seedingInventory}
                  onClick={async () => {
                    setSeedingInventory(true);
                    try {
                      const seedPayload = allCars
                        .filter((c) => isSeedVehicle(c.id))
                        .map((c) => ({
                          id: c.id,
                          make: c.make,
                          model: c.model,
                          trim: c.trim,
                          year: c.year,
                          bodyType: c.bodyType,
                          price: c.price,
                          mileage: c.mileage,
                          fuel: c.fuel,
                          transmission: c.transmission,
                          color: c.color,
                          interiorColor: c.interiorColor,
                          engine: c.engine,
                          horsepower: c.horsepower,
                          drivetrain: c.drivetrain,
                          seats: c.seats,
                          acceleration: c.acceleration,
                          description: c.description,
                          features: c.features,
                          featured: c.featured,
                          hidden: false,
                          status: getEffectiveStatus(c),
                          imageUrl: overrides[c.id] || inventoryMap[c.id]?.imageUrl || c.images[0] || '',
                          images: getGalleryImages(c),
                        }));
                      const count = await seedInventoryToFirestore(seedPayload);
                      await refreshInventory();
                      toast.success(`Synced ${count} cars to Firestore inventory`);
                    } catch {
                      toast.error('Could not sync inventory to Firestore');
                    } finally {
                      setSeedingInventory(false);
                    }
                  }}
                  className="whitespace-nowrap"
                >
                  <Database className="h-3.5 w-3.5" aria-hidden="true" />
                  {seedingInventory ? 'Syncing…' : `Sync ${allCars.filter((c) => isSeedVehicle(c.id)).length} Cars`}
                </Button>
              </div>
            </div>

            {editorMode !== 'closed' && (
              <form
                ref={editorRef}
                onSubmit={handleSaveVehicle}
                className="glass-panel rounded-xl p-5 sm:p-6 space-y-6 border border-[#E11D2E]/35"
              >
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <p className="text-xs font-medium text-[#E11D2E]">
                      {editorMode === 'create' ? 'New Showroom Listing' : 'Edit Vehicle'}
                    </p>
                    <h3 className="mt-0.5 font-display text-lg font-semibold text-white">
                      {editorMode === 'create'
                        ? 'Add Vehicle to Live Inventory'
                        : `Update ${vehicleForm.id}`}
                    </h3>
                  </div>
                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={aiLoadingMode !== null}
                      onClick={() => void callAiSuggest('full')}
                      className="h-9 px-3 text-xs border-[#E11D2E]/40 text-white hover:bg-[#E11D2E]/15"
                    >
                      {aiLoadingMode === 'full' ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin text-[#E11D2E]" aria-hidden="true" />
                      ) : (
                        <Sparkles className="h-3.5 w-3.5 text-[#E11D2E]" aria-hidden="true" />
                      )}
                      {aiLoadingMode === 'full' ? 'Generating…' : 'AI Auto-Fill All'}
                    </Button>
                    <button
                      type="button"
                      aria-label="Close vehicle form"
                      onClick={() => {
                        setEditorMode('closed');
                        setFormError(null);
                      }}
                      className="h-9 w-9 rounded-lg border border-white/10 text-zinc-400 hover:text-white hover:border-white/25 flex items-center justify-center cursor-pointer transition-colors"
                    >
                      <X className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                </div>

                {geminiConfigured === false && (
                  <p className="text-xs text-zinc-400 bg-white/[0.03] border border-white/[0.08] rounded-lg px-3 py-2">
                    AI suggestions require <strong className="text-zinc-200">GEMINI_API_KEY</strong> in{' '}
                    <strong className="text-zinc-200">Settings &gt; Secrets</strong>. Manual entry works anytime.
                  </p>
                )}

                {formError && (
                  <p className="text-xs text-red-400 bg-red-500/10 border border-red-500/25 rounded-lg px-3 py-2">
                    {formError}
                  </p>
                )}

                {/* Core Listing Fields */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  <div className="space-y-1.5">
                    <Label htmlFor="veh-id">Car ID</Label>
                    <Input
                      id="veh-id"
                      value={vehicleForm.id}
                      disabled={editorMode === 'edit'}
                      onChange={(e) =>
                        setVehicleForm((prev) => ({ ...prev, id: e.target.value.toUpperCase() }))
                      }
                      placeholder="AV-021"
                      className="tabular-nums"
                      required
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="veh-make">Make</Label>
                    <Input
                      id="veh-make"
                      value={vehicleForm.make}
                      onChange={(e) =>
                        setVehicleForm((prev) => ({ ...prev, make: e.target.value }))
                      }
                      placeholder="Porsche"
                      required
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="veh-model">Model</Label>
                    <Input
                      id="veh-model"
                      value={vehicleForm.model}
                      onChange={(e) =>
                        setVehicleForm((prev) => ({ ...prev, model: e.target.value }))
                      }
                      placeholder="Macan S"
                      required
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="veh-year">Year</Label>
                    <Input
                      id="veh-year"
                      type="number"
                      min={1990}
                      max={2035}
                      value={vehicleForm.year}
                      onChange={(e) =>
                        setVehicleForm((prev) => ({ ...prev, year: e.target.value }))
                      }
                      className="tabular-nums"
                      required
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="veh-trim">Trim / Variant</Label>
                    <Input
                      id="veh-trim"
                      value={vehicleForm.trim}
                      onChange={(e) =>
                        setVehicleForm((prev) => ({ ...prev, trim: e.target.value }))
                      }
                      placeholder="M Sport / Touring"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="veh-body">Body Type</Label>
                    <Select
                      id="veh-body"
                      value={vehicleForm.bodyType}
                      onChange={(e) =>
                        setVehicleForm((prev) => ({
                          ...prev,
                          bodyType: e.target.value as BodyType,
                        }))
                      }
                    >
                      {BODY_TYPES.map((bt) => (
                        <option key={bt} value={bt}>
                          {bt}
                        </option>
                      ))}
                    </Select>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="veh-price">Price (USD)</Label>
                    <Input
                      id="veh-price"
                      type="number"
                      min={0}
                      step="any"
                      value={vehicleForm.price}
                      onChange={(e) =>
                        setVehicleForm((prev) => ({ ...prev, price: e.target.value }))
                      }
                      placeholder="48500"
                      className="tabular-nums"
                      required
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="veh-mileage">Mileage (mi)</Label>
                    <Input
                      id="veh-mileage"
                      type="number"
                      min={0}
                      step="any"
                      value={vehicleForm.mileage}
                      onChange={(e) =>
                        setVehicleForm((prev) => ({ ...prev, mileage: e.target.value }))
                      }
                      placeholder="12400"
                      className="tabular-nums"
                      required
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="veh-fuel">Fuel</Label>
                    <Select
                      id="veh-fuel"
                      value={vehicleForm.fuel}
                      onChange={(e) =>
                        setVehicleForm((prev) => ({ ...prev, fuel: e.target.value as FuelType }))
                      }
                    >
                      {FUEL_TYPES.map((ft) => (
                        <option key={ft} value={ft}>
                          {ft}
                        </option>
                      ))}
                    </Select>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="veh-transmission">Transmission</Label>
                    <Select
                      id="veh-transmission"
                      value={vehicleForm.transmission}
                      onChange={(e) =>
                        setVehicleForm((prev) => ({
                          ...prev,
                          transmission: e.target.value as TransmissionType,
                        }))
                      }
                    >
                      {TRANSMISSION_TYPES.map((tt) => (
                        <option key={tt} value={tt}>
                          {tt}
                        </option>
                      ))}
                    </Select>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="veh-color">Exterior Color</Label>
                    <Input
                      id="veh-color"
                      value={vehicleForm.color}
                      onChange={(e) =>
                        setVehicleForm((prev) => ({ ...prev, color: e.target.value }))
                      }
                      placeholder="Midnight Black"
                      required
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="veh-status">Status</Label>
                    <Select
                      id="veh-status"
                      value={vehicleForm.status}
                      onChange={(e) =>
                        setVehicleForm((prev) => ({
                          ...prev,
                          status: e.target.value as VehicleStatus,
                        }))
                      }
                    >
                      {VEHICLE_STATUSES.map((st) => (
                        <option key={st} value={st}>
                          {st}
                        </option>
                      ))}
                    </Select>
                  </div>
                </div>

                {/* Drag-and-Drop Multi-Image Gallery Manager (Max 6) */}
                <GalleryManager
                  carId={vehicleForm.id || 'NEW'}
                  images={vehicleForm.images}
                  onChange={(nextImages) =>
                    setVehicleForm((prev) => ({ ...prev, images: nextImages }))
                  }
                  cloudinaryConfigured={cloudinaryConfigured}
                />

                {/* Technical Specifications */}
                <div className="space-y-3 pt-2 border-t border-white/[0.08]">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h4 className="font-display text-sm font-semibold text-white">
                      Specifications
                    </h4>
                    <button
                      type="button"
                      disabled={aiLoadingMode !== null}
                      onClick={() => void callAiSuggest('specs')}
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-[#E11D2E] hover:text-red-400 disabled:opacity-50 cursor-pointer transition-colors"
                    >
                      {aiLoadingMode === 'specs' ? (
                        <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                      ) : (
                        <Sparkles className="h-3 w-3" aria-hidden="true" />
                      )}
                      AI Fill Specs
                    </button>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                    <div className="space-y-1.5">
                      <Label htmlFor="veh-engine">Engine / Battery</Label>
                      <Input
                        id="veh-engine"
                        value={vehicleForm.engine}
                        onChange={(e) =>
                          setVehicleForm((prev) => ({ ...prev, engine: e.target.value }))
                        }
                        placeholder="2.0L Turbo I4 / 75 kWh Dual Motor"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="veh-hp">Horsepower</Label>
                      <Input
                        id="veh-hp"
                        type="number"
                        min={0}
                        max={3000}
                        value={vehicleForm.horsepower}
                        onChange={(e) =>
                          setVehicleForm((prev) => ({ ...prev, horsepower: e.target.value }))
                        }
                        placeholder="255"
                        className="tabular-nums"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="veh-drivetrain">Drivetrain</Label>
                      <Input
                        id="veh-drivetrain"
                        value={vehicleForm.drivetrain}
                        onChange={(e) =>
                          setVehicleForm((prev) => ({ ...prev, drivetrain: e.target.value }))
                        }
                        placeholder="All-Wheel Drive"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="veh-accel">0–60 mph</Label>
                      <Input
                        id="veh-accel"
                        value={vehicleForm.acceleration}
                        onChange={(e) =>
                          setVehicleForm((prev) => ({ ...prev, acceleration: e.target.value }))
                        }
                        placeholder="5.6s (0–60 mph)"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="veh-interior">Interior</Label>
                      <Input
                        id="veh-interior"
                        value={vehicleForm.interiorColor}
                        onChange={(e) =>
                          setVehicleForm((prev) => ({ ...prev, interiorColor: e.target.value }))
                        }
                        placeholder="Black Merino Leather"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="veh-seats">Seating Capacity</Label>
                      <Input
                        id="veh-seats"
                        type="number"
                        min={1}
                        max={12}
                        value={vehicleForm.seats}
                        onChange={(e) =>
                          setVehicleForm((prev) => ({ ...prev, seats: e.target.value }))
                        }
                        placeholder="5"
                        className="tabular-nums"
                      />
                    </div>
                  </div>
                </div>

                {/* Description & Features with inline AI generators */}
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-2 border-t border-white/[0.08]">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <Label htmlFor="veh-description">Showroom Description</Label>
                      <button
                        type="button"
                        disabled={aiLoadingMode !== null}
                        onClick={() => void callAiSuggest('description')}
                        className="inline-flex items-center gap-1.5 text-xs font-medium text-[#E11D2E] hover:text-red-400 disabled:opacity-50 cursor-pointer transition-colors"
                      >
                        {aiLoadingMode === 'description' ? (
                          <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                        ) : (
                          <Sparkles className="h-3 w-3" aria-hidden="true" />
                        )}
                        AI Write
                      </button>
                    </div>
                    <Textarea
                      id="veh-description"
                      rows={5}
                      value={vehicleForm.description}
                      onChange={(e) =>
                        setVehicleForm((prev) => ({ ...prev, description: e.target.value }))
                      }
                      placeholder="Write or click AI Write to generate a refined showroom description…"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <Label htmlFor="veh-features">Key Features (one per line, max 12)</Label>
                      <button
                        type="button"
                        disabled={aiLoadingMode !== null}
                        onClick={() => void callAiSuggest('features')}
                        className="inline-flex items-center gap-1.5 text-xs font-medium text-[#E11D2E] hover:text-red-400 disabled:opacity-50 cursor-pointer transition-colors"
                      >
                        {aiLoadingMode === 'features' ? (
                          <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                        ) : (
                          <Sparkles className="h-3 w-3" aria-hidden="true" />
                        )}
                        AI Suggest
                      </button>
                    </div>
                    <Textarea
                      id="veh-features"
                      rows={5}
                      value={vehicleForm.featuresText}
                      onChange={(e) =>
                        setVehicleForm((prev) => ({ ...prev, featuresText: e.target.value }))
                      }
                      placeholder={'Panoramic Glass Roof\n360° Surround Camera\nAdaptive Cruise Control'}
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-white/[0.08]">
                  <label className="inline-flex items-center gap-2 text-xs text-zinc-300 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={vehicleForm.featured}
                      onChange={(e) =>
                        setVehicleForm((prev) => ({ ...prev, featured: e.target.checked }))
                      }
                      className="h-4 w-4 rounded accent-[#E11D2E] cursor-pointer"
                    />
                    <span>Feature this vehicle on the homepage spotlight</span>
                  </label>
                  <div className="flex flex-wrap items-center gap-2.5">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setEditorMode('closed');
                        setFormError(null);
                      }}
                    >
                      Cancel
                    </Button>
                    <Button type="submit" size="sm" disabled={savingVehicle}>
                      {savingVehicle
                        ? 'Saving…'
                        : editorMode === 'create'
                          ? 'Save New Vehicle'
                          : 'Save Changes'}
                    </Button>
                  </div>
                </div>
              </form>
            )}

            <p className="text-sm text-zinc-400 max-w-3xl">
              Paste a direct <span className="text-zinc-200">https://</span> image URL for any
              vehicle to update its photo across Home, Inventory, Car Details, Compare, and Test
              Drive instantly. If a link fails to load, the showroom safely falls back to that car’s
              color-matched silhouette.
            </p>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {allCars.map((car) => {
                const savedCustom = overrides[car.id] ?? '';
                const draftValue = photoDrafts[car.id] ?? savedCustom;
                const trimmedDraft = draftValue.trim();
                const isValidDraft = trimmedDraft.length > 0 && isValidCarImageUrl(trimmedDraft);
                const previewSrc = isValidDraft ? trimmedDraft : getPrimaryImage(car);
                const sourceLabel = getImageSourceLabel(car);
                const galleryCount = getGalleryImages(car).length;
                const effectiveStatus = getEffectiveStatus(car);
                const isBusy = savingCarId === car.id || deletingCarId === car.id;
                const hasDirtyUrl = trimmedDraft !== savedCustom;
                const syncedInFirestore = Boolean(inventoryMap[car.id]);

                return (
                  <article
                    key={car.id}
                    className="glass-panel rounded-xl overflow-hidden flex flex-col"
                  >
                    <div className="relative aspect-[4/3] w-full bg-[#0E0E14] overflow-hidden">
                      <VehicleImage
                        src={previewSrc}
                        car={car}
                        alt={`${car.year} ${car.make} ${car.model}`}
                        className="w-full h-full"
                      />
                      <span className="absolute bottom-2.5 right-2.5 rounded bg-black/75 border border-white/15 backdrop-blur-sm px-2 py-0.5 text-[10px] font-medium text-white tabular-nums">
                        {galleryCount} {galleryCount === 1 ? 'photo' : 'photos'}
                      </span>
                    </div>

                    <div className="p-4 flex-1 flex flex-col gap-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-xs text-zinc-400 tabular-nums">
                            {car.id} · {car.year} · {sourceLabel}
                          </p>
                          <h2 className="mt-0.5 font-display text-base font-semibold text-white truncate">
                            {car.make} {car.model}
                          </h2>
                          <p className="mt-1 text-xs text-zinc-300 tabular-nums">
                            ${car.price.toLocaleString('en-US')} ·{' '}
                            {car.mileage.toLocaleString('en-US')} mi · {car.bodyType}
                          </p>
                          <p className="mt-1 inline-flex items-center gap-1.5 text-xs text-zinc-400">
                            <span
                              className="h-2.5 w-2.5 rounded-full border border-white/30 shrink-0"
                              style={{ backgroundColor: car.paintHex || '#71717A' }}
                              aria-hidden="true"
                            />
                            <span>{car.color}</span>
                          </p>
                        </div>
                        <select
                          aria-label={`Stock status for ${car.id}`}
                          disabled={!syncedInFirestore || isBusy}
                          value={effectiveStatus}
                          title={
                            syncedInFirestore
                              ? 'Update live stock status in Firestore'
                              : `Click Sync Cars to Firestore first`
                          }
                          onChange={async (e) => {
                            const nextStatus = e.target.value as VehicleStatus;
                            setSavingCarId(car.id);
                            try {
                              await updateInventoryVehicleStatus(car.id, nextStatus);
                              setLocalInventoryStatus(car.id, nextStatus);
                              const live = inventoryMap[car.id];
                              mirrorInventoryToWebhook('upsert', {
                                id: car.id,
                                make: live?.make ?? car.make,
                                model: live?.model ?? car.model,
                                year: live?.year ?? car.year,
                                bodyType: live?.bodyType ?? car.bodyType,
                                price: live?.price ?? car.price,
                                mileage: live?.mileage ?? car.mileage,
                                fuel: live?.fuel ?? car.fuel,
                                transmission: live?.transmission ?? car.transmission,
                                color: live?.color ?? car.color,
                                status: nextStatus,
                                imageUrl: overrides[car.id] || live?.imageUrl || car.images[0] || '',
                              });
                              toast.success(`${car.id} status set to ${nextStatus}`);
                            } catch {
                              toast.error('Could not update stock status');
                            } finally {
                              setSavingCarId(null);
                            }
                          }}
                          className="h-8 rounded-md bg-[#0E0E14] border border-white/15 px-2 text-xs text-white cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed shrink-0"
                        >
                          <option value="Available">Available</option>
                          <option value="Reserved">Reserved</option>
                          <option value="Sold">Sold</option>
                        </select>
                      </div>

                      <div className="mt-auto space-y-2.5">
                        <Input
                          type="url"
                          aria-label={`Cover Image URL for ${car.make} ${car.model}`}
                          placeholder="Quick cover URL: https://..."
                          value={draftValue}
                          onChange={(e) =>
                            setPhotoDrafts((prev) => ({ ...prev, [car.id]: e.target.value }))
                          }
                          className="h-10 text-xs"
                        />
                        {trimmedDraft.length > 0 && !isValidDraft && (
                          <p className="text-xs text-red-400">
                            Enter a valid https:// URL without spaces.
                          </p>
                        )}
                        <div className="flex items-center gap-2">
                          <Button
                            size="sm"
                            disabled={isBusy || !isValidDraft || !hasDirtyUrl}
                            onClick={async () => {
                              setSavingCarId(car.id);
                              try {
                                const saved = await saveCarImageOverride(car.id, trimmedDraft);
                                setLocalOverride(car.id, saved);
                                setPhotoDrafts((prev) => ({ ...prev, [car.id]: saved }));
                                const live = inventoryMap[car.id];
                                if (live) {
                                  const existingGallery = Array.isArray(live.images)
                                    ? live.images.filter((u) => u && u !== saved)
                                    : [];
                                  const updated = await saveInventoryVehicle({
                                    ...live,
                                    imageUrl: saved,
                                    images: [saved, ...existingGallery].slice(0, 6),
                                  });
                                  upsertLocalInventoryItem(updated);
                                  mirrorInventoryToWebhook('upsert', updated);
                                }
                                toast.success(`${car.make} ${car.model} cover photo updated`);
                              } catch (err) {
                                toast.error(
                                  err instanceof Error ? err.message : 'Could not save photo URL',
                                );
                              } finally {
                                setSavingCarId(null);
                              }
                            }}
                            className="flex-1 h-9 text-xs"
                          >
                            {savingCarId === car.id ? 'Saving…' : 'Save Cover'}
                          </Button>
                          {savedCustom && (
                            <Button
                              variant="outline"
                              size="sm"
                              disabled={isBusy}
                              aria-label={`Reset photo for ${car.make} ${car.model}`}
                              onClick={async () => {
                                setSavingCarId(car.id);
                                try {
                                  await deleteCarImageOverride(car.id);
                                  removeLocalOverride(car.id);
                                  setPhotoDrafts((prev) => {
                                    const next = { ...prev };
                                    delete next[car.id];
                                    return next;
                                  });
                                  const live = inventoryMap[car.id];
                                  if (live) {
                                    const seedMatch = isSeedVehicle(car.id)
                                      ? SEED_CARS.find((s) => s.id === car.id)
                                      : undefined;
                                    const fallbackGallery = seedMatch ? seedMatch.images : [];
                                    const updated = await saveInventoryVehicle({
                                      ...live,
                                      imageUrl: fallbackGallery[0] ?? '',
                                      images: fallbackGallery,
                                    });
                                    upsertLocalInventoryItem(updated);
                                    mirrorInventoryToWebhook('upsert', updated);
                                  }
                                  toast.success(`${car.make} ${car.model} reset to default`);
                                } catch {
                                  toast.error('Could not reset photo');
                                } finally {
                                  setSavingCarId(null);
                                }
                              }}
                              className="h-9 px-3 text-xs"
                            >
                              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                              Reset
                            </Button>
                          )}
                        </div>

                        <div className="flex items-center gap-1.5 pt-2 border-t border-white/[0.06]">
                          <Button
                            variant="outline"
                            size="sm"
                            disabled={isBusy}
                            onClick={() => openEditForm(car)}
                            className="flex-1 h-8 text-xs"
                          >
                            <Pencil className="h-3 w-3" aria-hidden="true" />
                            Edit &amp; Photos
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            disabled={isBusy}
                            aria-label={`Duplicate ${car.id}`}
                            title="Duplicate listing"
                            onClick={() => openDuplicateForm(car)}
                            className="h-8 px-2 text-xs text-zinc-400 hover:text-white"
                          >
                            <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                          </Button>
                          {confirmDeleteId !== car.id ? (
                            <Button
                              variant="ghost"
                              size="sm"
                              disabled={isBusy}
                              aria-label={`Delete ${car.id}`}
                              title="Delete vehicle"
                              onClick={() => setConfirmDeleteId(car.id)}
                              className="h-8 px-2 text-xs text-zinc-400 hover:text-red-400"
                            >
                              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                            </Button>
                          ) : (
                            <div className="flex items-center gap-1">
                              <Button
                                size="sm"
                                disabled={deletingCarId === car.id}
                                onClick={() => handleDeleteVehicle(car)}
                                className="h-8 px-2 text-xs bg-red-600 hover:bg-red-500 text-white"
                              >
                                {deletingCarId === car.id ? '…' : 'Delete'}
                              </Button>
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => setConfirmDeleteId(null)}
                                className="h-8 px-1.5 text-xs"
                              >
                                No
                              </Button>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          </div>
        );
      })()}

      {/* Showroom Info & Knowledge Base Editor */}
      {tab === 'showroom' && (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setSavingInfo(true);
            try {
              const saved = await saveShowroomInfo(infoForm);
              setLocalShowroomInfo(saved);
              void fetch('/api/showroom-info-sync', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(saved),
              }).catch(() => {
                // Non-blocking mirror to Google Sheets via n8n
              });
              toast.success('Showroom info saved to Firestore');
            } catch {
              toast.error('Could not save showroom info');
            } finally {
              setSavingInfo(false);
            }
          }}
          className="glass-panel rounded-2xl p-6 space-y-6 max-w-4xl"
        >
          <div className="space-y-1">
            <h2 className="font-display text-lg font-semibold text-white">
              Showroom Knowledge Base (`showroom_info/main`)
            </h2>
            <p className="text-xs text-zinc-400">
              Changes here update the Footer, Contact page, MCP Services page, Showroom Chatbot,
              and n8n <code className="text-zinc-200">get_showroom_info</code> tool immediately.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="si-name">Showroom Name</Label>
              <Input
                id="si-name"
                value={infoForm.name}
                onChange={(e) => setInfoForm((p) => ({ ...p, name: e.target.value }))}
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="si-email">Email</Label>
              <Input
                id="si-email"
                type="email"
                value={infoForm.email}
                onChange={(e) => setInfoForm((p) => ({ ...p, email: e.target.value }))}
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="si-phone">Phone</Label>
              <Input
                id="si-phone"
                value={infoForm.phone}
                onChange={(e) => setInfoForm((p) => ({ ...p, phone: e.target.value }))}
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="si-whatsapp">WhatsApp</Label>
              <Input
                id="si-whatsapp"
                value={infoForm.whatsapp}
                onChange={(e) => setInfoForm((p) => ({ ...p, whatsapp: e.target.value }))}
              />
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="si-address">Address</Label>
              <Input
                id="si-address"
                value={infoForm.address}
                onChange={(e) => setInfoForm((p) => ({ ...p, address: e.target.value }))}
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="si-hours-wk">Weekday / Saturday Hours</Label>
              <Input
                id="si-hours-wk"
                value={infoForm.hoursWeekday}
                onChange={(e) => setInfoForm((p) => ({ ...p, hoursWeekday: e.target.value }))}
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="si-hours-sun">Sunday Hours</Label>
              <Input
                id="si-hours-sun"
                value={infoForm.hoursSunday}
                onChange={(e) => setInfoForm((p) => ({ ...p, hoursSunday: e.target.value }))}
                required
              />
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="si-financing">Financing Summary</Label>
              <Textarea
                id="si-financing"
                rows={2}
                value={infoForm.financingSummary}
                onChange={(e) => setInfoForm((p) => ({ ...p, financingSummary: e.target.value }))}
              />
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="si-return">Return Guarantee Policy</Label>
              <Textarea
                id="si-return"
                rows={2}
                value={infoForm.returnPolicy}
                onChange={(e) => setInfoForm((p) => ({ ...p, returnPolicy: e.target.value }))}
              />
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="si-inspection">Inspection Summary</Label>
              <Textarea
                id="si-inspection"
                rows={2}
                value={infoForm.inspectionSummary}
                onChange={(e) => setInfoForm((p) => ({ ...p, inspectionSummary: e.target.value }))}
              />
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="si-delivery">Delivery & Trade-In Policy</Label>
              <Textarea
                id="si-delivery"
                rows={2}
                value={infoForm.deliveryPolicy}
                onChange={(e) => setInfoForm((p) => ({ ...p, deliveryPolicy: e.target.value }))}
              />
            </div>
          </div>

          <div className="flex justify-end pt-2 border-t border-white/[0.08]">
            <Button type="submit" disabled={savingInfo}>
              {savingInfo ? 'Saving…' : 'Save Showroom Info'}
            </Button>
          </div>
        </form>
      )}

      {tab === 'showroom' && (
        <div className="glass-panel rounded-2xl p-6 max-w-4xl space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <h2 className="font-display text-base font-semibold text-white flex items-center gap-2">
                <Webhook className="h-4 w-4 text-[#E11D2E]" aria-hidden="true" />
                n8n Workflow Connection Test
              </h2>
              <p className="text-xs text-zinc-400 max-w-xl">
                Sends a safe <code className="text-zinc-200">webhook_ping</code> test event to your
                configured <code className="text-zinc-200">N8N_WEBHOOK_URL</code> secret without
                adding fake rows to Google Sheets.
              </p>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={testingWebhook}
              onClick={async () => {
                setTestingWebhook(true);
                setWebhookStatus(null);
                try {
                  const res = await fetch('/api/integrations/test-webhook', { method: 'POST' });
                  const data = (await res.json()) as {
                    configured: boolean;
                    delivered: boolean;
                    message: string;
                  };
                  setWebhookStatus(data);
                  if (data.delivered) toast.success('n8n webhook ping delivered');
                } catch {
                  setWebhookStatus({
                    configured: false,
                    delivered: false,
                    message: 'Could not reach server endpoint.',
                  });
                } finally {
                  setTestingWebhook(false);
                }
              }}
              className="whitespace-nowrap shrink-0"
            >
              {testingWebhook ? 'Testing…' : 'Test n8n Webhook'}
            </Button>
          </div>
          {webhookStatus && (
            <p
              className={`text-xs rounded-lg px-3 py-2 border ${
                webhookStatus.delivered
                  ? 'text-emerald-300 bg-emerald-500/10 border-emerald-500/25'
                  : 'text-amber-300 bg-amber-500/10 border-amber-500/25'
              }`}
            >
              {webhookStatus.message}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
