/* PAPYRUS frontend prototype — vanilla JS, no build step required. */
(() => {
  'use strict';

  const dataNode = document.getElementById('papyrus-data');
  const DATA = dataNode ? JSON.parse(dataNode.textContent) : { products: [], orders: [], site: {} };
  const PRODUCTS = DATA.products || [];
  const ORDERS = DATA.orders || [];
  const BY_SLUG = new Map(PRODUCTS.map((product) => [product.slug, product]));

  const CART_KEY = 'papyrus_cart_v2';
  const SETTINGS_KEY = 'papyrus_admin_settings';
  const PRICES_KEY = 'papyrus_price_overrides';
  const SEO_KEY = 'papyrus_seo';
  const GATEWAYS_KEY = 'papyrus_gateways';
  const IMAGES_KEY = 'papyrus_images';
  const NAMAD_KEY = 'papyrus_namad';
  const readStore = (key) => {
    try {
      return JSON.parse(localStorage.getItem(key) || '{}');
    } catch {
      return {};
    }
  };
  const storeSettings = readStore(SETTINGS_KEY);
  const SHIPPING_THRESHOLD = Number(storeSettings.shippingThreshold || DATA.site.shippingThreshold || 5000000);

  const storeSeo = readStore(SEO_KEY);
  const storeGateways = readStore(GATEWAYS_KEY);
  const storeImages = readStore(IMAGES_KEY);
  const storeNamad = readStore(NAMAD_KEY);

  const priceOverrides = readStore(PRICES_KEY);
  PRODUCTS.forEach((product) => {
    const price = Number(priceOverrides[product.slug]);
    if (price > 0) product.price = price;
  });

  const fa = (value) => new Intl.NumberFormat('fa-IR').format(Math.round(Number(value) || 0));
  const toman = (value) => `${fa(value)} تومان`;
  const esc = (value) =>
    String(value == null ? '' : value).replace(
      /[&<>"']/g,
      (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char],
    );
  const normalize = (value) => String(value || '').replace(/ي/g, 'ی').replace(/ك/g, 'ک').trim();

  /* ------------------------------------------------------------- cart state */

  function loadCart() {
    try {
      const parsed = JSON.parse(localStorage.getItem(CART_KEY) || '[]');
      return Array.isArray(parsed) ? parsed.filter((item) => item && item.slug && item.qty > 0) : [];
    } catch {
      return [];
    }
  }

  let cart = loadCart();

  const cartCount = () => cart.reduce((sum, item) => sum + item.qty, 0);
  const cartTotal = () => cart.reduce((sum, item) => sum + item.price * item.qty, 0);

  function tierDiscount(product, qty) {
    const tiers = (product.tiers || []).slice().sort((a, b) => b.min - a.min);
    const tier = tiers.find((entry) => qty >= entry.min);
    return tier ? tier.discount : 0;
  }

  function priceFor(product, options, qty) {
    const base = product.price + options.reduce((sum, option) => sum + Number(option.delta || 0), 0);
    const discount = tierDiscount(product, qty);
    return { unit: Math.max(0, Math.round(base * (1 - discount))), discount, base };
  }

  function unitForBase(base, product, qty) {
    return Math.max(0, Math.round(base * (1 - tierDiscount(product, qty))));
  }

  function addItem(item) {
    const existing = cart.find((entry) => entry.key === item.key);
    if (existing) {
      existing.qty += item.qty;
      existing.price = item.price;
    } else {
      cart.push(item);
    }
    persist();
  }

    /* Settings saved from the admin panel (local prototype only). */

  const faDigits = (value) => String(value == null ? '' : value).replace(/[0-9]/g, (digit) => '۰۱۲۳۴۵۶۷۸۹'[digit]);

  function applyImages() {
    const map = new Map(Object.entries(storeImages || {}));
    if (!map.size) return;
    document.querySelectorAll('img[src]').forEach((img) => {
      const attr = img.getAttribute('src') || '';
      const key = attr.split('/').pop().split('?')[0];
      if (map.has(key)) img.setAttribute('src', map.get(key));
    });
  }

  function applyGateways() {
    const config = storeGateways || {};
    const isOn = (id) => (config[id] ? config[id].enabled !== false : true);
    const cards = [...document.querySelectorAll('[data-gateway]')];
    cards.forEach((card) => card.classList.toggle('hidden', !isOn(card.dataset.gateway)));
    const checked = cards.find((card) => card.querySelector('input:checked'));
    if (checked && !isOn(checked.dataset.gateway)) {
      const first = cards.find((card) => isOn(card.dataset.gateway));
      const input = first?.querySelector('input');
      if (input) input.checked = true;
    }
    document.querySelectorAll('[data-gateway-chip]').forEach((chip) => {
      chip.classList.toggle('hidden', !isOn(chip.dataset.gatewayChip));
    });
  }

  function applySeo() {
    const head = document.head;
    const addMeta = (name, content) => {
      if (!content) return;
      let tag = head.querySelector(`meta[name="${name}"]`);
      if (!tag) {
        tag = document.createElement('meta');
        tag.setAttribute('name', name);
        head.appendChild(tag);
      }
      tag.setAttribute('content', content);
    };
    addMeta('google-site-verification', storeSeo.googleVerification);
    addMeta('msvalidate.01', storeSeo.bingVerification);
    const isHome = location.pathname === '/' || /\/index\.html$/.test(location.pathname);
    if (!isHome) return;
    if (storeSeo.homeTitle) document.title = storeSeo.homeTitle;
    const desc = head.querySelector('meta[name="description"]');
    if (storeSeo.homeDescription && desc) desc.setAttribute('content', storeSeo.homeDescription);
  }

  function applyNamad() {
    if (!storeNamad || !storeNamad.code || !storeNamad.sealId) return;
    const base = 'https://trustseal.enamad.ir/';
    const id = encodeURIComponent(storeNamad.sealId);
    const code = encodeURIComponent(storeNamad.code);
    document.querySelectorAll('[data-namad-code]').forEach((node) => {
      node.textContent = faDigits(storeNamad.code);
    });
    const link = document.querySelector('[data-namad-link]');
    if (link) link.href = `${base}?id=${id}&Code=${code}`;
    const media = document.querySelector('[data-namad-media]');
    if (media) {
      media.innerHTML = `<img src="${base}logo.aspx?id=${id}&Code=${code}" alt="نماد اعتماد الکترونیکی" class="h-10 w-auto" referrerpolicy="origin" />`;
    }
  }

  function applyStoreSettings() {
    applyImages();
    applyGateways();
    applySeo();
    applyNamad();
    const announcement = document.querySelector('[data-announcement]');
    if (announcement && storeSettings.announcement) announcement.textContent = storeSettings.announcement;
    if (storeSettings.phone) {
      const latin = storeSettings.phone
        .replace(/[۰-۹]/g, (digit) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(digit)))
        .replace(/[^\d+]/g, '');
      document.querySelectorAll('a[href^="tel:"]').forEach((link) => {
        link.textContent = storeSettings.phone;
        link.href = `tel:${latin}`;
      });
    }
    document.querySelectorAll('[data-card-slug]').forEach((card) => {
      const product = BY_SLUG.get(card.dataset.cardSlug);
      const priceNode = card.querySelector('.price');
      if (!product || !priceNode) return;
      priceNode.innerHTML = `${fa(product.price)} <span class="text-[10px] font-normal text-warmgray">تومان</span>`;
    });
  }

  function persist() {
    try {
      localStorage.setItem(CART_KEY, JSON.stringify(cart));
    } catch {
      /* storage unavailable — prototype keeps working in memory */
    }
    renderCart();
    document.dispatchEvent(new CustomEvent('papyrus:cart'));
  }

  function changeQty(key, direction) {
    const item = cart.find((entry) => entry.key === key);
    if (!item) return;
    const step = Number(item.step || 1);
    const min = Number(item.minQty || 1);
    const next = item.qty + direction * step;
    if (next < min) {
      if (direction < 0) {
        removeItem(key);
        return;
      }
      item.qty = min;
    } else {
      item.qty = next;
    }
    const product = BY_SLUG.get(item.slug);
    if (product && item.basePrice) item.price = unitForBase(item.basePrice, product, item.qty);
    persist();
  }

  function removeItem(key) {
    cart = cart.filter((entry) => entry.key !== key);
    persist();
  }

  /* ----------------------------------------------------------------- toasts */

  function toast(message, type = 'success') {
    const root = document.getElementById('toast-root');
    if (!root) return;
    const node = document.createElement('div');
    node.className =
      'pointer-events-auto flex max-w-sm items-start gap-3 rounded-2xl border border-line bg-white px-4 py-3 shadow-[0_20px_50px_-24px_rgba(37,37,37,0.5)] transition duration-300';
    const icon =
      type === 'error'
        ? '<path d="M12 8v5M12 16.5v.5"/>'
        : '<path d="m5 12.5 4.5 4.5L19 7"/>';
    node.innerHTML = `
      <span class="mt-0.5 grid size-6 shrink-0 place-items-center rounded-full ${type === 'error' ? 'bg-[#fbeee9] text-[#b4553f]' : 'bg-[#eaf2ef] text-[#4c746a]'}">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" class="size-3.5">${icon}</svg>
      </span>
      <p class="text-[11.5px] leading-6 text-charcoal/75">${esc(message)}</p>`;
    root.appendChild(node);
    setTimeout(() => {
      node.classList.add('opacity-0', 'translate-y-2');
      setTimeout(() => node.remove(), 320);
    }, 3000);
  }

  /* --------------------------------------------------------------- overlays */

  function openShell(shell) {
    if (!shell) return;
    shell.style.display = 'block';
    shell.getBoundingClientRect(); // flush styles so the slide-in transition runs
    shell.classList.add('is-open');
    document.body.classList.add('is-locked');
  }

  function closeShell(shell) {
    if (!shell || !shell.classList.contains('is-open')) return;
    shell.classList.remove('is-open');
    document.body.classList.remove('is-locked');
    setTimeout(() => {
      if (!shell.classList.contains('is-open')) shell.style.display = 'none';
    }, 430);
  }

  const cartShell = () => document.querySelector('[data-cart-shell]');
  const navShell = () => document.querySelector('[data-nav-shell]');

  function openCart() {
    renderCart();
    openShell(cartShell());
  }

  /* -------------------------------------------------------------- cart views */

  function drawerLine(item) {
    return `
      <div data-cart-line class="flex gap-3 border-b border-line/70 py-4 last:border-0">
        <a href="${esc(item.url)}" class="shrink-0">
          <img src="${esc(item.image)}" alt="${esc(item.name)}" class="size-16 rounded-xl object-cover" loading="lazy" />
        </a>
        <div class="min-w-0 flex-1">
          <div class="flex items-start justify-between gap-2">
            <a href="${esc(item.url)}" class="text-[12px] leading-5 font-medium">${esc(item.name)}</a>
            <button type="button" data-cart-remove="${esc(item.key)}" class="text-warmgray transition hover:text-charcoal" aria-label="حذف ${esc(item.name)}">
              <svg class="size-4"><use href="#i-trash" /></svg>
            </button>
          </div>
          ${item.optionsText ? `<p class="mt-1 truncate text-[10px] text-warmgray">${esc(item.optionsText)}</p>` : ''}
          <div class="mt-2 flex items-center justify-between gap-2">
            <div class="inline-flex items-center rounded-full border border-line bg-white">
              <button type="button" data-cart-dec="${esc(item.key)}" class="grid size-7 place-items-center text-charcoal/70 transition hover:bg-sand/60" aria-label="کاهش تعداد">
                <svg class="size-3"><use href="#i-minus" /></svg>
              </button>
              <span class="min-w-7 text-center text-[11px]">${fa(item.qty)}</span>
              <button type="button" data-cart-inc="${esc(item.key)}" class="grid size-7 place-items-center text-charcoal/70 transition hover:bg-sand/60" aria-label="افزایش تعداد">
                <svg class="size-3"><use href="#i-plus" /></svg>
              </button>
            </div>
            <span class="text-[11.5px] font-semibold">${toman(item.price * item.qty)}</span>
          </div>
        </div>
      </div>`;
  }

  function pageLine(item, last) {
    return `
      <div class="flex gap-4 ${last ? '' : 'border-b border-line/70'} p-4 sm:p-5">
        <a href="${esc(item.url)}" class="shrink-0">
          <img src="${esc(item.image)}" alt="${esc(item.name)}" class="size-20 rounded-2xl object-cover sm:size-24" loading="lazy" />
        </a>
        <div class="min-w-0 flex-1">
          <div class="flex items-start justify-between gap-3">
            <div class="min-w-0">
              <a href="${esc(item.url)}" class="block truncate text-[13px] font-medium">${esc(item.name)}</a>
              ${item.optionsText ? `<p class="mt-1 text-[10.5px] leading-5 text-warmgray">${esc(item.optionsText)}</p>` : ''}
              <p class="mt-1 text-[10.5px] text-warmgray">قیمت واحد: ${toman(item.price)}</p>
            </div>
            <button type="button" data-cart-remove="${esc(item.key)}" class="shrink-0 text-warmgray transition hover:text-charcoal" aria-label="حذف محصول">
              <svg class="size-4"><use href="#i-trash" /></svg>
            </button>
          </div>
          <div class="mt-3 flex flex-wrap items-center justify-between gap-3">
            <div class="inline-flex items-center rounded-full border border-line bg-white p-0.5">
              <button type="button" data-cart-dec="${esc(item.key)}" class="grid size-8 place-items-center rounded-full text-charcoal/70 transition hover:bg-sand/60" aria-label="کاهش تعداد">
                <svg class="size-3.5"><use href="#i-minus" /></svg>
              </button>
              <span class="min-w-9 text-center text-[12px]">${fa(item.qty)}</span>
              <button type="button" data-cart-inc="${esc(item.key)}" class="grid size-8 place-items-center rounded-full text-charcoal/70 transition hover:bg-sand/60" aria-label="افزایش تعداد">
                <svg class="size-3.5"><use href="#i-plus" /></svg>
              </button>
            </div>
            <span class="text-[13px] font-semibold">${toman(item.price * item.qty)}</span>
          </div>
        </div>
      </div>`;
  }

  function renderCart() {
    const count = cartCount();
    const total = cartTotal();

    document.querySelectorAll('[data-cart-count]').forEach((node) => {
      node.textContent = fa(count);
      node.classList.toggle('hidden', count === 0);
    });
    document.querySelectorAll('[data-cart-badge]').forEach((node) => {
      node.textContent = `${fa(count)} کالا`;
    });

    /* drawer */
    const drawerItems = document.querySelector('[data-cart-items]');
    if (drawerItems) {
      if (!cart.length) {
        drawerItems.innerHTML = `
          <div class="flex h-full flex-col items-center justify-center py-12 text-center">
            <span class="grid size-14 place-items-center rounded-full bg-white text-warmgray">
              <svg class="size-6"><use href="#i-cart" /></svg>
            </span>
            <p class="mt-4 text-[13px] font-medium">سبد خرید خالی است</p>
            <p class="mt-1.5 text-[11px] text-warmgray">برای شروع، محصولات فروشگاه را ببینید.</p>
            <a href="/shop" class="btn btn-outline btn-sm mt-4" data-cart-close>مشاهده محصولات</a>
          </div>`;
      } else {
        drawerItems.innerHTML = cart.map(drawerLine).join('');
      }
    }

    const drawerTotal = document.querySelector('[data-cart-total]');
    if (drawerTotal) drawerTotal.textContent = toman(total);

    const remaining = Math.max(0, SHIPPING_THRESHOLD - total);
    document.querySelectorAll('[data-shipping-note]').forEach((node) => {
      node.textContent = remaining === 0 ? 'ارسال این سفارش رایگان است' : `${toman(remaining)} مانده`;
    });
    document.querySelectorAll('[data-shipping-bar]').forEach((node) => {
      node.style.width = `${Math.min(100, (total / SHIPPING_THRESHOLD) * 100)}%`;
    });

    /* cart page */
    const pageItems = document.querySelector('[data-cart-page-items]');
    if (pageItems) {
      const empty = document.querySelector('[data-cart-empty]');
      const filled = document.querySelector('[data-cart-filled]');
      const hasItems = cart.length > 0;
      if (empty) empty.classList.toggle('hidden', hasItems);
      if (filled) filled.classList.toggle('hidden', !hasItems);

      const subtotal = document.querySelector('[data-summary-subtotal]');
      const totalNode = document.querySelector('[data-summary-total]');
      const shippingNode = document.querySelector('[data-summary-shipping]');
      if (subtotal) subtotal.textContent = toman(total);
      if (shippingNode) shippingNode.textContent = total >= SHIPPING_THRESHOLD ? 'رایگان' : 'در مرحله بعد';
      if (totalNode) totalNode.textContent = toman(total);

      if (hasItems) {
        pageItems.innerHTML = cart.map((item, index) => pageLine(item, index === cart.length - 1)).join('');
        const note = document.querySelector('[data-cart-note]');
        if (note && !note.dataset.touched) note.value = localStorage.getItem('papyrus_cart_note') || '';
      }
    }
  }

  /* ------------------------------------------------------------ add to cart */

  function cartKey(slug, options) {
    return `${slug}::${options.map((option) => option.value).join('|')}`;
  }

  function addSimpleProduct(slug) {
    const product = BY_SLUG.get(slug);
    if (!product) return;
    const { unit, base } = priceFor(product, [], product.minQty);
    addItem({
      basePrice: base,
      key: cartKey(product.slug, []),
      slug: product.slug,
      name: product.name,
      image: product.image,
      url: product.url,
      unit: product.unit,
      price: unit,
      qty: product.minQty,
      minQty: product.minQty,
      step: product.step,
      optionsText: '',
    });
    toast(`${product.name} به سبد خرید اضافه شد.`);
    openCart();
  }

  /* --------------------------------------------------------- product page */

  function initProductPage() {
    const addButton = document.querySelector('[data-add-detail]');
    if (!addButton) return;

    const product = BY_SLUG.get(addButton.dataset.addDetail);
    if (!product) return;

    const qtyInput = document.querySelector('[data-qty]');
    const unitNode = document.querySelector('[data-unit-price]');
    const totalNode = document.querySelector('[data-line-total]');
    const noteNode = document.querySelector('[data-price-note]');
    const mainImage = document.querySelector('[data-gallery-main]');

    const readOptions = () => {
      const selected = [];
      product.options.forEach((group) => {
        const checked = document.querySelector(`input[name="opt-${group.key}"]:checked`);
        if (checked) {
          selected.push({
            key: group.key,
            label: group.label,
            value: checked.value,
            delta: Number(checked.dataset.delta || 0),
          });
        }
      });
      return selected;
    };

    const clampQty = (value) => {
      const min = Number(product.minQty || 1);
      const step = Math.max(1, Number(product.step || 1));
      let qty = Math.round(Number(value) || min);
      if (qty < min) qty = min;
      const remainder = (qty - min) % step;
      if (remainder !== 0) qty += step - remainder;
      return qty;
    };

    const update = ({ commit = false } = {}) => {
      if (!qtyInput) return;
      const min = Number(product.minQty || 1);
      let qty = Math.round(Number(qtyInput.value) || min);
      if (qty < min) qty = min;
      if (commit) {
        qty = clampQty(qtyInput.value);
        qtyInput.value = qty;
      }
      const options = readOptions();
      const { unit, discount } = priceFor(product, options, qty);
      if (unitNode) unitNode.textContent = fa(unit);
      if (totalNode) totalNode.textContent = toman(unit * qty);
      if (noteNode) noteNode.textContent = discount ? `تخفیف تیراژ ${fa(discount * 100)}٪` : `${fa(qty)} ${product.unit}`;
    };

    document.querySelectorAll('input[type="radio"][data-delta]').forEach((input) => {
      input.addEventListener('change', () => update({ commit: true }));
    });

    document.querySelectorAll('[data-qty-plus]').forEach((button) => {
      button.addEventListener('click', () => {
        if (!qtyInput) return;
        qtyInput.value = Number(qtyInput.value || 0) + Number(product.step || 1);
        update({ commit: true });
      });
    });
    document.querySelectorAll('[data-qty-minus]').forEach((button) => {
      button.addEventListener('click', () => {
        if (!qtyInput) return;
        qtyInput.value = Number(qtyInput.value || 0) - Number(product.step || 1);
        update({ commit: true });
      });
    });
    if (qtyInput) {
      qtyInput.addEventListener('input', () => update());
      qtyInput.addEventListener('change', () => update({ commit: true }));
      qtyInput.addEventListener('blur', () => update({ commit: true }));
    }

    addButton.addEventListener('click', () => {
      const qty = clampQty(qtyInput ? qtyInput.value : product.minQty);
      const options = readOptions();
      const { unit, base } = priceFor(product, options, qty);
      addItem({
        basePrice: base,
        key: cartKey(product.slug, options),
        slug: product.slug,
        name: product.name,
        image: product.image,
        url: product.url,
        unit: product.unit,
        price: unit,
        qty,
        minQty: product.minQty,
        step: product.step,
        options: options.map((option) => ({ label: option.label, value: option.value })),
        optionsText: options.length ? options.map((option) => option.value).join(' / ') : '',
      });
      toast(`${product.name} به سبد خرید اضافه شد.`);
      openCart();
    });

    /* gallery */
    document.querySelectorAll('[data-gallery-thumb]').forEach((thumb) => {
      thumb.addEventListener('click', () => {
        if (!mainImage) return;
        document.querySelectorAll('[data-gallery-thumb]').forEach((node) => node.classList.remove('border-charcoal/40'));
        thumb.classList.add('border-charcoal/40');
        mainImage.style.opacity = '0';
        setTimeout(() => {
          mainImage.src = thumb.dataset.src;
          mainImage.alt = thumb.dataset.alt || mainImage.alt;
          mainImage.style.opacity = '1';
        }, 160);
      });
    });

    update();
  }

  /* ------------------------------------------------------------------ shop */

  function initShop() {
    const root = document.querySelector('[data-shop]');
    if (!root) return;

    const grid = root.querySelector('[data-shop-grid]');
    const cards = Array.from(root.querySelectorAll('.shop-item'));
    const emptyState = root.querySelector('[data-empty-state]');
    const pagination = root.querySelector('[data-pagination]');
    const searchInput = root.querySelector('[data-filter-search]');
    const sortSelect = root.querySelector('[data-sort]');
    const stockInput = root.querySelector('[data-filter-stock]');
    const minInput = root.querySelector('[data-filter-min]');
    const maxInput = root.querySelector('[data-filter-max]');
    const countNodes = Array.from(document.querySelectorAll('[data-result-count], [data-result-count-inline]'));

    const params = new URLSearchParams(window.location.search);
    const perPage = 9;
    const state = {
      q: params.get('q') || '',
      category: 'all',
      type: 'all',
      min: 0,
      max: Infinity,
      stock: false,
      sort: 'featured',
      page: 1,
    };

    if (params.get('cat')) {
      const radio = root.querySelector(`[data-filter-category][value="${params.get('cat')}"]`);
      if (radio) {
        radio.checked = true;
        state.category = params.get('cat');
      }
    }
    if (params.get('type')) {
      const radio = root.querySelector(`[data-filter-type][value="${params.get('type')}"]`);
      if (radio) {
        radio.checked = true;
        state.type = params.get('type');
      }
    }
    if (searchInput) searchInput.value = state.q;

    const countLabels = (total) => {
      countNodes.forEach((node) => {
        if (node) node.textContent = fa(total);
      });
    };

    function apply() {
      const query = normalize(state.q);
      const filtered = cards.filter((card) => {
        const dataset = card.dataset;
        if (state.category !== 'all' && dataset.category !== state.category) return false;
        if (state.type !== 'all' && dataset.type !== state.type) return false;
        if (state.stock && dataset.stock !== 'in') return false;
        const price = Number(dataset.price);
        if (price < state.min || price > state.max) return false;
        if (query && !normalize(dataset.name).includes(query)) return false;
        return true;
      });

      const sorted = filtered.slice().sort((a, b) => {
        if (state.sort === 'price-asc') return Number(a.dataset.price) - Number(b.dataset.price);
        if (state.sort === 'price-desc') return Number(b.dataset.price) - Number(a.dataset.price);
        if (state.sort === 'name') return a.dataset.name.localeCompare(b.dataset.name, 'fa');
        return Number(a.dataset.order) - Number(b.dataset.order);
      });

      const pages = Math.max(1, Math.ceil(sorted.length / perPage));
      if (state.page > pages) state.page = pages;
      const start = (state.page - 1) * perPage;
      const pageItems = sorted.slice(start, start + perPage);

      cards.forEach((card) => {
        card.classList.add('is-hidden');
      });
      pageItems.forEach((card) => {
        card.classList.remove('is-hidden');
        if (grid) grid.appendChild(card);
      });

      countLabels(sorted.length);
      if (emptyState) emptyState.classList.toggle('hidden', sorted.length !== 0);

      if (pagination) {
        pagination.innerHTML = '';
        if (sorted.length > perPage) {
          const makeButton = (label, page, options = {}) => {
            const button = document.createElement('button');
            button.type = 'button';
            button.textContent = label;
            button.className = `grid h-9 min-w-9 place-items-center rounded-full border px-3 text-[11.5px] transition ${
              options.active
                ? 'border-charcoal bg-charcoal text-ivory'
                : 'border-line bg-white text-charcoal/70 hover:border-charcoal/30'
            } ${options.disabled ? 'pointer-events-none opacity-40' : ''}`;
            button.addEventListener('click', () => {
              state.page = page;
              apply();
              root.scrollIntoView({ behavior: 'smooth', block: 'start' });
            });
            return button;
          };
          pagination.appendChild(makeButton('قبلی', Math.max(1, state.page - 1), { disabled: state.page === 1 }));
          for (let page = 1; page <= pages; page += 1) {
            pagination.appendChild(makeButton(fa(page), page, { active: page === state.page }));
          }
          pagination.appendChild(makeButton('بعدی', Math.min(pages, state.page + 1), { disabled: state.page === pages }));
        }
      }
    }

    root.querySelectorAll('[data-filter-category]').forEach((input) => {
      input.addEventListener('change', () => {
        if (!input.checked) return;
        state.category = input.value;
        state.page = 1;
        apply();
      });
    });
    root.querySelectorAll('[data-filter-type]').forEach((input) => {
      input.addEventListener('change', () => {
        if (!input.checked) return;
        state.type = input.value;
        state.page = 1;
        apply();
      });
    });
    if (stockInput) {
      stockInput.addEventListener('change', () => {
        state.stock = stockInput.checked;
        state.page = 1;
        apply();
      });
    }
    if (searchInput) {
      let timer;
      searchInput.addEventListener('input', () => {
        clearTimeout(timer);
        timer = setTimeout(() => {
          state.q = searchInput.value;
          state.page = 1;
          apply();
        }, 160);
      });
    }
    [minInput, maxInput].forEach((input) => {
      if (!input) return;
      input.addEventListener('input', () => {
        state.min = Number(minInput.value) || 0;
        state.max = Number(maxInput.value) || Infinity;
        state.page = 1;
        apply();
      });
    });
    if (sortSelect) {
      sortSelect.addEventListener('change', () => {
        state.sort = sortSelect.value;
        state.page = 1;
        apply();
      });
    }

    const reset = () => {
      state.q = '';
      state.category = 'all';
      state.type = 'all';
      state.min = 0;
      state.max = Infinity;
      state.stock = false;
      state.sort = 'featured';
      state.page = 1;
      if (searchInput) searchInput.value = '';
      if (minInput) minInput.value = '';
      if (maxInput) maxInput.value = '';
      if (stockInput) stockInput.checked = false;
      if (sortSelect) sortSelect.value = 'featured';
      const categoryAll = root.querySelector('[data-filter-category][value="all"]');
      const typeAll = root.querySelector('[data-filter-type][value="all"]');
      if (categoryAll) categoryAll.checked = true;
      if (typeAll) typeAll.checked = true;
      apply();
    };

    root.querySelectorAll('[data-filters-reset]').forEach((button) => button.addEventListener('click', reset));

    const panel = root.querySelector('[data-filters]');
    const backdrop = root.querySelector('[data-filters-backdrop]');
    const openFilters = () => {
      if (!panel) return;
      panel.classList.add('is-open');
      if (backdrop) backdrop.classList.remove('hidden');
      document.body.classList.add('is-locked');
    };
    const closeFilters = () => {
      if (!panel) return;
      panel.classList.remove('is-open');
      if (backdrop) backdrop.classList.add('hidden');
      document.body.classList.remove('is-locked');
    };
    root.querySelectorAll('[data-filters-open]').forEach((button) => button.addEventListener('click', openFilters));
    root.querySelectorAll('[data-filters-close], [data-filters-apply]').forEach((button) =>
      button.addEventListener('click', closeFilters),
    );
    if (backdrop) backdrop.addEventListener('click', closeFilters);

    apply();
  }

  /* -------------------------------------------------------------- checkout */

  function initCheckout() {
    const form = document.querySelector('[data-checkout-form]');
    if (!form) return;

    const itemsNode = form.querySelector('[data-checkout-items]');
    const emptyNode = form.querySelector('[data-checkout-empty]');
    const subtotalNode = form.querySelector('[data-checkout-subtotal]');
    const shippingNode = form.querySelector('[data-checkout-shipping]');
    const totalNode = form.querySelector('[data-checkout-total]');
    const submitButton = form.querySelector('button[type="submit"]');
    const successModal = document.querySelector('[data-order-success]');
    const invoiceToggle = form.querySelector('[data-invoice-toggle]');
    const invoiceFields = form.querySelector('[data-invoice-fields]');
    const deliveryInputs = Array.from(form.querySelectorAll('[data-delivery]'));

    function renderSummary() {
      const subtotal = cartTotal();
      const selected = deliveryInputs.find((input) => input.checked);
      let shipping = selected ? Number(selected.dataset.shipping || 0) : 0;
      const freeOver = selected ? selected.dataset.freeOver === 'true' : false;
      if (freeOver && subtotal >= SHIPPING_THRESHOLD) shipping = 0;
      if (subtotal === 0) shipping = 0;

      if (itemsNode) {
        itemsNode.innerHTML = cart
          .map(
            (item) => `
              <div class="flex items-start gap-3">
                <img src="${esc(item.image)}" alt="" class="size-11 rounded-lg object-cover" loading="lazy" />
                <div class="min-w-0 flex-1">
                  <p class="truncate text-[11.5px] font-medium">${esc(item.name)}</p>
                  <p class="mt-0.5 text-[10px] text-warmgray">${fa(item.qty)} ${esc(item.unit)}${item.optionsText ? ' · ' + esc(item.optionsText) : ''}</p>
                </div>
                <span class="shrink-0 text-[11px] text-charcoal/70">${toman(item.price * item.qty)}</span>
              </div>`,
          )
          .join('');
      }
      if (emptyNode) emptyNode.classList.toggle('hidden', cart.length !== 0);
      if (subtotalNode) subtotalNode.textContent = toman(subtotal);
      if (shippingNode) shippingNode.textContent = shipping === 0 ? 'رایگان' : toman(shipping);
      if (totalNode) totalNode.textContent = toman(subtotal + shipping);
      if (submitButton) submitButton.disabled = cart.length === 0;
    }

    deliveryInputs.forEach((input) => input.addEventListener('change', renderSummary));
    document.addEventListener('papyrus:cart', renderSummary);
    renderSummary();

    if (invoiceToggle && invoiceFields) {
      invoiceToggle.addEventListener('change', () => {
        invoiceFields.classList.toggle('hidden', !invoiceToggle.checked);
        invoiceFields.classList.toggle('grid', invoiceToggle.checked);
      });
    }

    form.querySelectorAll('[data-field]').forEach((field) => {
      field.addEventListener('input', () => field.classList.remove('field-invalid'));
    });

    form.addEventListener('submit', (event) => {
      event.preventDefault();
      if (!cart.length) {
        toast('سبد خرید خالی است. ابتدا محصولی انتخاب کنید.', 'error');
        return;
      }

      const requiredFields = Array.from(form.querySelectorAll('[data-field][required]'));
      let firstInvalid = null;
      requiredFields.forEach((field) => {
        const value = field.value.trim();
        let valid = value.length > 0;
        if (valid && field.id === 'phone') valid = value.replace(/\D/g, '').length >= 10;
        if (valid && field.id === 'postalCode') valid = value.replace(/\D/g, '').length === 10;
        field.classList.toggle('field-invalid', !valid);
        if (!valid && !firstInvalid) firstInvalid = field;
      });

      if (firstInvalid) {
        firstInvalid.focus();
        firstInvalid.scrollIntoView({ behavior: 'smooth', block: 'center' });
        toast('لطفاً فیلدهای الزامی را کامل و صحیح وارد کنید.', 'error');
        return;
      }

      const payment = form.querySelector('input[name="payment"]:checked');
      const valueOf = (selector) => {
        const field = form.querySelector(selector);
        return field ? field.value.trim() : '';
      };
      const deliveryInput = form.querySelector('input[data-delivery]:checked');
      const payButton = form.querySelector('button[type="submit"]');
      const payload = {
        items: cart.map((item) => ({
          slug: item.slug,
          name: item.name,
          image: item.image,
          url: item.url,
          unit: item.unit,
          qty: item.qty,
          price: item.price,
          optionsText: item.optionsText || '',
        })),
        customer: {
          fullName: `${valueOf('#firstName')} ${valueOf('#lastName')}`.trim(),
          phone: valueOf('#phone'),
          email: valueOf('#email'),
          province: valueOf('#province'),
          city: valueOf('#city'),
          address: valueOf('#address'),
          postalCode: valueOf('#postalCode'),
          unit: valueOf('#unit'),
        },
        delivery: deliveryInput ? deliveryInput.value : '',
        payment: payment ? payment.value : 'online',
        paymentLabel: (payment && payment.dataset.paymentLabel) || 'پرداخت آنلاین',
        note: valueOf('#orderNote'),
      };
      if (payButton) payButton.disabled = true;
      fetch('/api/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
        .then((response) => response.json())
        .then((result) => {
          if (!result.ok) throw new Error(result.error || 'ثبت سفارش انجام نشد.');
          const successId = document.querySelector('[data-success-id]');
          if (successId) successId.textContent = result.order.id;
          const successPayment = document.querySelector('[data-success-payment]');
          if (successPayment) successPayment.textContent = result.order.paymentLabel;
          if (successModal) {
            successModal.classList.remove('hidden');
            const trackLink = successModal.querySelector('a[href="/account"]');
            if (trackLink) trackLink.href = `/account?order=${encodeURIComponent(result.order.id)}`;
          }
          document.body.classList.add('is-locked');
          cart = [];
          persist();
          toast(`سفارش ${result.order.id} ثبت شد و در حساب کاربری قابل پیگیری است.`);
        })
        .catch((error) => {
          toast(error.message || 'ثبت سفارش انجام نشد. دوباره تلاش کنید.', 'error');
        })
        .finally(() => {
          if (payButton) payButton.disabled = false;
        });
    });
  }

  /* --------------------------------------------------------------- account */

  function initAccount() {
    const navButtons = Array.from(document.querySelectorAll('.account-tab'));
    const panels = Array.from(document.querySelectorAll('[data-account-panel]'));
    if (!panels.length) return;

    const activate = (name) => {
      panels.forEach((panel) => panel.classList.toggle('hidden', panel.dataset.accountPanel !== name));
      navButtons.forEach((button) => button.classList.toggle('is-active', button.dataset.accountTab === name));
      document.querySelectorAll('[data-account-tab]').forEach((button) => {
        if (!button.classList.contains('account-tab')) button.dataset.activeTab = String(button.dataset.accountTab === name);
      });
    };

    document.querySelectorAll('[data-account-tab]').forEach((button) => {
      button.addEventListener('click', () => {
        activate(button.dataset.accountTab);
        if (button.dataset.trackOrder) renderTracking(button.dataset.trackOrder);
        const scope = button.closest('[data-account-panel]') ? document.querySelector('[data-account-panel="' + button.dataset.accountTab + '"]') : null;
        if (scope) scope.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    });

    document.querySelectorAll('[data-order-filter]').forEach((button) => {
      button.addEventListener('click', () => {
        document.querySelectorAll('[data-order-filter]').forEach((node) => node.classList.remove('chip-active'));
        button.classList.add('chip-active');
        const filter = button.dataset.orderFilter;
        document.querySelectorAll('.order-card').forEach((card) => {
          card.classList.toggle('hidden', filter !== 'all' && card.dataset.orderStatus !== filter);
        });
      });
    });

    const trackInput = document.querySelector('[data-track-input]');
    const trackSubmit = document.querySelector('[data-track-submit]');
    if (trackSubmit) {
      trackSubmit.addEventListener('click', () => renderTracking(trackInput ? trackInput.value : ''));
    }
    if (trackInput) {
      trackInput.addEventListener('keydown', (event) => {
        if (event.key === 'Enter') {
          event.preventDefault();
          renderTracking(trackInput.value);
        }
      });
    }
    if (document.querySelector('[data-track-result]')) renderTracking('');
    const orderParam = new URLSearchParams(window.location.search).get('order');
    if (orderParam && document.querySelector('[data-track-result]')) {
      activate('tracking');
      renderTracking(orderParam);
    }

    const profileForm = document.querySelector('[data-profile-form]');
    if (profileForm) {
      profileForm.addEventListener('submit', (event) => {
        event.preventDefault();
        toast('اطلاعات حساب به‌صورت نمایشی ذخیره شد.');
      });
      profileForm.addEventListener('reset', () => toast('فرم به مقادیر قبلی بازگشت.'));
    }
  }

  function renderTracking(query) {
    const container = document.querySelector('[data-track-result]');
    if (!container) return;
    const term = String(query || '').trim().toLowerCase();
    const order = term ? ORDERS.find((entry) => entry.id.toLowerCase() === term) : ORDERS[0];
    if (!order) {
      container.innerHTML = term
        ? `<div class="py-4 text-center">
             <span class="mx-auto grid size-10 place-items-center rounded-full bg-ivory text-warmgray"><svg class="size-4"><use href="#i-search" /></svg></span>
             <p class="mt-3 text-[12px] font-medium">سفارشی با این شماره پیدا نشد</p>
             <p class="mt-1.5 text-[10.5px] leading-6 text-warmgray">شماره سفارش را بررسی کنید یا با پشتیبانی تماس بگیرید.</p>
           </div>`
        : '<p class="text-[11.5px] text-warmgray">سفارشی برای نمایش وجود ندارد.</p>';
      return;
    }

    const steps = order.tracking || [];
    container.innerHTML = `
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p class="text-[13px] font-medium" dir="ltr">${esc(order.id)}</p>
          <p class="mt-1 text-[10.5px] text-warmgray">تاریخ ثبت: ${esc(order.date)} · ${esc(order.itemCountLabel || '')}</p>
        </div>
        <span class="chip">${esc(order.statusLabel)}</span>
      </div>
      <div class="mt-4 divide-y divide-line/70 rounded-2xl bg-ivory/70 px-4">
        ${(order.items || [])
          .map(
            (item) => `
              <div class="flex flex-wrap items-center justify-between gap-2 py-3">
                <p class="text-[11.5px]">${esc(item.name)}</p>
                <p class="text-[10.5px] text-warmgray">${esc(item.qtyLabel || fa(item.qty))} ×</p>
              </div>`,
          )
          .join('')}
      </div>
      <ol class="mt-6 space-y-4">
        ${steps
          .map(
            (step) => `
              <li class="flex gap-3">
                <span class="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full ${
                  step.done ? 'bg-charcoal text-ivory' : 'border border-line bg-white text-warmgray'
                }">
                  ${step.done ? '<svg class="size-3"><use href="#i-check" /></svg>' : '<span class="size-1.5 rounded-full bg-warmgray/50"></span>'}
                </span>
                <div class="flex flex-1 items-center justify-between gap-3 border-b border-line/60 pb-3">
                  <p class="text-[11.5px] ${step.current ? 'font-medium text-charcoal' : 'text-charcoal/65'}">${esc(step.title)}</p>
                  <span class="text-[10px] text-warmgray">${esc(step.date)}</span>
                </div>
              </li>`,
          )
          .join('')}
      </ol>
      <p class="mt-4 text-[10.5px] text-warmgray">مبلغ سفارش: <span class="font-medium text-charcoal">${esc(order.totalLabel)}</span></p>`;
  }

  /* ------------------------------------------------------------------ auth */

  function initAuth() {
    const tabs = Array.from(document.querySelectorAll('[data-auth-tab]'));
    if (!tabs.length) return;
    tabs.forEach((tab) => {
      tab.addEventListener('click', () => {
        tabs.forEach((node) => node.classList.remove('is-active'));
        tab.classList.add('is-active');
        document.querySelectorAll('[data-auth-panel]').forEach((panel) => {
          panel.classList.toggle('hidden', panel.dataset.authPanel !== tab.dataset.authTab);
        });
      });
    });

    document.querySelectorAll('[data-auth-form]').forEach((form) => {
      form.addEventListener('submit', (event) => {
        event.preventDefault();
        const fields = Array.from(form.querySelectorAll('[data-field][required]'));
        let invalid = false;
        fields.forEach((field) => {
          const value = field.type === 'checkbox' ? field.checked : field.value.trim();
          const ok = Boolean(value);
          field.classList.toggle('field-invalid', !ok);
          if (!ok) invalid = true;
        });
        if (invalid) {
          toast('لطفاً فیلدهای الزامی را کامل کنید.', 'error');
          return;
        }
        toast('ورود نمایشی انجام شد؛ انتقال به حساب کاربری…');
        setTimeout(() => {
          window.location.href = '/account';
        }, 800);
      });
    });
  }

  /* --------------------------------------------------------------- search */

  function initSearch() {
    const overlay = document.getElementById('search-overlay');
    if (!overlay) return;
    const input = overlay.querySelector('[data-search-input]');
    const results = overlay.querySelector('[data-search-results]');
    const defaults = overlay.querySelector('[data-search-defaults]');

    const renderResults = (query) => {
      if (!results) return;
      const term = normalize(query);
      if (!term) {
        results.innerHTML = '';
        if (defaults) defaults.classList.remove('hidden');
        return;
      }
      const matches = PRODUCTS.filter((product) => normalize(product.name).includes(term)).slice(0, 5);
      if (defaults) defaults.classList.add('hidden');
      results.innerHTML = matches.length
        ? matches
            .map(
              (product) => `
                <a href="${esc(product.url)}" class="flex items-center gap-3 rounded-2xl border border-transparent px-2 py-2 transition hover:border-line hover:bg-white">
                  <img src="${esc(product.image)}" alt="" class="size-12 rounded-xl object-cover" loading="lazy" />
                  <span class="min-w-0 flex-1">
                    <span class="block truncate text-[12.5px] font-medium">${esc(product.name)}</span>
                    <span class="mt-0.5 block text-[10px] text-warmgray">${toman(product.price)} / ${esc(product.unit)}</span>
                  </span>
                  <svg class="size-4 text-warmgray"><use href="#i-arrow-left" /></svg>
                </a>`,
            )
            .join('')
        : `<p class="rounded-2xl bg-white px-4 py-5 text-center text-[11.5px] text-warmgray">
             محصولی با این نام پیدا نشد.
             <a href="/custom" class="font-medium text-bronze underline underline-offset-4">سفارش اختصاصی ثبت کنید</a>
           </p>`;
    };

    const open = () => {
      overlay.classList.remove('hidden');
      document.body.classList.add('is-locked');
      setTimeout(() => input && input.focus(), 40);
    };
    const close = () => {
      overlay.classList.add('hidden');
      document.body.classList.remove('is-locked');
    };

    document.querySelectorAll('[data-search-open]').forEach((button) => button.addEventListener('click', open));
    overlay.querySelectorAll('[data-search-close]').forEach((button) => button.addEventListener('click', close));
    if (input) {
      input.addEventListener('input', () => renderResults(input.value));
    }
    overlay.querySelectorAll('[data-search-term]').forEach((button) => {
      button.addEventListener('click', () => {
        if (!input) return;
        input.value = button.dataset.searchTerm;
        renderResults(input.value);
        input.focus();
      });
    });
    const form = overlay.querySelector('[data-search-form]');
    if (form) {
      form.addEventListener('submit', (event) => {
        if (!input || !input.value.trim()) {
          event.preventDefault();
          toast('عبارت جست‌وجو را وارد کنید.', 'error');
        }
      });
    }
  }

  /* --------------------------------------------------------- misc handlers */

  function initFileInputs() {
    document.querySelectorAll('[data-file-input]').forEach((input) => {
      input.addEventListener('change', () => {
        const label = input.closest('label');
        const nameNode = label ? label.querySelector('[data-file-name]') : null;
        if (!nameNode) return;
        nameNode.textContent = input.files && input.files[0] ? input.files[0].name : 'AI، PDF یا PSD — اختیاری';
      });
    });
  }

  function initSimpleForms() {
    document.querySelectorAll('[data-custom-form], [data-contact-form]').forEach((form) => {
      form.addEventListener('submit', (event) => {
        event.preventDefault();
        const fields = Array.from(form.querySelectorAll('[data-field][required]'));
        let invalid = false;
        fields.forEach((field) => {
          const ok = field.value.trim().length > 0;
          field.classList.toggle('field-invalid', !ok);
          if (!ok) invalid = true;
        });
        if (invalid) {
          toast('لطفاً فیلدهای الزامی را کامل کنید.', 'error');
          return;
        }
        const values = {};
        form.querySelectorAll('input, textarea, select').forEach((field) => {
          if (field.type === 'file') return;
          const key = field.name || field.id;
          if (key) values[key] = field.value.trim();
        });
        const isCustom = form.hasAttribute('data-custom-form');
        const name = values.cName || values.reqName || values.fullName || values.name || '';
        const phone = values.cPhone || values.reqPhone || values.phone || '';
        const email = values.cEmail || values.email || '';
        const subject = isCustom
          ? ['درخواست چاپ اختصاصی', values.reqProduct, values.reqQty ? `تیراژ: ${values.reqQty}` : ''].filter(Boolean).join(' · ')
          : values.cSubject || values.subject || 'پیام از فرم تماس';
        const body = isCustom
          ? [values.reqProduct, values.reqQty ? `تیراژ: ${values.reqQty}` : '', values.reqNote].filter(Boolean).join('\n')
          : values.cMessage || values.body || '';
        const payload = { type: isCustom ? 'custom' : 'contact', name, phone, email, subject, body };
        fetch('/api/messages', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        })
          .then((response) => response.json())
          .then((result) => {
            if (!result.ok) throw new Error(result.error || 'ارسال پیام انجام نشد.');
            toast('درخواست شما ثبت شد؛ کارشناسان پاپیروس تماس می‌گیرند.');
            form.reset();
            form.querySelectorAll('[data-file-name]').forEach((node) => {
              node.textContent = 'AI، PDF یا PSD — اختیاری';
            });
          })
          .catch((error) => toast(error.message || 'ارسال پیام انجام نشد.', 'error'));
      });
    });
  }

  function initGlobalEvents() {
    document.addEventListener('click', (event) => {
      const target = event.target.closest(
        '[data-cart-open], [data-cart-close], [data-add-to-cart], [data-cart-inc], [data-cart-dec], [data-cart-remove], [data-nav-open], [data-nav-close], [data-toast]',
      );
      if (!target) return;

      if (target.matches('[data-cart-open]')) {
        event.preventDefault();
        openCart();
      } else if (target.matches('[data-cart-close]')) {
        closeShell(cartShell());
      } else if (target.matches('[data-add-to-cart]')) {
        addSimpleProduct(target.dataset.addToCart);
      } else if (target.matches('[data-cart-inc]')) {
        changeQty(target.dataset.cartInc, 1);
      } else if (target.matches('[data-cart-dec]')) {
        changeQty(target.dataset.cartDec, -1);
      } else if (target.matches('[data-cart-remove]')) {
        removeItem(target.dataset.cartRemove);
        toast('محصول از سبد خرید حذف شد.');
      } else if (target.matches('[data-nav-open]')) {
        openShell(navShell());
      } else if (target.matches('[data-nav-close]')) {
        closeShell(navShell());
      } else if (target.matches('[data-toast]')) {
        toast(target.dataset.toast);
      }
    });

    document.addEventListener('keydown', (event) => {
      if (event.key !== 'Escape') return;
      closeShell(cartShell());
      closeShell(navShell());
      const overlay = document.getElementById('search-overlay');
      if (overlay && !overlay.classList.contains('hidden')) {
        overlay.classList.add('hidden');
        document.body.classList.remove('is-locked');
      }
      const success = document.querySelector('[data-order-success]');
      if (success && !success.classList.contains('hidden')) {
        success.classList.add('hidden');
        document.body.classList.remove('is-locked');
      }
    });

    document.querySelectorAll('[data-cart-note]').forEach((field) => {
      field.addEventListener('input', () => {
        field.dataset.touched = 'true';
        localStorage.setItem('papyrus_cart_note', field.value);
      });
    });

    const header = document.getElementById('site-header');
    if (header) {
      const onScroll = () => header.classList.toggle('is-scrolled', window.scrollY > 8);
      window.addEventListener('scroll', onScroll, { passive: true });
      onScroll();
    }

    /* Content is rendered visible by default; the reveal hooks are kept for
       future scroll animations that must never hide page content. */
    document.querySelectorAll('.reveal').forEach((node) => node.classList.add('is-visible'));
  }

  /* -------------------------------------------------------------- bootstrap */

  function markActiveNav() {
    const path = window.location.pathname.replace(/\/+$/, '') || '/';
    document.querySelectorAll('header nav a.nav-link').forEach((link) => {
      const href = (link.getAttribute('href') || '').split('#')[0];
      if (!href || /^https?:/.test(href)) return;
      const match = href === '/' ? path === '/' : path === href || path.startsWith(href + '/');
      link.classList.toggle('nav-link-active', match);
    });
  }

  function boot() {
    markActiveNav();
    applyStoreSettings();
    renderCart();
    initProductPage();
    initShop();
    initCheckout();
    initAccount();
    initAuth();
    initSearch();
    initFileInputs();
    initSimpleForms();
    initGlobalEvents();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
