/* AI BUNK — Unified State, Auth, Logo/QR Sync & Payment Verification Store */
(function (window) {
  'use strict';

  var STORAGE_KEY = 'ai_bunk_platform_v4';
  var LEGACY_KEYS = ['ai_bunk_state_v1', 'ai_bunk_state_v2', 'ai_bunk_state_v3'];
  var DEFAULT_UPI_ID = 'tamil05102006@okicici';
  var VIEW_MODE_KEY = 'ai_bunk_view_mode';
  var AUTHORIZED_ADMIN_EMAIL = 'tamil05102006@gmail.com';
  var AUTHORIZED_ADMIN_HASH = '7ada0178781abac0e12b8ede05ed4611b3d3043b47ce093a13146cf09ed9a10f';

  var DEFAULT_PLANS = [
    {
      id: 'starter-5000',
      label: 'PLAN 1 • MONTHLY',
      title: '₹5,000 / MONTH',
      benefit: '₹2 Per Liter Discount',
      amount: 5000,
      discountPerLiter: 2,
      validityDays: 30,
      validityLabel: '1 Month',
      fastagOnly: true,
      unlimited: false,
      description: 'Valid on FASTag fuel payments only. Automatic ₹2/L discount on Petrol & Diesel.',
      terms: 'Applies only to registered vehicle FASTag transactions. Cannot be combined with UPI 10% offer.'
    },
    {
      id: 'popular-10000',
      label: 'PLAN 2 • MONTHLY',
      title: '₹10,000 / MONTH',
      benefit: '₹4 Per Liter Discount',
      amount: 10000,
      discountPerLiter: 4,
      validityDays: 30,
      validityLabel: '1 Month',
      fastagOnly: true,
      unlimited: false,
      description: 'Valid on FASTag fuel payments only. Automatic ₹4/L discount for heavy commuters.',
      terms: 'Applies only to registered vehicle FASTag transactions. Cannot be combined with UPI 10% offer.'
    },
    {
      id: 'annual-50000',
      label: 'PLAN 3 • YEARLY SUBSCRIPTION',
      title: '₹50,000 / YEAR',
      benefit: 'UNLIMITED FUEL PLAN',
      amount: 50000,
      discountPerLiter: 0,
      validityDays: 365,
      validityLabel: '1 Year',
      fastagOnly: true,
      unlimited: true,
      description: 'Exclusive annual FASTag subscription. Not applicable to GPay or other UPI fuel payments.',
      terms: 'Fair-use policy: Valid for 1 registered personal vehicle only (non-commercial resale prohibited). Subject to authorized station dispenser verification and up to 100 L/day safety cap.'
    }
  ];

  var DEFAULT_OFFERS = [
    {
      id: 'offer-upi-10',
      title: '10% UPI Fuel Discount',
      badge: '10% OFF',
      appliesTo: 'UPI',
      discountPercent: 10,
      description: 'Save 10% per liter exclusively on verified UPI fuel payments through the selected bunk UPI ID.',
      rule: 'UPI payments ONLY. Cannot be combined with FASTag monthly or yearly plans.',
      active: true
    }
  ];

  function createDefaultState() {
    var nowStr = new Date().toLocaleString('en-IN', {
      day: '2-digit', month: 'short', year: 'numeric',
      hour: '2-digit', minute: '2-digit'
    });
    return {
      /* Global Admin-Synced Settings */
      adminSettings: {
        websiteLogoDataUrl: '',
        updatedAt: null
      },
      /* Separate Auth Stores */
      admins: [],        // { id, email, passwordHash, role: 'super_admin', createdAt }
      adminSession: null,// { adminId, email, role, loginAt }
      users: [],         // { id, fullName, email, mobile, passwordHash, vehicleNumber, fastagNumber, fastagBalance, emailVerified, createdAt }
      currentUserId: null,

      /* Configurable Locations, Bunks, Prices & Per-Bunk UPI QR */
      locations: ['Anthiyur', 'Bhavani', 'Erode'],
      bunks: [
        {
          id: 'anthiyur-tamil',
          name: 'Tamil',
          location: 'Anthiyur',
          address: 'Anthiyur Main Road (Configurable Sample Entry)',
          fuelAvailable: true,
          petrolPrice: 102.63,
          dieselPrice: 94.24,
          upiId: DEFAULT_UPI_ID,
          qrImageDataUrl: '',
          lastUpdated: nowStr,
          isSample: true
        }
      ],
      plans: JSON.parse(JSON.stringify(DEFAULT_PLANS)),
      offers: JSON.parse(JSON.stringify(DEFAULT_OFFERS)),
      fastagRechargeUpiId: DEFAULT_UPI_ID,

      /* Active Order & Verification Session */
      order: {
        location: 'Anthiyur',
        bunkId: 'anthiyur-tamil',
        fuelType: 'petrol',
        liters: 0,
        paymentMethod: 'UPI',
        upiApp: 'Google Pay'
      },
      activePaymentTxId: null,

      /* Records */
      transactions: [],      // Verified & pending/failed/cancelled/expired transactions
      recharges: [],         // FASTag wallet recharges
      subscriptions: [],     // Yearly unlimited subscriptions
      dispensingLogs: [],    // Simulated dispensing telemetry logs
      adminActivityLogs: []  // Admin audit trail
    };
  }

  function loadState() {
    LEGACY_KEYS.forEach(function (k) {
      try { window.localStorage.removeItem(k); } catch (e) {}
    });
    var def = createDefaultState();
    try {
      var raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return def;
      var p = JSON.parse(raw);
      var adminSession = (p.adminSession && p.adminSession.email === AUTHORIZED_ADMIN_EMAIL) ? p.adminSession : null;
      return Object.assign(def, p, {
        adminSettings: Object.assign(def.adminSettings, p.adminSettings || {}),
        order: Object.assign(def.order, p.order || {}),
        locations: Array.isArray(p.locations) && p.locations.length ? p.locations : def.locations,
        bunks: Array.isArray(p.bunks) ? p.bunks : def.bunks,
        plans: Array.isArray(p.plans) ? p.plans : def.plans,
        offers: Array.isArray(p.offers) ? p.offers : def.offers,
        admins: Array.isArray(p.admins) ? p.admins : [],
        adminSession: adminSession,
        users: Array.isArray(p.users) ? p.users : [],
        transactions: dedupeByKey(Array.isArray(p.transactions) ? p.transactions : [], 'id'),
        recharges: dedupeByKey(Array.isArray(p.recharges) ? p.recharges : [], 'id'),
        subscriptions: Array.isArray(p.subscriptions) ? p.subscriptions : [],
        dispensingLogs: Array.isArray(p.dispensingLogs) ? p.dispensingLogs : [],
        adminActivityLogs: Array.isArray(p.adminActivityLogs) ? p.adminActivityLogs : []
      });
    } catch (e) {
      return def;
    }
  }

  function saveState(state) {
    try {
      if (state) {
        state.transactions = dedupeByKey(state.transactions, 'id');
        state.recharges = dedupeByKey(state.recharges, 'id');
      }
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (e) {
      showToast('Storage limit reached (try a smaller image file).', 'error');
    }
  }

  function dedupeByKey(items, key) {
    if (!Array.isArray(items)) return [];
    var seen = Object.create(null);
    var out = [];
    for (var i = 0; i < items.length; i++) {
      var item = items[i];
      if (!item || typeof item !== 'object') continue;
      var k = item[key];
      if (!k) continue;
      var norm = String(k).trim().toLowerCase();
      if (seen[norm]) continue;
      seen[norm] = true;
      out.push(item);
    }
    return out;
  }

  /* Password Hashing via Web Crypto SHA-256 (client demo; Flask uses Werkzeug/bcrypt) */
  async function hashPassword(password, salt) {
    var input = (salt || 'ai-bunk-salt-v4') + ':' + String(password);
    if (window.crypto && window.crypto.subtle) {
      var enc = new TextEncoder().encode(input);
      var buf = await window.crypto.subtle.digest('SHA-256', enc);
      return Array.from(new Uint8Array(buf)).map(function (b) {
        return b.toString(16).padStart(2, '0');
      }).join('');
    }
    // Fallback deterministic non-plaintext hash if subtle unavailable
    var h = 0;
    for (var i = 0; i < input.length; i++) {
      h = ((h << 5) - h) + input.charCodeAt(i);
      h |= 0;
    }
    return 'fb_' + Math.abs(h).toString(16);
  }

  function getCurrentUser(state) {
    var s = state || loadState();
    if (!s.currentUserId) return null;
    return s.users.find(function (u) { return u.id === s.currentUserId; }) || null;
  }

  function getActiveSubscription(state, userId) {
    var s = state || loadState();
    var uid = userId || s.currentUserId;
    if (!uid) return null;
    var now = Date.now();
    return s.subscriptions.find(function (sub) {
      return sub.userId === uid && sub.status === 'ACTIVE' && new Date(sub.expiryISO).getTime() >= now;
    }) || null;
  }

  function getBunkById(state, bunkId) {
    var s = state || loadState();
    if (!bunkId) return null;
    return s.bunks.find(function (b) { return b.id === bunkId; }) || null;
  }

  function getBunksByLocation(state, location) {
    var s = state || loadState();
    return s.bunks.filter(function (b) { return b.location === location; });
  }

  function getUpiDiscountPercent(state) {
    var s = state || loadState();
    var offer = s.offers.find(function (o) { return o.appliesTo === 'UPI' && o.active; });
    return offer ? Number(offer.discountPercent) || 0 : 0;
  }

  function computeOrderTotals(state, overrideMethod, overrideFuel, overrideLiters) {
    var s = state || loadState();
    var method = overrideMethod || s.order.paymentMethod || 'UPI';
    var bunk = getBunkById(s, s.order.bunkId);
    var fuelType = (overrideFuel || s.order.fuelType) === 'diesel' ? 'diesel' : 'petrol';
    var pricePerLiter = bunk
      ? (fuelType === 'diesel' ? Number(bunk.dieselPrice) || 0 : Number(bunk.petrolPrice) || 0)
      : 0;
    var liters = Math.max(0, typeof overrideLiters === 'number' ? overrideLiters : (Number(s.order.liters) || 0));
    var originalAmount = Math.round(liters * pricePerLiter * 100) / 100;
    var user = getCurrentUser(s);
    var activeSub = user ? getActiveSubscription(s, user.id) : null;
    var discountAmount = 0;
    var discountLabel = 'No discount applied';
    var discountPerLiter = 0;

    if (originalAmount > 0) {
      if (method === 'UPI') {
        var pct = getUpiDiscountPercent(s);
        if (pct > 0) {
          discountAmount = Math.round(originalAmount * (pct / 100) * 100) / 100;
          discountLabel = pct + '% UPI Fuel Discount (UPI Only)';
        }
      } else if (method === 'FASTag') {
        if (activeSub && activeSub.unlimited) {
          discountAmount = originalAmount;
          discountLabel = 'Yearly Unlimited Fuel Plan (FASTag Only)';
        } else if (activeSub && Number(activeSub.discountPerLiter) > 0) {
          discountPerLiter = Number(activeSub.discountPerLiter);
          discountAmount = Math.round(Math.min(originalAmount, liters * discountPerLiter) * 100) / 100;
          discountLabel = 'FASTag Plan Discount (₹' + discountPerLiter + '/L)';
        } else {
          discountLabel = 'No active FASTag discount plan';
        }
      }
    }

    var finalAmount = Math.max(0, Math.round((originalAmount - discountAmount) * 100) / 100);
    return {
      bunk: bunk,
      fuelType: fuelType,
      fuelLabel: fuelType === 'diesel' ? 'DIESEL' : 'PETROL',
      method: method,
      liters: liters,
      pricePerLiter: pricePerLiter,
      originalAmount: originalAmount,
      discountAmount: discountAmount,
      discountLabel: discountLabel,
      finalAmount: finalAmount,
      activeSub: activeSub,
      user: user
    };
  }

  function logAdminActivity(state, activity) {
    if (!state) return;
    var adminEmail = state.adminSession ? state.adminSession.email : 'admin';
    state.adminActivityLogs.unshift({
      id: 'LOG-' + Date.now() + '-' + Math.floor(Math.random() * 999),
      adminEmail: adminEmail,
      activity: String(activity),
      createdAt: formatDateTime(new Date())
    });
    if (state.adminActivityLogs.length > 200) {
      state.adminActivityLogs.length = 200;
    }
  }

  function formatINR(num, decimals) {
    var d = typeof decimals === 'number' ? decimals : 2;
    var val = Number(num) || 0;
    return '₹' + val.toLocaleString('en-IN', { minimumFractionDigits: d, maximumFractionDigits: d });
  }

  function formatDateDisplay(d) {
    var m = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    return String(d.getDate()).padStart(2, '0') + ' ' + m[d.getMonth()] + ' ' + d.getFullYear();
  }

  function formatDateISO(d) {
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }

  function formatTimeDisplay(d) {
    var h = d.getHours();
    var m = String(d.getMinutes()).padStart(2, '0');
    var ap = h >= 12 ? 'PM' : 'AM';
    h = h % 12 || 12;
    return String(h).padStart(2, '0') + ':' + m + ' ' + ap + ' IST';
  }

  function formatDateTime(d) {
    return formatDateDisplay(d) + ', ' + formatTimeDisplay(d);
  }

  function generateUniqueId(prefix, existing) {
    var used = Object.create(null);
    (existing || []).forEach(function (item) {
      if (item && item.id) used[String(item.id)] = true;
    });
    var yr = new Date().getFullYear();
    var candidate, tries = 0;
    do {
      candidate = prefix + '-' + yr + '-' + Math.floor(1000 + Math.random() * 9000);
      tries++;
    } while (used[candidate] && tries < 100);
    return candidate;
  }

  function escapeHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function defaultLogoSvg(sizeClass) {
    return '<svg class="' + (sizeClass || 'w-10 h-10') + ' shrink-0" viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">' +
      '<defs><linearGradient id="aiBunkSyncGrad" x1="8" y1="6" x2="56" y2="58" gradientUnits="userSpaceOnUse">' +
        '<stop offset="0%" stop-color="#FDFBF7"/><stop offset="52%" stop-color="#E0A98F"/><stop offset="100%" stop-color="#C87D55"/></linearGradient></defs>' +
      '<path d="M32 6C32 6 13 27 13 40C13 50.4934 21.5066 59 32 59C42.4934 59 51 50.4934 51 40C51 27 32 6 32 6Z" stroke="url(#aiBunkSyncGrad)" stroke-width="3.2" fill="#1C0B14"/>' +
      '<rect x="24" y="31" width="16" height="16" rx="4" stroke="#E0A98F" stroke-width="2.2"/>' +
      '<circle cx="32" cy="39" r="3.2" fill="#FDFBF7"/>' +
      '<path d="M43 18L49 13L53 17" stroke="#C87D55" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>' +
    '</svg>';
  }

  function renderLogoHtml(sizeClass, state) {
    var s = state || loadState();
    var dataUrl = s.adminSettings && s.adminSettings.websiteLogoDataUrl;
    if (dataUrl) {
      return '<img src="' + dataUrl + '" alt="AI BUNK Logo" class="' + (sizeClass || 'w-10 h-10') + ' rounded-lg object-contain bg-navy-deep/70 p-0.5 shrink-0 border border-electric-blue/30">';
    }
    return defaultLogoSvg(sizeClass);
  }

  function applySyncedLogos(state) {
    var s = state || loadState();
    document.querySelectorAll('[data-brand-logo]').forEach(function (el) {
      var cls = el.getAttribute('data-brand-logo') || 'w-10 h-10';
      el.innerHTML = renderLogoHtml(cls, s);
    });
  }

  function showToast(message, variant) {
    var existing = document.getElementById('ai-bunk-toast');
    if (!existing) {
      existing = document.createElement('div');
      existing.id = 'ai-bunk-toast';
      existing.setAttribute('role', 'status');
      existing.setAttribute('aria-live', 'polite');
      document.body.appendChild(existing);
    }
    var palette = variant === 'error'
      ? 'bg-velvet-wine text-warm-cream border-error'
      : (variant === 'warn'
        ? 'bg-velvet-wine text-warm-cream border-rose-gold'
        : 'bg-velvet-wine text-warm-cream border-rose-gold/60');
    var icon = variant === 'error' ? 'error' : (variant === 'warn' ? 'warning' : 'check_circle');
    var iconColor = variant === 'error' ? 'text-red-300' : 'text-rose-gold';
    existing.className = 'flex items-center gap-3 px-5 py-3.5 rounded-xl border shadow-2xl font-body text-body-md ' + palette;
    existing.innerHTML =
      '<span class="material-symbols-outlined ' + iconColor + ' shrink-0" aria-hidden="true">' + icon + '</span>' +
      '<span>' + escapeHtml(message) + '</span>';
    window.clearTimeout(existing._timer);
    existing._timer = window.setTimeout(function () { existing.classList.add('toast-hidden'); }, 4000);
  }

  function ensurePwaMeta() {
    if (!document.querySelector('link[rel="manifest"]')) {
      var l = document.createElement('link');
      l.rel = 'manifest';
      l.href = 'manifest.json';
      document.head.appendChild(l);
    }
    if (!document.querySelector('meta[name="theme-color"]')) {
      var m = document.createElement('meta');
      m.name = 'theme-color';
      m.content = '#1C0B14';
      document.head.appendChild(m);
    }
    if ('serviceWorker' in navigator && !window._aiBunkSwReg) {
      window._aiBunkSwReg = true;
      navigator.serviceWorker.register('sw.js').catch(function () {});
    }
  }

  function applyViewMode(mode) {
    var isApp = mode === 'app';
    document.body.classList.toggle('app-mode', isApp);
    try { window.localStorage.setItem(VIEW_MODE_KEY, isApp ? 'app' : 'web'); } catch (e) {}
    var labelEl = document.getElementById('view-mode-label');
    var iconEl = document.getElementById('view-mode-icon');
    if (labelEl) labelEl.textContent = isApp ? 'Web View' : 'App View';
    if (iconEl) iconEl.textContent = isApp ? 'desktop_windows' : 'smartphone';
  }

  function getViewMode() {
    try { return window.localStorage.getItem(VIEW_MODE_KEY) === 'app' ? 'app' : 'web'; } catch (e) { return 'web'; }
  }

  function initBottomAppNav(activePage) {
    if (document.getElementById('app-bottom-nav')) return;
    document.body.classList.add('has-app-nav');
    var tabs = [
      { id: 'home', href: 'home.html', icon: 'home', label: 'Home' },
      { id: 'choose-fuel', href: 'choose-fuel.html', icon: 'local_gas_station', label: 'Fuel' },
      { id: 'fuel-bunks', href: 'fuel-bunks.html', icon: 'location_on', label: 'Bunks' },
      { id: 'payments', href: 'payment-method.html', icon: 'payments', label: 'Pay' },
      { id: 'profile', href: 'customer-profile.html', icon: 'person', label: 'Profile' }
    ];
    var nav = document.createElement('nav');
    nav.id = 'app-bottom-nav';
    nav.setAttribute('aria-label', 'App Bottom Navigation');
    nav.className = 'lg:hidden flex items-center justify-around py-2 px-1 no-print';
    nav.innerHTML = tabs.map(function (t) {
      var active = t.id === activePage;
      var cls = active ? 'text-rose-gold' : 'text-blush-pearl/70 hover:text-warm-cream';
      return '<a href="' + t.href + '" class="flex flex-col items-center gap-0.5 px-3 py-1 rounded-xl ' + cls + ' transition-colors">' +
        '<span class="material-symbols-outlined text-[22px]" aria-hidden="true">' + t.icon + '</span>' +
        '<span class="font-label text-[10px] tracking-wide">' + t.label + '</span>' +
      '</a>';
    }).join('');
    document.body.appendChild(nav);
  }

  function initHeader(activePage) {
    ensurePwaMeta();
    var state = loadState();
    var user = getCurrentUser(state);
    var links = [
      { id: 'home', href: 'home.html', label: 'Home' },
      { id: 'choose-fuel', href: 'choose-fuel.html', label: 'Choose Fuel' },
      { id: 'fuel-bunks', href: 'fuel-bunks.html', label: 'Fuel Bunks' },
      { id: 'payments', href: 'payment-method.html', label: 'Payments' },
      { id: 'recharge', href: 'fastag-recharge.html', label: 'FASTag Recharge' },
      { id: 'offers', href: 'offers-rewards.html', label: 'Offers & Plans' },
      { id: 'transactions', href: 'transaction-history.html', label: 'Transaction History' },
      { id: 'profile', href: 'customer-profile.html', label: 'My Profile' }
    ];

    var headerEl = document.getElementById('site-header');
    if (!headerEl) return;

    var desktopNav = links.map(function (item) {
      var cls = item.id === activePage
        ? 'px-3 py-1.5 rounded-full bg-gradient-to-r from-rose-gold to-soft-copper text-velvet-wine font-label text-label-sm whitespace-nowrap shadow-md'
        : 'px-3 py-1.5 rounded-full text-blush-pearl/90 hover:text-warm-cream hover:bg-velvet-plum font-label text-label-sm transition-colors whitespace-nowrap';
      return '<a href="' + item.href + '" class="' + cls + '">' + item.label + '</a>';
    }).join('');

    var mobileNav = links.map(function (item) {
      var cls = item.id === activePage
        ? 'px-3 py-1.5 rounded-full bg-rose-gold text-velvet-wine font-label text-label-sm'
        : 'px-3 py-1.5 rounded-full bg-velvet-plum text-warm-cream font-label text-label-sm';
      return '<a href="' + item.href + '" class="' + cls + '">' + item.label + '</a>';
    }).join('') + (user
      ? '<button type="button" id="mobile-logout-btn" class="px-3 py-1.5 rounded-full border border-rose-gold/60 text-rose-gold font-label text-label-sm">Logout</button>'
      : '<a href="login.html" class="px-3 py-1.5 rounded-full border border-rose-gold text-rose-gold font-label text-label-sm">Login</a>');

    var authBtn = user
      ? '<a href="customer-profile.html" class="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-velvet-plum border border-rose-gold/50 text-warm-cream font-label text-label-sm whitespace-nowrap hover:border-rose-gold">' +
          '<span class="w-2 h-2 rounded-full bg-rose-gold" aria-hidden="true"></span>' +
          '<span>' + escapeHtml(user.fullName.split(' ')[0]) + '</span></a>'
      : '<a href="login.html" class="hidden sm:inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-gradient-to-r from-rose-gold to-soft-copper text-velvet-wine font-label text-label-sm whitespace-nowrap hover:opacity-90">Login</a>';

    headerEl.className = 'sticky top-0 z-40 bg-velvet-wine/95 backdrop-blur-xl border-b border-rose-gold/25 no-print';
    headerEl.innerHTML =
      '<div class="max-w-[1400px] mx-auto px-4 lg:px-6 py-3 flex items-center justify-between gap-3">' +
        '<a href="home.html" class="flex items-center gap-2.5 shrink-0">' +
          '<span data-brand-logo="w-9 h-9">' + renderLogoHtml('w-9 h-9', state) + '</span>' +
          '<div class="flex flex-col leading-none">' +
            '<span class="font-headline text-title-lg brand-gradient-text-light tracking-wide">AI BUNK</span>' +
            '<span class="font-label text-[10px] text-rose-gold tracking-widest uppercase">Smart Fuel System</span>' +
          '</div>' +
        '</a>' +
        '<nav class="hidden lg:flex items-center gap-0.5 xl:gap-1" aria-label="Primary Navigation">' + desktopNav + '</nav>' +
        '<div class="flex items-center gap-2">' +
          '<button id="view-mode-toggle" type="button" title="Switch between Website and Mobile App format" class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full border border-rose-gold/40 text-rose-gold hover:bg-velvet-plum font-label text-[11px] whitespace-nowrap transition-colors">' +
            '<span id="view-mode-icon" class="material-symbols-outlined text-[16px]" aria-hidden="true">smartphone</span>' +
            '<span id="view-mode-label" class="hidden sm:inline">App View</span>' +
          '</button>' +
          authBtn +
          '<button id="mobile-menu-btn" type="button" aria-label="Toggle menu" aria-expanded="false" class="lg:hidden inline-flex items-center justify-center w-9 h-9 rounded-full bg-velvet-plum border border-rose-gold/30 text-warm-cream">' +
            '<span class="material-symbols-outlined text-title-md" aria-hidden="true">menu</span>' +
          '</button>' +
        '</div>' +
      '</div>' +
      '<nav id="mobile-nav" class="hidden lg:hidden px-4 pb-4 pt-2 border-t border-rose-gold/20 flex flex-wrap gap-2" aria-label="Mobile Navigation">' +
        mobileNav +
      '</nav>';

    var btn = document.getElementById('mobile-menu-btn');
    var nav = document.getElementById('mobile-nav');
    if (btn && nav) {
      btn.addEventListener('click', function () {
        var hidden = nav.classList.toggle('hidden');
        btn.setAttribute('aria-expanded', String(!hidden));
      });
    }
    var mLogout = document.getElementById('mobile-logout-btn');
    if (mLogout) {
      mLogout.addEventListener('click', function () {
        var s = loadState();
        s.currentUserId = null;
        saveState(s);
        window.location.href = 'login.html';
      });
    }
    var modeBtn = document.getElementById('view-mode-toggle');
    if (modeBtn) {
      modeBtn.addEventListener('click', function () {
        var next = getViewMode() === 'app' ? 'web' : 'app';
        applyViewMode(next);
        showToast(next === 'app' ? 'Switched to App Format.' : 'Switched to Website Format.');
      });
    }
    initBottomAppNav(activePage);
    applyViewMode(getViewMode());
  }

  function initFooter() {
    var footerEl = document.getElementById('site-footer');
    if (!footerEl) return;
    footerEl.className = 'site-footer mt-14 border-t border-rose-gold/25 bg-velvet-wine text-blush-pearl no-print';
    footerEl.innerHTML =
      '<div class="max-w-7xl mx-auto px-6 py-7 flex flex-col md:flex-row items-center justify-between gap-4">' +
        '<div class="flex flex-wrap items-center justify-center md:justify-start gap-2.5 text-center md:text-left">' +
          '<span data-brand-logo="w-7 h-7">' + renderLogoHtml('w-7 h-7') + '</span>' +
          '<span class="font-headline text-title-md text-warm-cream whitespace-nowrap">AI BUNK</span>' +
          '<span class="hidden sm:inline text-rose-gold/40">|</span>' +
          '<span class="font-body text-body-md text-blush-pearl/80 whitespace-nowrap">Smart Digital Fuel Management System</span>' +
        '</div>' +
        '<div class="flex flex-wrap items-center justify-center gap-4 font-label text-label-sm">' +
          '<a href="index.html" class="hover:text-rose-gold transition-colors">Splash Screen</a>' +
          '<a href="offers-rewards.html" class="hover:text-rose-gold transition-colors">Offers &amp; Terms</a>' +
          '<a href="admintamil.html" class="hover:text-rose-gold transition-colors">Admin Portal</a>' +
          '<span class="text-rose-gold font-mono text-[11px]">Simulation Mode • Sample Prices Configurable</span>' +
        '</div>' +
      '</div>';
  }

  function downloadReceiptText(tx, fallbackName) {
    if (!tx) return;
    var lines = [
      '====================================',
      '              AI BUNK               ',
      '     SMART DIGITAL FUEL SYSTEM      ',
      '====================================',
      'Customer Name  : ' + (tx.customerName || fallbackName || 'Customer'),
      'Transaction ID : ' + tx.id,
      'Gateway Ref    : ' + (tx.gatewayTransactionId || 'N/A'),
      'Status         : ' + tx.status,
      'Date           : ' + tx.dateDisplay,
      'Time           : ' + (tx.timeDisplay || ''),
      'Location       : ' + (tx.location || ''),
      'Petrol Bunk    : ' + (tx.bunkName || ''),
      'Fuel Type      : ' + tx.fuelType,
      'Price Per Liter: ' + formatINR(tx.pricePerLiter),
      'Total Liters   : ' + Number(tx.liters).toFixed(2) + ' L',
      'Original Amount: ' + formatINR(tx.originalAmount),
      'Discount       : - ' + formatINR(tx.discountAmount),
      'Payment Method : ' + (tx.paymentDetail || tx.paymentMethod),
      '------------------------------------',
      'TOTAL PAID     : ' + formatINR(tx.amountPaid),
      '====================================',
      '             THANK YOU!             ',
      '        VISIT AI BUNK AGAIN         '
    ];
    var blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = tx.id + '-receipt.txt';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    showToast('Downloaded ' + tx.id + '-receipt.txt');
  }

  window.AIBunk = {
    DEFAULT_UPI_ID: DEFAULT_UPI_ID,
    AUTHORIZED_ADMIN_EMAIL: AUTHORIZED_ADMIN_EMAIL,
    AUTHORIZED_ADMIN_HASH: AUTHORIZED_ADMIN_HASH,
    applyViewMode: applyViewMode,
    getViewMode: getViewMode,
    loadState: loadState,
    saveState: saveState,
    resetAll: function () {
      var def = createDefaultState();
      saveState(def);
      return def;
    },
    hashPassword: hashPassword,
    getCurrentUser: getCurrentUser,
    getActiveSubscription: getActiveSubscription,
    getBunkById: getBunkById,
    getBunksByLocation: getBunksByLocation,
    getUpiDiscountPercent: getUpiDiscountPercent,
    computeOrderTotals: computeOrderTotals,
    logAdminActivity: logAdminActivity,
    formatINR: formatINR,
    formatDateDisplay: formatDateDisplay,
    formatDateISO: formatDateISO,
    formatTimeDisplay: formatTimeDisplay,
    formatDateTime: formatDateTime,
    generateUniqueId: generateUniqueId,
    generateTxId: function (existing) { return generateUniqueId('AIB', existing); },
    generateRechargeId: function (existing) { return generateUniqueId('RCH', existing); },
    generateSubId: function (existing) { return generateUniqueId('SUB', existing); },
    escapeHtml: escapeHtml,
    renderLogoHtml: renderLogoHtml,
    applySyncedLogos: applySyncedLogos,
    showToast: showToast,
    initHeader: initHeader,
    initFooter: initFooter,
    downloadReceiptText: downloadReceiptText
  };
})(window);
