/**
 * 长椅浪漫涂鸦风电子纪念册 / 告白相册与拍立得照片墙控制器：
 * - 支持「翻页纪念书」与「全景照片墙」一键切换
 * - 支持自由自定义页数（增删页，最多 20 页）、每页上传多张照片与手写配文
 * - 内置流行手账涂鸦画布（多色画笔、粗细调节、橡皮擦、可爱手账印章贴纸），保存时将涂鸦导出为透明 PNG 存至圣诞树目录
 */
export class MemoryAlbumController {
  constructor({ notesApi, openLightbox, showToast, onClose }) {
    this.notesApi = notesApi;
    this.openLightbox = openLightbox;
    this.showToast = showToast;
    this.onClose = onClose;

    this.modal = document.getElementById('modal-album');
    this.album = null;
    this.pageIndex = 0;
    this.viewMode = 'book'; // 'book' | 'wall'
    this.editMode = false;

    // 涂鸦画笔状态
    this.doodleTool = 'pen'; // 'pen' | 'eraser' | 'stamp'
    this.doodleColor = '#f43f5e';
    this.doodleSize = 4;
    this.doodleStamp = '❤️';
    this.doodleDirty = false;
    this.drawing = false;
    this.lastPt = null;
    /** pageId -> HTMLCanvasElement 离线缓存未上传的涂鸦改动 */
    this.dirtyCanvasMap = new Map();

    this._bindEvents();
  }

  isOpen() {
    return this.modal && !this.modal.classList.contains('hidden');
  }

  close() {
    if (this.modal) this.modal.classList.add('hidden');
  }

  async open(startMode = 'book') {
    if (!this.album) {
      this.album = await this.notesApi.fetchAlbum();
    }
    this.viewMode = startMode;
    this.editMode = false;
    this.pageIndex = Math.min(this.pageIndex, Math.max(0, this.album.pages.length - 1));
    this.modal.classList.remove('hidden');
    this._render();
  }

  _bindEvents() {
    const $ = (id) => document.getElementById(id);

    $('btn-close-album')?.addEventListener('click', () => {
      this.close();
      this.onClose?.();
    });
    this.modal?.addEventListener('click', (e) => {
      if (e.target === this.modal) {
        this.close();
        this.onClose?.();
      }
    });

    $('btn-album-mode-book')?.addEventListener('click', () => {
      this._stashCurrentPageEdits();
      this.viewMode = 'book';
      this._render();
    });
    $('btn-album-mode-wall')?.addEventListener('click', () => {
      this._stashCurrentPageEdits();
      this.viewMode = 'wall';
      this._render();
    });

    $('btn-album-toggle-edit')?.addEventListener('click', () => {
      this._stashCurrentPageEdits();
      this.editMode = !this.editMode;
      if (this.editMode) this.viewMode = 'book';
      this._render();
    });

    $('btn-album-prev')?.addEventListener('click', () => {
      if (!this.album || this.pageIndex <= 0) return;
      this._stashCurrentPageEdits();
      this.pageIndex -= 1;
      this._render();
    });
    $('btn-album-next')?.addEventListener('click', () => {
      if (!this.album || this.pageIndex >= this.album.pages.length - 1) return;
      this._stashCurrentPageEdits();
      this.pageIndex += 1;
      this._render();
    });

    // 自定义页数：新增页 / 删除当前页
    $('btn-album-add-page')?.addEventListener('click', () => {
      if (!this.album) return;
      if (this.album.pages.length >= 20) {
        this.showToast('纪念册最多支持 20 页哦');
        return;
      }
      this._stashCurrentPageEdits();
      const idx = this.album.pages.length + 1;
      const bgs = ['cream', 'pink', 'sky', 'lavender', 'mint'];
      this.album.pages.push({
        id: `pg-${Date.now().toString(36)}`,
        title: `✦ 第 ${idx} 页记忆`,
        text: '在这里写下属于你们的甜蜜告白或冬日回忆吧～',
        bgStyle: bgs[(idx - 1) % bgs.length],
        photos: [],
        doodleUrl: '',
      });
      this.pageIndex = this.album.pages.length - 1;
      this.editMode = true;
      this.viewMode = 'book';
      this._render();
      this.showToast(`📖 已新增第 ${idx} 页`);
    });

    $('btn-album-del-page')?.addEventListener('click', () => {
      if (!this.album || this.album.pages.length <= 1) {
        this.showToast('纪念册至少要保留 1 页哦');
        return;
      }
      const removed = this.album.pages.splice(this.pageIndex, 1)[0];
      if (removed) this.dirtyCanvasMap.delete(removed.id);
      this.pageIndex = Math.max(0, Math.min(this.pageIndex, this.album.pages.length - 1));
      this._render();
      this.showToast('已删除当前页（点击保存生效）');
    });

    // 页面底色切换
    document.querySelectorAll('#album-bg-picker .album-bg-dot').forEach((btn) => {
      btn.addEventListener('click', () => {
        const pg = this._currentPage();
        if (!pg) return;
        pg.bgStyle = btn.dataset.bg;
        this._renderPage();
      });
    });

    // 上传多张照片到当前页
    const photoInput = $('input-album-photos');
    $('btn-album-upload-photo')?.addEventListener('click', () => photoInput?.click());
    photoInput?.addEventListener('change', async (e) => {
      const files = Array.from(e.target.files || []);
      photoInput.value = '';
      const pg = this._currentPage();
      if (!pg || !files.length) return;
      const statusEl = $('album-save-status');
      if (statusEl) statusEl.textContent = '正在上传照片到圣诞树目录...';
      try {
        for (const f of files) {
          if (pg.photos.length >= 12) break;
          const up = await this.notesApi.uploadMedia(f, 'album');
          pg.photos.push({
            url: up.url,
            caption: '冬日心动瞬间 ✦',
            rot: Number(((Math.random() - 0.5) * 8).toFixed(1)),
          });
        }
        this._renderPage();
        if (statusEl) statusEl.textContent = '照片已贴进相册 ✓（记得点保存）';
      } catch (err) {
        this.showToast(err.message || '照片上传失败');
        if (statusEl) statusEl.textContent = '';
      }
    });

    // 涂鸦工具栏
    document.querySelectorAll('#album-color-picker .doodle-swatch').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.doodleTool = 'pen';
        this.doodleColor = btn.dataset.color;
        this._syncDoodleToolbar();
      });
    });
    document.querySelectorAll('#album-stamp-picker .doodle-stamp-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.doodleTool = 'stamp';
        this.doodleStamp = btn.dataset.stamp;
        this._syncDoodleToolbar();
      });
    });
    $('btn-doodle-eraser')?.addEventListener('click', () => {
      this.doodleTool = this.doodleTool === 'eraser' ? 'pen' : 'eraser';
      this._syncDoodleToolbar();
    });
    $('input-doodle-size')?.addEventListener('input', (e) => {
      this.doodleSize = Number(e.target.value) || 4;
    });
    $('btn-doodle-clear')?.addEventListener('click', () => {
      const canvas = $('album-doodle-canvas');
      const pg = this._currentPage();
      if (!canvas || !pg) return;
      canvas.getContext('2d').clearRect(0, 0, canvas.width, canvas.height);
      pg.doodleUrl = '';
      this.dirtyCanvasMap.set(pg.id, this._cloneCanvas(canvas));
      this.doodleDirty = true;
    });

    // 绑定涂鸦画布指针绘图
    this._bindDoodleCanvas();

    // 保存整本纪念册（先将有改动的涂鸦画布导出透明 PNG 上传至 /uploads/album/）
    $('btn-album-save')?.addEventListener('click', () => this._saveAll());
  }

  _currentPage() {
    return this.album?.pages?.[this.pageIndex] || null;
  }

  _cloneCanvas(src) {
    const c = document.createElement('canvas');
    c.width = src.width;
    c.height = src.height;
    c.getContext('2d').drawImage(src, 0, 0);
    return c;
  }

  _stashCurrentPageEdits() {
    if (!this.album || this.viewMode !== 'book') return;
    const pg = this._currentPage();
    if (!pg) return;
    const bookTitleInput = document.getElementById('input-album-book-title');
    const bookSubInput = document.getElementById('input-album-book-sub');
    const pageTitleInput = document.getElementById('input-album-page-title');
    const pageTextInput = document.getElementById('input-album-page-text');
    if (this.editMode) {
      if (bookTitleInput) this.album.title = bookTitleInput.value.trim() || this.album.title;
      if (bookSubInput) this.album.subtitle = bookSubInput.value.trim();
      if (pageTitleInput) pg.title = pageTitleInput.value.trim() || pg.title;
      if (pageTextInput) pg.text = pageTextInput.value;
    }
    if (this.doodleDirty) {
      const canvas = document.getElementById('album-doodle-canvas');
      if (canvas) this.dirtyCanvasMap.set(pg.id, this._cloneCanvas(canvas));
      this.doodleDirty = false;
    }
  }

  _bindDoodleCanvas() {
    const canvas = document.getElementById('album-doodle-canvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');

    const getPos = (e) => {
      const rect = canvas.getBoundingClientRect();
      return {
        x: ((e.clientX - rect.left) / rect.width) * canvas.width,
        y: ((e.clientY - rect.top) / rect.height) * canvas.height,
      };
    };

    canvas.addEventListener('pointerdown', (e) => {
      if (!this.editMode || this.viewMode !== 'book') return;
      canvas.setPointerCapture(e.pointerId);
      const pt = getPos(e);
      if (this.doodleTool === 'stamp') {
        ctx.save();
        ctx.globalCompositeOperation = 'source-over';
        ctx.font = `${28 + this.doodleSize * 3}px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.translate(pt.x, pt.y);
        ctx.rotate((Math.random() - 0.5) * 0.35);
        ctx.fillText(this.doodleStamp, 0, 0);
        ctx.restore();
        this.doodleDirty = true;
        return;
      }
      this.drawing = true;
      this.lastPt = pt;
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.globalCompositeOperation = this.doodleTool === 'eraser' ? 'destination-out' : 'source-over';
      ctx.strokeStyle = this.doodleColor;
      ctx.lineWidth = this.doodleTool === 'eraser' ? this.doodleSize * 3.5 : this.doodleSize;
      ctx.beginPath();
      ctx.moveTo(pt.x, pt.y);
      ctx.lineTo(pt.x + 0.1, pt.y + 0.1);
      ctx.stroke();
      ctx.restore();
      this.doodleDirty = true;
    });

    canvas.addEventListener('pointermove', (e) => {
      if (!this.drawing || !this.lastPt) return;
      const pt = getPos(e);
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.globalCompositeOperation = this.doodleTool === 'eraser' ? 'destination-out' : 'source-over';
      ctx.strokeStyle = this.doodleColor;
      ctx.lineWidth = this.doodleTool === 'eraser' ? this.doodleSize * 3.5 : this.doodleSize;
      ctx.beginPath();
      ctx.moveTo(this.lastPt.x, this.lastPt.y);
      ctx.lineTo(pt.x, pt.y);
      ctx.stroke();
      ctx.restore();
      this.lastPt = pt;
      this.doodleDirty = true;
    });

    const endDraw = () => {
      this.drawing = false;
      this.lastPt = null;
    };
    canvas.addEventListener('pointerup', endDraw);
    canvas.addEventListener('pointercancel', endDraw);
  }

  _syncDoodleToolbar() {
    document.querySelectorAll('#album-color-picker .doodle-swatch').forEach((b) => {
      b.classList.toggle('active', this.doodleTool === 'pen' && b.dataset.color === this.doodleColor);
    });
    document.querySelectorAll('#album-stamp-picker .doodle-stamp-btn').forEach((b) => {
      b.classList.toggle('active', this.doodleTool === 'stamp' && b.dataset.stamp === this.doodleStamp);
    });
    document.getElementById('btn-doodle-eraser')?.classList.toggle('active', this.doodleTool === 'eraser');
  }

  _render() {
    const $ = (id) => document.getElementById(id);
    if (!this.album) return;

    $('album-display-title').textContent = this.album.title || '冬夜浪漫涂鸦纪念册';
    $('album-display-sub').textContent = this.album.subtitle || '';
    $('btn-album-mode-book')?.classList.toggle('active', this.viewMode === 'book');
    $('btn-album-mode-wall')?.classList.toggle('active', this.viewMode === 'wall');

    const editBtn = $('btn-album-toggle-edit');
    if (editBtn) {
      editBtn.classList.toggle('active', this.editMode);
      editBtn.textContent = this.editMode ? '👀 完成编辑' : '🎨 编辑 / 涂鸦';
    }

    const bookWrap = $('album-book-view');
    const wallWrap = $('album-wall-view');
    if (this.viewMode === 'wall') {
      bookWrap.classList.add('hidden');
      wallWrap.classList.remove('hidden');
      this._renderPhotoWall();
      return;
    }

    wallWrap.classList.add('hidden');
    bookWrap.classList.remove('hidden');
    this._renderPage();
  }

  _renderPage() {
    const $ = (id) => document.getElementById(id);
    const pg = this._currentPage();
    if (!pg) return;

    const sheet = $('album-page-sheet');
    sheet.className = `album-page-sheet bg-${pg.bgStyle || 'cream'}${this.editMode ? ' is-editing' : ''}`;

    // 页码与分页按钮
    $('album-page-indicator').textContent = `第 ${this.pageIndex + 1} / ${this.album.pages.length} 页`;
    $('btn-album-prev').disabled = this.pageIndex <= 0;
    $('btn-album-next').disabled = this.pageIndex >= this.album.pages.length - 1;

    // 标题与正文：阅读态 vs 编辑态
    const readBox = $('album-page-read-meta');
    const editBox = $('album-page-edit-meta');
    const editTools = $('album-edit-toolbar');
    if (this.editMode) {
      readBox.classList.add('hidden');
      editBox.classList.remove('hidden');
      editTools.classList.remove('hidden');
      $('input-album-book-title').value = this.album.title || '';
      $('input-album-book-sub').value = this.album.subtitle || '';
      $('input-album-page-title').value = pg.title || '';
      $('input-album-page-text').value = pg.text || '';
      document.querySelectorAll('#album-bg-picker .album-bg-dot').forEach((b) => {
        b.classList.toggle('active', b.dataset.bg === (pg.bgStyle || 'cream'));
      });
      this._syncDoodleToolbar();
    } else {
      readBox.classList.remove('hidden');
      editBox.classList.add('hidden');
      editTools.classList.add('hidden');
      $('album-page-read-title').textContent = pg.title || `第 ${this.pageIndex + 1} 页`;
      $('album-page-read-text').textContent = pg.text || '';
    }

    // 拍立得照片贴纸区
    const grid = $('album-page-photos');
    grid.textContent = '';
    if (!pg.photos || pg.photos.length === 0) {
      const tip = document.createElement('div');
      tip.className = 'album-photo-empty';
      tip.textContent = this.editMode
        ? '点击上方「📷 上传照片」即可把拍立得照片贴到这一页～'
        : '这一页还没有贴照片，点击右上角「🎨 编辑 / 涂鸦」即可上传照片与手绘涂鸦';
      grid.appendChild(tip);
    } else {
      pg.photos.forEach((ph, idx) => {
        const card = document.createElement('figure');
        card.className = 'polaroid-card';
        card.style.setProperty('--rot', `${ph.rot || 0}deg`);

        const tape = document.createElement('span');
        tape.className = 'polaroid-tape';
        card.appendChild(tape);

        const img = document.createElement('img');
        img.src = ph.url;
        img.alt = ph.caption || '纪念照片';
        img.addEventListener('click', () => {
          if (!this.editMode) this.openLightbox?.(ph.url);
        });
        card.appendChild(img);

        if (this.editMode) {
          const capInput = document.createElement('input');
          capInput.type = 'text';
          capInput.className = 'polaroid-cap-input';
          capInput.maxLength = 40;
          capInput.value = ph.caption || '';
          capInput.placeholder = '写一句照片配文...';
          capInput.addEventListener('input', () => { ph.caption = capInput.value; });
          card.appendChild(capInput);

          const del = document.createElement('button');
          del.type = 'button';
          del.className = 'polaroid-del-btn';
          del.textContent = '×';
          del.addEventListener('click', () => {
            pg.photos.splice(idx, 1);
            this._renderPage();
          });
          card.appendChild(del);
        } else if (ph.caption) {
          const cap = document.createElement('figcaption');
          cap.textContent = ph.caption;
          card.appendChild(cap);
        }
        grid.appendChild(card);
      });
    }

    // 渲染手账涂鸦画布层（编辑态允许笔触交互，阅读态透传点击给照片放大）
    const canvas = $('album-doodle-canvas');
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    canvas.style.pointerEvents = this.editMode ? 'auto' : 'none';
    this.doodleDirty = false;

    const dirtyCopy = this.dirtyCanvasMap.get(pg.id);
    if (dirtyCopy) {
      ctx.drawImage(dirtyCopy, 0, 0, canvas.width, canvas.height);
    } else if (pg.doodleUrl) {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        if (this._currentPage()?.id === pg.id) {
          ctx.clearRect(0, 0, canvas.width, canvas.height);
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        }
      };
      img.src = pg.doodleUrl;
    }
  }

  _renderPhotoWall() {
    const box = document.getElementById('album-wall-grid');
    box.textContent = '';
    const all = [];
    (this.album.pages || []).forEach((pg, pi) => {
      (pg.photos || []).forEach((ph) => {
        all.push({ ...ph, pageNum: pi + 1, pageTitle: pg.title });
      });
    });
    if (all.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'album-photo-empty';
      empty.textContent = '照片墙还是空的哦～切回「📖 翻页纪念书」并点击「🎨 编辑 / 涂鸦」上传照片，所有照片会自动汇集在这里！';
      box.appendChild(empty);
      return;
    }
    all.forEach((item) => {
      const card = document.createElement('figure');
      card.className = 'polaroid-card';
      card.style.setProperty('--rot', `${item.rot || 0}deg`);
      const tape = document.createElement('span');
      tape.className = 'polaroid-tape';
      const img = document.createElement('img');
      img.src = item.url;
      img.alt = item.caption || item.pageTitle;
      img.addEventListener('click', () => this.openLightbox?.(item.url));
      const cap = document.createElement('figcaption');
      cap.textContent = item.caption || `P${item.pageNum} · ${item.pageTitle}`;
      card.append(tape, img, cap);
      box.appendChild(card);
    });
  }

  async _saveAll() {
    if (!this.album) return;
    this._stashCurrentPageEdits();
    const saveBtn = document.getElementById('btn-album-save');
    const statusEl = document.getElementById('album-save-status');
    saveBtn.disabled = true;
    saveBtn.textContent = '正在保存...';
    if (statusEl) statusEl.textContent = '正在将涂鸦与页面保存至圣诞树目录...';

    try {
      // 上传所有被手绘改动过的涂鸦 PNG 层
      for (const [pageId, canvas] of this.dirtyCanvasMap.entries()) {
        const pg = this.album.pages.find((p) => p.id === pageId);
        if (!pg) continue;
        // 检查画布是否非空
        const px = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
        let hasInk = false;
        for (let i = 3; i < px.length; i += 16) {
          if (px[i] > 10) { hasInk = true; break; }
        }
        if (!hasInk) {
          pg.doodleUrl = '';
          continue;
        }
        const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
        if (blob) {
          const up = await this.notesApi.uploadMedia(new File([blob], `${pageId}-doodle.png`, { type: 'image/png' }), 'album');
          pg.doodleUrl = up.url;
        }
      }
      this.dirtyCanvasMap.clear();
      this.album = await this.notesApi.saveAlbum(this.album);
      this.editMode = false;
      this._render();
      this.showToast('📖 浪漫涂鸦纪念册已保存成功！');
      if (statusEl) statusEl.textContent = '';
    } catch (err) {
      this.showToast(err.message || '保存纪念册失败');
      if (statusEl) statusEl.textContent = err.message || '保存失败';
    } finally {
      saveBtn.disabled = false;
      saveBtn.textContent = '💾 保存纪念册';
    }
  }
}
