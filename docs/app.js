(() => {
  "use strict";

  const STORAGE_KEYS = {
    SETTINGS: "blocktube_android_web_settings_v1",
    FAVORITES: "blocktube_web_favorites_v1",
    HISTORY: "blocktube_web_history_v1",
  };

  const DEFAULT_PIPED_APIS = [
    "https://api.piped.private.coffee",
    "https://pipedapi.leptons.xyz",
    "https://pipedapi.nosebs.ru",
  ];

  // 맥 서버 없이 100% 무료·무광고 HTTP 206 프록시 스트림을 제공하는 공개 Invidious API 목록
  const DEFAULT_INVIDIOUS_STREAM_APIS = [
    "https://yt.chocolatemoo53.com",
  ];

  const TOPICS = [
    { id: "TRENDING", label: "인기", code: "HOT", desc: "지금 가장 화제인 인기 급상승 영상", query: "한국 인기 급상승 동영상" },
    { id: "MUSIC", label: "음악", code: "MUS", desc: "광고 없는 음악 · 플레이리스트 감상", query: "인기 음악 플레이리스트 공식 MV" },
    { id: "POLITICS", label: "정치", code: "POL", desc: "국내외 정치 뉴스 및 시사 분석", query: "정치 뉴스 시사 분석" },
    { id: "ECONOMY", label: "경제", code: "ECO", desc: "경제 동향, 증시, 재테크 이슈", query: "경제 뉴스 증시 재테크" },
    { id: "SCIENCE", label: "과학", code: "SCI", desc: "우주, 물리, 자연, 최신 과학 해설", query: "과학 다큐 우주 신기술 해설" },
    { id: "TECH", label: "테크", code: "TEC", desc: "IT 기기, AI, 가젯 리뷰", query: "IT 테크 신제품 AI 리뷰" },
    { id: "GAMING", label: "게임", code: "GAM", desc: "콘솔, 인디, 레트로 게임 소식", query: "게임 리뷰 신작 레트로 게임" },
    { id: "DOCUMENTARY", label: "다큐", code: "DOC", desc: "역사, 세계, 교양 다큐멘터리", query: "다큐멘터리 역사 교양 지식" },
  ];

  const MUSIC_GENRES = [
    { id: "ALL", label: "인기 음악", query: "한국 인기 음악 플레이리스트 공식 MV" },
    { id: "KPOP", label: "K-POP", query: "최신 KPOP 인기곡 플레이리스트" },
    { id: "LOFI", label: "로파이·집중", query: "lofi hip hop study beats playlist" },
    { id: "JAZZ", label: "재즈·카페", query: "카페 재즈 플레이리스트 부드러운 음악" },
    { id: "BALLAD", label: "발라드", query: "감성 발라드 모음 플레이리스트" },
    { id: "CLASSIC", label: "클래식·피아노", query: "클래식 피아노 명곡 모음" },
  ];

  const MUSIC_GENRE_REFRESH_QUERIES = {
    ALL: [
      "2026 최신 인기 가요 모음",
      "한국 음원 차트 인기곡 플레이리스트",
      "드라이브 신나는 한국 노래 모음",
      "요즘 뜨는 인디 힙합 R&B 음악",
      "오늘 듣기 좋은 감성 팝송 모음",
      "유튜브 인기 뮤직비디오 모음",
      "출퇴근길 추천 음악 플레이리스트",
      "국내 페스티벌 라이브 무대 모음",
    ],
    KPOP: [
      "최신 케이팝 신곡 뮤직비디오",
      "걸그룹 보이그룹 히트곡 모음",
      "KPOP 댄스 인기곡 플레이리스트",
      "음방 1위 케이팝 무대 모음",
      "청량한 KPOP 여름 드라이브 곡",
      "2026 KPOP 차트 인기 노래",
    ],
    LOFI: [
      "chillhop beats to relax study",
      "새벽 감성 로파이 비트 모음",
      "코딩할 때 듣는 잔잔한 로파이",
      "japanese lofi hip hop chill mix",
      "비오는 날 로파이 재즈 비트",
      "공부 집중용 인스트루멘탈 비트",
    ],
    JAZZ: [
      "뉴욕 재즈 바 분위기 음악",
      "아침 커피와 듣는 보사노바 재즈",
      "비오는 날 카페 재즈 피아노",
      "스무스 재즈 색소폰 연주 모음",
      "저녁에 듣기 좋은 감성 재즈",
      "호텔 라운지 재즈 플레이리스트",
    ],
    BALLAD: [
      "한국 감성 발라드 명곡 모음",
      "비오는 날 듣기 좋은 발라드",
      "새벽에 듣는 이별 발라드 모음",
      "드라마 OST 명곡 플레이리스트",
      "90년대 2000년대 레전드 발라드",
      "최신 한국 발라드 인기곡",
    ],
    CLASSIC: [
      "쇼팽 모차르트 피아노 명곡",
      "잠잘 때 듣는 잔잔한 클래식",
      "지브리 OST 피아노 오케스트라",
      "베토벤 비발디 클래식 협주곡",
      "집중력 높이는 클래식 바이올린",
      "아침을 여는 상쾌한 클래식",
    ],
  };

  const TOPIC_REFRESH_QUERIES = {
    POLITICS: ["국회 정치 뉴스 핵심 요약", "국제 정세 외교 안보 분석", "오늘의 시사 토론 이슈", "정치 평론 최신 뉴스", "글로벌 지정학 이슈 해설"],
    ECONOMY: ["미국 증시 나스닥 시황 분석", "한국 경제 부동산 전망", "금리 환율 투자 전략", "재테크 주식 시장 핵심", "글로벌 빅테크 실적 분석"],
    SCIENCE: ["최신 우주 천문학 다큐", "양자역학 물리학 쉽게 설명", "뇌과학 생물학 신기한 사실", "기후 에너지 미래 과학", "우주 망원경 최신 발견"],
    TECH: ["최신 스마트폰 노트북 리뷰", "AI 인공지능 신기술 트렌드", "애플 맥북 아이폰 팁", "개발자 IT 기기 추천", "로봇 자율주행 최신 기술"],
    GAMING: ["최신 스팀 인디 게임 추천", "콘솔 대작 게임 리뷰", "레트로 고전 게임 명작", "닌텐도 플스 신작 소식", "게임 스토리 명장면 요약"],
    DOCUMENTARY: ["세계사 미스터리 다큐멘터리", "자연 동물 다큐 고화질", "한국사 역사 이야기 해설", "건축 문명 다큐멘터리", "인물 사건 실화 다큐"],
  };

  const TRENDING_DIVERSE_QUERIES = [
    "오늘 최신 인기 영상",
    "최신 예능 하이라이트",
    "실시간 화제 뉴스",
    "최신 IT 테크 리뷰",
    "인기 음악 플레이리스트",
    "최신 과학 다큐멘터리",
    "한국 브이로그 추천",
    "최신 게임 리뷰",
    "경제 재테크 최신",
    "여행 맛집 추천 영상",
  ];

  const FEED_SUFFIXES = ["최신", "추천", "화제", "인기", "모음", "핵심", "하이라이트", "리뷰", "이슈"];

  const defaultSettings = {
    accent: "SIGNAL_ORANGE",
    fontScale: "NORMAL",
    showTopicBar: true,
    defaultTopic: "TRENDING",
    defaultRate: 1.0,
    preferNativeStream: true,
    audioOnly: false,
    maxQuality: 720, // 480 | 720 | 1080
    audioLanguage: "KOREAN", // KOREAN | ORIGINAL | ENGLISH
    captionsEnabled: true,
    captionLanguage: "ko", // ko | en | orig | off
    backgroundPlay: true,
    customBackendUrl: "",
  };

  function loadJson(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  }

  function saveJson(key, val) {
    try {
      localStorage.setItem(key, JSON.stringify(val));
    } catch {}
  }

  const state = {
    settings: { ...defaultSettings, ...loadJson(STORAGE_KEYS.SETTINGS, {}) },
    favorites: loadJson(STORAGE_KEYS.FAVORITES, []),
    history: loadJson(STORAGE_KEYS.HISTORY, []),
    activeTopic: "TRENDING",
    activeMusicGenre: "ALL",
    libraryMode: "NONE",
    searchQuery: null,
    feedVideos: [],
    selectedVideo: null,
    relatedVideos: [],
    isMinimized: false,
    useNativeStream: true,
    audioOnly: false,
    repeatOne: false,
    playbackRate: 1.0,
    feedToken: 0,
    videoToken: 0,
    feedMoreStep: 0,
    trendingRefreshIdx: 0,
    topicRefreshIdx: {},
    relatedMoreStep: 0,
    isLoadingMore: false,
    sleepRemainingSec: null,
    sleepInterval: null,
    osdTimer: null,
    suggestTimer: null,
    activeSettingsTab: "playback",
    autoTunnelEndpoint: "",
    isDualSync: false,
    invidiousApis: [...DEFAULT_INVIDIOUS_STREAM_APIS],
    mediaUnlocked: false,
    playbackWatchdog: null,
    captionBlobUrl: null,
    streamCache: new Map(), // videoId -> { ts, data }
    prefetchInFlight: new Set(),
  };

  state.activeTopic = state.settings.defaultTopic || "TRENDING";
  state.playbackRate = Number(state.settings.defaultRate) || 1.0;
  state.useNativeStream = !!state.settings.preferNativeStream;
  state.audioOnly = !!state.settings.audioOnly;

  const el = {
    topicBar: document.getElementById("topic-bar"),
    brandHome: document.getElementById("brand-home"),
    topicNav: document.getElementById("topic-nav"),
    adfreeStatusBadge: document.getElementById("adfree-status-badge"),
    sleepBadge: document.getElementById("sleep-badge"),
    btnSearchToggle: document.getElementById("btn-search-toggle"),
    btnRefresh: document.getElementById("btn-refresh"),
    btnSettings: document.getElementById("btn-settings"),
    searchBar: document.getElementById("search-bar"),
    searchForm: document.getElementById("search-form"),
    searchInput: document.getElementById("search-input"),
    btnSearchClose: document.getElementById("btn-search-close"),
    searchSuggestions: document.getElementById("search-suggestions"),
    musicBar: document.getElementById("music-bar"),
    musicGenreList: document.getElementById("music-genre-list"),
    contextBar: document.getElementById("context-bar"),
    contextLabel: document.getElementById("context-label"),
    btnContextBack: document.getElementById("btn-context-back"),
    feedView: document.getElementById("feed-view"),
    ptrIndicator: document.getElementById("ptr-indicator"),
    feedStatus: document.getElementById("feed-status"),
    feedGrid: document.getElementById("feed-grid"),
    btnLoadMore: document.getElementById("btn-load-more"),
    watchView: document.getElementById("watch-view"),
    ytIframe: document.getElementById("yt-iframe"),
    nativeVideo: document.getElementById("native-video"),
    audioOnlyStage: document.getElementById("audio-only-stage"),
    audioAlbumArt: document.getElementById("audio-album-art"),
    nativeAudio: document.getElementById("native-audio"),
    playerLoading: document.getElementById("player-loading"),
    btnAudioOnly: document.getElementById("btn-audio-only"),
    btnQuality: document.getElementById("btn-quality"),
    btnAudioLang: document.getElementById("btn-audio-lang"),
    btnCaption: document.getElementById("btn-caption"),
    btnRepeat: document.getElementById("btn-repeat"),
    btnSpeed: document.getElementById("btn-speed"),
    btnModeToggle: document.getElementById("btn-mode-toggle"),
    btnCopyLink: document.getElementById("btn-copy-link"),
    btnMinimize: document.getElementById("btn-minimize"),
    watchTitle: document.getElementById("watch-title"),
    btnToggleFav: document.getElementById("btn-toggle-fav"),
    watchDescBox: document.getElementById("watch-desc-box"),
    watchMeta: document.getElementById("watch-meta"),
    btnToggleDesc: document.getElementById("btn-toggle-desc"),
    watchDesc: document.getElementById("watch-desc"),
    watchChannelRow: document.getElementById("watch-channel-row"),
    watchChannelAvatar: document.getElementById("watch-channel-avatar"),
    watchChannel: document.getElementById("watch-channel"),
    relatedGrid: document.getElementById("related-grid"),
    btnMoreRelated: document.getElementById("btn-more-related"),
    miniBar: document.getElementById("mini-bar"),
    miniProgressFill: document.getElementById("mini-progress-fill"),
    miniThumb: document.getElementById("mini-thumb"),
    miniRestoreArea: document.getElementById("mini-restore-area"),
    miniTitle: document.getElementById("mini-title"),
    miniChannel: document.getElementById("mini-channel"),
    btnMiniRestore: document.getElementById("btn-mini-restore"),
    btnMiniClose: document.getElementById("btn-mini-close"),
    botBack: document.getElementById("bot-back"),
    botBackLabel: document.getElementById("bot-back-label"),
    botHome: document.getElementById("bot-home"),
    botMusic: document.getElementById("bot-music"),
    botSearch: document.getElementById("bot-search"),
    botSettings: document.getElementById("bot-settings"),
    osdBadge: document.getElementById("osd-badge"),
    settingsModal: document.getElementById("settings-modal"),
    btnSettingsClose: document.getElementById("btn-settings-close"),
    settingsBody: document.getElementById("settings-body"),
    pickerModal: document.getElementById("picker-modal"),
    pickerTitle: document.getElementById("picker-title"),
    pickerList: document.getElementById("picker-list"),
    btnPickerClose: document.getElementById("btn-picker-close"),
  };

  function showOsd(msg) {
    el.osdBadge.textContent = msg;
    el.osdBadge.classList.remove("hidden");
    clearTimeout(state.osdTimer);
    state.osdTimer = setTimeout(() => el.osdBadge.classList.add("hidden"), 1500);
  }

  function applyTheme() {
    document.body.dataset.accent = state.settings.accent || "SIGNAL_ORANGE";
    document.body.dataset.font = state.settings.fontScale || "NORMAL";
    el.topicBar.classList.toggle("hidden", !state.settings.showTopicBar);
  }

  function saveSettings() {
    saveJson(STORAGE_KEYS.SETTINGS, state.settings);
    applyTheme();
  }

  function ytThumbUrl(videoId) {
    return `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
  }

  function resolveAvatarUrl(rawUrl) {
    if (!rawUrl) return "";
    try {
      const u = new URL(rawUrl);
      const hostParam = u.searchParams.get("host");
      if (hostParam && hostParam.includes("ggpht.com")) {
        return `https://${hostParam}${u.pathname}`;
      }
      if (u.hostname.includes("proxy.piped.")) return "";
    } catch {
      return "";
    }
    return rawUrl;
  }

  function formatDuration(sec) {
    const s = Number(sec);
    if (!Number.isFinite(s) || s <= 0) return "";
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const r = Math.floor(s % 60);
    const pad = (n) => String(n).padStart(2, "0");
    return h > 0 ? `${h}:${pad(m)}:${pad(r)}` : `${m}:${pad(r)}`;
  }

  function formatKoreanViews(n) {
    const num = Number(n);
    if (!Number.isFinite(num) || num <= 0) return "";
    if (num >= 100_000_000) return `조회수 ${(num / 100_000_000).toFixed(1)}억회`;
    if (num >= 10_000) {
      const v = num / 10_000;
      return v >= 10 ? `조회수 ${Math.floor(v)}만회` : `조회수 ${v.toFixed(1)}만회`;
    }
    if (num >= 1000) return `조회수 ${(num / 1000).toFixed(1)}천회`;
    return `조회수 ${num}회`;
  }

  function extractVideoId(input) {
    if (!input) return null;
    const trimmed = input.trim();
    if (/^[a-zA-Z0-9_-]{11}$/.test(trimmed)) return trimmed;
    try {
      const u = new URL(trimmed);
      if (u.hostname.includes("youtu.be")) {
        const seg = u.pathname.replace("/", "").slice(0, 11);
        return /^[a-zA-Z0-9_-]{11}$/.test(seg) ? seg : null;
      }
      const v = u.searchParams.get("v");
      if (v && /^[a-zA-Z0-9_-]{11}$/.test(v)) return v;
      const m = u.pathname.match(/\/(?:shorts|embed|live)\/([a-zA-Z0-9_-]{11})/);
      if (m) return m[1];
    } catch {
      const m = trimmed.match(/[?&]v=([a-zA-Z0-9_-]{11})/);
      if (m) return m[1];
    }
    return null;
  }

  async function fetchPipedJson(path) {
    for (const base of DEFAULT_PIPED_APIS) {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 6500);
      try {
        const res = await fetch(`${base}${path}`, { signal: ctrl.signal });
        clearTimeout(timer);
        if (res.ok) return await res.json();
      } catch {
        clearTimeout(timer);
      }
    }
    return null;
  }

  function formatDateYmd(date) {
    if (!(date instanceof Date) || Number.isNaN(date.getTime())) return "";
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, "0");
    const d = String(date.getDate()).padStart(2, "0");
    return `${y}.${m}.${d}`;
  }

  function formatElapsedFromEpoch(ms) {
    const t = Number(ms);
    if (!Number.isFinite(t) || t <= 0) return "";
    const sec = Math.max(0, Math.floor((Date.now() - t) / 1000));
    if (sec < 60) return "방금 전";
    if (sec < 3600) return `${Math.floor(sec / 60)}분 전`;
    if (sec < 86400) return `${Math.floor(sec / 3600)}시간 전`;
    if (sec < 86400 * 7) return `${Math.floor(sec / 86400)}일 전`;
    if (sec < 86400 * 30) return `${Math.floor(sec / (86400 * 7))}주 전`;
    if (sec < 86400 * 365) return `${Math.floor(sec / (86400 * 30))}개월 전`;
    return `${Math.floor(sec / (86400 * 365))}년 전`;
  }

  function estimateUploadDate(publishedText, uploadedEpochMs = 0) {
    const epoch = Number(uploadedEpochMs);
    if (Number.isFinite(epoch) && epoch > 0) {
      const ms = epoch < 1e12 ? epoch * 1000 : epoch;
      return formatDateYmd(new Date(ms));
    }
    const s = String(publishedText || "").trim();
    if (!s) return "";
    const iso = s.match(/(\d{4})\s*[.-]\s*(\d{1,2})\s*[.-]\s*(\d{1,2})/);
    if (iso) return `${iso[1]}.${String(Number(iso[2])).padStart(2, "0")}.${String(Number(iso[3])).padStart(2, "0")}`;
    const now = new Date();
    const low = s.toLowerCase();
    if (s.includes("방금") || s.includes("오늘") || low.includes("just now") || low.includes("today")) {
      return formatDateYmd(now);
    }
    if (s.includes("어제") || low.includes("yesterday")) {
      return formatDateYmd(new Date(now.getTime() - 86400 * 1000));
    }
    const numM = s.match(/(\d+)/);
    if (!numM) return "";
    const n = Number(numM[1]);
    let deltaMs = 0;
    if (s.includes("초 전") || s.includes("분 전") || low.includes("second") || low.includes("minute")) deltaMs = 0;
    else if (s.includes("시간 전") || low.includes("hour")) deltaMs = n * 3600 * 1000;
    else if (s.includes("일 전") || low.includes("day")) deltaMs = n * 86400 * 1000;
    else if (s.includes("주 전") || low.includes("week")) deltaMs = n * 7 * 86400 * 1000;
    else if (s.includes("개월 전") || low.includes("month")) deltaMs = n * 30 * 86400 * 1000;
    else if (s.includes("년 전") || low.includes("year")) deltaMs = n * 365 * 86400 * 1000;
    else return "";
    return formatDateYmd(new Date(now.getTime() - deltaMs));
  }

  function buildMetaText(viewCountText, publishedTimeText, uploadDateText) {
    const resolvedDate = uploadDateText || estimateUploadDate(publishedTimeText);
    const parts = [];
    for (const p of [viewCountText, publishedTimeText, resolvedDate]) {
      if (p && !parts.includes(p)) parts.push(p);
    }
    return parts.join(" · ") || "YouTube";
  }

  function normalizePipedItem(item) {
    if (!item) return null;
    const rawUrl = item.url || "";
    const videoId = extractVideoId(rawUrl.startsWith("http") ? rawUrl : `https://youtube.com${rawUrl}`);
    if (!videoId) return null;
    const durSec = Number(item.duration);
    const isLive = !Number.isFinite(durSec) || durSec <= 0;
    const uploadedMs = Number(item.uploaded) > 0 ? Number(item.uploaded) : 0;
    const publishedTimeText =
      (uploadedMs > 0 ? formatElapsedFromEpoch(uploadedMs) : "") ||
      item.uploadedDate ||
      (isLive ? "실시간" : "");
    const uploadDateText = estimateUploadDate(item.uploadedDate || publishedTimeText, uploadedMs);
    return {
      videoId,
      title: item.title || "제목 없음",
      channelName: item.uploaderName || "YouTube",
      channelAvatarUrl: resolveAvatarUrl(item.uploaderAvatar || ""),
      viewCountText: item.views >= 0 ? formatKoreanViews(item.views) : "",
      publishedTimeText,
      uploadDateText,
      durationText: isLive ? "LIVE" : formatDuration(durSec),
      isLive,
      thumbnailUrl: ytThumbUrl(videoId),
    };
  }

  async function apiFetchTrending() {
    const data = await fetchPipedJson("/trending?region=KR");
    if (Array.isArray(data)) {
      const normal = data
        .map(normalizePipedItem)
        .filter((v) => v && !v.isLive && (v.uploadDateText || v.publishedTimeText));
      if (normal.length >= 6) return normal;
    }
    // Piped /trending?region=KR이 실시간(LIVE)만 반환할 경우 일반 인기 영상 검색으로 자동 보완
    const primary = await apiFetchSearch("오늘 최신 인기 영상");
    const filtered = primary.filter((v) => !v.isLive);
    if (filtered.length >= 6) return filtered;
    const backup = await apiFetchSearch("한국 인기 급상승 동영상");
    return backup.filter((v) => !v.isLive);
  }

  async function apiFetchSearch(query) {
    const q = encodeURIComponent(query.trim());
    const data = await fetchPipedJson(`/search?q=${q}&filter=videos`);
    const arr = Array.isArray(data) ? data : data?.items;
    if (Array.isArray(arr)) {
      return arr
        .filter((it) => !it.type || it.type === "stream")
        .map(normalizePipedItem)
        .filter(Boolean);
    }
    return [];
  }

  async function apiFetchSuggestions(query) {
    const q = encodeURIComponent(query.trim());
    if (!q) return [];
    const data = await fetchPipedJson(`/suggestions?query=${q}`);
    return Array.isArray(data) ? data.slice(0, 6) : [];
  }

  const SILENT_WAV_DATA_URI =
    "data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA";

  // iOS Safari / 모바일 브라우저 비동기 재생 잠금 해제 (사용자 탭 순간 동기 호출)
  function unlockMediaElements() {
    try {
      el.nativeVideo.playsInline = true;
      el.nativeVideo.autoplay = true;
      if (!state.mediaUnlocked) {
        state.mediaUnlocked = true;
        el.nativeAudio.muted = true;
        el.nativeAudio.src = SILENT_WAV_DATA_URI;
        const p = el.nativeAudio.play();
        if (p && typeof p.then === "function") {
          p.then(() => {
            if (el.nativeAudio.src === SILENT_WAV_DATA_URI) {
              el.nativeAudio.pause();
              el.nativeAudio.removeAttribute("src");
            }
            el.nativeAudio.muted = false;
          }).catch(() => {
            if (el.nativeAudio.src === SILENT_WAV_DATA_URI) {
              el.nativeAudio.removeAttribute("src");
            }
            el.nativeAudio.muted = false;
            state.mediaUnlocked = false;
          });
        } else {
          el.nativeAudio.muted = false;
        }
      }
    } catch {}
  }

  // 공개 Invidious 활성 API 서버 목록 자동 최신화 (맥 서버 전혀 불필요!)
  async function refreshPublicInvidiousInstances() {
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 5000);
      const res = await fetch("https://api.invidious.io/instances.json", { signal: ctrl.signal });
      clearTimeout(timer);
      if (res.ok) {
        const arr = await res.json();
        if (Array.isArray(arr)) {
          for (const entry of arr) {
            const info = Array.isArray(entry) ? entry[1] : null;
            if (info && info.type === "https" && info.api === true && typeof info.uri === "string") {
              const clean = info.uri.replace(/\/+$/, "");
              if (!state.invidiousApis.includes(clean)) {
                state.invidiousApis.push(clean);
              }
            }
          }
        }
      }
    } catch {}

    if (el.adfreeStatusBadge && state.invidiousApis.length > 0) {
      el.adfreeStatusBadge.textContent = "🛡 무광고";
      el.adfreeStatusBadge.classList.remove("hidden");
    }
  }

  function toProxiedStreamUrl(rawUrl, instanceBase) {
    if (!rawUrl) return null;
    if (rawUrl.startsWith("/")) return `${instanceBase}${rawUrl}`;
    try {
      const u = new URL(rawUrl);
      if (u.hostname.endsWith("googlevideo.com")) {
        return `${instanceBase}${u.pathname}${u.search}`;
      }
      return rawUrl;
    } catch {
      return null;
    }
  }

  const AUDIO_LANG_NAMES = {
    ko: "한국어",
    en: "영어",
    ja: "일본어",
    zh: "중국어",
    es: "스페인어",
    fr: "프랑스어",
    de: "독일어",
  };

  function parseAudioTrackMeta(rawUrl) {
    let lang = "";
    let isOriginal = false;
    let isDubbed = false;
    try {
      const u = new URL(rawUrl, "https://youtube.com");
      const xtags = u.searchParams.get("xtags") || "";
      if (xtags) {
        const langMatch = xtags.match(/lang=([a-zA-Z0-9-]+)/);
        if (langMatch) lang = langMatch[1].toLowerCase();
        isOriginal = xtags.includes("acont=original");
        isDubbed = xtags.includes("acont=dubbed");
      } else {
        // xtags가 없는 단일 오디오 영상은 원어로 취급
        isOriginal = true;
      }
    } catch {
      isOriginal = true;
    }

    const shortLang = lang.split("-")[0];
    const disp = AUDIO_LANG_NAMES[shortLang] || (shortLang ? shortLang.toUpperCase() : "원어");
    let label = disp;
    if (isOriginal) label = shortLang ? `원어(${disp})` : "원어";
    else if (isDubbed) label = `${disp}(더빙)`;
    return { lang, shortLang, isOriginal, isDubbed, label };
  }

  function pickPreferredAudioTrack(aacAudios, base) {
    if (!aacAudios.length) return { chosen: null, tracks: [] };

    // 같은 언어/타입 중 가장 고음질(bitrate) 트랙 1개씩만 남김
    const byKey = new Map();
    for (const f of aacAudios) {
      const meta = parseAudioTrackMeta(f.url);
      const key = `${meta.shortLang}|${meta.isOriginal ? "orig" : meta.isDubbed ? "dub" : "std"}`;
      const br = parseInt(f.bitrate || "0", 10);
      const prev = byKey.get(key);
      if (!prev || br > prev.bitrate) {
        byKey.set(key, {
          ...meta,
          bitrate: br,
          url: toProxiedStreamUrl(f.url, base),
        });
      }
    }

    const tracks = Array.from(byKey.values()).filter((t) => t.url);
    const mode = state.settings.audioLanguage || "KOREAN";

    const scoreTrack = (t) => {
      if (mode === "KOREAN") {
        // 1순위: 한국어(원어든 더빙이든), 2순위: 원어, 3순위: 영어, 나머지 더빙은 최하위
        if (t.shortLang === "ko" && t.isOriginal) return 100;
        if (t.shortLang === "ko") return 95;
        if (t.isOriginal) return 80;
        if (!t.isDubbed && t.shortLang === "en") return 60;
        if (t.shortLang === "en") return 50;
        return 10;
      }
      if (mode === "ENGLISH") {
        if (t.shortLang === "en" && t.isOriginal) return 100;
        if (t.shortLang === "en") return 95;
        if (t.isOriginal) return 80;
        if (t.shortLang === "ko") return 60;
        return 10;
      }
      // ORIGINAL (원어 우선)
      if (t.isOriginal) return 100;
      if (!t.isDubbed && t.shortLang === "ko") return 80;
      if (t.shortLang === "ko") return 70;
      return 10;
    };

    tracks.sort((a, b) => scoreTrack(b) - scoreTrack(a) || b.bitrate - a.bitrate);
    return { chosen: tracks[0] || null, tracks };
  }

  async function apiFetchServerlessInvidiousStream(videoId) {
    const cached = state.streamCache.get(videoId);
    if (cached && Date.now() - cached.ts < 15 * 60 * 1000) {
      return cached.data;
    }

    for (const base of state.invidiousApis) {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 9000);
      try {
        const res = await fetch(`${base}/api/v1/videos/${encodeURIComponent(videoId)}?local=true`, {
          signal: ctrl.signal,
        });
        clearTimeout(timer);
        if (!res.ok) continue;
        const d = await res.json();
        if (!d || d.error) continue;

        const formatStreams = Array.isArray(d.formatStreams) ? d.formatStreams : [];
        const adaptive = Array.isArray(d.adaptiveFormats) ? d.adaptiveFormats : [];

        // 1) 통합 MP4 (있으면 단일 재생)
        const muxedMp4 = formatStreams
          .filter((f) => String(f.type || "").includes("video/mp4") && f.url)
          .sort((a, b) => parseInt(b.resolution || "0", 10) - parseInt(a.resolution || "0", 10));

        // 2) 분리 DASH H.264 MP4 비디오 목록 전체 수집 (화질 전환용)
        const maxH = Number(state.settings.maxQuality) || 720;
        const avcByHeight = new Map();
        for (const f of adaptive) {
          const t = String(f.type || "");
          if (!t.includes("video/mp4") || !t.includes("avc1") || !f.url) continue;
          const height = parseInt(String(f.resolution || "0").replace(/\D/g, ""), 10) || 0;
          if (height <= 0) continue;
          const br = parseInt(f.bitrate || "0", 10);
          const prev = avcByHeight.get(height);
          if (!prev || br > prev.bitrate) {
            avcByHeight.set(height, {
              height,
              bitrate: br,
              label: `${height}p`,
              url: toProxiedStreamUrl(f.url, base),
              isMuxed: false,
            });
          }
        }
        const videoTracks = Array.from(avcByHeight.values())
          .filter((v) => v.url)
          .sort((a, b) => b.height - a.height);

        const chosenMuxed = muxedMp4[0] || null;
        const muxedHeight = chosenMuxed
          ? parseInt(String(chosenMuxed.resolution || "0").replace(/\D/g, ""), 10) || 0
          : 0;
        const fallbackMuxedUrl = chosenMuxed ? toProxiedStreamUrl(chosenMuxed.url, base) : null;

        // 공개 프록시 대역폭(~1.2Mbps)에서 1초 멈춤/버퍼링 없이 즉시 재생되도록 스마트 초기 화질 선택
        const lenSec = Number(d.lengthSeconds) || 0;
        const isMobileViewport = typeof window !== "undefined" && window.innerWidth <= 820;
        let targetStartH = maxH;
        if (lenSec >= 1500) targetStartH = Math.min(maxH, 360);
        else if (isMobileViewport) targetStartH = Math.min(maxH, 480);

        const preferredDash =
          videoTracks.find((v) => v.height <= targetStartH && (!v.bitrate || v.bitrate <= 1450000)) ||
          videoTracks.find((v) => v.height <= targetStartH) ||
          videoTracks.find((v) => v.height <= maxH) ||
          videoTracks[videoTracks.length - 1] ||
          null;

        // 3) AAC M4A 오디오 — xtags 언어 분석으로 한국어/원어 최우선 선택 (외국어 더빙 방지!)
        const aacAudios = adaptive
          .filter((f) => String(f.type || "").includes("audio/mp4") && f.url)
          .sort((a, b) => parseInt(b.bitrate || "0", 10) - parseInt(a.bitrate || "0", 10));

        const { chosen: chosenAudio, tracks: audioTracks } = pickPreferredAudioTrack(aacAudios, base);

        // 4) 자막 (WebVTT) 목록 수집
        const rawCaptions = Array.isArray(d.captions) ? d.captions : [];
        const captions = rawCaptions
          .map((c) => {
            if (!c || !c.url) return null;
            const code = String(c.language_code || "").toLowerCase();
            const shortCode = code.split("-")[0];
            const isAuto = String(c.label || "").toLowerCase().includes("auto-generated");
            return {
              label: c.label || code || "자막",
              languageCode: code,
              shortCode,
              isAuto,
              url: toProxiedStreamUrl(c.url, base),
            };
          })
          .filter((c) => c && c.url);

        const audioUrl = chosenAudio ? chosenAudio.url : null;
        const preferMuxedDirectly = Boolean(fallbackMuxedUrl) && (muxedHeight >= 720 || !preferredDash || !audioUrl);
        const muxedUrl = preferMuxedDirectly ? fallbackMuxedUrl : (preferredDash ? preferredDash.url : fallbackMuxedUrl);
        const isMuxed = preferMuxedDirectly || (!preferredDash && Boolean(fallbackMuxedUrl));

        if (!muxedUrl && !audioUrl) continue;

        const related = Array.isArray(d.recommendedVideos)
          ? d.recommendedVideos
              .map((rv) =>
                rv && rv.videoId
                  ? {
                      videoId: rv.videoId,
                      title: rv.title || "제목 없음",
                      channelName: rv.author || "YouTube",
                      channelAvatarUrl: "",
                      viewCountText: rv.viewCount >= 0 ? formatKoreanViews(rv.viewCount) : (rv.viewCountText || ""),
                      publishedTimeText: rv.publishedText || "",
                      uploadDateText: estimateUploadDate(rv.publishedText || "", rv.published || 0),
                      durationText: formatDuration(rv.lengthSeconds),
                      thumbnailUrl: ytThumbUrl(rv.videoId),
                    }
                  : null
              )
              .filter(Boolean)
          : [];

        const out = {
          isMuxed,
          muxedUrl,
          fallbackMuxedUrl,
          audioUrl,
          videoTracks,
          audioTracks,
          captions,
          selectedCaption: pickPreferredCaption(captions),
          selectedAudioLabel: chosenAudio?.label || "원어",
          qualityLabel: preferredDash
            ? preferredDash.label
            : (chosenMuxed ? `${chosenMuxed.resolution || "MP4"}` : "자동"),
          title: d.title || "",
          channelName: d.author || "",
          channelAvatarUrl: Array.isArray(d.authorThumbnails) && d.authorThumbnails.length
            ? resolveAvatarUrl(d.authorThumbnails[d.authorThumbnails.length - 1].url || "")
            : "",
          viewCountText: formatKoreanViews(d.viewCount),
          publishedTimeText: d.publishedText || "",
          uploadDateText: estimateUploadDate(d.publishedText || "", d.published || 0),
          description: d.description || "",
          relatedVideos: related,
        };
        if (state.streamCache.size > 40) state.streamCache.clear();
        state.streamCache.set(videoId, { ts: Date.now(), data: out });
        return out;
      } catch {
        clearTimeout(timer);
      }
    }
    return null;
  }

  async function apiFetchAdFreeBackendStream(videoId, audioOnly) {
    // 1순위: 사용자가 직접 설정한 백엔드 또는 로컬 서버가 켜져 있을 때
    const customBase = (state.settings.customBackendUrl || "").trim().replace(/\/+$/, "");
    const isLocalOrigin =
      location.hostname === "localhost" ||
      location.hostname === "127.0.0.1" ||
      /^192\.168\.|^10\.|^172\./.test(location.hostname);

    if (customBase || isLocalOrigin) {
      const base = customBase || "";
      try {
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), 8000);
        const res = await fetch(`${base}/api/stream?v=${encodeURIComponent(videoId)}&audio=${audioOnly ? 1 : 0}`, {
          signal: ctrl.signal,
        });
        clearTimeout(timer);
        if (res.ok) {
          const d = await res.json();
          if (d && !d.error) {
            return {
              isMuxed: !!d.isMuxed,
              muxedUrl: d.videoPath ? `${base}${d.videoPath}` : (d.videoUrl || null),
              hlsUrl: d.hlsUrl || null,
              audioUrl: d.audioPath ? `${base}${d.audioPath}` : (d.audioUrl || null),
              qualityLabel: d.qualityLabel || "720p",
            };
          }
        }
      } catch {}
    }

    // 2순위 (기본): 맥 서버 없이 24시간 무료 동작하는 공개 무광고 Invidious 206 프록시 스트림!
    return apiFetchServerlessInvidiousStream(videoId);
  }

  async function apiFetchStreamDetail(videoId) {
    const data = await fetchPipedJson(`/streams/${videoId}`);
    if (!data || data.error) return null;
    const related = Array.isArray(data.relatedStreams)
      ? data.relatedStreams.map(normalizePipedItem).filter(Boolean)
      : [];

    const videoStreams = (data.videoStreams || []).filter((s) => !s.videoOnly && s.url);
    const mp4Muxed = videoStreams
      .filter((s) => (s.mimeType || "").includes("mp4"))
      .sort((a, b) => (b.height || 0) - (a.height || 0));
    const bestMuxed = mp4Muxed[0] || videoStreams[0] || null;

    const audioStreams = (data.audioStreams || []).filter((s) => s.url);
    const mp4Audio = audioStreams
      .filter((s) => (s.mimeType || "").includes("mp4"))
      .sort((a, b) => (b.bitrate || 0) - (a.bitrate || 0));
    const bestAudio = mp4Audio[0] || audioStreams[0] || null;

    return {
      title: data.title || "",
      channelName: data.uploader || "",
      channelAvatarUrl: resolveAvatarUrl(data.uploaderAvatar || ""),
      viewCountText: formatKoreanViews(data.views),
      publishedTimeText: (data.uploadDate || "").slice(0, 10).replaceAll("-", "."),
      description: data.description || "",
      relatedVideos: related,
      hlsUrl: data.hls || null,
      muxedUrl: bestMuxed?.url || null,
      audioUrl: bestAudio?.url || null,
    };
  }

  // =========================================================================
  // 상단 TopicFeedBar & 하단 PersistentBottomBar
  // =========================================================================

  function buildTopicBar() {
    el.topicNav.innerHTML = "";
    for (const t of TOPICS) {
      const btn = document.createElement("button");
      btn.className = "topic-pill";
      btn.dataset.topic = t.id;
      btn.textContent = t.label;
      btn.addEventListener("click", () => loadTopicFeed(t.id));
      el.topicNav.appendChild(btn);
    }

    const favBtn = document.createElement("button");
    favBtn.className = "topic-pill";
    favBtn.dataset.lib = "FAVORITES";
    favBtn.textContent = "⭐ 즐겨찾기";
    favBtn.addEventListener("click", () => openLibraryMode("FAVORITES"));
    el.topicNav.appendChild(favBtn);

    const histBtn = document.createElement("button");
    histBtn.className = "topic-pill";
    histBtn.dataset.lib = "HISTORY";
    histBtn.textContent = "🕒 기록";
    histBtn.addEventListener("click", () => openLibraryMode("HISTORY"));
    el.topicNav.appendChild(histBtn);

    el.musicGenreList.innerHTML = "";
    for (const g of MUSIC_GENRES) {
      const btn = document.createElement("button");
      btn.className = "topic-pill";
      btn.dataset.genre = g.id;
      btn.textContent = g.label;
      btn.addEventListener("click", () => selectMusicGenre(g.id));
      el.musicGenreList.appendChild(btn);
    }
  }

  function updateBarsUI() {
    const isWatching = !el.watchView.classList.contains("hidden");
    const isSearchOpen = !el.searchBar.classList.contains("hidden");
    const isSettingsOpen = !el.settingsModal.classList.contains("hidden");

    el.topicBar.classList.toggle("hidden", isWatching || !state.settings.showTopicBar);

    el.topicNav.querySelectorAll("button").forEach((btn) => {
      if (btn.dataset.topic) {
        btn.classList.toggle(
          "active",
          state.libraryMode === "NONE" && !state.searchQuery && state.activeTopic === btn.dataset.topic
        );
      } else if (btn.dataset.lib) {
        btn.classList.toggle("active", state.libraryMode === btn.dataset.lib);
      }
    });

    const showMusic =
      !isWatching &&
      state.libraryMode === "NONE" &&
      !state.searchQuery &&
      state.activeTopic === "MUSIC";
    el.musicBar.classList.toggle("hidden", !showMusic);

    el.musicGenreList.querySelectorAll("button").forEach((btn) => {
      btn.classList.toggle("active", state.activeMusicGenre === btn.dataset.genre);
    });

    el.btnSearchToggle.classList.toggle("active", isSearchOpen);
    el.botBackLabel.textContent = isWatching ? "뒤로" : "위로";
    el.botHome.classList.toggle(
      "active",
      !isWatching && state.libraryMode === "NONE" && !state.searchQuery && state.activeTopic === "TRENDING"
    );
    el.botMusic.classList.toggle(
      "active",
      !isWatching && state.libraryMode === "NONE" && !state.searchQuery && state.activeTopic === "MUSIC"
    );
    el.botSearch.classList.toggle("active", isSearchOpen || !!state.searchQuery);
    el.botSettings.classList.toggle("active", isSettingsOpen);
  }

  function createVideoCardEl(video) {
    const card = document.createElement("article");
    card.className = "video-card";
    const meta = buildMetaText(video.viewCountText, video.publishedTimeText, video.uploadDateText);
    const safeThumb = video.videoId ? ytThumbUrl(video.videoId) : video.thumbnailUrl;
    const safeAvatar = resolveAvatarUrl(video.channelAvatarUrl || "");
    const avatarHtml = safeAvatar
      ? `<img loading="lazy" src="${safeAvatar}" alt="" onerror="this.remove()" />`
      : "▶";

    card.innerHTML = `
      <div class="thumb-wrap">
        <img loading="lazy" src="${safeThumb}" alt="" />
        ${video.durationText ? `<span class="duration-badge">${video.durationText}</span>` : ""}
      </div>
      <div class="card-body">
        <div class="channel-avatar">${avatarHtml}</div>
        <div class="card-text-col">
          <div class="card-title"></div>
          <div class="channel-line">
            <span class="yt-symbol">▶</span>
            <span class="card-channel"></span>
          </div>
          <div class="card-meta"></div>
        </div>
      </div>
    `;
    card.querySelector(".card-title").textContent = video.title;
    card.querySelector(".card-channel").textContent = video.channelName;
    card.querySelector(".card-meta").textContent = meta;
    // 카드를 누르기 직전(hover / 터치 시작) 미리 스트림 추출을 시작해 체감 대기 시간 단축
    const warmUp = () => {
      if (!video.videoId || state.streamCache.has(video.videoId) || state.prefetchInFlight.has(video.videoId)) return;
      state.prefetchInFlight.add(video.videoId);
      apiFetchServerlessInvidiousStream(video.videoId).finally(() => state.prefetchInFlight.delete(video.videoId));
    };
    card.addEventListener("pointerdown", warmUp, { passive: true });
    card.addEventListener("mouseenter", warmUp, { passive: true });
    card.addEventListener("click", () => openVideo(video));
    return card;
  }

  function renderGrid(container, items, append = false) {
    if (!append) container.innerHTML = "";
    const frag = document.createDocumentFragment();
    for (const v of items) frag.appendChild(createVideoCardEl(v));
    container.appendChild(frag);
  }

  function showFeedMessage(msg) {
    el.feedGrid.innerHTML = "";
    el.feedStatus.textContent = msg;
    el.feedStatus.classList.remove("hidden");
    el.btnLoadMore.classList.add("hidden");
  }

  // =========================================================================
  // 피드 / 검색 / 보관함
  // =========================================================================

  async function loadTopicFeed(topicId) {
    const topic = TOPICS.find((t) => t.id === topicId) || TOPICS[0];
    const isSameActiveTopic =
      state.activeTopic === topic.id &&
      state.libraryMode === "NONE" &&
      !state.searchQuery &&
      state.feedVideos.length > 0;
    if (isSameActiveTopic) {
      if (!el.watchView.classList.contains("hidden")) minimizeVideo();
      await refreshCurrentFeed();
      return;
    }

    state.activeTopic = topic.id;
    state.libraryMode = "NONE";
    state.searchQuery = null;
    state.feedMoreStep = 0;
    el.searchBar.classList.add("hidden");
    el.contextBar.classList.add("hidden");
    hideSuggestions();

    if (!el.watchView.classList.contains("hidden")) minimizeVideo();
    updateBarsUI();

    const token = ++state.feedToken;
    state.feedVideos = [];
    showFeedMessage(`${topic.label} 영상 불러오는 중...`);
    showOsd(`${topic.code} · ${topic.label} 피드`);

    let items = [];
    if (topic.id === "TRENDING") items = await apiFetchTrending();
    else if (topic.id === "MUSIC") {
      const genre = MUSIC_GENRES.find((g) => g.id === state.activeMusicGenre) || MUSIC_GENRES[0];
      items = await apiFetchSearch(genre.query);
    } else {
      items = await apiFetchSearch(topic.query);
    }

    if (token !== state.feedToken) return;
    state.feedVideos = items;
    if (!items.length) {
      showFeedMessage("영상을 불러오지 못했습니다. 새로고침을 눌러주세요.");
      return;
    }
    el.feedStatus.classList.add("hidden");
    el.btnLoadMore.classList.remove("hidden");
    renderGrid(el.feedGrid, items, false);
  }

  async function selectMusicGenre(genreId) {
    const genre = MUSIC_GENRES.find((g) => g.id === genreId) || MUSIC_GENRES[0];
    const isSameGenre =
      state.activeTopic === "MUSIC" &&
      state.activeMusicGenre === genre.id &&
      state.libraryMode === "NONE" &&
      !state.searchQuery &&
      state.feedVideos.length > 0;
    if (isSameGenre) {
      await refreshCurrentFeed();
      return;
    }

    state.activeTopic = "MUSIC";
    state.activeMusicGenre = genre.id;
    state.libraryMode = "NONE";
    state.searchQuery = null;
    state.feedMoreStep = 0;
    updateBarsUI();

    const token = ++state.feedToken;
    showFeedMessage(`🎵 ${genre.label} 불러오는 중...`);
    showOsd(`🎵 음악 · ${genre.label}`);
    const items = await apiFetchSearch(genre.query);
    if (token !== state.feedToken) return;
    state.feedVideos = items;
    if (!items.length) {
      showFeedMessage("음악 목록을 불러오지 못했습니다.");
      return;
    }
    el.feedStatus.classList.add("hidden");
    el.btnLoadMore.classList.remove("hidden");
    renderGrid(el.feedGrid, items, false);
  }

  async function searchVideos(rawQuery) {
    const q = rawQuery.trim();
    if (!q) return;
    el.searchBar.classList.add("hidden");
    hideSuggestions();

    const directId = extractVideoId(q);
    if (directId) {
      openVideo({
        videoId: directId,
        title: `YouTube 영상 (${directId})`,
        channelName: "YouTube",
        channelAvatarUrl: "",
        viewCountText: "",
        publishedTimeText: "",
        durationText: "",
        thumbnailUrl: ytThumbUrl(directId),
      });
      return;
    }

    state.libraryMode = "NONE";
    state.searchQuery = q;
    state.feedMoreStep = 0;
    if (!el.watchView.classList.contains("hidden")) minimizeVideo();
    updateBarsUI();

    el.contextLabel.textContent = `검색: "${q}"`;
    el.contextBar.classList.remove("hidden");

    const token = ++state.feedToken;
    showFeedMessage(`"${q}" 검색 중...`);
    showOsd(`검색: ${q}`);

    const items = await apiFetchSearch(q);
    if (token !== state.feedToken) return;
    state.feedVideos = items;
    if (!items.length) {
      showFeedMessage(`'${q}' 검색 결과가 없습니다.`);
      return;
    }
    el.feedStatus.classList.add("hidden");
    el.btnLoadMore.classList.remove("hidden");
    renderGrid(el.feedGrid, items, false);
  }

  async function loadMoreFeed() {
    if (state.isLoadingMore || state.libraryMode !== "NONE") return;
    state.isLoadingMore = true;
    el.btnLoadMore.textContent = "추천 영상 더 불러오는 중...";
    el.btnLoadMore.disabled = true;

    const token = state.feedToken;
    const existing = new Set(state.feedVideos.map((v) => v.videoId));
    let added = [];

    for (let attempt = 0; attempt < 3; attempt++) {
      state.feedMoreStep += 1;
      let query = "";
      if (state.activeTopic === "TRENDING" && !state.searchQuery) {
        query = TRENDING_DIVERSE_QUERIES[(state.feedMoreStep - 1) % TRENDING_DIVERSE_QUERIES.length];
      } else {
        const topic = TOPICS.find((t) => t.id === state.activeTopic) || TOPICS[0];
        const base =
          state.searchQuery ||
          (state.activeTopic === "MUSIC"
            ? (MUSIC_GENRES.find((g) => g.id === state.activeMusicGenre) || MUSIC_GENRES[0]).query
            : topic.query);
        const suffix = FEED_SUFFIXES[(state.feedMoreStep - 1) % FEED_SUFFIXES.length];
        query = `${base} ${suffix}`;
      }

      const items = await apiFetchSearch(query);
      if (token !== state.feedToken) {
        state.isLoadingMore = false;
        el.btnLoadMore.textContent = "영상 더 불러오기";
        el.btnLoadMore.disabled = false;
        return;
      }
      const unique = items.filter((v) => !existing.has(v.videoId));
      if (unique.length) {
        added = unique;
        break;
      }
    }

    state.isLoadingMore = false;
    el.btnLoadMore.textContent = "영상 더 불러오기";
    el.btnLoadMore.disabled = false;

    if (added.length) {
      state.feedVideos.push(...added);
      renderGrid(el.feedGrid, added, true);
    }
  }

  async function refreshCurrentFeed() {
    if (state.libraryMode !== "NONE") {
      openLibraryMode(state.libraryMode);
      return;
    }

    const prevIds = new Set(state.feedVideos.map((v) => v.videoId));
    const token = ++state.feedToken;
    state.feedMoreStep = 0;
    showOsd("🔄 새로운 영상으로 업데이트 중...");

    let items = [];
    if (state.searchQuery) {
      const key = `SEARCH:${state.searchQuery}`;
      const step = ((state.topicRefreshIdx[key] || 0) + 1) % (FEED_SUFFIXES.length + 1);
      state.topicRefreshIdx[key] = step;
      const q = step === 0 ? state.searchQuery : `${state.searchQuery} ${FEED_SUFFIXES[step - 1]}`;
      items = await apiFetchSearch(q);
    } else if (state.activeTopic === "TRENDING") {
      state.trendingRefreshIdx = (state.trendingRefreshIdx + 1) % (TRENDING_DIVERSE_QUERIES.length + 1);
      const raw =
        state.trendingRefreshIdx === 0
          ? await apiFetchTrending()
          : await apiFetchSearch(TRENDING_DIVERSE_QUERIES[state.trendingRefreshIdx - 1]);
      items = raw.filter((v) => !v.isLive);
    } else {
      const isMusic = state.activeTopic === "MUSIC";
      const key = isMusic ? `MUSIC:${state.activeMusicGenre}` : state.activeTopic;
      const queryPool = isMusic
        ? MUSIC_GENRE_REFRESH_QUERIES[state.activeMusicGenre] || MUSIC_GENRE_REFRESH_QUERIES.ALL
        : TOPIC_REFRESH_QUERIES[state.activeTopic] || [];
      const fallbackBase = isMusic
        ? (MUSIC_GENRES.find((g) => g.id === state.activeMusicGenre) || MUSIC_GENRES[0]).query
        : (TOPICS.find((t) => t.id === state.activeTopic) || TOPICS[0]).query;

      let bestOrdered = [];
      let bestUnseenCount = -1;
      const maxAttempts = Math.min(3, Math.max(2, queryPool.length));

      for (let attempt = 0; attempt < maxAttempts; attempt++) {
        const poolLen = queryPool.length || FEED_SUFFIXES.length;
        const step = ((state.topicRefreshIdx[key] || 0) + 1) % poolLen;
        state.topicRefreshIdx[key] = step;
        const query = queryPool.length ? queryPool[step] : `${fallbackBase} ${FEED_SUFFIXES[step]}`;
        const fetched = (await apiFetchSearch(query)).filter((v) => !v.isLive);
        if (token !== state.feedToken) return;
        const unseen = fetched.filter((v) => !prevIds.has(v.videoId));
        const rest = fetched.filter((v) => prevIds.has(v.videoId));
        const combined = [...unseen, ...rest];
        if (unseen.length > bestUnseenCount) {
          bestUnseenCount = unseen.length;
          bestOrdered = combined;
        }
        if (unseen.length >= 8) break;
      }
      items = bestOrdered;
    }

    if (token !== state.feedToken) return;
    if (!items.length) {
      showOsd("새 영상을 불러오지 못했습니다. 다시 눌러주세요");
      return;
    }
    const fresh = items.filter((v) => !prevIds.has(v.videoId));
    const rest = items.filter((v) => prevIds.has(v.videoId));
    const ordered = fresh.length ? [...fresh, ...rest] : items;
    state.feedVideos = ordered;
    el.feedStatus.classList.add("hidden");
    el.btnLoadMore.classList.remove("hidden");
    renderGrid(el.feedGrid, ordered, false);
    window.scrollTo(0, 0);
    if (fresh.length) showOsd(`✨ 새로운 영상 ${fresh.length}개 업데이트!`);
  }

  function openLibraryMode(mode) {
    state.libraryMode = mode;
    state.searchQuery = null;
    el.searchBar.classList.add("hidden");
    if (!el.watchView.classList.contains("hidden")) minimizeVideo();
    updateBarsUI();

    const list = mode === "FAVORITES" ? state.favorites : state.history;
    el.contextLabel.textContent =
      mode === "FAVORITES" ? `⭐ 즐겨찾기 (${list.length})` : `🕒 최근 시청 기록 (${list.length})`;
    el.contextBar.classList.remove("hidden");
    el.btnLoadMore.classList.add("hidden");
    showOsd(mode === "FAVORITES" ? "⭐ 즐겨찾기" : "🕒 최근 시청 기록");

    if (!list.length) {
      showFeedMessage(
        mode === "FAVORITES"
          ? "저장한 즐겨찾기가 없습니다.\n영상 제목 옆 ☆ 버튼을 눌러 추가해 보세요!"
          : "최근 시청 기록이 없습니다."
      );
      return;
    }
    el.feedStatus.classList.add("hidden");
    renderGrid(el.feedGrid, list, false);
  }

  function hideSuggestions() {
    el.searchSuggestions.classList.add("hidden");
    el.searchSuggestions.innerHTML = "";
  }

  function renderSuggestions(list) {
    if (!list.length) {
      hideSuggestions();
      return;
    }
    el.searchSuggestions.innerHTML = "";
    for (const text of list) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "suggestion-item";
      btn.textContent = `🔍  ${text}`;
      btn.addEventListener("mousedown", (e) => {
        e.preventDefault();
        el.searchInput.value = text;
        searchVideos(text);
      });
      el.searchSuggestions.appendChild(btn);
    }
    el.searchSuggestions.classList.remove("hidden");
  }

  // =========================================================================
  // 시청 화면 / 플레이어 (Android 방식 + 무광고 백엔드 우선)
  // =========================================================================

  function clearPlaybackWatchdog() {
    if (state.playbackWatchdog) {
      clearInterval(state.playbackWatchdog);
      state.playbackWatchdog = null;
    }
  }

  function stopAllMedia() {
    clearPlaybackWatchdog();
    el.ytIframe.src = "about:blank";
    el.nativeVideo.pause();
    el.nativeVideo.removeAttribute("src");
    el.nativeVideo.load();
    applyCaptionTrack(null);
    el.nativeAudio.pause();
    el.nativeAudio.removeAttribute("src");
    el.nativeAudio.load();
    el.miniProgressFill.style.width = "0%";
  }

  function addToHistory(video) {
    const clean = { ...video };
    delete clean._detail;
    state.history = [clean, ...state.history.filter((v) => v.videoId !== video.videoId)].slice(0, 50);
    saveJson(STORAGE_KEYS.HISTORY, state.history);
  }

  function isFavorite(videoId) {
    return state.favorites.some((v) => v.videoId === videoId);
  }

  function updateFavButton() {
    if (!state.selectedVideo) return;
    const fav = isFavorite(state.selectedVideo.videoId);
    el.btnToggleFav.textContent = fav ? "⭐" : "☆";
    el.btnToggleFav.classList.toggle("active", fav);
  }

  function pickPreferredCaption(captions) {
    if (!state.settings.captionsEnabled || !captions || !captions.length) return null;
    const pref = state.settings.captionLanguage || "ko";
    const findByCode = (code) =>
      captions.find((c) => c.shortCode === code && !c.isAuto) ||
      captions.find((c) => c.shortCode === code) ||
      null;
    if (pref === "ko") return findByCode("ko") || findByCode("en") || captions[0];
    if (pref === "en") return findByCode("en") || findByCode("ko") || captions[0];
    return captions.find((c) => !c.isAuto) || captions[0];
  }

  async function applyCaptionTrack(caption) {
    // 기존 <track> 제거 및 Blob 해제
    el.nativeVideo.querySelectorAll("track").forEach((t) => t.remove());
    if (state.captionBlobUrl) {
      URL.revokeObjectURL(state.captionBlobUrl);
      state.captionBlobUrl = null;
    }
    if (!caption || !caption.url) {
      for (const tt of el.nativeVideo.textTracks || []) tt.mode = "disabled";
      return;
    }
    try {
      const res = await fetch(caption.url);
      if (!res.ok) return;
      const vttText = await res.text();
      const blob = new Blob([vttText], { type: "text/vtt;charset=utf-8" });
      const blobUrl = URL.createObjectURL(blob);
      state.captionBlobUrl = blobUrl;

      const track = document.createElement("track");
      track.kind = "subtitles";
      track.label = caption.label;
      track.srclang = caption.shortCode || "ko";
      track.src = blobUrl;
      track.default = true;
      el.nativeVideo.appendChild(track);
      track.track.mode = "showing";
    } catch {}
  }

  function updatePlayerControlsUI() {
    el.btnAudioOnly.textContent = state.audioOnly ? "🎧 오디오" : "🎬 영상";
    el.btnAudioOnly.classList.toggle("active", state.audioOnly);
    const detail = state.selectedVideo?._detail;
    if (el.btnQuality) el.btnQuality.textContent = `화질: ${detail?.qualityLabel || `${state.settings.maxQuality || 720}p`}`;
    const audioLabel = detail?.selectedAudioLabel || "한국어";
    if (el.btnAudioLang) el.btnAudioLang.textContent = `음성: ${audioLabel}`;
    const cap = detail?.selectedCaption;
    if (el.btnCaption) {
      el.btnCaption.textContent = cap ? `자막: ${cap.label}` : "자막: 끔";
      el.btnCaption.classList.toggle("active", Boolean(cap));
    }
    el.btnRepeat.textContent = state.repeatOne ? "🔁 반복" : "반복";
    el.btnRepeat.classList.toggle("active", state.repeatOne);
    el.btnSpeed.textContent = `${state.playbackRate}x`;
    el.btnModeToggle.textContent = state.useNativeStream ? "🛡 스트림" : "🎬 임베드";
    el.btnModeToggle.classList.toggle("active", state.useNativeStream);
  }

  function setWatchChannelAvatar(url) {
    const safe = resolveAvatarUrl(url || "");
    if (safe) {
      el.watchChannelAvatar.innerHTML = `<img src="${safe}" alt="" onerror="this.remove()" />`;
    } else {
      el.watchChannelAvatar.textContent = "▶";
    }
  }

  function activateEmbedPlayer(videoId) {
    el.nativeVideo.pause();
    el.nativeAudio.pause();
    el.nativeVideo.classList.add("hidden");
    el.audioOnlyStage.classList.add("hidden");
    el.playerLoading.classList.add("hidden");
    el.ytIframe.classList.remove("hidden");
    const loopParams = state.repeatOne ? `&loop=1&playlist=${videoId}` : "";
    el.ytIframe.src = `https://www.youtube-nocookie.com/embed/${videoId}?autoplay=1&playsinline=1&enablejsapi=1&rel=0&modestbranding=1${loopParams}`;
  }

  function startMediaAutoPlay(mediaEl, token, onNotAllowed) {
    mediaEl.autoplay = true;
    mediaEl.playsInline = true;
    let notAllowedFired = false;
    const tryPlay = () => {
      if (token !== state.videoToken) return;
      const p = mediaEl.play();
      if (p && typeof p.catch === "function") {
        p.catch((err) => {
          if (token !== state.videoToken) return;
          if (err && err.name === "NotAllowedError" && !notAllowedFired) {
            notAllowedFired = true;
            if (typeof onNotAllowed === "function") onNotAllowed();
          }
        });
      }
    };
    tryPlay();
    const retryIfPaused = () => {
      if (token !== state.videoToken) return;
      if (mediaEl.paused) tryPlay();
    };
    mediaEl.addEventListener("loadeddata", retryIfPaused, { once: true });
    mediaEl.addEventListener("canplay", retryIfPaused, { once: true });
  }

  function bindOneTapResumeAudio(token) {
    const resume = () => {
      if (token !== state.videoToken) return;
      if (state.isDualSync) {
        el.nativeAudio.muted = false;
        if (Number.isFinite(el.nativeVideo.currentTime)) {
          el.nativeAudio.currentTime = el.nativeVideo.currentTime;
        }
        el.nativeAudio.play().catch(() => {});
        if (el.nativeVideo.paused) el.nativeVideo.play().catch(() => {});
      } else if (!state.audioOnly) {
        el.nativeVideo.muted = false;
        if (el.nativeVideo.paused) el.nativeVideo.play().catch(() => {});
      } else {
        el.nativeAudio.muted = false;
        if (el.nativeAudio.paused) el.nativeAudio.play().catch(() => {});
      }
    };
    document.addEventListener("pointerdown", resume, { once: true, capture: true });
  }

  function recoverStalledPlayback(detail, video, token, mediaEl, usedFallbackMuxed) {
    if (token !== state.videoToken) return;
    clearPlaybackWatchdog();
    const resumeAt = Number.isFinite(mediaEl?.currentTime) ? mediaEl.currentTime : 0;

    // 1순위: 아직 시도하지 않은 통합 MP4 무광고 스트림이 있으면 전환
    if (!usedFallbackMuxed && detail?.fallbackMuxedUrl && detail.fallbackMuxedUrl !== detail.muxedUrl && !state.audioOnly) {
      const recoveredDetail = {
        ...detail,
        isMuxed: true,
        muxedUrl: detail.fallbackMuxedUrl,
        audioUrl: null,
      };
      state.selectedVideo._detail = recoveredDetail;
      updatePlayerControlsUI();
      showOsd("🛡 무광고 안정화 스트림으로 자동 전환");
      activateNativePlayer(recoveredDetail, video, true, resumeAt);
      return;
    }

    // 2순위: 유튜브 공식 임베드(광고 발생!)로 절대 넘어가지 않고, 한 단계 낮은 무광고 화질로 자동 다운그레이드!
    if (!state.audioOnly && Array.isArray(detail?.videoTracks) && detail.videoTracks.length > 1) {
      const curTrack = detail.videoTracks.find((t) => t.url === detail.muxedUrl);
      const curHeight = curTrack ? curTrack.height : (parseInt(String(detail.qualityLabel || "720"), 10) || 720);
      const lowerTrack = detail.videoTracks.find((t) => t.height < curHeight && t.url);
      if (lowerTrack) {
        const downgradedDetail = {
          ...detail,
          isMuxed: Boolean(lowerTrack.isMuxed),
          muxedUrl: lowerTrack.url,
          qualityLabel: lowerTrack.label,
        };
        state.selectedVideo._detail = downgradedDetail;
        updatePlayerControlsUI();
        showOsd(`🛡 끊김 방지 · 무광고 ${lowerTrack.label}로 자동 전환`);
        activateNativePlayer(downgradedDetail, video, usedFallbackMuxed, resumeAt);
        return;
      }
    }

    // 최저 화질에서도 일시 정체된 경우 임베드(광고)로 바꾸지 않고 현재 무광고 스트림 재생 재시도
    if (mediaEl && mediaEl.paused) {
      mediaEl.play().catch(() => {});
    }
  }

  function startPlaybackWatchdog(detail, video, token, mediaEl, usedFallbackMuxed) {
    clearPlaybackWatchdog();
    let lastTime = Number.isFinite(mediaEl.currentTime) ? mediaEl.currentTime : 0;
    let stalledTicks = 0;
    let hasProgressed = false;

    const onError = () => {
      if (token !== state.videoToken) return;
      recoverStalledPlayback(detail, video, token, mediaEl, usedFallbackMuxed);
    };
    mediaEl.addEventListener("error", onError, { once: true });

    state.playbackWatchdog = setInterval(() => {
      if (token !== state.videoToken) {
        clearPlaybackWatchdog();
        return;
      }
      if (mediaEl.ended) return;
      const cur = Number.isFinite(mediaEl.currentTime) ? mediaEl.currentTime : 0;
      if (cur > lastTime + 0.05) {
        lastTime = cur;
        stalledTicks = 0;
        hasProgressed = true;
        return;
      }
      // 사용자가 직접 일시정지한 상태(충분한 버퍼가 있는데 paused)는 정체로 보지 않음
      if (mediaEl.paused && mediaEl.readyState >= 3) {
        stalledTicks = 0;
        return;
      }
      stalledTicks += 1;
      const threshold = hasProgressed ? 6 : 10;
      if (stalledTicks >= threshold) {
        recoverStalledPlayback(detail, video, token, mediaEl, usedFallbackMuxed);
      }
    }, 1000);
  }

  function activateNativePlayer(detail, video, usedFallbackMuxed = false, resumeAt = 0) {
    el.ytIframe.src = "about:blank";
    el.ytIframe.classList.add("hidden");
    el.playerLoading.classList.add("hidden");
    state.isDualSync = false;
    clearPlaybackWatchdog();
    const token = state.videoToken;

    if (state.audioOnly && detail?.audioUrl) {
      el.nativeVideo.pause();
      el.nativeVideo.classList.add("hidden");
      el.audioOnlyStage.classList.remove("hidden");
      el.audioAlbumArt.src = video.videoId ? ytThumbUrl(video.videoId) : video.thumbnailUrl;
      el.nativeAudio.src = detail.audioUrl;
      el.nativeAudio.muted = false;
      el.nativeAudio.playbackRate = state.playbackRate;
      el.nativeAudio.loop = state.repeatOne;
      startMediaAutoPlay(el.nativeAudio, token, () => {
        showOsd("🔊 오디오 재생을 위해 화면을 한 번 눌러주세요");
        bindOneTapResumeAudio(token);
      });
      startPlaybackWatchdog(detail, video, token, el.nativeAudio, usedFallbackMuxed);
      return true;
    }

    const videoUrl = detail?.muxedUrl || detail?.hlsUrl;
    if (videoUrl && !detail?.isMuxed && detail?.audioUrl) {
      // 안드로이드/맥과 동일한 듀얼(비디오 + 오디오) 무광고 스트리밍!
      state.isDualSync = true;
      el.audioOnlyStage.classList.add("hidden");
      el.nativeVideo.classList.remove("hidden");
      el.nativeVideo.muted = true;
      el.nativeVideo.src = videoUrl;
      el.nativeVideo.playbackRate = state.playbackRate;
      el.nativeVideo.loop = state.repeatOne;

      const sameAudioSrc = el.nativeAudio.src === detail.audioUrl && resumeAt > 0.5;
      if (!sameAudioSrc) {
        el.nativeAudio.src = detail.audioUrl;
      }
      el.nativeAudio.muted = false;
      el.nativeAudio.playbackRate = state.playbackRate;
      el.nativeAudio.loop = state.repeatOne;

      if (resumeAt > 0.5) {
        el.nativeVideo.addEventListener(
          "loadedmetadata",
          () => {
            if (token !== state.videoToken) return;
            el.nativeVideo.currentTime = resumeAt;
            if (el.nativeAudio.readyState >= 1) el.nativeAudio.currentTime = resumeAt;
          },
          { once: true }
        );
      }

      // 비디오는 무음이라 브라우저 정책과 무관하게 즉시 자동재생, 오디오는 준비 즉시 동기 재생
      startMediaAutoPlay(el.nativeVideo, token);
      startMediaAutoPlay(el.nativeAudio, token, () => {
        showOsd("🔊 소리를 켜려면 화면을 한 번 눌러주세요");
        bindOneTapResumeAudio(token);
      });
      el.nativeAudio.addEventListener(
        "canplay",
        () => {
          if (token !== state.videoToken || !state.isDualSync) return;
          if (Math.abs(el.nativeVideo.currentTime - el.nativeAudio.currentTime) > 0.45) {
            el.nativeAudio.currentTime = el.nativeVideo.currentTime;
          }
          if (!el.nativeVideo.paused && el.nativeAudio.paused) {
            el.nativeAudio.play().catch(() => {});
          }
        },
        { once: true }
      );
      startPlaybackWatchdog(detail, video, token, el.nativeVideo, usedFallbackMuxed);
      applyCaptionTrack(detail.selectedCaption || null);
      return true;
    }

    if (videoUrl) {
      el.nativeAudio.pause();
      el.audioOnlyStage.classList.add("hidden");
      el.nativeVideo.classList.remove("hidden");
      el.nativeVideo.muted = false;
      el.nativeVideo.src = videoUrl;
      el.nativeVideo.playbackRate = state.playbackRate;
      el.nativeVideo.loop = state.repeatOne;
      if (resumeAt > 0.5) {
        el.nativeVideo.addEventListener(
          "loadedmetadata",
          () => {
            if (token === state.videoToken) el.nativeVideo.currentTime = resumeAt;
          },
          { once: true }
        );
      }
      startMediaAutoPlay(el.nativeVideo, token, () => {
        // 유음 자동재생이 차단된 브라우저에서는 무음으로 즉시 시작 후 터치 시 소리 켜기
        el.nativeVideo.muted = true;
        el.nativeVideo.play().catch(() => {});
        showOsd("🔇 자동재생 중 · 화면을 누르면 소리가 켜집니다");
        bindOneTapResumeAudio(token);
      });
      startPlaybackWatchdog(detail, video, token, el.nativeVideo, usedFallbackMuxed);
      applyCaptionTrack(detail.selectedCaption || null);
      return true;
    }
    return false;
  }

  async function openVideo(video) {
    if (state.selectedVideo?.videoId === video.videoId && state.isMinimized) {
      restoreVideo();
      return;
    }

    state.selectedVideo = video;
    state.useNativeStream = true;
    state.isMinimized = false;
    state.relatedVideos = [];
    state.relatedMoreStep = 0;
    addToHistory(video);
    hideSuggestions();

    el.feedView.classList.add("hidden");
    el.searchBar.classList.add("hidden");
    el.musicBar.classList.add("hidden");
    el.contextBar.classList.add("hidden");
    el.miniBar.classList.add("hidden");
    el.watchView.classList.remove("hidden");
    updateBarsUI();
    window.scrollTo(0, 0);

    el.watchTitle.textContent = video.title;
    el.watchChannel.textContent = video.channelName;
    setWatchChannelAvatar(video.channelAvatarUrl);
    el.watchMeta.textContent = buildMetaText(video.viewCountText, video.publishedTimeText, video.uploadDateText);
    el.watchDesc.textContent = "영상 내용 불러오는 중...";
    el.watchDesc.classList.add("collapsed");
    el.btnToggleDesc.textContent = "▼";
    updateFavButton();
    updatePlayerControlsUI();

    el.miniThumb.src = video.videoId ? ytThumbUrl(video.videoId) : video.thumbnailUrl;
    el.miniTitle.textContent = video.title;
    el.miniChannel.textContent = video.channelName;
    el.relatedGrid.innerHTML = "";

    const token = ++state.videoToken;
    stopAllMedia();
    unlockMediaElements();
    el.ytIframe.classList.add("hidden");
    el.playerLoading.textContent = "🛡 무광고 스트림 연결 중...";
    el.playerLoading.classList.remove("hidden");

    if (!state.useNativeStream && !state.audioOnly) {
      activateEmbedPlayer(video.videoId);
      apiFetchStreamDetail(video.videoId).then((detail) => {
        if (token !== state.videoToken || !detail) return;
        state.selectedVideo._detail = { ...detail, ...(state.selectedVideo._detail || {}) };
        if (detail.title) el.watchTitle.textContent = detail.title;
        if (detail.channelName) el.watchChannel.textContent = detail.channelName;
        if (detail.channelAvatarUrl) setWatchChannelAvatar(detail.channelAvatarUrl);
        el.watchMeta.textContent = buildMetaText(detail.viewCountText, detail.publishedTimeText, detail.uploadDateText);
        el.watchDesc.textContent = detail.description || "설명이 없습니다.";
        state.relatedVideos = detail.relatedVideos || [];
        renderGrid(el.relatedGrid, state.relatedVideos, false);
      });
      return;
    }

    // 1) 무광고 스트림 단독 실행 (일시 지연 시 1회 자동 재시도로 임베드 광고 폴백 방지)
    let backendStream = await apiFetchAdFreeBackendStream(video.videoId, state.audioOnly);
    if (token !== state.videoToken) return;
    if (!backendStream || (!backendStream.muxedUrl && !backendStream.audioUrl)) {
      state.streamCache.delete(video.videoId);
      el.playerLoading.textContent = "🛡 무광고 스트림 재연결 중...";
      await new Promise((r) => setTimeout(r, 900));
      if (token !== state.videoToken) return;
      backendStream = await apiFetchAdFreeBackendStream(video.videoId, state.audioOnly);
      if (token !== state.videoToken) return;
    }

    if (backendStream && (backendStream.muxedUrl || backendStream.audioUrl)) {
      state.selectedVideo._detail = { ...(state.selectedVideo._detail || {}), ...backendStream };
      if (backendStream.title) {
        el.watchTitle.textContent = backendStream.title;
        el.miniTitle.textContent = backendStream.title;
      }
      if (backendStream.channelName) {
        el.watchChannel.textContent = backendStream.channelName;
        el.miniChannel.textContent = backendStream.channelName;
      }
      if (backendStream.channelAvatarUrl) setWatchChannelAvatar(backendStream.channelAvatarUrl);
      if (backendStream.viewCountText || backendStream.publishedTimeText || backendStream.uploadDateText) {
        el.watchMeta.textContent = buildMetaText(backendStream.viewCountText, backendStream.publishedTimeText, backendStream.uploadDateText);
      }
      el.watchDesc.textContent = backendStream.description || "설명이 없습니다.";
      if (Array.isArray(backendStream.relatedVideos) && backendStream.relatedVideos.length) {
        state.relatedVideos = backendStream.relatedVideos;
        renderGrid(el.relatedGrid, state.relatedVideos, false);
      } else {
        apiFetchSearch(video.title.slice(0, 28)).then((fallback) => {
          if (token !== state.videoToken || !fallback.length) return;
          const seen = new Set([video.videoId, ...state.relatedVideos.map((v) => v.videoId)]);
          const extra = fallback.filter((v) => !seen.has(v.videoId)).slice(0, 12);
          if (extra.length) {
            state.relatedVideos.push(...extra);
            renderGrid(el.relatedGrid, extra, true);
          }
        });
      }

      const ok = activateNativePlayer(state.selectedVideo._detail, video);
      if (ok) {
        updatePlayerControlsUI();
        showOsd(`🛡 무광고 (${backendStream.qualityLabel || "720p"} · ${backendStream.selectedAudioLabel || "한국어"})`);
        return;
      }
    }

    el.playerLoading.innerHTML = `
      <div style="text-align:center; padding:12px;">
        <div style="margin-bottom:8px;">🛡 무광고 스트림 서버 응답 지연</div>
        <button id="btn-retry-adfree" class="flat-accent-btn" style="margin-right:6px;">↻ 무광고로 다시 연결</button>
        <button id="btn-fallback-embed" class="flat-chip-btn">YouTube 임베드 (광고 포함 가능)</button>
      </div>
    `;
    el.playerLoading.classList.remove("hidden");
    document.getElementById("btn-retry-adfree")?.addEventListener("click", () => openVideo(video));
    document.getElementById("btn-fallback-embed")?.addEventListener("click", () => {
      activateEmbedPlayer(video.videoId);
    });
  }

  function minimizeVideo() {
    if (!state.selectedVideo) {
      el.watchView.classList.add("hidden");
      el.feedView.classList.remove("hidden");
      updateBarsUI();
      return;
    }
    state.isMinimized = true;
    el.watchView.classList.add("hidden");
    el.feedView.classList.remove("hidden");
    updateBarsUI();
    if (state.settings.backgroundPlay) el.miniBar.classList.remove("hidden");
    else closeVideo();
  }

  function restoreVideo() {
    if (!state.selectedVideo) return;
    state.isMinimized = false;
    el.miniBar.classList.add("hidden");
    el.feedView.classList.add("hidden");
    el.watchView.classList.remove("hidden");
    updateBarsUI();
    window.scrollTo(0, 0);
  }

  function closeVideo() {
    stopAllMedia();
    state.selectedVideo = null;
    state.isMinimized = false;
    el.miniBar.classList.add("hidden");
    el.watchView.classList.add("hidden");
    el.feedView.classList.remove("hidden");
    updateBarsUI();
  }

  function playNextAuto(mediaEl) {
    if (state.repeatOne || !state.selectedVideo) return;
    // 실제 영상 끝에 도달한 경우에만 다음 영상으로 전환 (조기 EOF/끊김으로 인한 강제 전환 방지)
    const media = mediaEl || (state.audioOnly ? el.nativeAudio : el.nativeVideo);
    const dur = Number(media?.duration);
    const cur = Number(media?.currentTime);
    const reachedEnd =
      Number.isFinite(dur) &&
      dur > 0 &&
      Number.isFinite(cur) &&
      cur >= Math.max(dur - 4, dur * 0.95);
    if (!reachedEnd) return;

    let next = null;
    if (state.activeTopic === "MUSIC" && state.selectedVideo) {
      const idx = state.feedVideos.findIndex((v) => v.videoId === state.selectedVideo.videoId);
      if (idx >= 0 && idx + 1 < state.feedVideos.length) next = state.feedVideos[idx + 1];
    }
    if (!next && state.relatedVideos.length) {
      next = state.relatedVideos.find((v) => v.videoId !== state.selectedVideo.videoId) || null;
    }
    if (next) {
      showOsd(`⏭ 다음 영상: ${next.title.slice(0, 20)}`);
      openVideo(next);
    }
  }

  // =========================================================================
  // 취침 타이머 & Android 4개 탭 SettingsSheet
  // =========================================================================

  function setSleepTimer(minutes) {
    clearInterval(state.sleepInterval);
    if (!minutes) {
      state.sleepRemainingSec = null;
      el.sleepBadge.classList.add("hidden");
      showOsd("취침 타이머 해제");
      return;
    }
    state.sleepRemainingSec = minutes * 60;
    const tick = () => {
      const m = Math.floor(state.sleepRemainingSec / 60);
      const s = state.sleepRemainingSec % 60;
      el.sleepBadge.textContent = `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
      el.sleepBadge.classList.remove("hidden");
    };
    tick();
    showOsd(`취침 타이머 ${minutes}분 설정`);
    state.sleepInterval = setInterval(() => {
      state.sleepRemainingSec -= 1;
      if (state.sleepRemainingSec <= 0) {
        clearInterval(state.sleepInterval);
        state.sleepRemainingSec = null;
        el.sleepBadge.classList.add("hidden");
        stopAllMedia();
        showOsd("취침 타이머 종료 · 일시정지");
      } else {
        tick();
      }
    }, 1000);
  }

  function renderSettingsTab() {
    const tab = state.activeSettingsTab;
    document.querySelectorAll(".sheet-tab").forEach((b) => b.classList.toggle("active", b.dataset.tab === tab));

    if (tab === "playback") {
      el.settingsBody.innerHTML = `
        <div class="setting-box"><div class="setting-row"><div><div class="setting-title">🎧 오디오 전용 모드</div><div class="setting-sub">동영상 없이 소리만 스트리밍 (백엔드/스트림 지원 시)</div></div><button id="st-audio" class="topic-pill ${state.settings.audioOnly ? "active" : ""}">${state.settings.audioOnly ? "ON" : "OFF"}</button></div></div>
        <div class="setting-box"><div class="setting-row"><div><div class="setting-title">🛡 무광고 직접 스트림 우선</div><div class="setting-sub">안드로이드 방식 순수 스트림을 최우선 사용</div></div><button id="st-native" class="topic-pill ${state.settings.preferNativeStream ? "active" : ""}">${state.settings.preferNativeStream ? "ON" : "OFF"}</button></div></div>
        <div class="setting-box"><div class="setting-row"><div><div class="setting-title">미니 플레이어 유지</div><div class="setting-sub">피드 복귀 시 하단 미니 플레이어 유지</div></div><button id="st-bg" class="topic-pill ${state.settings.backgroundPlay ? "active" : ""}">${state.settings.backgroundPlay ? "ON" : "OFF"}</button></div></div>
        <div class="setting-box"><div class="setting-title">선호 최대 화질</div><div class="chip-group" id="st-qual"></div></div>
        <div class="setting-box"><div class="setting-title">기본 음성 언어</div><div class="chip-group" id="st-alang"></div></div>
        <div class="setting-box"><div class="setting-row"><div><div class="setting-title">자막 자동 표시</div><div class="setting-sub">영상 재생 시 선호 자막을 자동으로 켭니다</div></div><button id="st-cap-on" class="topic-pill ${state.settings.captionsEnabled ? "active" : ""}">${state.settings.captionsEnabled ? "ON" : "OFF"}</button></div></div>
        <div class="setting-box"><div class="setting-title">선호 자막 언어</div><div class="chip-group" id="st-clang"></div></div>
        <div class="setting-box"><div class="setting-title">글자 크기</div><div class="chip-group" id="st-font"></div></div>
        <div class="setting-box"><div class="setting-title">기본 재생 속도</div><div class="chip-group" id="st-rate"></div></div>
      `;
      document.getElementById("st-audio").onclick = () => { state.settings.audioOnly = !state.settings.audioOnly; state.audioOnly = state.settings.audioOnly; saveSettings(); renderSettingsTab(); };
      document.getElementById("st-native").onclick = () => { state.settings.preferNativeStream = !state.settings.preferNativeStream; state.useNativeStream = state.settings.preferNativeStream; saveSettings(); renderSettingsTab(); };
      document.getElementById("st-bg").onclick = () => { state.settings.backgroundPlay = !state.settings.backgroundPlay; saveSettings(); renderSettingsTab(); };
      document.getElementById("st-cap-on").onclick = () => { state.settings.captionsEnabled = !state.settings.captionsEnabled; saveSettings(); renderSettingsTab(); };
      const qg = document.getElementById("st-qual");
      [[480, "480p"], [720, "720p"], [1080, "1080p"]].forEach(([v, l]) => {
        const b = document.createElement("button");
        b.className = `flat-chip-btn ${Number(state.settings.maxQuality || 720) === v ? "active" : ""}`;
        b.textContent = l;
        b.onclick = () => { state.settings.maxQuality = v; saveSettings(); renderSettingsTab(); };
        qg.appendChild(b);
      });
      const alg = document.getElementById("st-alang");
      [["KOREAN", "한국어 우선"], ["ORIGINAL", "원어 (기본)"], ["ENGLISH", "영어 우선"]].forEach(([v, l]) => {
        const b = document.createElement("button");
        b.className = `flat-chip-btn ${(state.settings.audioLanguage || "KOREAN") === v ? "active" : ""}`;
        b.textContent = l;
        b.onclick = () => { state.settings.audioLanguage = v; saveSettings(); renderSettingsTab(); };
        alg.appendChild(b);
      });
      const clg = document.getElementById("st-clang");
      [["ko", "한국어 우선"], ["en", "영어 우선"], ["orig", "원어"]].forEach(([v, l]) => {
        const b = document.createElement("button");
        b.className = `flat-chip-btn ${(state.settings.captionLanguage || "ko") === v ? "active" : ""}`;
        b.textContent = l;
        b.onclick = () => { state.settings.captionLanguage = v; saveSettings(); renderSettingsTab(); };
        clg.appendChild(b);
      });
      const fg = document.getElementById("st-font");
      [["NORMAL", "보통"], ["LARGE", "크게"], ["XLARGE", "아주 크게"]].forEach(([v, l]) => {
        const b = document.createElement("button");
        b.className = `flat-chip-btn ${state.settings.fontScale === v ? "active" : ""}`;
        b.textContent = l;
        b.onclick = () => { state.settings.fontScale = v; saveSettings(); renderSettingsTab(); };
        fg.appendChild(b);
      });
      const rg = document.getElementById("st-rate");
      [1.0, 1.25, 1.5, 2.0].forEach((r) => {
        const b = document.createElement("button");
        b.className = `flat-chip-btn ${Number(state.settings.defaultRate) === r ? "active" : ""}`;
        b.textContent = `${r}x`;
        b.onclick = () => { state.settings.defaultRate = r; state.playbackRate = r; saveSettings(); renderSettingsTab(); };
        rg.appendChild(b);
      });
    } else if (tab === "topics") {
      el.settingsBody.innerHTML = `
        <div class="setting-box"><div class="setting-row"><div><div class="setting-title">상단 주제 피드 바 표시</div><div class="setting-sub">인기·음악·정치·경제·과학 채널 전환</div></div><button id="st-tbar" class="topic-pill ${state.settings.showTopicBar ? "active" : ""}">${state.settings.showTopicBar ? "ON" : "OFF"}</button></div></div>
        <div class="setting-box"><div class="setting-title">시작 시 기본 주제</div><div class="chip-group" id="st-dt"></div></div>
        <div class="topic-grid" id="st-tgrid"></div>
      `;
      document.getElementById("st-tbar").onclick = () => { state.settings.showTopicBar = !state.settings.showTopicBar; saveSettings(); renderSettingsTab(); };
      const dt = document.getElementById("st-dt");
      TOPICS.slice(0, 5).forEach((t) => {
        const b = document.createElement("button");
        b.className = `flat-chip-btn ${state.settings.defaultTopic === t.id ? "active" : ""}`;
        b.textContent = t.label;
        b.onclick = () => { state.settings.defaultTopic = t.id; saveSettings(); renderSettingsTab(); };
        dt.appendChild(b);
      });
      const grid = document.getElementById("st-tgrid");
      TOPICS.forEach((t) => {
        const c = document.createElement("div");
        c.className = "setting-box";
        c.style.cursor = "pointer";
        c.innerHTML = `<div class="setting-row"><span class="setting-title ${state.activeTopic === t.id ? "accent-label" : ""}">${t.label}</span><span class="muted-label">${t.code}</span></div><div class="setting-sub">${t.desc}</div>`;
        c.onclick = () => { el.settingsModal.classList.add("hidden"); updateBarsUI(); loadTopicFeed(t.id); };
        grid.appendChild(c);
      });
    } else if (tab === "controls") {
      el.settingsBody.innerHTML = `
        <div class="setting-box"><div class="setting-title">포인트 컬러 테마</div><div class="chip-group" id="st-acc"></div></div>
        <div class="setting-box"><div class="setting-title accent-label">단축키 안내</div><div class="setting-sub">/ 또는 Cmd+K : 검색창 열기 · Esc : 닫기/뒤로</div></div>
      `;
      const ag = document.getElementById("st-acc");
      [["SIGNAL_ORANGE", "시그널 오렌지"], ["INDIGO", "인디고"]].forEach(([v, l]) => {
        const b = document.createElement("button");
        b.className = `flat-chip-btn ${state.settings.accent === v ? "active" : ""}`;
        b.textContent = l;
        b.onclick = () => { state.settings.accent = v; saveSettings(); renderSettingsTab(); };
        ag.appendChild(b);
      });
    } else {
      const sleepTxt = state.sleepRemainingSec
        ? `남은 시간 ${Math.floor(state.sleepRemainingSec / 60)}분 ${state.sleepRemainingSec % 60}초`
        : "지정한 시간 뒤 재생을 자동으로 정지합니다";
      el.settingsBody.innerHTML = `
        <div class="setting-box"><div class="setting-title">취침 타이머</div><div class="setting-sub">${sleepTxt}</div><div class="chip-group" id="st-sleep"></div></div>
        <div class="setting-box"><div class="setting-row"><div class="setting-title">내 보관함</div><div class="chip-group"><button id="st-fav" class="flat-chip-btn">⭐ 즐겨찾기</button><button id="st-hist" class="flat-chip-btn">🕒 기록</button><button id="st-clr" class="flat-chip-btn">비우기</button></div></div></div>
        <div class="setting-box"><div class="setting-title">무광고 스트림 백엔드 URL (선택)</div><div class="setting-sub">맥 web_server.py 주소를 입력하면 원격에서도 100% 무광고 스트림 재생</div><div class="setting-row"><input id="st-backend" class="flat-input" placeholder="http://192.168.x.x:8080" value="${state.settings.customBackendUrl || ""}" /><button id="st-bsave" class="flat-accent-btn">저장</button></div></div>
      `;
      const sg = document.getElementById("st-sleep");
      [[null, "해제"], [15, "15분"], [30, "30분"], [60, "60분"]].forEach(([m, l]) => {
        const b = document.createElement("button");
        b.className = "flat-chip-btn";
        b.textContent = l;
        b.onclick = () => { setSleepTimer(m); el.settingsModal.classList.add("hidden"); updateBarsUI(); };
        sg.appendChild(b);
      });
      document.getElementById("st-fav").onclick = () => { el.settingsModal.classList.add("hidden"); openLibraryMode("FAVORITES"); };
      document.getElementById("st-hist").onclick = () => { el.settingsModal.classList.add("hidden"); openLibraryMode("HISTORY"); };
      document.getElementById("st-clr").onclick = () => { state.history = []; saveJson(STORAGE_KEYS.HISTORY, []); showOsd("시청 기록 삭제 완료"); };
      document.getElementById("st-bsave").onclick = () => { state.settings.customBackendUrl = document.getElementById("st-backend").value.trim(); saveSettings(); showOsd("백엔드 주소 저장 완료"); };
    }
  }

  // =========================================================================
  // 이벤트 연결
  // =========================================================================

  el.brandHome.addEventListener("click", () => { window.scrollTo(0, 0); loadTopicFeed("TRENDING"); });
  el.btnRefresh.addEventListener("click", refreshCurrentFeed);
  el.btnContextBack.addEventListener("click", () => { window.scrollTo(0, 0); loadTopicFeed("TRENDING"); });
  el.btnLoadMore.addEventListener("click", loadMoreFeed);

  function toggleSearchBar() {
    if (!el.watchView.classList.contains("hidden")) minimizeVideo();
    const open = el.searchBar.classList.toggle("hidden") === false;
    updateBarsUI();
    if (open) {
      window.scrollTo(0, 0);
      el.searchInput.focus({ preventScroll: true });
    } else {
      hideSuggestions();
    }
  }

  el.btnSearchToggle.addEventListener("click", toggleSearchBar);
  el.btnSearchClose.addEventListener("click", () => { el.searchBar.classList.add("hidden"); hideSuggestions(); updateBarsUI(); });
  el.searchForm.addEventListener("submit", (e) => { e.preventDefault(); searchVideos(el.searchInput.value); });
  el.searchInput.addEventListener("input", () => {
    const val = el.searchInput.value;
    clearTimeout(state.suggestTimer);
    if (!val.trim() || extractVideoId(val)) { hideSuggestions(); return; }
    state.suggestTimer = setTimeout(async () => {
      const list = await apiFetchSuggestions(val);
      if (document.activeElement === el.searchInput && el.searchInput.value === val) renderSuggestions(list);
    }, 220);
  });
  el.searchInput.addEventListener("blur", () => setTimeout(hideSuggestions, 150));

  function toggleSettingsModal() {
    const willOpen = el.settingsModal.classList.contains("hidden");
    el.settingsModal.classList.toggle("hidden", !willOpen);
    if (willOpen) renderSettingsTab();
    updateBarsUI();
  }

  el.btnSettings.addEventListener("click", toggleSettingsModal);
  el.btnSettingsClose.addEventListener("click", () => { el.settingsModal.classList.add("hidden"); updateBarsUI(); });
  el.settingsModal.addEventListener("click", (e) => { if (e.target === el.settingsModal) { el.settingsModal.classList.add("hidden"); updateBarsUI(); } });
  document.querySelectorAll(".sheet-tab").forEach((btn) => {
    btn.addEventListener("click", () => { state.activeSettingsTab = btn.dataset.tab; renderSettingsTab(); });
  });

  // Android PersistentBottomBar 5개 버튼 (흔들림 0%)
  el.botBack.addEventListener("click", () => {
    if (!el.settingsModal.classList.contains("hidden")) { el.settingsModal.classList.add("hidden"); updateBarsUI(); }
    else if (!el.watchView.classList.contains("hidden")) minimizeVideo();
    else window.scrollTo(0, 0);
  });
  el.botHome.addEventListener("click", () => { window.scrollTo(0, 0); loadTopicFeed("TRENDING"); });
  el.botMusic.addEventListener("click", () => { window.scrollTo(0, 0); loadTopicFeed("MUSIC"); });
  el.botSearch.addEventListener("click", toggleSearchBar);
  el.botSettings.addEventListener("click", toggleSettingsModal);

  // 시청 화면 컨트롤
  el.btnMinimize.addEventListener("click", minimizeVideo);
  el.miniRestoreArea.addEventListener("click", restoreVideo);
  el.btnMiniRestore.addEventListener("click", restoreVideo);
  el.btnMiniClose.addEventListener("click", closeVideo);

  el.watchChannelRow.addEventListener("click", () => {
    const ch = el.watchChannel.textContent.trim();
    if (ch && ch !== "YouTube") searchVideos(ch);
  });

  el.btnCopyLink.addEventListener("click", async () => {
    if (!state.selectedVideo) return;
    const shareUrl = `${location.origin}${location.pathname}?v=${state.selectedVideo.videoId}`;
    try { await navigator.clipboard.writeText(shareUrl); showOsd("링크 복사 완료"); }
    catch { showOsd(shareUrl); }
  });

  el.btnToggleFav.addEventListener("click", () => {
    if (!state.selectedVideo) return;
    const vid = state.selectedVideo;
    if (isFavorite(vid.videoId)) {
      state.favorites = state.favorites.filter((v) => v.videoId !== vid.videoId);
      showOsd("즐겨찾기 해제");
    } else {
      const clean = { ...vid };
      delete clean._detail;
      state.favorites = [clean, ...state.favorites].slice(0, 100);
      showOsd("⭐ 즐겨찾기 추가");
    }
    saveJson(STORAGE_KEYS.FAVORITES, state.favorites);
    updateFavButton();
  });

  el.watchDescBox.addEventListener("click", () => {
    const collapsed = el.watchDesc.classList.toggle("collapsed");
    el.btnToggleDesc.textContent = collapsed ? "▼" : "▲";
  });

  el.btnModeToggle.addEventListener("click", () => {
    state.useNativeStream = !state.useNativeStream;
    state.audioOnly = false;
    updatePlayerControlsUI();
    if (!state.selectedVideo) return;
    if (state.useNativeStream) {
      const ok = activateNativePlayer(state.selectedVideo._detail, state.selectedVideo);
      if (ok) showOsd("🛡 무광고 스트림 모드");
      else { activateEmbedPlayer(state.selectedVideo.videoId); showOsd("직접 스트림 없음 · 기본 플레이어 사용"); }
    } else {
      activateEmbedPlayer(state.selectedVideo.videoId);
      showOsd("🎬 임베드 모드");
    }
  });

  el.btnAudioOnly.addEventListener("click", () => {
    state.audioOnly = !state.audioOnly;
    updatePlayerControlsUI();
    if (!state.selectedVideo) return;
    if (state.audioOnly) {
      const ok = activateNativePlayer(state.selectedVideo._detail, state.selectedVideo);
      if (ok) showOsd("🎧 오디오 전용 (데이터 절약)");
      else { state.audioOnly = false; updatePlayerControlsUI(); showOsd("오디오 전용은 백엔드(./run_web.sh) 연결 시 지원"); }
    } else if (state.useNativeStream) {
      const ok = activateNativePlayer(state.selectedVideo._detail, state.selectedVideo);
      if (!ok) activateEmbedPlayer(state.selectedVideo.videoId);
      showOsd("🎬 영상 + 오디오 모드");
    } else {
      activateEmbedPlayer(state.selectedVideo.videoId);
      showOsd("🎬 영상 + 오디오 모드");
    }
  });

  function openPickerModal(title, options) {
    el.pickerTitle.textContent = title;
    el.pickerList.innerHTML = "";
    for (const opt of options) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `picker-item ${opt.active ? "active" : ""}`;
      btn.innerHTML = `<span></span><span>${opt.active ? "✓" : ""}</span>`;
      btn.querySelector("span").textContent = opt.label;
      btn.onclick = () => {
        el.pickerModal.classList.add("hidden");
        opt.onSelect();
      };
      el.pickerList.appendChild(btn);
    }
    el.pickerModal.classList.remove("hidden");
  }

  el.btnPickerClose?.addEventListener("click", () => el.pickerModal.classList.add("hidden"));
  el.pickerModal?.addEventListener("click", (e) => {
    if (e.target === el.pickerModal) el.pickerModal.classList.add("hidden");
  });

  // 화질 선택 시트
  el.btnQuality?.addEventListener("click", () => {
    const detail = state.selectedVideo?._detail;
    const tracks = detail?.videoTracks || [];
    if (!tracks.length) {
      showOsd("사용 가능한 화질 목록이 없습니다");
      return;
    }
    openPickerModal(
      "영상 화질 선택",
      tracks.map((t) => ({
        label: t.label,
        active: detail.muxedUrl === t.url,
        onSelect: () => {
          const curTime = el.nativeVideo.currentTime || 0;
          const wasPlaying = !el.nativeVideo.paused;
          detail.muxedUrl = t.url;
          detail.isMuxed = t.isMuxed;
          detail.qualityLabel = t.label;
          el.nativeVideo.src = t.url;
          el.nativeVideo.currentTime = curTime;
          if (wasPlaying) {
            el.nativeVideo.play().catch(() => {});
            if (state.isDualSync) {
              el.nativeAudio.currentTime = curTime;
              el.nativeAudio.play().catch(() => {});
            }
          }
          updatePlayerControlsUI();
          showOsd(`화질: ${t.label}`);
        },
      }))
    );
  });

  // 음성 언어 선택 시트
  el.btnAudioLang?.addEventListener("click", () => {
    const detail = state.selectedVideo?._detail;
    const tracks = detail?.audioTracks || [];
    if (!tracks.length) {
      showOsd("음성 트랙 정보가 없습니다");
      return;
    }
    openPickerModal(
      "음성 언어 선택",
      tracks.map((t) => ({
        label: t.label,
        active: detail.audioUrl === t.url,
        onSelect: () => {
          const curTime = el.nativeVideo.currentTime || el.nativeAudio.currentTime || 0;
          detail.audioUrl = t.url;
          detail.selectedAudioLabel = t.label;
          el.nativeAudio.src = t.url;
          el.nativeAudio.currentTime = curTime;
          if (state.audioOnly || !el.nativeVideo.paused) {
            el.nativeAudio.play().catch(() => {});
          }
          updatePlayerControlsUI();
          showOsd(`음성: ${t.label}`);
        },
      }))
    );
  });

  // 자막 선택 시트
  el.btnCaption?.addEventListener("click", () => {
    const detail = state.selectedVideo?._detail;
    const caps = detail?.captions || [];
    const options = [
      {
        label: "자막 끄기",
        active: !detail?.selectedCaption,
        onSelect: () => {
          if (detail) detail.selectedCaption = null;
          applyCaptionTrack(null);
          updatePlayerControlsUI();
          showOsd("자막 끔");
        },
      },
      ...caps.map((c) => ({
        label: c.label,
        active: detail?.selectedCaption?.url === c.url,
        onSelect: () => {
          if (detail) detail.selectedCaption = c;
          applyCaptionTrack(c);
          updatePlayerControlsUI();
          showOsd(`자막: ${c.label}`);
        },
      })),
    ];
    openPickerModal("자막 선택", options);
  });

  el.btnRepeat.addEventListener("click", () => {
    state.repeatOne = !state.repeatOne;
    el.nativeVideo.loop = state.repeatOne;
    el.nativeAudio.loop = state.repeatOne;
    updatePlayerControlsUI();
    showOsd(state.repeatOne ? "🔁 1곡/영상 반복 ON" : "반복 재생 OFF");
  });

  el.btnSpeed.addEventListener("click", () => {
    const rates = [1.0, 1.25, 1.5, 2.0];
    state.playbackRate = rates[(rates.indexOf(state.playbackRate) + 1) % rates.length];
    el.nativeVideo.playbackRate = state.playbackRate;
    el.nativeAudio.playbackRate = state.playbackRate;
    updatePlayerControlsUI();
    showOsd(`재생 속도 ${state.playbackRate}x`);
  });

  el.btnMoreRelated.addEventListener("click", async () => {
    if (!state.selectedVideo || el.btnMoreRelated.disabled) return;
    state.relatedMoreStep += 1;
    el.btnMoreRelated.textContent = "추천 동영상 더 불러오는 중...";
    el.btnMoreRelated.disabled = true;
    const suffix = FEED_SUFFIXES[(state.relatedMoreStep - 1) % FEED_SUFFIXES.length];
    const more = await apiFetchSearch(`${state.selectedVideo.title.slice(0, 24)} ${suffix}`);
    el.btnMoreRelated.textContent = "추천 동영상 더 불러오기";
    el.btnMoreRelated.disabled = false;
    const seen = new Set([state.selectedVideo.videoId, ...state.relatedVideos.map((v) => v.videoId)]);
    const added = more.filter((v) => !seen.has(v.videoId));
    if (added.length) {
      state.relatedVideos.push(...added);
      renderGrid(el.relatedGrid, added, true);
    }
  });

  // 미니 플레이어 진행률 동기화 (네이티브 스트림 재생 시)
  function syncMiniProgress(media) {
    if (media.duration && Number.isFinite(media.duration) && media.duration > 0) {
      el.miniProgressFill.style.width = `${Math.min(100, (media.currentTime / media.duration) * 100)}%`;
    }
  }
  let lastDualSyncAt = 0;
  el.nativeVideo.addEventListener("timeupdate", () => {
    syncMiniProgress(el.nativeVideo);
    if (
      state.isDualSync &&
      !el.nativeVideo.paused &&
      el.nativeVideo.readyState >= 3 &&
      !el.nativeAudio.seeking &&
      el.nativeAudio.readyState >= 2
    ) {
      if (el.nativeAudio.paused && !el.nativeAudio.muted) {
        el.nativeAudio.play().catch(() => {});
      }
      const now = Date.now();
      const diff = Math.abs(el.nativeVideo.currentTime - el.nativeAudio.currentTime);
      if (diff > 0.65 && now - lastDualSyncAt > 2500) {
        lastDualSyncAt = now;
        el.nativeAudio.currentTime = el.nativeVideo.currentTime;
      }
    }
  });
  el.nativeVideo.addEventListener("play", () => {
    if (state.isDualSync) {
      if (Math.abs(el.nativeVideo.currentTime - el.nativeAudio.currentTime) > 0.3) {
        el.nativeAudio.currentTime = el.nativeVideo.currentTime;
      }
      el.nativeAudio.play().catch(() => {});
    }
  });
  el.nativeVideo.addEventListener("pause", () => {
    if (state.isDualSync) el.nativeAudio.pause();
  });
  el.nativeVideo.addEventListener("seeking", () => {
    if (state.isDualSync) el.nativeAudio.currentTime = el.nativeVideo.currentTime;
  });
  el.nativeVideo.addEventListener("waiting", () => {
    if (state.isDualSync) el.nativeAudio.pause();
  });
  el.nativeVideo.addEventListener("playing", () => {
    if (state.isDualSync) el.nativeAudio.play().catch(() => {});
  });
  el.nativeVideo.addEventListener("ratechange", () => {
    if (state.isDualSync) el.nativeAudio.playbackRate = el.nativeVideo.playbackRate;
  });
  el.nativeAudio.addEventListener("timeupdate", () => {
    if (state.audioOnly) syncMiniProgress(el.nativeAudio);
  });
  el.nativeVideo.addEventListener("ended", () => {
    if (!state.audioOnly) playNextAuto(el.nativeVideo);
  });
  el.nativeAudio.addEventListener("ended", () => {
    if (state.audioOnly) playNextAuto(el.nativeAudio);
  });

  // 무한 스크롤 자동 업데이트 (피드 + 관련 동영상)
  if ("IntersectionObserver" in window) {
    new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting) && !el.feedView.classList.contains("hidden") && state.libraryMode === "NONE" && state.feedVideos.length) {
          loadMoreFeed();
        }
      },
      { rootMargin: "650px 0px" }
    ).observe(el.btnLoadMore);

    new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting) && !el.watchView.classList.contains("hidden") && state.selectedVideo && !el.btnMoreRelated.disabled) {
          el.btnMoreRelated.click();
        }
      },
      { rootMargin: "450px 0px" }
    ).observe(el.btnMoreRelated);
  }

  window.addEventListener("keydown", (e) => {
    const typing = document.activeElement?.tagName === "INPUT";
    if (((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") || (!typing && e.key === "/")) {
      e.preventDefault();
      if (el.searchBar.classList.contains("hidden")) toggleSearchBar();
      else el.searchInput.focus();
      return;
    }
    if (e.key === "Escape") {
      if (el.pickerModal && !el.pickerModal.classList.contains("hidden")) { el.pickerModal.classList.add("hidden"); }
      else if (!el.settingsModal.classList.contains("hidden")) { el.settingsModal.classList.add("hidden"); updateBarsUI(); }
      else if (!el.searchBar.classList.contains("hidden")) { el.searchBar.classList.add("hidden"); hideSuggestions(); updateBarsUI(); }
      else if (!el.watchView.classList.contains("hidden")) minimizeVideo();
    }
  });

  const params = new URLSearchParams(window.location.search);
  const initialVid = extractVideoId(params.get("v") || "");

  function setupPullToRefresh() {
    const ind = el.ptrIndicator;
    if (!ind) return;
    const iconEl = ind.querySelector(".ptr-icon");
    const textEl = ind.querySelector(".ptr-text");
    const THRESHOLD = 56;
    let startX = 0;
    let startY = 0;
    let tracking = false;
    let ready = false;
    let isRefreshing = false;

    const resetIndicator = () => {
      tracking = false;
      ready = false;
      ind.classList.remove("dragging", "ready", "refreshing");
      ind.style.height = "0px";
      ind.style.opacity = "0";
      if (iconEl) iconEl.textContent = "↓";
      if (textEl) textEl.textContent = "아래로 당겨서 업데이트";
    };

    window.addEventListener(
      "touchstart",
      (e) => {
        if (isRefreshing || e.touches.length !== 1) return;
        if (el.feedView.classList.contains("hidden")) return;
        if (!el.settingsModal.classList.contains("hidden")) return;
        if (el.pickerModal && !el.pickerModal.classList.contains("hidden")) return;
        if (e.target && e.target.closest && e.target.closest(".topic-scroll")) return;
        if (window.scrollY > 2) return;
        startX = e.touches[0].clientX;
        startY = e.touches[0].clientY;
        tracking = true;
        ready = false;
      },
      { passive: true }
    );

    window.addEventListener(
      "touchmove",
      (e) => {
        if (!tracking || isRefreshing || e.touches.length !== 1) return;
        const dx = e.touches[0].clientX - startX;
        const dy = e.touches[0].clientY - startY;
        if (dy <= 0 || Math.abs(dx) > Math.abs(dy) * 1.2 || window.scrollY > 2) {
          if (dy < -8 || Math.abs(dx) > Math.abs(dy) * 1.2) resetIndicator();
          return;
        }
        const pull = Math.min(82, dy * 0.52);
        if (pull > 6 && e.cancelable) e.preventDefault();
        ind.classList.add("dragging");
        ind.style.height = `${pull}px`;
        ind.style.opacity = String(Math.min(1, pull / THRESHOLD));
        ready = pull >= THRESHOLD;
        ind.classList.toggle("ready", ready);
        if (iconEl) iconEl.textContent = "↓";
        if (textEl) textEl.textContent = ready ? "놓으면 새 영상 업데이트" : "아래로 당겨서 업데이트";
      },
      { passive: false }
    );

    const onTouchEnd = async () => {
      if (!tracking || isRefreshing) return;
      tracking = false;
      ind.classList.remove("dragging");
      if (!ready) {
        resetIndicator();
        return;
      }
      isRefreshing = true;
      ind.classList.remove("ready");
      ind.classList.add("refreshing");
      if (iconEl) iconEl.textContent = "↻";
      if (textEl) textEl.textContent = "새 영상 불러오는 중...";
      try {
        await refreshCurrentFeed();
      } finally {
        isRefreshing = false;
        resetIndicator();
      }
    };

    window.addEventListener("touchend", onTouchEnd, { passive: true });
    window.addEventListener("touchcancel", resetIndicator, { passive: true });
  }

  applyTheme();
  buildTopicBar();
  setupPullToRefresh();
  refreshPublicInvidiousInstances();
  loadTopicFeed(state.activeTopic);
  if (initialVid) {
    openVideo({
      videoId: initialVid,
      title: `YouTube 영상 (${initialVid})`,
      channelName: "YouTube",
      channelAvatarUrl: "",
      viewCountText: "",
      publishedTimeText: "",
      durationText: "",
      thumbnailUrl: ytThumbUrl(initialVid),
    });
  }
})();
