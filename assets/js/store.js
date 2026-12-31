/* AI BUNK — Unified State, Auth, Logo/QR Sync, Payment Verification & Cross-Network Cloud Sync */
(function (window) {
  'use strict';

  var STORAGE_KEY = 'ai_bunk_platform_v4';
  var LEGACY_KEYS = ['ai_bunk_state_v1', 'ai_bunk_state_v2', 'ai_bunk_state_v3'];
  var DEFAULT_UPI_ID = 'tamil05102006@okicici';
  var VIEW_MODE_KEY = 'ai_bunk_view_mode';
  var AUTHORIZED_ADMIN_EMAIL = 'tamil05102006@gmail.com';
  var AUTHORIZED_ADMIN_HASH = '7ada0178781abac0e12b8ede05ed4611b3d3043b47ce093a13146cf09ed9a10f';

  /* Supabase Cloud Sync Config (safe publishable key — never use secret/service_role key) */
  var SUPABASE_URL = 'https://esvuhqiqlqexppbdsmig.supabase.co';
  var SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_PRTMqf_YY47QKMJ7ZNykog_uvNx7BWa';
  var CLOUD_TABLE = 'aibunk_shared_state';
  var CLOUD_KEYS = ['config', 'users', 'transactions', 'recharges', 'subscriptions', 'dispensing_logs', 'admin_activity_logs', 'fastag_registrations'];
  var POLL_INTERVAL_MS = 5000;
  var SUPABASE_JS_CDN = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.50.0/dist/umd/supabase.min.js';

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

  /* Cloud sync runtime state */
  var lastLocalSnapshots = Object.create(null);
  var remoteUpdatedAt = Object.create(null);
  var dirtyKeys = Object.create(null);
  var inFlightKeys = Object.create(null);
  var syncStatus = 'connecting'; // 'connecting' | 'live' | 'syncing' | 'offline'
  var syncListeners = [];
  var isPulling = false;
  var realtimeClient = null;
  var realtimeLoaded = false;
  var pollTimer = null;
  var pushTimers = Object.create(null);
  var readyResolved = false;
  var resolveReady = null;
  var readyPromise = new Promise(function (resolve) { resolveReady = resolve; });

  function markReady() {
    if (!readyResolved) {
      readyResolved = true;
      if (resolveReady) resolveReady(true);
    }
  }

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
      admins: [],
      adminSession: null, // per-device
      users: [],
      currentUserId: null, // per-device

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
          mapsUrl: '',
          lastUpdated: nowStr,
          isSample: true
        }
      ],
      plans: JSON.parse(JSON.stringify(DEFAULT_PLANS)),
      offers: JSON.parse(JSON.stringify(DEFAULT_OFFERS)),
      fastagRechargeUpiId: DEFAULT_UPI_ID,

      /* Active Order & Verification Session (per-device) */
      order: {
        location: 'Anthiyur',
        bunkId: 'anthiyur-tamil',
        fuelType: 'petrol',
        liters: 0,
        paymentMethod: 'UPI',
        upiApp: 'Google Pay'
      },
      activePaymentTxId: null, // per-device

      /* Shared Cloud Records */
      transactions: [],
      recharges: [],
      subscriptions: [],
      dispensingLogs: [],
      adminActivityLogs: [],
      fastagRegistrations: []
    };
  }

  function extractSharedMap(state) {
    return {
      config: {
        adminSettings: state.adminSettings || { websiteLogoDataUrl: '', updatedAt: null },
        locations: Array.isArray(state.locations) && state.locations.length ? state.locations : ['Anthiyur', 'Bhavani', 'Erode'],
        bunks: Array.isArray(state.bunks) ? state.bunks : [],
        plans: Array.isArray(state.plans) ? state.plans : JSON.parse(JSON.stringify(DEFAULT_PLANS)),
        offers: Array.isArray(state.offers) ? state.offers : JSON.parse(JSON.stringify(DEFAULT_OFFERS)),
        fastagRechargeUpiId: state.fastagRechargeUpiId || DEFAULT_UPI_ID
      },
      users: Array.isArray(state.users) ? state.users : [],
      transactions: dedupeByKey(Array.isArray(state.transactions) ? state.transactions : [], 'id'),
      recharges: dedupeByKey(Array.isArray(state.recharges) ? state.recharges : [], 'id'),
      subscriptions: Array.isArray(state.subscriptions) ? state.subscriptions : [],
      dispensing_logs: Array.isArray(state.dispensingLogs) ? state.dispensingLogs : [],
      admin_activity_logs: Array.isArray(state.adminActivityLogs) ? state.adminActivityLogs : [],
      fastag_registrations: dedupeByKey(Array.isArray(state.fastagRegistrations) ? state.fastagRegistrations : [], 'fastagId')
    };
  }

  function applySharedKeyToState(state, key, payload) {
    if (key === 'config' && payload && typeof payload === 'object') {
      if (payload.adminSettings && typeof payload.adminSettings === 'object') {
        state.adminSettings = Object.assign({ websiteLogoDataUrl: '', updatedAt: null }, payload.adminSettings);
      }
      if (Array.isArray(payload.locations) && payload.locations.length) state.locations = payload.locations;
      if (Array.isArray(payload.bunks)) state.bunks = payload.bunks;
      if (Array.isArray(payload.plans)) state.plans = payload.plans;
      if (Array.isArray(payload.offers)) state.offers = payload.offers;
      if (typeof payload.fastagRechargeUpiId === 'string' && payload.fastagRechargeUpiId) {
        state.fastagRechargeUpiId = payload.fastagRechargeUpiId;
      }
    } else if (key === 'users' && Array.isArray(payload)) {
      state.users = dedupeByKey(payload, 'id');
    } else if (key === 'transactions' && Array.isArray(payload)) {
      state.transactions = dedupeByKey(payload, 'id');
    } else if (key === 'recharges' && Array.isArray(payload)) {
      state.recharges = dedupeByKey(payload, 'id');
    } else if (key === 'subscriptions' && Array.isArray(payload)) {
      state.subscriptions = dedupeByKey(payload, 'id');
    } else if (key === 'dispensing_logs' && Array.isArray(payload)) {
      state.dispensingLogs = payload;
    } else if (key === 'admin_activity_logs' && Array.isArray(payload)) {
      state.adminActivityLogs = payload;
    } else if (key === 'fastag_registrations' && Array.isArray(payload)) {
      state.fastagRegistrations = dedupeByKey(payload, 'fastagId');
    }
  }

  function captureLocalSnapshots(state) {
    var map = extractSharedMap(state);
    CLOUD_KEYS.forEach(function (k) {
      lastLocalSnapshots[k] = JSON.stringify(map[k]);
    });
  }

  function loadState() {
    LEGACY_KEYS.forEach(function (k) {
      try { window.localStorage.removeItem(k); } catch (e) {}
    });
    var def = createDefaultState();
    try {
      var raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) {
        if (!lastLocalSnapshots.config) captureLocalSnapshots(def);
        return def;
      }
      var p = JSON.parse(raw);
      var adminSession = (p.adminSession && p.adminSession.email === AUTHORIZED_ADMIN_EMAIL) ? p.adminSession : null;
      var merged = Object.assign(def, p, {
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
        adminActivityLogs: Array.isArray(p.adminActivityLogs) ? p.adminActivityLogs : [],
        fastagRegistrations: dedupeByKey(Array.isArray(p.fastagRegistrations) ? p.fastagRegistrations : [], 'fastagId')
      });
      if (!lastLocalSnapshots.config) captureLocalSnapshots(merged);
      return merged;
    } catch (e) {
      if (!lastLocalSnapshots.config) captureLocalSnapshots(def);
      return def;
    }
  }

  function writeLocalRaw(state) {
    try {
      if (state) {
        state.transactions = dedupeByKey(state.transactions, 'id');
        state.recharges = dedupeByKey(state.recharges, 'id');
      }
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      return true;
    } catch (e) {
      showToast('Storage limit reached (try a smaller image file).', 'error');
      return false;
    }
  }

  function saveState(state, opts) {
    var options = opts || {};
    var prevSnapshots = Object.assign(Object.create(null), lastLocalSnapshots);
    writeLocalRaw(state);
    if (options.skipCloud) {
      captureLocalSnapshots(state);
      return;
    }
    var map = extractSharedMap(state);
    CLOUD_KEYS.forEach(function (k) {
      var nextJson = JSON.stringify(map[k]);
      if (options.forceCloud || (prevSnapshots[k] !== undefined && prevSnapshots[k] !== nextJson)) {
        lastLocalSnapshots[k] = nextJson;
        dirtyKeys[k] = map[k];
        scheduleCloudPush(k);
      } else if (prevSnapshots[k] === undefined) {
        lastLocalSnapshots[k] = nextJson;
      }
    });
  }

  function setSyncStatus(next) {
    syncStatus = next;
    document.querySelectorAll('[data-cloud-status]').forEach(function (el) {
      var dot = el.querySelector('[data-sync-dot]');
      var lbl = el.querySelector('[data-sync-label]');
      if (next === 'live') {
        if (dot) dot.className = 'w-2 h-2 rounded-full bg-emerald-400 animate-pulse';
        if (lbl) lbl.textContent = 'Live Sync';
        el.title = 'Synced live across all networks via Supabase. Click to refresh now.';
      } else if (next === 'syncing' || next === 'connecting') {
        if (dot) dot.className = 'w-2 h-2 rounded-full bg-amber-300 animate-pulse';
        if (lbl) lbl.textContent = next === 'connecting' ? 'Connecting' : 'Syncing';
        el.title = 'Synchronizing data across networks...';
      } else {
        if (dot) dot.className = 'w-2 h-2 rounded-full bg-rose-400';
        if (lbl) lbl.textContent = 'Offline';
        el.title = 'Cloud sync temporarily unreachable. Changes will retry automatically.';
      }
    });
  }

  function restHeaders(extra) {
    // Publishable keys MUST be sent via `apikey` only (never Authorization: Bearer).
    var h = {
      'apikey': SUPABASE_PUBLISHABLE_KEY,
      'Accept': 'application/json'
    };
    if (extra) {
      Object.keys(extra).forEach(function (k) { h[k] = extra[k]; });
    }
    return h;
  }

  function scheduleCloudPush(key) {
    window.clearTimeout(pushTimers[key]);
    setSyncStatus('syncing');
    pushTimers[key] = window.setTimeout(function () {
      pushKeyToCloud(key);
    }, 60);
  }

  function mergeArrayItems(localArr, remoteArr, idField) {
    var key = idField || 'id';
    var out = [];
    var seen = Object.create(null);
    (localArr || []).forEach(function (item) {
      if (!item || typeof item !== 'object') return;
      var k = item[key] != null ? String(item[key]).toLowerCase() : null;
      if (k) seen[k] = true;
      out.push(item);
    });
    (remoteArr || []).forEach(function (item) {
      if (!item || typeof item !== 'object') return;
      var k = item[key] != null ? String(item[key]).toLowerCase() : null;
      if (k && seen[k]) return;
      if (k) seen[k] = true;
      out.push(item);
    });
    return out;
  }

  async function pushKeyToCloud(key) {
    if (!dirtyKeys[key] || inFlightKeys[key]) return;
    var payload = dirtyKeys[key];
    var pushedJson = JSON.stringify(payload);
    inFlightKeys[key] = true;
    setSyncStatus('syncing');
    try {
      var res = await fetch(SUPABASE_URL + '/rest/v1/' + CLOUD_TABLE + '?on_conflict=id', {
        method: 'POST',
        headers: restHeaders({
          'Content-Type': 'application/json',
          'Prefer': 'resolution=merge-duplicates,return=representation'
        }),
        body: JSON.stringify([{ id: key, payload: payload }])
      });
      if (!res.ok) {
        throw new Error('HTTP ' + res.status);
      }
      var rows = await res.json().catch(function () { return []; });
      if (rows && rows[0] && rows[0].updated_at) {
        remoteUpdatedAt[key] = rows[0].updated_at;
      }
      // Clear dirty only if nothing newer was written while in flight
      if (dirtyKeys[key] && JSON.stringify(dirtyKeys[key]) === pushedJson) {
        delete dirtyKeys[key];
      }
      setSyncStatus(hasPendingWrites() ? 'syncing' : 'live');
    } catch (err) {
      setSyncStatus('offline');
      // Retry quietly in background when network returns
      window.clearTimeout(pushTimers[key]);
      pushTimers[key] = window.setTimeout(function () {
        if (dirtyKeys[key]) pushKeyToCloud(key);
      }, 6000);
    } finally {
      delete inFlightKeys[key];
      if (dirtyKeys[key]) {
        window.setTimeout(function () { pushKeyToCloud(key); }, 150);
      }
    }
  }

  function hasPendingWrites() {
    return Object.keys(dirtyKeys).length > 0 || Object.keys(inFlightKeys).length > 0;
  }

  function notifyCloudSync(changedKeys, source) {
    applySyncedLogos();
    try {
      window.dispatchEvent(new CustomEvent('ai-bunk-cloud-sync', {
        detail: { keys: changedKeys, source: source || 'supabase' }
      }));
    } catch (e) {}
    syncListeners.forEach(function (fn) {
      try { fn(loadState(), changedKeys, source || 'supabase'); } catch (e) {}
    });
  }

  function applyRemoteRows(rows, source) {
    if (!Array.isArray(rows) || !rows.length) return [];
    var state = loadState();
    var changedKeys = [];
    rows.forEach(function (row) {
      if (!row || !row.id || CLOUD_KEYS.indexOf(row.id) === -1) return;
      var k = row.id;
      if (row.updated_at) remoteUpdatedAt[k] = row.updated_at;
      if (dirtyKeys[k] || inFlightKeys[k]) {
        // Keep local uncommitted edits intact; for array collections merge unseen remote rows
        if (k === 'users' || k === 'transactions' || k === 'recharges' || k === 'subscriptions') {
          dirtyKeys[k] = mergeArrayItems(dirtyKeys[k], row.payload, 'id');
        } else if (k === 'fastag_registrations') {
          dirtyKeys[k] = mergeArrayItems(dirtyKeys[k], row.payload, 'fastagId');
        }
        return;
      }
      var nextJson = JSON.stringify(row.payload);
      if (lastLocalSnapshots[k] !== nextJson) {
        applySharedKeyToState(state, k, row.payload);
        lastLocalSnapshots[k] = nextJson;
        changedKeys.push(k);
      }
    });
    if (changedKeys.length) {
      writeLocalRaw(state);
      notifyCloudSync(changedKeys, source || 'supabase');
    }
    return changedKeys;
  }

  async function pullFromCloud(fullFetch) {
    if (isPulling) return;
    isPulling = true;
    try {
      if (fullFetch || !readyResolved) {
        var resFull = await fetch(SUPABASE_URL + '/rest/v1/' + CLOUD_TABLE + '?select=id,payload,updated_at', {
          method: 'GET',
          headers: restHeaders(),
          cache: 'no-store'
        });
        if (!resFull.ok) throw new Error('HTTP ' + resFull.status);
        var rowsFull = await resFull.json();
        applyRemoteRows(rowsFull, 'supabase-full');
        setSyncStatus(hasPendingWrites() ? 'syncing' : 'live');
      } else {
        // Lightweight timestamp check first so unchanged logo/QR base64 payloads aren't re-downloaded
        var resMeta = await fetch(SUPABASE_URL + '/rest/v1/' + CLOUD_TABLE + '?select=id,updated_at', {
          method: 'GET',
          headers: restHeaders(),
          cache: 'no-store'
        });
        if (!resMeta.ok) throw new Error('HTTP ' + resMeta.status);
        var metaRows = await resMeta.json();
        var staleIds = [];
        metaRows.forEach(function (r) {
          if (r && r.id && CLOUD_KEYS.indexOf(r.id) !== -1 && r.updated_at !== remoteUpdatedAt[r.id]) {
            staleIds.push(r.id);
          }
        });
        if (staleIds.length) {
          var filter = staleIds.map(encodeURIComponent).join(',');
          var resRows = await fetch(
            SUPABASE_URL + '/rest/v1/' + CLOUD_TABLE + '?select=id,payload,updated_at&id=in.(' + filter + ')',
            { method: 'GET', headers: restHeaders(), cache: 'no-store' }
          );
          if (!resRows.ok) throw new Error('HTTP ' + resRows.status);
          var rowsStale = await resRows.json();
          applyRemoteRows(rowsStale, 'supabase-poll');
        }
        setSyncStatus(hasPendingWrites() ? 'syncing' : 'live');
      }
    } catch (err) {
      setSyncStatus('offline');
    } finally {
      isPulling = false;
      markReady();
    }
  }

  function loadRealtimeScript() {
    if (realtimeLoaded) return;
    realtimeLoaded = true;
    try {
      var s = document.createElement('script');
      s.src = SUPABASE_JS_CDN;
      s.async = true;
      s.onload = function () {
        if (!window.supabase || typeof window.supabase.createClient !== 'function') return;
        try {
          realtimeClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
            auth: { persistSession: false, autoRefreshToken: false }
          });
          realtimeClient
            .channel('aibunk-shared-sync')
            .on('postgres_changes', {
              event: '*',
              schema: 'public',
              table: CLOUD_TABLE
            }, function (change) {
              if (change && change.new && change.new.id) {
                applyRemoteRows([change.new], 'supabase-realtime');
                setSyncStatus(hasPendingWrites() ? 'syncing' : 'live');
              } else {
                pullFromCloud(false);
              }
            })
            .subscribe(function (status) {
              if (status === 'SUBSCRIBED') setSyncStatus(hasPendingWrites() ? 'syncing' : 'live');
            });
        } catch (e) {}
      };
      s.onerror = function () { /* REST polling fallback remains active */ };
      document.head.appendChild(s);
    } catch (e) {}
  }

  function startCloudSync() {
    if (pollTimer) return;
    pullFromCloud(true);
    loadRealtimeScript();
    pollTimer = window.setInterval(function () {
      if (document.visibilityState === 'visible') {
        pullFromCloud(false);
      }
    }, POLL_INTERVAL_MS);

    window.addEventListener('online', function () {
      CLOUD_KEYS.forEach(function (k) {
        if (dirtyKeys[k]) pushKeyToCloud(k);
      });
      pullFromCloud(true);
    });
    window.addEventListener('focus', function () {
      pullFromCloud(false);
    });
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'visible') pullFromCloud(false);
    });
    window.addEventListener('storage', function (ev) {
      if (ev.key === STORAGE_KEY && ev.newValue) {
        try {
          var parsed = JSON.parse(ev.newValue);
          captureLocalSnapshots(parsed);
          notifyCloudSync(CLOUD_KEYS, 'local-tab');
        } catch (e) {}
      }
    });
  }

  function onCloudSync(fn) {
    if (typeof fn === 'function') syncListeners.push(fn);
  }

  function renderCloudBadgeHtml() {
    var dotCls = syncStatus === 'live'
      ? 'w-2 h-2 rounded-full bg-emerald-400 animate-pulse'
      : (syncStatus === 'offline' ? 'w-2 h-2 rounded-full bg-rose-400' : 'w-2 h-2 rounded-full bg-amber-300 animate-pulse');
    var label = syncStatus === 'live' ? 'Live Sync' : (syncStatus === 'offline' ? 'Offline' : (syncStatus === 'syncing' ? 'Syncing' : 'Connecting'));
    return '<button type="button" data-cloud-status onclick="window.AIBunk.syncNow(true)" title="Cross-network live sync. Click to refresh." ' +
      'class="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-full bg-velvet-plum/80 border border-rose-gold/35 text-warm-cream font-label text-[11px] whitespace-nowrap hover:border-rose-gold transition-colors">' +
      '<span data-sync-dot class="' + dotCls + '" aria-hidden="true"></span>' +
      '<span data-sync-label class="hidden sm:inline">' + label + '</span>' +
    '</button>';
  }

  function readImageAsDataUrl(file, maxDim, quality) {
    return new Promise(function (resolve, reject) {
      if (!file) { reject(new Error('No file selected')); return; }
      var reader = new FileReader();
      reader.onerror = function () { reject(new Error('Failed to read file')); };
      reader.onload = function () {
        var rawUrl = reader.result;
        // Keep SVGs or already-small files untouched for crisp rendering
        if (file.type === 'image/svg+xml' || rawUrl.length < 180000) {
          resolve(rawUrl);
          return;
        }
        var img = new Image();
        img.onerror = function () { resolve(rawUrl); };
        img.onload = function () {
          var limit = maxDim || 720;
          var w = img.width;
          var h = img.height;
          if (w > limit || h > limit) {
            if (w >= h) { h = Math.round((h * limit) / w); w = limit; }
            else { w = Math.round((w * limit) / h); h = limit; }
          }
          var canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          var ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, w, h);
          try {
            var outType = file.type === 'image/png' ? 'image/png' : 'image/jpeg';
            var outUrl = canvas.toDataURL(outType, quality || 0.85);
            resolve(outUrl.length < rawUrl.length ? outUrl : rawUrl);
          } catch (e) {
            resolve(rawUrl);
          }
        };
        img.src = rawUrl;
      };
      reader.readAsDataURL(file);
    });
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
    var h = 0;
    for (var i = 0; i < input.length; i++) {
      h = ((h << 5) - h) + input.charCodeAt(i);
      h |= 0;
    }
    return 'fb_' + Math.abs(h).toString(16);
  }

  function generateFastagId(state) {
    var s = state || loadState();
    var used = Object.create(null);
    (s.fastagRegistrations || []).forEach(function (r) {
      if (r && r.fastagId) used[String(r.fastagId).toUpperCase()] = true;
    });
    (s.users || []).forEach(function (u) {
      if (u && u.fastagNumber) used[String(u.fastagNumber).toUpperCase()] = true;
    });
    var yr = new Date().getFullYear();
    var candidate, tries = 0;
    do {
      candidate = 'AIBFT-' + yr + '-' + Math.floor(100000 + Math.random() * 900000);
      tries++;
    } while (used[candidate] && tries < 200);
    return candidate;
  }

  function getFastagByUser(state, userId) {
    var s = state || loadState();
    var uid = userId || s.currentUserId;
    if (!uid) return null;
    return (s.fastagRegistrations || []).find(function (r) { return r && r.userId === uid; }) || null;
  }

  function getFastagById(state, fastagId) {
    var s = state || loadState();
    var norm = String(fastagId || '').trim().toUpperCase();
    if (!norm) return null;
    return (s.fastagRegistrations || []).find(function (r) {
      return r && String(r.fastagId || '').trim().toUpperCase() === norm;
    }) || null;
  }

  function isFastagActive(reg) {
    return Boolean(reg && reg.status === 'ACTIVE');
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

  function isSafeHttpUrl(url) {
    var raw = String(url || '').trim();
    if (!raw) return false;
    try {
      var u = new URL(raw);
      return u.protocol === 'https:' || u.protocol === 'http:';
    } catch (e) {
      return false;
    }
  }

  function extractMapsQuery(mapsUrl, fallbackQuery) {
    var raw = String(mapsUrl || '').trim();
    if (!raw) return String(fallbackQuery || '').trim();
    var coordMatch = raw.match(/^\s*(-?\d{1,3}(?:\.\d+)?)\s*,\s*(-?\d{1,3}(?:\.\d+)?)\s*$/);
    if (coordMatch) return coordMatch[1] + ',' + coordMatch[2];
    var pinMatch = raw.match(/!3d(-?\d{1,3}\.\d+)!4d(-?\d{1,3}\.\d+)/);
    if (pinMatch) return pinMatch[1] + ',' + pinMatch[2];
    var atMatch = raw.match(/@(-?\d{1,3}\.\d+),(-?\d{1,3}\.\d+)/);
    if (atMatch) return atMatch[1] + ',' + atMatch[2];
    if (/^https?:\/\//i.test(raw)) {
      try {
        var u = new URL(raw);
        var host = u.hostname.toLowerCase();
        var isShort = host === 'maps.app.goo.gl' || host === 'goo.gl';
        var q = u.searchParams.get('q') || u.searchParams.get('query') || u.searchParams.get('destination') || u.searchParams.get('ll');
        if (q) return q;
        if (!isShort) {
          var placeMatch = u.pathname.match(/\/maps\/place\/([^\/]+)/);
          if (placeMatch) return decodeURIComponent(placeMatch[1].replace(/\+/g, ' '));
        }
        return String(fallbackQuery || '').trim();
      } catch (e) {
        return String(fallbackQuery || '').trim();
      }
    }
    return raw;
  }

  function getMapsEmbedUrl(bunk) {
    if (!bunk) return '';
    var fallback = [bunk.name, bunk.address, bunk.location].filter(Boolean).join(', ');
    var q = extractMapsQuery(bunk.mapsUrl, fallback);
    if (!q) return '';
    return 'https://maps.google.com/maps?q=' + encodeURIComponent(q) + '&z=15&output=embed';
  }

  function getMapsDirectionsUrl(bunk) {
    if (!bunk) return '#';
    var raw = String(bunk.mapsUrl || '').trim();
    var fallback = [bunk.name, bunk.address, bunk.location].filter(Boolean).join(', ');
    var q = extractMapsQuery(raw, fallback);
    if (q && q !== fallback) {
      return 'https://www.google.com/maps/dir/?api=1&destination=' + encodeURIComponent(q);
    }
    if (isSafeHttpUrl(raw)) return raw;
    return 'https://www.google.com/maps/dir/?api=1&destination=' + encodeURIComponent(q || fallback);
  }

  function getMapsOpenUrl(bunk) {
    if (!bunk) return '#';
    var raw = String(bunk.mapsUrl || '').trim();
    if (isSafeHttpUrl(raw)) return raw;
    var fallback = [bunk.name, bunk.address, bunk.location].filter(Boolean).join(', ');
    var q = extractMapsQuery(raw, fallback);
    return 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(q || fallback);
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
        '<stop offset="0%" stop-color="#F3EADB"/><stop offset="52%" stop-color="#FFB08F"/><stop offset="100%" stop-color="#FF7F50"/></linearGradient></defs>' +
      '<path d="M32 6C32 6 13 27 13 40C13 50.4934 21.5066 59 32 59C42.4934 59 51 50.4934 51 40C51 27 32 6 32 6Z" stroke="url(#aiBunkSyncGrad)" stroke-width="3.2" fill="#0F1C17"/>' +
      '<rect x="24" y="31" width="16" height="16" rx="4" stroke="#FF7F50" stroke-width="2.2"/>' +
      '<circle cx="32" cy="39" r="3.2" fill="#F3EADB"/>' +
      '<path d="M43 18L49 13L53 17" stroke="#FF7F50" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>' +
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
      { id: 'recharge', href: 'fastag-recharge.html', label: 'FASTag' },
      { id: 'offers', href: 'offers-rewards.html', label: 'Offers' },
      { id: 'transactions', href: 'transaction-history.html', label: 'History' },
      { id: 'profile', href: 'customer-profile.html', label: 'Profile' }
    ];

    var headerEl = document.getElementById('site-header');
    if (!headerEl) return;

    var desktopNav = links.map(function (item) {
      var cls = item.id === activePage
        ? 'px-2.5 xl:px-3 py-1.5 text-coral font-label text-[13px] whitespace-nowrap border-b-2 border-coral'
        : 'px-2.5 xl:px-3 py-1.5 text-cream/80 hover:text-cream font-label text-[13px] transition-colors whitespace-nowrap border-b-2 border-transparent';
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
      ? '<a href="customer-profile.html" id="header-user-pill" class="hidden sm:inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-forest-green/70 border border-cream/25 text-cream font-label text-label-sm whitespace-nowrap hover:border-coral">' +
          '<span class="w-2 h-2 rounded-full bg-neon-green" aria-hidden="true"></span>' +
          '<span>' + escapeHtml(user.fullName.split(' ')[0]) + '</span></a>'
      : '<a href="login.html" id="header-user-pill" class="hidden sm:inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-coral text-forest-deep font-label text-label-sm whitespace-nowrap hover:opacity-90">Login</a>';

    headerEl.className = 'sticky top-0 z-40 no-print';
    headerEl.innerHTML =
      '<div class="max-w-[1400px] mx-auto px-4 lg:px-6 py-3 flex items-center justify-between gap-2.5">' +
        '<a href="home.html" class="flex items-center gap-2.5 shrink-0">' +
          '<span data-brand-logo="w-9 h-9">' + renderLogoHtml('w-9 h-9', state) + '</span>' +
          '<div class="flex flex-col leading-none">' +
            '<span class="font-headline text-title-lg brand-gradient-text-light tracking-wide">AI BUNK</span>' +
            '<span class="font-label text-[10px] text-rose-gold tracking-widest uppercase">Smart Fuel System</span>' +
          '</div>' +
        '</a>' +
        '<nav class="hidden lg:flex items-center gap-0.5 xl:gap-1" aria-label="Primary Navigation">' + desktopNav + '</nav>' +
        '<div class="flex items-center gap-1.5">' +
          renderCloudBadgeHtml() +
          '<button id="view-mode-toggle" type="button" title="Switch between Website and Mobile App format" class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full border border-rose-gold/40 text-rose-gold hover:bg-velvet-plum font-label text-[11px] whitespace-nowrap transition-colors">' +
            '<span id="view-mode-icon" class="material-symbols-outlined text-[16px]" aria-hidden="true">smartphone</span>' +
            '<span id="view-mode-label" class="hidden xl:inline">App View</span>' +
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
        saveState(s, { skipCloud: true });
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
    footerEl.className = 'site-footer mt-16 text-cream/80 no-print';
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
          '<button type="button" onclick="if(window.AIBunk3D){var on=window.AIBunk3D.toggle3D();AIBunk.showToast(on?\'3D Animations Enabled\':\'3D Reduced Motion Enabled\');}" class="fx-toggle-btn hover:text-rose-gold transition-colors">Toggle 3D FX</button>' +
          '<span class="text-rose-gold font-mono text-[11px]">Live 3D WebGL • Cloud Synced</span>' +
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
    ready: readyPromise,
    onCloudSync: onCloudSync,
    syncNow: function (showFeedback) {
      return pullFromCloud(true).then(function () {
        if (showFeedback) {
          showToast(syncStatus === 'offline' ? 'Cloud sync unreachable right now.' : 'Synced latest data across all networks.');
        }
      });
    },
    getSyncStatus: function () { return syncStatus; },
    readImageAsDataUrl: readImageAsDataUrl,
    applyViewMode: applyViewMode,
    getViewMode: getViewMode,
    loadState: loadState,
    saveState: saveState,
    resetAll: function () {
      var def = createDefaultState();
      saveState(def, { forceCloud: true });
      return def;
    },
    hashPassword: hashPassword,
    getCurrentUser: getCurrentUser,
    generateFastagId: generateFastagId,
    getFastagByUser: getFastagByUser,
    getFastagById: getFastagById,
    isFastagActive: isFastagActive,
    getActiveSubscription: getActiveSubscription,
    getBunkById: getBunkById,
    getBunksByLocation: getBunksByLocation,
    isSafeHttpUrl: isSafeHttpUrl,
    getMapsEmbedUrl: getMapsEmbedUrl,
    getMapsDirectionsUrl: getMapsDirectionsUrl,
    getMapsOpenUrl: getMapsOpenUrl,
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

  /* Global tactile cursor-click ripple animation for ALL buttons & pill links */
  function initButtonRipples() {
    if (window._aiBunkRippleBound) return;
    window._aiBunkRippleBound = true;
    document.addEventListener('pointerdown', function (ev) {
      var target = ev.target.closest('button, a.rounded-full, .btn-fx');
      if (!target || target.disabled) return;
      var rect = target.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      var size = Math.max(rect.width, rect.height) * 0.9;
      var wave = document.createElement('span');
      wave.className = 'btn-ripple-wave';
      wave.style.width = size + 'px';
      wave.style.height = size + 'px';
      wave.style.left = (ev.clientX - rect.left) + 'px';
      wave.style.top = (ev.clientY - rect.top) + 'px';
      target.appendChild(wave);
      window.setTimeout(function () {
        if (wave.parentNode) wave.parentNode.removeChild(wave);
      }, 560);
    }, { passive: true });
  }

  /* Immediately start live cross-network sync & interactive button animations */
  initButtonRipples();
  startCloudSync();
})(window);
