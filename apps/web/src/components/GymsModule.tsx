'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { DICTIONARY, type Locale } from '@hkbarbell/i18n';
import {
  MapPin,
  ExternalLink,
  Search,
  Plus,
  X,
  Check,
  Star,
  ShieldCheck,
  Clock,
  Heart,
  MessageSquare,
  ArrowUpDown,
  Cloud,
  Map as MapIcon,
  List,
  Crosshair,
  Navigation,
  TrainFront,
} from 'lucide-react';
import { CHAIN_LABELS, HK_GYMS, type HkGym, type HkGymChain, type HkRegion } from '@/data/hkData';
import {
  HK_MTR_STATIONS,
  MTR_LINES,
  findNearestMtr,
  formatDistanceWalk,
  getGymCoords,
  haversineKm,
  type MtrLineId,
} from '@/data/hkMtrGeo';
import {
  getSupabaseClient,
  isSupabaseConfigured,
  type DbGymRatingSummary,
  type DbGymRow,
} from '@/lib/supabase';
import { useAuth } from './AuthContext';
import GymDetailModal from './GymDetailModal';
import HkGymMap, { type GymMapPoint, type MapAnchor } from './HkGymMap';

interface Props {
  locale: Locale;
  onOpenAuth?: () => void;
  onTriggerSoftGate?: (reason: { titleZh: string; titleEn: string; descZh: string; descEn: string }) => void;
}

type SortMode = 'rating' | 'reviews' | 'verified' | 'name' | 'nearest';

const RATINGS_STORAGE_KEY = 'hkbarbell_gym_user_ratings_v1';
const PENDING_GYMS_STORAGE_KEY = 'hkbarbell_custom_gyms_v1';
const FAVORITES_STORAGE_KEY = 'hkbarbell_gym_favorites_v1';
const PAGE_SIZE = 24;

function dbRowToHkGym(row: DbGymRow): HkGym {
  return {
    id: row.id,
    nameZh: row.name_zh,
    nameEn: row.name_en,
    chain: row.chain,
    region: row.region,
    districtZh: row.district || '',
    districtEn: row.district || '',
    mtrZh: row.mtr_zh || row.address || '',
    mtrEn: row.mtr_en || row.address || '',
    dropInHkd: row.drop_in_hkd || 0,
    monthlyHkd: row.monthly_hkd || 0,
    allowsDryChalk: Boolean(row.chalk_ok),
    hasComboRack: Boolean(row.combo_rack),
    hasCalibratedPlates: Boolean(row.calibrated_plates),
    is24Hours: Boolean(row.open_24h),
    ratingAvg: 0,
    ratingCount: 0,
    verified: Boolean(row.verified),
    status: row.status,
    ownerProof: row.owner_proof || '',
    adminReviewNote: row.admin_review_note || '',
    whatsappContact: row.whatsapp_contact || '',
    igHandle: row.ig_handle || '',
    openingHours: row.opening_hours || '',
    claimTargetId: row.claim_target_id || null,
    equipmentHighlights: Array.isArray(row.tags) ? row.tags : [],
    notesZh: row.note_zh || '',
    notesEn: row.note_en || '',
    mapsQuery: encodeURIComponent(`${row.name_zh} ${row.mtr_zh || row.district} Hong Kong`),
  };
}

export default function GymsModule({ locale, onOpenAuth, onTriggerSoftGate }: Props) {
  const { user } = useAuth();
  const t = DICTIONARY[locale];
  const isZh = locale === 'zh-HK';
  const cloudEnabled = isSupabaseConfigured();

  const [gyms, setGyms] = useState<HkGym[]>(HK_GYMS);
  const [ratingSummaries, setRatingSummaries] = useState<Record<string, DbGymRatingSummary>>({});
  const [userRatings, setUserRatings] = useState<Record<string, number>>({});
  const [favorites, setFavorites] = useState<string[]>([]);
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [chainFilter, setChainFilter] = useState<'all' | HkGymChain>('all');
  const [region, setRegion] = useState<'all' | HkRegion>('all');
  const [districtFilter, setDistrictFilter] = useState<string>('all');
  const [sortBy, setSortBy] = useState<SortMode>('rating');
  const [search, setSearch] = useState('');
  const [verifiedOnly, setVerifiedOnly] = useState(false);
  const [chalkOnly, setChalkOnly] = useState(false);
  const [comboRackOnly, setComboRackOnly] = useState(false);
  const [calibratedOnly, setCalibratedOnly] = useState(false);
  const [open24hOnly, setOpen24hOnly] = useState(false);
  const [cloudSynced, setCloudSynced] = useState(false);

  // GPS + MTR + Interactive Map state
  const [viewMode, setViewMode] = useState<'list' | 'map'>('list');
  const [userCoords, setUserCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [gpsLoading, setGpsLoading] = useState(false);
  const [gpsError, setGpsError] = useState('');
  const [showMtrPicker, setShowMtrPicker] = useState(false);
  const [selectedMtrLine, setSelectedMtrLine] = useState<MtrLineId>('twl');
  const [selectedMtrStationId, setSelectedMtrStationId] = useState<string | null>(null);
  const [radiusKm, setRadiusKm] = useState<number>(0); // 0 = all sorted by distance, 1.5 = walking radius

  // Active gym detail modal
  const [activeGymId, setActiveGymId] = useState<string | null>(null);

  // Owner submission / claim modal + Pending status drawer
  const [showModal, setShowModal] = useState(false);
  const [showPendingDrawer, setShowPendingDrawer] = useState(false);
  const [toastMsg, setToastMsg] = useState('');

  // Form state
  const [claimTargetId, setClaimTargetId] = useState<string | null>(null);
  const [newName, setNewName] = useState('');
  const [newChain, setNewChain] = useState<HkGymChain>('independent');
  const [newRegion, setNewRegion] = useState<HkRegion>('kowloon');
  const [newDistrict, setNewDistrict] = useState('');
  const [newMtr, setNewMtr] = useState('');
  const [newDropIn, setNewDropIn] = useState(120);
  const [newMonthly, setNewMonthly] = useState(780);
  const [newOpeningHours, setNewOpeningHours] = useState('');
  const [newWhatsapp, setNewWhatsapp] = useState('');
  const [newIg, setNewIg] = useState('');
  const [newNote, setNewNote] = useState('');
  const [newProof, setNewProof] = useState('');
  const [newChalk, setNewChalk] = useState(true);
  const [newCombo, setNewCombo] = useState(true);
  const [newCalibrated, setNewCalibrated] = useState(false);
  const [new24h, setNew24h] = useState(false);

  const flashToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(''), 2800);
  };

  // Load local cache first (instant render)
  useEffect(() => {
    try {
      const savedRatings = localStorage.getItem(RATINGS_STORAGE_KEY);
      if (savedRatings) setUserRatings(JSON.parse(savedRatings));
      const savedFavs = localStorage.getItem(FAVORITES_STORAGE_KEY);
      if (savedFavs) setFavorites(JSON.parse(savedFavs));
      const savedCustom = localStorage.getItem(PENDING_GYMS_STORAGE_KEY);
      if (savedCustom) {
        const parsed = JSON.parse(savedCustom) as HkGym[];
        if (Array.isArray(parsed) && parsed.length > 0) {
          const customIds = new Set(parsed.map((c) => c.id));
          setGyms([...parsed, ...HK_GYMS.filter((b) => !customIds.has(b.id))]);
        }
      }
    } catch {
      // ignore
    }
  }, []);

  // Pull live gyms, aggregated community ratings, and signed-in user favorites/ratings from Supabase
  const refreshFromCloud = useCallback(async () => {
    const supabase = getSupabaseClient();
    if (!supabase) return;

    try {
      const [{ data: gymRows }, { data: summaryRows }] = await Promise.all([
        supabase.from('gyms').select('*').order('updated_at', { ascending: false }),
        supabase.from('gym_rating_summary').select('*'),
      ]);

      if (Array.isArray(gymRows) && gymRows.length > 0) {
        const dbMap = new Map<string, HkGym>();
        for (const row of gymRows as DbGymRow[]) {
          dbMap.set(row.id, dbRowToHkGym(row));
        }
        const mergedBuiltIn = HK_GYMS.map((base) => {
          const override = dbMap.get(base.id);
          if (!override) return base;
          dbMap.delete(base.id);
          return {
            ...base,
            ...override,
            mapsQuery: base.mapsQuery,
          };
        });
        const extraFromDb = Array.from(dbMap.values());
        setGyms([...extraFromDb, ...mergedBuiltIn]);
      }

      if (Array.isArray(summaryRows)) {
        const nextMap: Record<string, DbGymRatingSummary> = {};
        for (const s of summaryRows as DbGymRatingSummary[]) {
          nextMap[s.gym_id] = {
            gym_id: s.gym_id,
            avg_rating: Number(s.avg_rating) || 0,
            rating_count: Number(s.rating_count) || 0,
            avg_rack: s.avg_rack != null ? Number(s.avg_rack) : null,
            avg_queue: s.avg_queue != null ? Number(s.avg_queue) : null,
            avg_vibe: s.avg_vibe != null ? Number(s.avg_vibe) : null,
          };
        }
        setRatingSummaries(nextMap);
      }

      if (user && !user.id.startsWith('demo-')) {
        const [{ data: myRatings }, { data: myFavs }] = await Promise.all([
          supabase.from('gym_ratings').select('gym_id, stars').eq('user_id', user.id),
          supabase.from('gym_favorites').select('gym_id').eq('user_id', user.id),
        ]);
        if (Array.isArray(myRatings)) {
          const map: Record<string, number> = {};
          for (const r of myRatings) map[r.gym_id] = Number(r.stars);
          setUserRatings(map);
        }
        if (Array.isArray(myFavs)) {
          setFavorites(myFavs.map((f) => f.gym_id));
        }
      }
      setCloudSynced(true);
    } catch {
      // graceful offline fallback
    }
  }, [user]);

  useEffect(() => {
    refreshFromCloud();
  }, [refreshFromCloud]);

  useEffect(() => {
    setVisibleCount(PAGE_SIZE);
  }, [
    chainFilter,
    region,
    districtFilter,
    sortBy,
    search,
    verifiedOnly,
    chalkOnly,
    comboRackOnly,
    calibratedOnly,
    open24hOnly,
    favoritesOnly,
  ]);

  // Reset sub-district when region changes
  useEffect(() => {
    setDistrictFilter('all');
  }, [region]);

  const toggleFavorite = (gymId: string) => {
    setFavorites((prev) => {
      const exists = prev.includes(gymId);
      const next = exists ? prev.filter((id) => id !== gymId) : [...prev, gymId];
      try {
        localStorage.setItem(FAVORITES_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      const supabase = getSupabaseClient();
      if (supabase && user && !user.id.startsWith('demo-')) {
        if (exists) {
          supabase.from('gym_favorites').delete().eq('gym_id', gymId).eq('user_id', user.id).then(() => {});
        } else {
          supabase.from('gym_favorites').upsert({ gym_id: gymId, user_id: user.id }).then(() => {});
        }
      }
      flashToast(
        exists
          ? isZh
            ? '已取消收藏此場地'
            : 'Removed from favorites'
          : isZh
            ? '已加入常用場地收藏'
            : 'Saved to favorite gyms',
      );
      if (!exists && !user) {
        onTriggerSoftGate?.({
          titleZh: '已收藏常去場地！3 秒開戶永久雲端同步',
          titleEn: 'Gym Saved! Sync Favorites Across Devices',
          descZh: '未登入嘅收藏只暫存於目前瀏覽器（IG 瀏覽器關頁易遺失）。3 秒免費開戶即永久同步常用場地＋即時幫場地評分！',
          descEn: 'Offline favorites can be lost when closing IG browser. Create a free account in 3s to sync favorites & rate gyms.',
        });
      }
      return next;
    });
  };

  const persistCustomGyms = (allGyms: HkGym[]) => {
    const builtInIds = new Set(HK_GYMS.map((g) => g.id));
    const customOnly = allGyms.filter((g) => !builtInIds.has(g.id));
    try {
      localStorage.setItem(PENDING_GYMS_STORAGE_KEY, JSON.stringify(customOnly));
    } catch {
      // ignore
    }
  };

  const handleRateGym = async (gymId: string, stars: number) => {
    // Login-gated ratings to prevent spam
    if (!user) {
      flashToast(isZh ? '請先登入港力會員再提交健力友好度評分' : 'Please sign in to rate gyms');
      onOpenAuth?.();
      return;
    }

    const nextRatings = { ...userRatings, [gymId]: stars };
    setUserRatings(nextRatings);
    try {
      localStorage.setItem(RATINGS_STORAGE_KEY, JSON.stringify(nextRatings));
    } catch {
      // ignore
    }

    const supabase = getSupabaseClient();
    if (supabase && !user.id.startsWith('demo-')) {
      const { error } = await supabase.from('gym_ratings').upsert({
        gym_id: gymId,
        user_id: user.id,
        stars,
        reviewer_name: user.display_name || user.email.split('@')[0],
        updated_at: new Date().toISOString(),
      });
      if (!error) {
        refreshFromCloud();
      }
    } else {
      // Optimistic local summary update in demo mode
      setRatingSummaries((prev) => ({
        ...prev,
        [gymId]: {
          gym_id: gymId,
          avg_rating: stars,
          rating_count: Math.max(1, prev[gymId]?.rating_count || 0),
          avg_rack: prev[gymId]?.avg_rack ?? null,
          avg_queue: prev[gymId]?.avg_queue ?? null,
          avg_vibe: prev[gymId]?.avg_vibe ?? null,
        },
      }));
    }
    flashToast(isZh ? `已為此場地評分：${stars} ★（健力友好度）` : `Rated ${stars} ★ for Powerlifting-Friendliness`);
  };

  const getDisplayRating = useCallback(
    (gym: HkGym) => {
      const cloudSum = ratingSummaries[gym.id];
      if (cloudSum && cloudSum.rating_count > 0) {
        return { avg: cloudSum.avg_rating, count: cloudSum.rating_count };
      }
      const userVal = userRatings[gym.id];
      if (!userVal) return { avg: gym.ratingAvg, count: gym.ratingCount };
      const total = gym.ratingAvg * gym.ratingCount + userVal;
      const count = gym.ratingCount + 1;
      return { avg: Number((total / count).toFixed(1)), count };
    },
    [ratingSummaries, userRatings],
  );

  const openClaimModal = (gym: HkGym) => {
    setClaimTargetId(gym.id);
    setNewName(isZh ? gym.nameZh : gym.nameEn);
    setNewChain(gym.chain);
    setNewRegion(gym.region);
    setNewDistrict(gym.districtZh);
    setNewMtr(gym.mtrZh);
    setNewDropIn(gym.dropInHkd || 0);
    setNewMonthly(gym.monthlyHkd || 0);
    setNewOpeningHours(gym.openingHours || '');
    setNewWhatsapp(gym.whatsappContact || '');
    setNewIg(gym.igHandle || '');
    setNewNote(gym.notesZh || '');
    setNewProof('');
    setShowModal(true);
  };

  const openNewGymModal = () => {
    setClaimTargetId(null);
    setNewName('');
    setNewChain('independent');
    setNewRegion('kowloon');
    setNewDistrict('');
    setNewMtr('');
    setNewDropIn(120);
    setNewMonthly(780);
    setNewOpeningHours('');
    setNewWhatsapp('');
    setNewIg('');
    setNewNote('');
    setNewProof('');
    setShowModal(true);
  };

  const pendingGyms = useMemo(
    () => gyms.filter((g) => g.status === 'pending' || g.status === 'rejected'),
    [gyms],
  );

  // Top districts for the currently selected region
  const regionDistricts = useMemo(() => {
    if (region === 'all') return [];
    const counts = new Map<string, number>();
    for (const g of gyms) {
      if (g.status !== 'approved' || g.region !== region) continue;
      const d = g.districtZh.trim();
      if (!d) continue;
      counts.set(d, (counts.get(d) || 0) + 1);
    }
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 12);
  }, [gyms, region]);

  const selectedMtrStation = useMemo(
    () => (selectedMtrStationId ? HK_MTR_STATIONS.find((s) => s.id === selectedMtrStationId) || null : null),
    [selectedMtrStationId],
  );

  const mtrStationsForLine = useMemo(
    () => HK_MTR_STATIONS.filter((s) => s.lines.includes(selectedMtrLine)),
    [selectedMtrLine],
  );

  const activeAnchor = useMemo<MapAnchor | null>(() => {
    if (selectedMtrStation) {
      return {
        lat: selectedMtrStation.lat,
        lng: selectedMtrStation.lng,
        labelZh: `${selectedMtrStation.nameZh}站`,
        labelEn: `${selectedMtrStation.nameEn} MTR`,
        kind: 'mtr',
      };
    }
    if (userCoords) {
      const near = findNearestMtr(userCoords.lat, userCoords.lng);
      return {
        lat: userCoords.lat,
        lng: userCoords.lng,
        labelZh: near.distanceKm <= 4 ? `你的位置（近${near.station.nameZh}）` : '你的 GPS 位置',
        labelEn: near.distanceKm <= 4 ? `You (near ${near.station.nameEn})` : 'Your GPS Location',
        kind: 'gps',
      };
    }
    return null;
  }, [selectedMtrStation, userCoords]);

  const requestGpsLocation = useCallback(() => {
    setGpsError('');
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGpsError(isZh ? '此瀏覽器不支援 GPS 定位，請改用港鐵站搵場。' : 'GPS not supported. Use MTR station picker instead.');
      setShowMtrPicker(true);
      return;
    }
    setGpsLoading(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setUserCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        setSelectedMtrStationId(null);
        setRegion('all');
        setDistrictFilter('all');
        setSortBy('nearest');
        setRadiusKm(0);
        setGpsLoading(false);
        flashToast(isZh ? '📍 已定位！已按距離由近至遠排列全港場地' : '📍 Located! Gyms sorted by nearest distance');
      },
      () => {
        setGpsLoading(false);
        setGpsError(
          isZh
            ? '未能取得定位權限（請於瀏覽器允許位置權限，或直接揀選以下港鐵站搵場）。'
            : 'Location permission denied. Pick an MTR station below instead.',
        );
        setShowMtrPicker(true);
      },
      { enableHighAccuracy: false, timeout: 8000, maximumAge: 60000 },
    );
  }, [isZh]);

  const selectMtrStation = (stationId: string) => {
    if (selectedMtrStationId === stationId) {
      setSelectedMtrStationId(null);
      setRadiusKm(0);
      if (sortBy === 'nearest' && !userCoords) setSortBy('rating');
      return;
    }
    setSelectedMtrStationId(stationId);
    setRegion('all');
    setDistrictFilter('all');
    setSortBy('nearest');
    setRadiusKm(1.5);
    setGpsError('');
  };

  const clearLocationAnchor = () => {
    setUserCoords(null);
    setSelectedMtrStationId(null);
    setRadiusKm(0);
    setGpsError('');
    if (sortBy === 'nearest') setSortBy('rating');
  };

  // Precompute WGS-84 coords & nearest MTR for all gyms
  const gymGeoMap = useMemo(() => {
    const map = new Map<string, { lat: number; lng: number; nearestMtrZh: string; nearestMtrEn: string }>();
    for (const g of gyms) {
      const c = getGymCoords(g);
      const nearest = findNearestMtr(c.lat, c.lng);
      map.set(g.id, {
        lat: c.lat,
        lng: c.lng,
        nearestMtrZh: nearest.station.nameZh,
        nearestMtrEn: nearest.station.nameEn,
      });
    }
    return map;
  }, [gyms]);

  const getDistanceKm = useCallback(
    (gymId: string): number | null => {
      if (!activeAnchor) return null;
      const geo = gymGeoMap.get(gymId);
      if (!geo) return null;
      return haversineKm(activeAnchor.lat, activeAnchor.lng, geo.lat, geo.lng);
    },
    [activeAnchor, gymGeoMap],
  );

  const filteredApproved = useMemo(() => {
    const q = search.trim().toLowerCase();
    return gyms
      .filter((g) => {
        if (g.status !== 'approved') return false;
        if (favoritesOnly && !favorites.includes(g.id)) return false;
        if (verifiedOnly && !g.verified) return false;
        if (chainFilter !== 'all' && g.chain !== chainFilter) return false;
        if (region !== 'all' && g.region !== region) return false;
        if (districtFilter !== 'all' && g.districtZh !== districtFilter) return false;
        if (chalkOnly && (!g.verified || !g.allowsDryChalk)) return false;
        if (comboRackOnly && (!g.verified || !g.hasComboRack)) return false;
        if (calibratedOnly && (!g.verified || !g.hasCalibratedPlates)) return false;
        if (open24hOnly && (!g.verified || !g.is24Hours)) return false;
        if (activeAnchor && radiusKm > 0) {
          const d = getDistanceKm(g.id);
          if (d != null && d > radiusKm) return false;
        }
        if (q) {
          const chainName = CHAIN_LABELS[g.chain].zh + ' ' + CHAIN_LABELS[g.chain].en;
          const verifiedEquip = g.verified ? g.equipmentHighlights.join(' ') : '';
          const geo = gymGeoMap.get(g.id);
          const mtrHint = geo ? `${geo.nearestMtrZh} ${geo.nearestMtrEn}` : '';
          const hay =
            `${g.nameZh} ${g.nameEn} ${chainName} ${g.districtZh} ${g.districtEn} ${g.mtrZh} ${g.mtrEn} ${mtrHint} ${verifiedEquip}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (sortBy === 'nearest' && activeAnchor) {
          const da = getDistanceKm(a.id) ?? 999;
          const db = getDistanceKm(b.id) ?? 999;
          if (Math.abs(da - db) > 0.01) return da - db;
        }
        const ra = getDisplayRating(a);
        const rb = getDisplayRating(b);
        if (sortBy === 'reviews') {
          if (rb.count !== ra.count) return rb.count - ra.count;
          return rb.avg - ra.avg;
        }
        if (sortBy === 'verified') {
          if (Number(b.verified) !== Number(a.verified)) return Number(b.verified) - Number(a.verified);
          return rb.avg - ra.avg;
        }
        if (sortBy === 'name') {
          return a.nameZh.localeCompare(b.nameZh, 'zh-Hant');
        }
        // Default: highest rated, then most reviews, then verified
        if (rb.avg !== ra.avg) return rb.avg - ra.avg;
        if (rb.count !== ra.count) return rb.count - ra.count;
        return Number(b.verified) - Number(a.verified);
      });
  }, [
    gyms,
    getDisplayRating,
    getDistanceKm,
    gymGeoMap,
    activeAnchor,
    radiusKm,
    favorites,
    favoritesOnly,
    verifiedOnly,
    chainFilter,
    region,
    districtFilter,
    sortBy,
    search,
    chalkOnly,
    comboRackOnly,
    calibratedOnly,
    open24hOnly,
  ]);

  const mapPoints = useMemo<GymMapPoint[]>(() => {
    return filteredApproved.map((gym) => {
      const geo = gymGeoMap.get(gym.id) ?? getGymCoords(gym);
      const r = getDisplayRating(gym);
      return {
        gym,
        lat: geo.lat,
        lng: geo.lng,
        ratingAvg: r.avg,
        ratingCount: r.count,
        distanceKm: getDistanceKm(gym.id),
      };
    });
  }, [filteredApproved, gymGeoMap, getDisplayRating, getDistanceKm]);

  const visibleGyms = useMemo(
    () => filteredApproved.slice(0, visibleCount),
    [filteredApproved, visibleCount],
  );

  const activeGym = useMemo(
    () => (activeGymId ? gyms.find((g) => g.id === activeGymId) || null : null),
    [activeGymId, gyms],
  );

  const handleSubmitGym = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim() || !newDistrict.trim() || !newProof.trim()) return;

    if (cloudEnabled && (!user || user.id.startsWith('demo-'))) {
      flashToast(isZh ? '請先登入港力會員再提交場主認證申請' : 'Please sign in to submit an owner verification request');
      onOpenAuth?.();
      return;
    }

    const submissionId = claimTargetId ? `claim-${claimTargetId}-${Date.now()}` : `owner-${Date.now()}`;
    const created: HkGym = {
      id: submissionId,
      nameZh: newName.trim(),
      nameEn: newName.trim(),
      chain: newChain,
      region: newRegion,
      districtZh: newDistrict.trim(),
      districtEn: newDistrict.trim(),
      mtrZh: newMtr.trim() || newDistrict.trim(),
      mtrEn: newMtr.trim() || newDistrict.trim(),
      dropInHkd: Number(newDropIn) || 0,
      monthlyHkd: Number(newMonthly) || 0,
      allowsDryChalk: newChalk,
      hasComboRack: newCombo,
      hasCalibratedPlates: newCalibrated,
      is24Hours: new24h,
      ratingAvg: 0,
      ratingCount: 0,
      verified: false,
      status: 'pending',
      ownerProof: newProof.trim(),
      whatsappContact: newWhatsapp.trim(),
      igHandle: newIg.trim(),
      openingHours: newOpeningHours.trim(),
      claimTargetId,
      equipmentHighlights: [
        newCombo ? 'Combo Rack' : 'Power Rack',
        newChalk ? 'Dry Chalk OK' : 'Liquid Chalk',
        ...(newCalibrated ? ['Calibrated kg'] : []),
      ],
      notesZh: newNote.trim(),
      notesEn: newNote.trim(),
      mapsQuery: encodeURIComponent(`${newName.trim()} ${newDistrict.trim()} Hong Kong`),
    };

    const next = [created, ...gyms];
    setGyms(next);
    persistCustomGyms(next);

    const supabase = getSupabaseClient();
    if (supabase && user && !user.id.startsWith('demo-')) {
      const { error } = await supabase.from('gyms').insert({
        id: created.id,
        chain: created.chain,
        name_zh: created.nameZh,
        name_en: created.nameEn,
        region: created.region,
        district: created.districtZh,
        mtr_zh: created.mtrZh,
        mtr_en: created.mtrEn,
        drop_in_hkd: created.dropInHkd,
        monthly_hkd: created.monthlyHkd,
        chalk_ok: created.allowsDryChalk,
        combo_rack: created.hasComboRack,
        calibrated_plates: created.hasCalibratedPlates,
        open_24h: created.is24Hours,
        tags: created.equipmentHighlights,
        note_zh: created.notesZh,
        note_en: created.notesEn,
        whatsapp_contact: created.whatsappContact,
        ig_handle: created.igHandle,
        opening_hours: created.openingHours,
        claim_target_id: created.claimTargetId,
        status: 'pending',
        verified: false,
        submitted_by: user.id,
        owner_proof: created.ownerProof,
      });
      if (error) {
        flashToast(isZh ? `提交失敗：${error.message}` : `Submission failed: ${error.message}`);
        return;
      }
    }

    setClaimTargetId(null);
    setNewName('');
    setNewDistrict('');
    setNewMtr('');
    setNewProof('');
    setNewNote('');
    setShowModal(false);
    setShowPendingDrawer(true);
    flashToast(
      isZh
        ? '✓ 已提交場主認證申請！管理員於 /admin 核實後會自動公開資料。'
        : '✓ Submitted! Admin will verify and publish via /admin.',
    );
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-bold tracking-tight text-white">{t.gyms.title}</h1>
            {cloudSynced && (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-300">
                <Cloud className="h-3 w-3" />
                {isZh ? '全港評分即時同步' : 'Live Ratings'}
              </span>
            )}
          </div>
          <p className="mt-1 text-sm text-[#9aa3b2]">
            {isZh
              ? '涵蓋全港 256 間分店，舉友實名評分健力友好度與短評；收費與器材僅於場主認證後公開'
              : '256 HK gyms with community Powerlifting-Friendly ratings & reviews; specs/fees published only after owner verification'}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {pendingGyms.length > 0 && (
            <button
              type="button"
              onClick={() => setShowPendingDrawer((v) => !v)}
              className="btn-secondary inline-flex items-center gap-1.5 rounded-lg border-amber-500/40 px-3 py-2 text-xs font-semibold text-amber-300"
            >
              <Clock className="h-3.5 w-3.5" />
              {isZh ? `我的申請狀態 (${pendingGyms.length})` : `My Submissions (${pendingGyms.length})`}
            </button>
          )}
          <button
            type="button"
            id="btn-report-gym"
            onClick={openNewGymModal}
            className="btn-primary inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold"
          >
            <Plus className="h-4 w-4" />
            {isZh ? '場主申請上架（需認證）' : 'Owner List Gym (Verified)'}
          </button>
        </div>
      </div>

      {toastMsg && (
        <div className="flex items-center gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/15 px-3.5 py-2 text-xs font-semibold text-emerald-300">
          <Check className="h-3.5 w-3.5" />
          {toastMsg}
        </div>
      )}

      {/* Owner Submission Status Drawer (Production-Safe — no public approve button) */}
      {showPendingDrawer && pendingGyms.length > 0 && (
        <div className="surface-card space-y-3 rounded-xl border-amber-500/30 p-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-bold text-amber-300">
              <Clock className="h-4 w-4" />
              <span>{isZh ? '場主認證申請進度（核實後方公開）' : 'Owner Verification Queue'}</span>
            </div>
            <div className="flex items-center gap-2">
              {user?.role === 'admin' && (
                <Link
                  href="/admin"
                  className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1 text-xs font-semibold text-white hover:bg-emerald-500"
                >
                  <ShieldCheck className="h-3.5 w-3.5" />
                  {isZh ? '前往 /admin 審核' : 'Review in /admin'}
                </Link>
              )}
              <button
                type="button"
                onClick={() => setShowPendingDrawer(false)}
                className="text-xs text-[#9aa3b2] hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
          <div className="space-y-2">
            {pendingGyms.map((pg) => (
              <div
                key={pg.id}
                className="surface-inset flex flex-wrap items-center justify-between gap-2 rounded-lg p-3 text-xs"
              >
                <div>
                  <div className="flex flex-wrap items-center gap-1.5 font-bold text-white">
                    <span>{pg.nameZh}</span>
                    {pg.claimTargetId && (
                      <span className="rounded bg-blue-500/20 px-1.5 py-0.5 text-[10px] text-blue-300">
                        {isZh ? '認領認證' : 'Claim'}
                      </span>
                    )}
                    <span
                      className={`rounded px-1.5 py-0.5 text-[10px] ${
                        pg.status === 'rejected'
                          ? 'bg-red-500/20 text-red-300'
                          : 'bg-amber-500/20 text-amber-300'
                      }`}
                    >
                      {pg.status === 'rejected'
                        ? isZh
                          ? '未通過'
                          : 'Rejected'
                        : isZh
                          ? '審核中'
                          : 'Pending'}
                    </span>
                  </div>
                  <div className="mt-0.5 text-[#9aa3b2]">
                    {pg.districtZh} · {isZh ? '認證憑證' : 'Proof'}: {pg.ownerProof}
                  </div>
                  {pg.adminReviewNote && (
                    <div className="mt-1 text-[11px] text-amber-300">
                      {isZh ? '審核備註：' : 'Note: '}
                      {pg.adminReviewNote}
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Filters Panel */}
      <div className="surface-card space-y-3.5 rounded-xl p-4">
        {/* GPS Nearest + MTR Line Finder + List/Map View Toggle */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/8 pb-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              id="btn-gps-nearest"
              onClick={requestGpsLocation}
              disabled={gpsLoading}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-bold transition ${
                userCoords && !selectedMtrStationId
                  ? 'border-sky-400/70 bg-sky-500/20 text-sky-200'
                  : 'border-sky-500/40 bg-sky-500/12 text-sky-300 hover:bg-sky-500/20'
              }`}
            >
              <Crosshair className={`h-3.5 w-3.5 ${gpsLoading ? 'animate-spin' : ''}`} />
              {gpsLoading
                ? isZh
                  ? '定位中...'
                  : 'Locating...'
                : isZh
                  ? '搵附近最近 (GPS)'
                  : 'Nearest (GPS)'}
            </button>

            <button
              type="button"
              id="btn-mtr-picker"
              onClick={() => setShowMtrPicker((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-bold transition ${
                showMtrPicker || selectedMtrStationId
                  ? 'border-red-500/60 bg-red-600/20 text-white'
                  : 'border-white/12 bg-[#0f1217] text-[#c7cfdc] hover:border-white/25 hover:text-white'
              }`}
            >
              <TrainFront className="h-3.5 w-3.5 text-red-400" />
              {selectedMtrStation
                ? isZh
                  ? `港鐵：${selectedMtrStation.nameZh}站`
                  : `MTR: ${selectedMtrStation.nameEn}`
                : isZh
                  ? '按港鐵站搵場'
                  : 'By MTR Station'}
            </button>
          </div>

          {/* List / Map Segmented Switch */}
          <div className="inline-flex rounded-lg border border-white/12 bg-[#0d0f12] p-0.5 text-xs font-bold">
            <button
              type="button"
              id="btn-view-list"
              onClick={() => setViewMode('list')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 transition ${
                viewMode === 'list' ? 'bg-white text-black' : 'text-[#9aa3b2] hover:text-white'
              }`}
            >
              <List className="h-3.5 w-3.5" />
              {isZh ? '列表' : 'List'}
            </button>
            <button
              type="button"
              id="btn-view-map"
              onClick={() => setViewMode('map')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 transition ${
                viewMode === 'map' ? 'bg-red-600 text-white' : 'text-[#9aa3b2] hover:text-white'
              }`}
            >
              <MapIcon className="h-3.5 w-3.5" />
              {isZh ? '香港地圖' : 'HK Map'}
            </button>
          </div>
        </div>

        {/* GPS Error Notice */}
        {gpsError && (
          <div className="rounded-lg border border-amber-500/35 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
            {gpsError}
          </div>
        )}

        {/* Active GPS / MTR Anchor Status + Walking Radius Filter */}
        {activeAnchor && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-sky-500/35 bg-sky-500/10 px-3 py-2 text-xs">
            <div className="flex flex-wrap items-center gap-2 text-sky-200">
              <Navigation className="h-3.5 w-3.5 shrink-0 text-sky-400" />
              <span className="font-bold">
                {isZh
                  ? `正以「${activeAnchor.labelZh}」由近至遠搵場`
                  : `Sorted by distance from ${activeAnchor.labelEn}`}
              </span>
              <div className="flex flex-wrap items-center gap-1">
                {[
                  { km: 1, zh: '1km 內', en: '<1km' },
                  { km: 1.5, zh: '1.5km 步行圈', en: '<1.5km' },
                  { km: 3, zh: '3km 內', en: '<3km' },
                  { km: 0, zh: '全港排序', en: 'All HK' },
                ].map((opt) => (
                  <button
                    key={opt.km}
                    type="button"
                    onClick={() => setRadiusKm(opt.km)}
                    className={`rounded-full px-2 py-0.5 text-[10px] font-bold transition ${
                      radiusKm === opt.km
                        ? 'bg-sky-400 text-black'
                        : 'bg-[#0d1118]/80 text-sky-200 hover:bg-sky-500/25'
                    }`}
                  >
                    {isZh ? opt.zh : opt.en}
                  </button>
                ))}
              </div>
            </div>
            <button
              type="button"
              onClick={clearLocationAnchor}
              className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-semibold text-sky-200 hover:bg-white/10 hover:text-white"
            >
              <X className="h-3 w-3" />
              {isZh ? '清除定位' : 'Clear'}
            </button>
          </div>
        )}

        {/* Expandable HK MTR Line & Station Picker */}
        {showMtrPicker && (
          <div className="space-y-2.5 rounded-xl border border-white/10 bg-[#0d1016] p-3">
            <div className="flex items-center justify-between text-[11px] font-bold text-[#c7cfdc]">
              <span>{isZh ? '選擇港鐵沿線 → 點擊車站即時搵附近場地' : 'Pick MTR Line → Tap Station for Nearby Gyms'}</span>
              <button
                type="button"
                onClick={() => setShowMtrPicker(false)}
                className="text-[#9aa3b2] hover:text-white"
                aria-label="Close MTR picker"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            {/* MTR Lines */}
            <div className="flex flex-wrap gap-1.5">
              {MTR_LINES.map((line) => (
                <button
                  key={line.id}
                  type="button"
                  onClick={() => setSelectedMtrLine(line.id)}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-bold transition ${
                    selectedMtrLine === line.id
                      ? 'border-white/40 bg-white/15 text-white'
                      : 'border-white/10 bg-[#141821] text-[#9aa3b2] hover:text-white'
                  }`}
                >
                  <span
                    className="h-2 w-2 rounded-full"
                    style={{ backgroundColor: line.color }}
                  />
                  {isZh ? line.nameZh : line.nameEn}
                </button>
              ))}
            </div>
            {/* Stations on Selected Line */}
            <div className="flex flex-wrap gap-1.5 pt-1">
              {mtrStationsForLine.map((st) => {
                const isSel = selectedMtrStationId === st.id;
                return (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => selectMtrStation(st.id)}
                    className={`rounded-lg border px-2.5 py-1 text-xs font-semibold transition ${
                      isSel
                        ? 'border-sky-400 bg-sky-500/25 text-white'
                        : 'border-white/8 bg-[#151922] text-[#c7cfdc] hover:border-white/25 hover:text-white'
                    }`}
                  >
                    {isZh ? st.nameZh : st.nameEn}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Chain Quick Tags */}
        <div>
          <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#9aa3b2]">
            {isZh ? '快速篩選連鎖健身室 / 獨立鐵館' : 'Quick Filter by Chain / Independent'}
          </div>
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { id: 'all', label: t.common.all },
                { id: 'independent', label: isZh ? CHAIN_LABELS.independent.zh : CHAIN_LABELS.independent.en },
                { id: '247', label: CHAIN_LABELS['247'].zh },
                { id: 'snap', label: CHAIN_LABELS.snap.zh },
                { id: 'anytime', label: CHAIN_LABELS.anytime.zh },
                { id: 'efx24', label: CHAIN_LABELS.efx24.zh },
                { id: 'go24', label: CHAIN_LABELS.go24.zh },
                { id: 'pure', label: CHAIN_LABELS.pure.zh },
              ] as const
            ).map((c) => {
              const cnt = gyms.filter((g) => g.status === 'approved' && (c.id === 'all' || g.chain === c.id)).length;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setChainFilter(c.id)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                    chainFilter === c.id ? 'bg-red-600 text-white' : 'btn-secondary'
                  }`}
                >
                  {c.label} <span className="font-mono-num opacity-75">({cnt})</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Search + Sort Row */}
        <div className="flex flex-col gap-2 sm:flex-row">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6b7485]" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={
                isZh
                  ? '搜尋分店、港鐵站或街道（例：EFX24、Snap、觀塘、旺角）'
                  : 'Search branch, MTR station or address (e.g. EFX24, Snap, Mong Kok)'
              }
              className="input-iron w-full rounded-lg py-2.5 pl-9 pr-3 text-sm"
            />
          </div>
          <div className="flex items-center gap-1.5">
            <ArrowUpDown className="h-4 w-4 shrink-0 text-[#6b7485]" />
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortMode)}
              aria-label="Sort gyms"
              className="input-iron rounded-lg px-3 py-2.5 text-xs font-semibold"
            >
              {activeAnchor && (
                <option value="nearest" className="bg-[#15181e]">
                  {isZh ? '排序：最近距離優先' : 'Sort: Nearest First'}
                </option>
              )}
              <option value="rating" className="bg-[#15181e]">
                {isZh ? '排序：評分最高' : 'Sort: Highest Rated'}
              </option>
              <option value="reviews" className="bg-[#15181e]">
                {isZh ? '排序：最多人評分' : 'Sort: Most Reviewed'}
              </option>
              <option value="verified" className="bg-[#15181e]">
                {isZh ? '排序：已認證優先' : 'Sort: Verified First'}
              </option>
              <option value="name" className="bg-[#15181e]">
                {isZh ? '排序：分店名稱' : 'Sort: Name'}
              </option>
            </select>
          </div>
        </div>

        {/* Region Filter */}
        <div className="flex flex-wrap items-center gap-2">
          {(
            [
              { id: 'all', label: t.common.all },
              { id: 'hk-island', label: t.gyms.hkIsland },
              { id: 'kowloon', label: t.gyms.kowloon },
              { id: 'new-territories', label: t.gyms.newTerritories },
              { id: 'islands', label: isZh ? '離島' : 'Islands' },
            ] as const
          ).map((r) => (
            <button
              key={r.id}
              type="button"
              onClick={() => setRegion(r.id)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                region === r.id ? 'bg-white text-black' : 'btn-secondary'
              }`}
            >
              {r.label}
            </button>
          ))}
        </div>

        {/* Dynamic Sub-District Pills when a region is selected */}
        {regionDistricts.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
            <button
              type="button"
              onClick={() => setDistrictFilter('all')}
              className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${
                districtFilter === 'all'
                  ? 'bg-red-600/25 text-white border border-red-500/50'
                  : 'bg-[#0f1217] text-[#9aa3b2] border border-white/10 hover:text-white'
              }`}
            >
              {isZh ? '全區' : 'All Districts'}
            </button>
            {regionDistricts.map(([dist, cnt]) => (
              <button
                key={dist}
                type="button"
                onClick={() => setDistrictFilter(dist === districtFilter ? 'all' : dist)}
                className={`rounded-full px-2.5 py-1 text-[11px] font-medium ${
                  districtFilter === dist
                    ? 'bg-red-600/25 text-white border border-red-500/50'
                    : 'bg-[#0f1217] text-[#9aa3b2] border border-white/10 hover:text-white'
                }`}
              >
                {dist} ({cnt})
              </button>
            ))}
          </div>
        )}

        {/* Secondary Filter Chips */}
        <div className="flex flex-wrap gap-2 border-t border-white/5 pt-3">
          <button
            type="button"
            onClick={() => setFavoritesOnly((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-semibold transition ${
              favoritesOnly
                ? 'border-pink-500/60 bg-pink-600/20 text-white'
                : 'border-white/10 bg-[#0f1217] text-[#9aa3b2] hover:text-white'
            }`}
          >
            <Heart className={`h-3.5 w-3.5 ${favoritesOnly ? 'fill-pink-500 text-pink-500' : ''}`} />
            {isZh ? `常用收藏 (${favorites.length})` : `Favorites (${favorites.length})`}
          </button>
          <button
            type="button"
            onClick={() => setVerifiedOnly((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-semibold transition ${
              verifiedOnly
                ? 'border-emerald-500/60 bg-emerald-600/20 text-white'
                : 'border-white/10 bg-[#0f1217] text-[#9aa3b2] hover:text-white'
            }`}
          >
            <ShieldCheck className={`h-3.5 w-3.5 ${verifiedOnly ? 'text-emerald-400' : ''}`} />
            {isZh ? '僅限已認證場地' : 'Verified Only'}
          </button>
          {[
            { active: chalkOnly, toggle: () => setChalkOnly((v) => !v), label: t.gyms.chalkOnly },
            { active: comboRackOnly, toggle: () => setComboRackOnly((v) => !v), label: t.gyms.comboRackOnly },
            { active: calibratedOnly, toggle: () => setCalibratedOnly((v) => !v), label: t.gyms.calibratedOnly },
            { active: open24hOnly, toggle: () => setOpen24hOnly((v) => !v), label: t.gyms.open24h },
          ].map((f) => (
            <button
              key={f.label}
              type="button"
              onClick={f.toggle}
              title={isZh ? '僅篩選場主已認證場地' : 'Applies to owner-verified gyms'}
              className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium transition ${
                f.active
                  ? 'border-red-500/60 bg-red-600/20 text-white'
                  : 'border-white/10 bg-[#0f1217] text-[#9aa3b2] hover:text-white'
              }`}
            >
              {f.active && <Check className="h-3 w-3 text-red-400" />}
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {/* Results Count */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#9aa3b2]">
        <span>
          {viewMode === 'map'
            ? isZh
              ? `地圖顯示 ${filteredApproved.length} 間符合條件香港場地`
              : `Map showing ${filteredApproved.length} matching HK gyms`
            : isZh
              ? `顯示 ${visibleGyms.length} / ${filteredApproved.length} 間香港場地`
              : `Showing ${visibleGyms.length} of ${filteredApproved.length} HK gyms`}
        </span>
        <span className="text-[11px] text-[#6b7485]">
          {isZh
            ? '點擊場地查看多維度健力評分與舉友短評 · 未認證收費／器材不予公開'
            : 'Tap any gym for detailed ratings & reviews · Unverified specs are hidden'}
        </span>
      </div>

      {/* Interactive Hong Kong Map View */}
      {viewMode === 'map' ? (
        <HkGymMap
          locale={locale}
          points={mapPoints}
          anchor={activeAnchor}
          onSelectGym={(gymId) => setActiveGymId(gymId)}
          onRequestGps={requestGpsLocation}
          gpsLoading={gpsLoading}
        />
      ) : filteredApproved.length === 0 ? (
        <div className="surface-card rounded-xl py-12 text-center text-sm text-[#6b7485]">{t.gyms.noResults}</div>
      ) : (
        <>
          <div className="grid gap-4 md:grid-cols-2">
            {visibleGyms.map((gym) => {
              const rating = getDisplayRating(gym);
              const myStar = userRatings[gym.id] ?? 0;
              const isFav = favorites.includes(gym.id);
              const sum = ratingSummaries[gym.id];
              const distKm = getDistanceKm(gym.id);
              const geo = gymGeoMap.get(gym.id);
              return (
                <div key={gym.id} className="surface-card flex flex-col justify-between rounded-xl p-5">
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => setActiveGymId(gym.id)}
                        className="min-w-0 flex-1 text-left group"
                      >
                        <div className="mb-1 flex flex-wrap items-center gap-1.5">
                          <span className="rounded bg-white/10 px-2 py-0.5 text-[10px] font-bold text-white">
                            {isZh ? CHAIN_LABELS[gym.chain].zh : CHAIN_LABELS[gym.chain].en}
                          </span>
                          {gym.verified ? (
                            <span className="inline-flex items-center gap-0.5 rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-bold text-emerald-400">
                              <ShieldCheck className="h-3 w-3" />
                              {isZh ? '場主已認證' : 'Owner Verified'}
                            </span>
                          ) : (
                            <span className="rounded bg-white/5 px-1.5 py-0.5 text-[10px] font-medium text-[#6b7485]">
                              {isZh ? '未認證場地' : 'Unverified'}
                            </span>
                          )}
                          {distKm != null ? (
                            <span className="inline-flex items-center gap-0.5 rounded bg-sky-500/18 px-1.5 py-0.5 text-[10px] font-bold text-sky-300">
                              <Navigation className="h-2.5 w-2.5" />
                              {formatDistanceWalk(distKm, isZh)}
                            </span>
                          ) : geo ? (
                            <span className="inline-flex items-center gap-0.5 rounded bg-white/5 px-1.5 py-0.5 text-[10px] font-medium text-[#9aa3b2]">
                              <TrainFront className="h-2.5 w-2.5 text-red-400/80" />
                              {isZh ? `近 ${geo.nearestMtrZh}站` : `Near ${geo.nearestMtrEn}`}
                            </span>
                          ) : null}
                        </div>
                        <h2 className="text-base font-bold text-white group-hover:text-red-400 transition">
                          {isZh ? gym.nameZh : gym.nameEn}
                        </h2>
                        <div className="mt-1 flex items-center gap-1.5 text-xs text-[#9aa3b2]">
                          <MapPin className="h-3.5 w-3.5 shrink-0 text-red-500" />
                          <span className="line-clamp-1">{isZh ? gym.mtrZh : gym.mtrEn}</span>
                        </div>
                      </button>

                      <div className="flex shrink-0 items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => toggleFavorite(gym.id)}
                          aria-label="Toggle favorite gym"
                          className={`rounded-lg border p-2 transition ${
                            isFav
                              ? 'border-pink-500/50 bg-pink-500/15 text-pink-400'
                              : 'border-white/10 bg-[#0f1217] text-[#9aa3b2] hover:text-white'
                          }`}
                        >
                          <Heart className={`h-4 w-4 ${isFav ? 'fill-pink-400' : ''}`} />
                        </button>
                        {gym.verified && (
                          <div className="font-mono-num rounded-lg bg-[#0f1217] px-2.5 py-1.5 text-right">
                            <div className="text-[10px] text-[#9aa3b2]">{t.gyms.dropIn}</div>
                            <div className="text-sm font-bold text-white">
                              {gym.dropInHkd > 0 ? `HK$${gym.dropInHkd}` : isZh ? '會員制' : 'Members'}
                            </div>
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Interactive Powerlifting-Friendly Rating Bar */}
                    <div className="surface-inset mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg px-3 py-2">
                      <div className="flex items-center gap-1.5 text-xs">
                        <span className="font-semibold text-[#9aa3b2]">
                          {isZh ? '健力友好度' : 'PL Friendly'}:
                        </span>
                        {rating.count > 0 ? (
                          <>
                            <span className="font-mono-num font-bold text-yellow-400">{rating.avg.toFixed(1)} ★</span>
                            <span className="text-[11px] text-[#6b7485]">({rating.count})</span>
                          </>
                        ) : (
                          <span className="text-[11px] text-[#6b7485]">
                            {isZh ? '尚未評分' : 'No ratings yet'}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-0.5" aria-label="Rate powerlifting friendliness">
                        {[1, 2, 3, 4, 5].map((star) => (
                          <button
                            key={star}
                            type="button"
                            onClick={() => handleRateGym(gym.id, star)}
                            className="p-0.5 transition hover:scale-110"
                            title={user ? `${star} ★` : isZh ? '登入後評分' : 'Sign in to rate'}
                          >
                            <Star
                              className={`h-4 w-4 ${
                                star <= (myStar || Math.round(rating.avg))
                                  ? 'fill-yellow-400 text-yellow-400'
                                  : 'text-[#6b7485]'
                              }`}
                            />
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Optional sub-score preview pills if community has rated sub-dimensions */}
                    {sum && (sum.avg_rack || sum.avg_queue || sum.avg_vibe) && (
                      <div className="mt-2 flex flex-wrap gap-1.5 text-[10px] text-[#9aa3b2]">
                        {sum.avg_rack && (
                          <span className="rounded bg-white/5 px-2 py-0.5">
                            {isZh ? '深蹲架' : 'Racks'} {sum.avg_rack.toFixed(1)}★
                          </span>
                        )}
                        {sum.avg_queue && (
                          <span className="rounded bg-white/5 px-2 py-0.5">
                            {isZh ? '排隊友善' : 'Queue'} {sum.avg_queue.toFixed(1)}★
                          </span>
                        )}
                        {sum.avg_vibe && (
                          <span className="rounded bg-white/5 px-2 py-0.5">
                            {isZh ? '氣氛' : 'Vibe'} {sum.avg_vibe.toFixed(1)}★
                          </span>
                        )}
                      </div>
                    )}

                    {/* Verified Facts Only: Spec Badges & Notes */}
                    {gym.verified && (
                      <>
                        <div className="mt-3 flex flex-wrap gap-1.5">
                          <span
                            className={`rounded px-2 py-0.5 text-[11px] font-semibold ${
                              gym.allowsDryChalk
                                ? 'bg-emerald-500/15 text-emerald-400'
                                : 'bg-amber-500/15 text-amber-300'
                            }`}
                          >
                            {gym.allowsDryChalk
                              ? isZh
                                ? '准用乾鎂粉'
                                : 'Dry Chalk OK'
                              : isZh
                                ? '僅限液體鎂粉'
                                : 'Liquid Chalk Only'}
                          </span>
                          {gym.hasComboRack && (
                            <span className="rounded bg-blue-500/15 px-2 py-0.5 text-[11px] font-semibold text-blue-400">
                              Combo Rack
                            </span>
                          )}
                          {gym.hasCalibratedPlates && (
                            <span className="rounded bg-red-500/15 px-2 py-0.5 text-[11px] font-semibold text-red-400">
                              Calibrated kg
                            </span>
                          )}
                          {gym.is24Hours && (
                            <span className="rounded bg-white/10 px-2 py-0.5 text-[11px] font-semibold text-white">
                              24H
                            </span>
                          )}
                        </div>

                        {(gym.notesZh || gym.notesEn) && (
                          <p className="mt-3 text-xs leading-relaxed text-[#9aa3b2]">
                            {isZh ? gym.notesZh : gym.notesEn}
                          </p>
                        )}
                      </>
                    )}
                  </div>

                  <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-white/5 pt-3 text-xs">
                    <button
                      type="button"
                      onClick={() => setActiveGymId(gym.id)}
                      className="inline-flex items-center gap-1 font-semibold text-[#c7cfdc] hover:text-white"
                    >
                      <MessageSquare className="h-3.5 w-3.5 text-red-400" />
                      {isZh ? '詳情與短評' : 'Details & Reviews'}
                    </button>

                    <div className="flex items-center gap-3">
                      {!gym.verified && (
                        <button
                          type="button"
                          onClick={() => openClaimModal(gym)}
                          className="text-[11px] text-[#6b7485] underline-offset-2 hover:text-[#9aa3b2] hover:underline"
                        >
                          {isZh ? '場主認證' : 'Owner Verify'}
                        </button>
                      )}
                      <a
                        href={`https://www.google.com/maps/search/?api=1&query=${gym.mapsQuery}`}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 font-semibold text-blue-400 hover:text-blue-300"
                      >
                        {t.gyms.navigate}
                        <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {visibleCount < filteredApproved.length && (
            <div className="flex justify-center gap-2 pt-2">
              <button
                type="button"
                onClick={() => setVisibleCount((c) => c + PAGE_SIZE)}
                className="btn-secondary rounded-lg px-5 py-2.5 text-xs font-semibold"
              >
                {isZh
                  ? `顯示更多 (+${Math.min(PAGE_SIZE, filteredApproved.length - visibleCount)} 間)`
                  : `Load More (+${Math.min(PAGE_SIZE, filteredApproved.length - visibleCount)})`}
              </button>
              <button
                type="button"
                onClick={() => setVisibleCount(filteredApproved.length)}
                className="btn-secondary rounded-lg px-4 py-2.5 text-xs font-semibold text-[#9aa3b2]"
              >
                {isZh ? `顯示全部 (${filteredApproved.length})` : `Show All (${filteredApproved.length})`}
              </button>
            </div>
          )}
        </>
      )}

      {/* Gym Detail & Multi-Dimension Rating / Review Modal */}
      {activeGym && (
        <GymDetailModal
          gym={activeGym}
          locale={locale}
          summary={ratingSummaries[activeGym.id]}
          isFav={favorites.includes(activeGym.id)}
          onToggleFav={() => toggleFavorite(activeGym.id)}
          onRequestAuth={() => onOpenAuth?.()}
          onClaimGym={(g) => openClaimModal(g)}
          onRatingSubmitted={(gid, st) => {
            setUserRatings((prev) => {
              const next = { ...prev, [gid]: st };
              try {
                localStorage.setItem(RATINGS_STORAGE_KEY, JSON.stringify(next));
              } catch {
                // ignore
              }
              return next;
            });
            refreshFromCloud();
          }}
          onClose={() => setActiveGymId(null)}
        />
      )}

      {/* Owner Submission / Claim Verification Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="surface-card max-h-[90vh] w-full max-w-md overflow-y-auto rounded-xl p-5">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-base font-bold text-white">
                {claimTargetId
                  ? isZh
                    ? '場主認領認證（更新器材與收費）'
                    : 'Claim & Verify Existing Gym'
                  : isZh
                    ? '場主申請上架（認證審核制）'
                    : 'Owner Gym Submission (Verification Required)'}
              </h2>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="rounded p-1 text-[#9aa3b2] hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="mb-3 rounded-lg border border-amber-500/25 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
              {isZh
                ? '為確保場地資料真實可靠，提交後需由管理員核實商業登記（BR）或官方 IG，通過認證後方會公開器材、收費與試玩聯絡。'
                : 'Submissions remain pending until an admin verifies your BR or official IG via /admin.'}
            </p>
            <form onSubmit={handleSubmitGym} className="space-y-3">
              <div>
                <label className="mb-1 block text-xs text-[#9aa3b2]">
                  {isZh ? '場地／分店名稱' : 'Gym / Branch Name'}
                </label>
                <input
                  required
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  className="input-iron w-full rounded-lg px-3 py-2 text-sm"
                  placeholder="例：荃灣重鐵健力館"
                />
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="mb-1 block text-xs text-[#9aa3b2]">{isZh ? '場地類別' : 'Brand / Type'}</label>
                  <select
                    value={newChain}
                    onChange={(e) => setNewChain(e.target.value as HkGymChain)}
                    className="input-iron w-full rounded-lg px-2.5 py-2 text-sm"
                  >
                    {(Object.keys(CHAIN_LABELS) as HkGymChain[]).map((k) => (
                      <option key={k} value={k} className="bg-[#15181e]">
                        {isZh ? CHAIN_LABELS[k].zh : CHAIN_LABELS[k].en}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs text-[#9aa3b2]">{t.gyms.district}</label>
                  <select
                    value={newRegion}
                    onChange={(e) => setNewRegion(e.target.value as HkRegion)}
                    className="input-iron w-full rounded-lg px-2.5 py-2 text-sm"
                  >
                    <option value="hk-island" className="bg-[#15181e]">
                      {t.gyms.hkIsland}
                    </option>
                    <option value="kowloon" className="bg-[#15181e]">
                      {t.gyms.kowloon}
                    </option>
                    <option value="new-territories" className="bg-[#15181e]">
                      {t.gyms.newTerritories}
                    </option>
                    <option value="islands" className="bg-[#15181e]">
                      {isZh ? '離島' : 'Islands'}
                    </option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="mb-1 block text-xs text-[#9aa3b2]">
                    {isZh ? '分區 (例：荃灣)' : 'District'}
                  </label>
                  <input
                    required
                    value={newDistrict}
                    onChange={(e) => setNewDistrict(e.target.value)}
                    className="input-iron w-full rounded-lg px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs text-[#9aa3b2]">{t.gyms.mtr}</label>
                  <input
                    value={newMtr}
                    onChange={(e) => setNewMtr(e.target.value)}
                    className="input-iron w-full rounded-lg px-3 py-2 text-sm"
                    placeholder="地址 / 港鐵出口"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="mb-1 block text-xs text-[#9aa3b2]">{t.gyms.dropIn} (HK$, 0=會員制)</label>
                  <input
                    type="number"
                    value={newDropIn}
                    onChange={(e) => setNewDropIn(Number(e.target.value))}
                    className="input-iron font-mono-num w-full rounded-lg px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs text-[#9aa3b2]">{isZh ? '月費參考 (HK$)' : 'Monthly (HK$)'}</label>
                  <input
                    type="number"
                    value={newMonthly}
                    onChange={(e) => setNewMonthly(Number(e.target.value))}
                    className="input-iron font-mono-num w-full rounded-lg px-3 py-2 text-sm"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="mb-1 block text-xs text-[#9aa3b2]">{isZh ? 'WhatsApp 查詢（選填）' : 'WhatsApp (opt)'}</label>
                  <input
                    value={newWhatsapp}
                    onChange={(e) => setNewWhatsapp(e.target.value)}
                    className="input-iron w-full rounded-lg px-3 py-2 text-sm"
                    placeholder="85291234567"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs text-[#9aa3b2]">{isZh ? '官方 IG（選填）' : 'Instagram (opt)'}</label>
                  <input
                    value={newIg}
                    onChange={(e) => setNewIg(e.target.value)}
                    className="input-iron w-full rounded-lg px-3 py-2 text-sm"
                    placeholder="@yourgym_hk"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1 block text-xs text-[#9aa3b2]">{isZh ? '營業時間（選填）' : 'Opening Hours (opt)'}</label>
                <input
                  value={newOpeningHours}
                  onChange={(e) => setNewOpeningHours(e.target.value)}
                  className="input-iron w-full rounded-lg px-3 py-2 text-sm"
                  placeholder="24 小時 / 07:00 - 23:00"
                />
              </div>
              <div className="flex flex-wrap gap-3 text-xs text-[#d4dae4]">
                <label className="flex cursor-pointer items-center gap-1.5">
                  <input type="checkbox" checked={newChalk} onChange={(e) => setNewChalk(e.target.checked)} className="accent-red-600" />
                  {isZh ? '准用乾鎂粉' : 'Dry Chalk OK'}
                </label>
                <label className="flex cursor-pointer items-center gap-1.5">
                  <input type="checkbox" checked={newCombo} onChange={(e) => setNewCombo(e.target.checked)} className="accent-red-600" />
                  Combo Rack
                </label>
                <label className="flex cursor-pointer items-center gap-1.5">
                  <input type="checkbox" checked={newCalibrated} onChange={(e) => setNewCalibrated(e.target.checked)} className="accent-red-600" />
                  Calibrated kg
                </label>
                <label className="flex cursor-pointer items-center gap-1.5">
                  <input type="checkbox" checked={new24h} onChange={(e) => setNew24h(e.target.checked)} className="accent-red-600" />
                  24H
                </label>
              </div>
              <div>
                <label className="mb-1 block text-xs text-[#9aa3b2]">{isZh ? '場地器材簡介（選填）' : 'Equipment Notes (opt)'}</label>
                <textarea
                  rows={2}
                  value={newNote}
                  onChange={(e) => setNewNote(e.target.value)}
                  className="input-iron w-full rounded-lg px-3 py-2 text-xs"
                  placeholder="例：Eleiko Combo Rack x2、Rogue Ohio Power Bar、硬舉台"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-amber-300">
                  {isZh ? '場主認證憑證（必填：BR 編號 / 官方 IG / 聯絡電話）' : 'Verification Proof (Required: BR / IG / Contact)'}
                </label>
                <input
                  required
                  value={newProof}
                  onChange={(e) => setNewProof(e.target.value)}
                  className="input-iron w-full rounded-lg border-amber-500/40 px-3 py-2 text-sm"
                  placeholder="例：BR 12345678 / @hk_iron_gym"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="btn-secondary rounded-lg px-4 py-2 text-xs font-semibold"
                >
                  {t.common.close}
                </button>
                <button type="submit" className="btn-primary rounded-lg px-4 py-2 text-xs font-semibold">
                  {isZh ? '提交認證審核' : 'Submit for Verification'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
