/**
 * 圣诞小纸条前端 API 客户端（内置防连点、防频繁刷新缓存与离线 localStorage 兜底）
 */

const API_BASE = './api';
const LOCAL_STORAGE_KEY = 'xmas_tree_local_notes_v1';
const LOCAL_SANTA_KEY = 'xmas_tree_santa_letter_v1';
const LOCAL_SLEIGH_KEY = 'xmas_tree_sleigh_letter_v1';
const LOCAL_ALBUM_KEY = 'xmas_tree_memory_album_v1';
const LOCAL_GROUND_FRAME_KEY = 'xmas_tree_ground_frame_v1';

const DEFAULT_SLEIGH_LETTER = {
  title: '雪橇旁遗落的浪漫信封',
  greeting: '见字如晤：',
  body: '驯鹿鲁道夫拉着雪橇跑过这片雪地时，一封系着红丝带、封着爱心火漆的信悄悄滑落在了圣诞树旁。\n\n如果今晚抬头看见流星划过、远处群山烟花盛放，请记得——这漫天温柔星光，都是为你准备的冬日浪漫。\n\n（点击下方「自定义信封」即可写下你的专属告白，还能放进珍藏照片与视频哦～）',
  signature: '在雪夜里思念你的人 💌',
  photos: [],
  videos: [],
};

const DEFAULT_ALBUM = {
  title: '冬夜浪漫涂鸦纪念册',
  subtitle: '写给最特别的你 · 我们的星光手账',
  pages: [
    { id: 'pg-1', title: '✦ 初遇冬夜', text: '在漫天飘雪的圣诞树下，每一帧闪亮的瞬间都值得被写进这本涂鸦纪念书里。\n点击「编辑与涂鸦」即可上传照片、手绘涂鸦或自由增减页数哦～', bgStyle: 'cream', photos: [], doodleUrl: '' },
    { id: 'pg-2', title: '🎀 浪漫告白页', text: '喜欢和你一起看远山的烟花、听叮当的八音盒，愿以后每一个冬天，我们都像今晚一样温暖相伴。', bgStyle: 'pink', photos: [], doodleUrl: '' },
    { id: 'pg-3', title: '📸 珍藏回忆墙', text: '把一起拍下的可爱照片贴在这里，再用画笔和贴纸在周围画满小星星与爱心吧！', bgStyle: 'sky', photos: [], doodleUrl: '' },
    { id: 'pg-4', title: '🌟 新年约定', text: '约定好啦：未来要一起去更多地方看烟花、拍更多照片，把这本纪念册一页页填满！', bgStyle: 'lavender', photos: [], doodleUrl: '' },
  ],
};
const COOLDOWN_KEY = 'xmas_tree_last_submit_at';
const SEARCH_COOLDOWN_KEY = 'xmas_tree_last_search_at';
const SESSION_CACHE_KEY = 'xmas_tree_notes_cache_v1';
const CACHE_TTL_MS = 10_000;

const DEFAULT_SANTA_LETTER = {
  title: '来自圣诞老人的冬夜来信',
  greeting: '亲爱的你：',
  body: '雪花悄悄落在屋檐上，我刚刚顺着烟囱把满载祝福的礼物袋轻轻放在圣诞树下。\n\n愿你在这个浪漫的冬夜里被温柔包裹，新的一年平安顺遂、所念皆如愿，每天都有像今晚漫天星云与流星一样闪耀的小确幸！\n\n（你可以在页面底部的「圣诞来信」按钮里自定义这封信的文字，并上传专属照片或祝福视频哦～）',
  signature: '踏雪而来的 圣诞老人 🎅',
  photos: [],
  videos: [],
};

const DEFAULT_SAMPLE_NOTES = [
  {
    id: 'seed-1',
    author: '凯蒂小猫',
    content: '愿这个冬夜的每一盏小红灯和小绿灯，都为你照亮温柔闪亮的新一年！',
    theme: 'pink',
    sticker: 'kitty',
    createdAt: '2026-12-24T20:00:00+08:00',
  },
  {
    id: 'seed-2',
    author: '雪夜邮差',
    content: '圣诞快乐呀～记得早点休息，喝一杯热可可，所有好消息都在路上啦！',
    theme: 'cream',
    sticker: 'ribbon',
    createdAt: '2026-12-24T20:15:00+08:00',
  },
  {
    id: 'seed-3',
    author: '小雪人',
    content: '希望新的一年平安喜乐、万事顺意，每天都有像今晚一样璀璨的好心情。',
    theme: 'sky',
    sticker: 'snowman',
    createdAt: '2026-12-24T20:30:00+08:00',
  },
  {
    id: 'seed-4',
    author: '星愿守护者',
    content: '把心愿悄悄挂在圣诞树上吧，点击每一张小纸条都能看到别人的温暖祝福。',
    theme: 'red',
    sticker: 'star',
    createdAt: '2026-12-24T20:45:00+08:00',
  },
  {
    id: 'seed-5',
    author: '焦糖小熊',
    content: 'Merry Christmas! 愿所念皆如愿，所行皆坦途，好运一直伴你左右 ✦',
    theme: 'cream',
    sticker: 'bear',
    createdAt: '2026-12-24T21:00:00+08:00',
  },
];

function isRemoteMode() {
  return window.location.protocol === 'http:' || window.location.protocol === 'https:';
}

export class NotesApiClient {
  constructor() {
    this.remoteAvailable = isRemoteMode();
    this.localChallenge = null;
    this.submitting = false;
  }

  /** 读取当前写纸条冷却剩余秒数 */
  getCooldownRemainingSec() {
    const last = Number(localStorage.getItem(COOLDOWN_KEY) || 0);
    if (!last) return 0;
    const diff = 30_000 - (Date.now() - last);
    return diff > 0 ? Math.ceil(diff / 1000) : 0;
  }

  /** 读取按姓名模糊搜索冷却剩余秒数（30 秒一次） */
  getSearchCooldownRemainingSec() {
    const last = Number(localStorage.getItem(SEARCH_COOLDOWN_KEY) || 0);
    if (!last) return 0;
    const diff = 30_000 - (Date.now() - last);
    return diff > 0 ? Math.ceil(diff / 1000) : 0;
  }

  /** 按姓名模糊搜索小纸条（严格限制每 30 秒搜索一次） */
  async searchNotesByAuthor(rawKeyword) {
    const keyword = String(rawKeyword || '').trim().slice(0, 20);
    if (!keyword) {
      throw new Error('请输入要搜索的姓名关键词');
    }

    const remain = this.getSearchCooldownRemainingSec();
    if (remain > 0) {
      throw new Error(`每 30 秒可搜索一次，请 ${remain} 秒后再试`);
    }

    if (this.remoteAvailable) {
      try {
        const resp = await fetch(`${API_BASE}/notes/search?author=${encodeURIComponent(keyword)}`, {
          method: 'GET',
          headers: { Accept: 'application/json' },
          cache: 'no-store',
        });
        const data = await resp.json().catch(() => ({}));
        if (!resp.ok) {
          if (resp.status === 429 && Number(data.retryAfter) > 0) {
            const fakeStart = Date.now() - (30 - Number(data.retryAfter)) * 1000;
            localStorage.setItem(SEARCH_COOLDOWN_KEY, String(fakeStart));
          }
          throw new Error(data.error || `搜索失败（${resp.status}），请稍后再试`);
        }
        localStorage.setItem(SEARCH_COOLDOWN_KEY, String(Date.now()));
        return {
          notes: Array.isArray(data.notes) ? data.notes : [],
          query: data.query || keyword,
        };
      } catch (err) {
        if (err && err.message && (err.message.includes('频繁') || err.message.includes('30 秒') || err.message.includes('搜索失败') || err.message.includes('关键词'))) {
          throw err;
        }
        this.remoteAvailable = false;
      }
    }

    // 离线本地兜底模糊搜索
    localStorage.setItem(SEARCH_COOLDOWN_KEY, String(Date.now()));
    const lower = keyword.toLowerCase();
    const matched = this._getLocalNotes().filter((n) =>
      String(n.author || '').toLowerCase().includes(lower)
    );
    return { notes: matched, query: keyword };
  }

  /** 拉取圣诞树上的全部小纸条（带 10 秒会话缓存，避免无意义频繁刷接口） */
  async fetchNotes(force = false) {
    if (!force) {
      try {
        const cachedRaw = sessionStorage.getItem(SESSION_CACHE_KEY);
        if (cachedRaw) {
          const cached = JSON.parse(cachedRaw);
          if (cached && Date.now() - cached.savedAt < CACHE_TTL_MS && Array.isArray(cached.notes)) {
            return cached.notes;
          }
        }
      } catch (_) {}
    }

    if (this.remoteAvailable) {
      try {
        const resp = await fetch(`${API_BASE}/notes`, {
          method: 'GET',
          headers: { Accept: 'application/json' },
          cache: 'no-cache',
        });
        if (resp.ok) {
          const data = await resp.json();
          if (Array.isArray(data.notes)) {
            try {
              sessionStorage.setItem(
                SESSION_CACHE_KEY,
                JSON.stringify({ savedAt: Date.now(), notes: data.notes })
              );
            } catch (_) {}
            return data.notes;
          }
        } else if (resp.status === 429) {
          throw new Error('访问太频繁啦，请稍等片刻再刷新哦');
        }
      } catch (err) {
        if (err && err.message && err.message.includes('频繁')) {
          throw err;
        }
        // 本地静态测试或离线打开时自动回退到本地存储模式
        this.remoteAvailable = false;
      }
    }

    return this._getLocalNotes();
  }

  /** 获取一次性的防脚本验证题 */
  async fetchChallenge() {
    if (this.remoteAvailable) {
      try {
        const resp = await fetch(`${API_BASE}/challenge`, {
          method: 'GET',
          headers: { Accept: 'application/json' },
          cache: 'no-store',
        });
        const data = await resp.json().catch(() => ({}));
        if (resp.ok && data.token && data.question) {
          return {
            remote: true,
            token: data.token,
            question: data.question,
            issuedAt: Date.now(),
          };
        }
        if (resp.status === 429) {
          throw new Error(data.error || '请求验证码太频繁啦，请稍后再试');
        }
      } catch (err) {
        if (err && err.message && err.message.includes('频繁')) {
          throw err;
        }
        this.remoteAvailable = false;
      }
    }

    // 本地离线模式同样生成简单校验题
    const a = 1 + Math.floor(Math.random() * 8);
    const b = 1 + Math.floor(Math.random() * 8);
    this.localChallenge = { answer: String(a + b), issuedAt: Date.now() };
    return {
      remote: false,
      token: 'local-challenge',
      question: `${a} + ${b} = ?`,
      issuedAt: this.localChallenge.issuedAt,
    };
  }

  /** 提交一张新小纸条或许愿袜（含附带照片、防连点、防刷冷却与一次性验证题校验） */
  async createNote({ author, content, theme, sticker, kind = 'note', photoUrl = '', challengeToken, challengeAnswer, honeypot }) {
    if (this.submitting) {
      throw new Error('正在挂上圣诞树，请勿重复点击');
    }

    const remain = this.getCooldownRemainingSec();
    if (remain > 0) {
      throw new Error(`写得太快啦，请 ${remain} 秒后再挂下一份心愿`);
    }

    this.submitting = true;
    try {
      if (this.remoteAvailable && challengeToken !== 'local-challenge') {
        const resp = await fetch(`${API_BASE}/notes`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({
            author,
            content,
            theme,
            sticker,
            kind,
            photoUrl,
            challengeToken,
            challengeAnswer,
            website: honeypot || '',
          }),
        });
        const data = await resp.json().catch(() => ({}));
        if (!resp.ok) {
          throw new Error(data.error || `提交失败（${resp.status}），请稍后再试`);
        }
        localStorage.setItem(COOLDOWN_KEY, String(Date.now()));
        try {
          sessionStorage.removeItem(SESSION_CACHE_KEY);
        } catch (_) {}
        return data.note;
      }

      // 本地离线模式校验
      if (honeypot) throw new Error('校验未通过');
      if (!this.localChallenge || Date.now() - this.localChallenge.issuedAt < 1200) {
        throw new Error('提交太快啦，请稍等 1 秒再试');
      }
      if (String(challengeAnswer).trim() !== this.localChallenge.answer) {
        throw new Error('验证算术答案不对哦，请再算一下');
      }
      const cleanContent = String(content || '').trim();
      if (cleanContent.length < 2 || cleanContent.length > 200) {
        throw new Error('祝福内容需为 2~200 个字');
      }
      const existing = this._getLocalNotes();
      if (existing.some((n) => n.content === cleanContent)) {
        throw new Error('这条祝福已经挂上去啦，换一句新的吧');
      }

      const newNote = {
        id: `local-${Date.now()}`,
        author: String(author || '').trim().slice(0, 20) || '匿名星愿',
        content: cleanContent,
        theme,
        sticker,
        kind: kind === 'sock' ? 'sock' : 'note',
        photoUrl: photoUrl || '',
        createdAt: new Date().toISOString(),
      };
      const updated = [newNote, ...existing].slice(0, 48);
      localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(updated));
      localStorage.setItem(COOLDOWN_KEY, String(Date.now()));
      this.localChallenge = null;
      return newNote;
    } finally {
      this.submitting = false;
    }
  }

  /** 上传照片或视频至圣诞树专属文件目录（大静态图温和压缩，GIF/视频原样上传） */
  async uploadMedia(file, scope = 'notes') {
    if (!file) throw new Error('请选择要上传的文件');
    const mime = file.type || '';
    const isImg = mime.startsWith('image/');
    const isVid = mime.startsWith('video/');
    if ((scope === 'notes' || scope === 'album' || scope === 'frame') && !isImg) {
      throw new Error('该区域仅支持上传图片哦');
    }
    if (!isImg && !isVid) {
      throw new Error('仅支持上传图片或视频文件');
    }

    let uploadBlob = file;
    let uploadMime = mime;
    // 静态大图温和缩放到 1600px 以内，节省 3M 带宽且保持高清清晰度
    if (isImg && mime !== 'image/gif' && file.size > 1.2 * 1024 * 1024 && typeof createImageBitmap === 'function') {
      try {
        const bmp = await createImageBitmap(file);
        const maxEdge = 1600;
        const ratio = Math.min(1, maxEdge / Math.max(bmp.width, bmp.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(bmp.width * ratio);
        canvas.height = Math.round(bmp.height * ratio);
        canvas.getContext('2d').drawImage(bmp, 0, 0, canvas.width, canvas.height);
        bmp.close();
        const compressed = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.86));
        if (compressed && compressed.size < file.size) {
          uploadBlob = compressed;
          uploadMime = 'image/jpeg';
        }
      } catch (_) {}
    }

    if (this.remoteAvailable) {
      const resp = await fetch(`${API_BASE}/upload?scope=${encodeURIComponent(scope)}`, {
        method: 'POST',
        headers: { 'Content-Type': uploadMime },
        body: uploadBlob,
      });
      const data = await resp.json().catch(() => ({}));
      if (resp.ok && data.url) {
        return data;
      }
      if (resp.status !== 404) {
        throw new Error(data.error || `上传失败（${resp.status}）`);
      }
      this.remoteAvailable = false;
    }

    // 本地离线预览兜底（仅图片用 DataURL，视频用临时 ObjectURL）
    if (isVid) {
      return { url: URL.createObjectURL(uploadBlob), type: 'video', size: uploadBlob.size };
    }
    const dataUrl = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(new Error('读取图片失败'));
      reader.readAsDataURL(uploadBlob);
    });
    return { url: dataUrl, type: 'image', size: uploadBlob.size };
  }

  /** 读取圣诞老人来信配置（含文字、照片、视频） */
  async fetchSantaLetter() {
    if (this.remoteAvailable) {
      try {
        const resp = await fetch(`${API_BASE}/santa-letter`, {
          method: 'GET',
          headers: { Accept: 'application/json' },
          cache: 'no-store',
        });
        if (resp.ok) {
          const data = await resp.json();
          if (data && data.letter) return data.letter;
        }
      } catch (_) {
        this.remoteAvailable = false;
      }
    }
    try {
      const raw = localStorage.getItem(LOCAL_SANTA_KEY);
      if (raw) return { ...DEFAULT_SANTA_LETTER, ...JSON.parse(raw) };
    } catch (_) {}
    return { ...DEFAULT_SANTA_LETTER };
  }

  /** 保存圣诞老人来信配置 */
  async saveSantaLetter(letter) {
    if (this.remoteAvailable) {
      const resp = await fetch(`${API_BASE}/santa-letter`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(letter),
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        throw new Error(data.error || `保存来信失败（${resp.status}）`);
      }
      return data.letter;
    }
    const saved = { ...DEFAULT_SANTA_LETTER, ...letter, updatedAt: new Date().toISOString() };
    try {
      localStorage.setItem(LOCAL_SANTA_KEY, JSON.stringify(saved));
    } catch (_) {}
    return saved;
  }

  /** 读取/保存雪橇旁掉落的浪漫信封 */
  async fetchSleighLetter() {
    if (this.remoteAvailable) {
      try {
        const resp = await fetch(`${API_BASE}/sleigh-letter`, { headers: { Accept: 'application/json' }, cache: 'no-store' });
        if (resp.ok) {
          const data = await resp.json();
          if (data && data.letter) return data.letter;
        }
      } catch (_) {
        this.remoteAvailable = false;
      }
    }
    try {
      const raw = localStorage.getItem(LOCAL_SLEIGH_KEY);
      if (raw) return { ...DEFAULT_SLEIGH_LETTER, ...JSON.parse(raw) };
    } catch (_) {}
    return { ...DEFAULT_SLEIGH_LETTER };
  }

  async saveSleighLetter(letter) {
    if (this.remoteAvailable) {
      const resp = await fetch(`${API_BASE}/sleigh-letter`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(letter),
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) throw new Error(data.error || `保存信封失败（${resp.status}）`);
      return data.letter;
    }
    const saved = { ...DEFAULT_SLEIGH_LETTER, ...letter, updatedAt: new Date().toISOString() };
    try { localStorage.setItem(LOCAL_SLEIGH_KEY, JSON.stringify(saved)); } catch (_) {}
    return saved;
  }

  /** 读取/保存长椅上的涂鸦电子纪念相册 */
  async fetchAlbum() {
    if (this.remoteAvailable) {
      try {
        const resp = await fetch(`${API_BASE}/album`, { headers: { Accept: 'application/json' }, cache: 'no-store' });
        if (resp.ok) {
          const data = await resp.json();
          if (data && data.album) return data.album;
        }
      } catch (_) {
        this.remoteAvailable = false;
      }
    }
    try {
      const raw = localStorage.getItem(LOCAL_ALBUM_KEY);
      if (raw) return { ...DEFAULT_ALBUM, ...JSON.parse(raw) };
    } catch (_) {}
    return JSON.parse(JSON.stringify(DEFAULT_ALBUM));
  }

  async saveAlbum(album) {
    if (this.remoteAvailable) {
      const resp = await fetch(`${API_BASE}/album`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(album),
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) throw new Error(data.error || `保存纪念册失败（${resp.status}）`);
      return data.album;
    }
    const saved = { ...album, updatedAt: new Date().toISOString() };
    try { localStorage.setItem(LOCAL_ALBUM_KEY, JSON.stringify(saved)); } catch (_) {}
    return saved;
  }

  /** 读取/保存雪地掉落大相框的照片配置（上传后默认直接展示在雪地相框中） */
  async fetchGroundFrame() {
    if (this.remoteAvailable) {
      try {
        const resp = await fetch(`${API_BASE}/ground-frame`, { headers: { Accept: 'application/json' }, cache: 'no-store' });
        if (resp.ok) {
          const data = await resp.json();
          if (data && data.frame) return data.frame;
        }
      } catch (_) {
        this.remoteAvailable = false;
      }
    }
    try {
      const raw = localStorage.getItem(LOCAL_GROUND_FRAME_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          return { photoUrl: parsed.photoUrl || '', caption: parsed.caption || '', updatedAt: parsed.updatedAt || '' };
        }
      }
    } catch (_) {}
    return { photoUrl: '', caption: '', updatedAt: '' };
  }

  async saveGroundFrame(frame) {
    const payload = {
      photoUrl: frame?.photoUrl || '',
      caption: String(frame?.caption || '').trim().slice(0, 40),
    };
    if (this.remoteAvailable) {
      const resp = await fetch(`${API_BASE}/ground-frame`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) throw new Error(data.error || `保存雪地相框失败（${resp.status}）`);
      return data.frame;
    }
    const saved = { ...payload, updatedAt: new Date().toISOString() };
    try { localStorage.setItem(LOCAL_GROUND_FRAME_KEY, JSON.stringify(saved)); } catch (_) {}
    return saved;
  }

  _getLocalNotes() {
    try {
      const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch (_) {}
    try {
      localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(DEFAULT_SAMPLE_NOTES));
    } catch (_) {}
    return DEFAULT_SAMPLE_NOTES.slice();
  }
}
