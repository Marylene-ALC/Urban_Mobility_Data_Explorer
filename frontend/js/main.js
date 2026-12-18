/** Dashboard controller: filters, theme/drawer state, cross-filtering, and safe DOM rendering. */
const $ = (id) => document.getElementById(id);
const form = $('filters');
const SVG_NS = 'http://www.w3.org/2000/svg';

let page = 1;
let zoneAt = () => null;
let latest = 0; // ignores replies from stale requests
let tripsLatest = 0; // ignores stale trip-table requests
let hasRenderedOnce = false;
let mapZoom = 1;
let lastData = { summary: null, hours: null, dayHour: null, zones: null, routes: null };
let wasCompact = null;

const FILTER_LABELS = {
  startDate: 'From',
  endDate: 'To',
  hourFrom: 'Hour ≥',
  hourTo: 'Hour ≤',
  minDistance: 'Min km',
  maxDistance: 'Max km',
  minDuration: 'Min min',
  maxDuration: 'Max min',
  passengers: 'Passengers',
  vendor: 'Vendor',
  zone: 'Zone',
  excludeSuspicious: 'Quality',
};

const FLAG_LABELS = {
  very_fast: 'Very fast',
  very_slow: 'Very slow',
  very_long: 'Long distance',
  duration_mismatch: 'Duration mismatch',
  unusual_speed_for_hour: 'Hourly speed outlier',
  speed_outlier: 'Hourly speed outlier',
};

/* ---------- SVG Icon Helpers ---------- */
function makeSvg(paths, size = 16) {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '1.75');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  paths.forEach(([tag, attrs]) => {
    const node = document.createElementNS(SVG_NS, tag);
    Object.entries(attrs).forEach(([k, v]) => node.setAttribute(k, v));
    svg.append(node);
  });
  return svg;
}

const ICONS = {
  trips: () => makeSvg([['path', { d: 'M3 12h4l3-9 4 18 3-9h4' }]]),
  clock: () => makeSvg([['circle', { cx: '12', cy: '12', r: '9' }], ['path', { d: 'M12 7v5l3 2' }]]),
  route: () => makeSvg([['circle', { cx: '6', cy: '18', r: '2.5' }], ['circle', { cx: '18', cy: '6', r: '2.5' }], ['path', { d: 'M8.5 18H13a3 3 0 0 0 3-3V8.5' }]]),
  gauge: () => makeSvg([['path', { d: 'M12 14l4-4' }], ['path', { d: 'M4.93 17A9 9 0 1 1 19.07 17' }]]),
  alert: () => makeSvg([['path', { d: 'M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z' }], ['line', { x1: '12', y1: '9', x2: '12', y2: '13' }], ['line', { x1: '12', y1: '17', x2: '12.01', y2: '17' }]], 14),
  check: () => makeSvg([['polyline', { points: '20 6 9 17 4 12' }]], 13),
  close: () => makeSvg([['line', { x1: '18', y1: '6', x2: '6', y2: '18' }], ['line', { x1: '6', y1: '6', x2: '18', y2: '18' }]], 12),
  arrowRight: () => makeSvg([['line', { x1: '5', y1: '12', x2: '19', y2: '12' }], ['polyline', { points: '13 6 19 12 13 18' }]], 13),
};

/* ---------- Theme & Sidebar Shell ---------- */
function syncThemeButton() {
  const isDark = document.documentElement.dataset.theme === 'dark';
  const btn = $('themeToggle');
  btn.setAttribute('aria-pressed', String(isDark));
  btn.setAttribute('aria-label', isDark ? 'Switch to light mode' : 'Switch to dark mode');
  $('themeToggleLabel').textContent = isDark ? 'Light' : 'Dark';
}

function toggleTheme() {
  const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  document.documentElement.dataset.theme = next;
  try { localStorage.setItem('umde-theme', next); } catch (e) {}
  syncThemeButton();
  if (lastData) renderVisuals(lastData);
}

const isCompactViewport = () => window.matchMedia('(max-width: 1024px)').matches;

function setSidebarOpen(open) {
  const shell = $('appShell');
  const toggle = $('sidebarToggle');
  const backdrop = $('sidebarBackdrop');
  if (isCompactViewport()) {
    shell.classList.toggle('drawer-open', open);
    backdrop.hidden = !open;
    toggle.setAttribute('aria-expanded', String(open));
  } else {
    shell.classList.toggle('sidebar-collapsed', !open);
    backdrop.hidden = true;
    toggle.setAttribute('aria-expanded', String(open));
    try { localStorage.setItem('umde-sidebar-open', open ? '1' : '0'); } catch (e) {}
  }
}

function initSidebarState() {
  if (isCompactViewport()) {
    setSidebarOpen(false);
    return;
  }
  let open = true;
  try {
    const saved = localStorage.getItem('umde-sidebar-open');
    if (saved === '0') open = false;
  } catch (e) {}
  setSidebarOpen(open);
}

/* ---------- Filters & Active Chips ---------- */
function filters() {
  return Object.fromEntries([...new FormData(form)].filter(([, v]) => v !== ''));
}

function activeHourFilter() {
  const f = filters();
  if (f.hourFrom !== undefined && f.hourFrom === f.hourTo) {
    const n = Number(f.hourFrom);
    if (Number.isInteger(n)) return n;
  }
  return null;
}

function syncPresetButtons() {
  const from = form.elements.hourFrom.value;
  const to = form.elements.hourTo.value;
  document.querySelectorAll('.preset-btn').forEach((btn) => {
    const match = btn.dataset.hourFrom === from && btn.dataset.hourTo === to;
    btn.setAttribute('aria-pressed', String(match));
  });
}

function formatFilterValue(key, val) {
  if (key === 'excludeSuspicious') return 'Hide suspicious';
  if (key === 'vendor') return `Vendor ${val}`;
  if (key === 'zone') {
    const opt = [...$('zone').options].find((o) => o.value === String(val));
    return opt ? opt.textContent : `Zone ${val}`;
  }
  if (key === 'hourFrom' || key === 'hourTo') return `${String(val).padStart(2, '0')}:00`;
  return val;
}

function clearSingleFilter(key) {
  const el = form.elements[key];
  if (!el) return;
  if (el.type === 'checkbox') el.checked = false;
  else el.value = '';
  syncPresetButtons();
  page = 1;
  refresh();
}

function renderActiveFilters() {
  const f = filters();
  const entries = Object.entries(f);
  const count = entries.length;
  const badge = $('filterCountBadge');
  badge.textContent = String(count);
  badge.hidden = count === 0;
  $('headerResetBtn').hidden = count === 0;
  $('mapClearZone').hidden = !f.zone;

  const container = $('activeFilters');
  if (!count) {
    container.hidden = true;
    container.replaceChildren();
    return;
  }

  const label = document.createElement('span');
  label.className = 'active-filters-label';
  label.textContent = 'Active:';

  const chips = entries.map(([key, val]) => {
    const chip = document.createElement('span');
    chip.className = 'filter-chip';

    const k = document.createElement('span');
    k.className = 'filter-chip-key';
    k.textContent = FILTER_LABELS[key] || key;

    const v = document.createElement('span');
    v.className = 'filter-chip-val';
    v.textContent = formatFilterValue(key, val);

    const rm = document.createElement('button');
    rm.type = 'button';
    rm.className = 'filter-chip-remove';
    rm.setAttribute('aria-label', `Remove ${FILTER_LABELS[key] || key} filter`);
    rm.append(ICONS.close());
    rm.addEventListener('click', () => clearSingleFilter(key));

    chip.append(k, v, rm);
    return chip;
  });

  const clearAll = document.createElement('button');
  clearAll.type = 'button';
  clearAll.className = 'btn btn-ghost btn-sm';
  clearAll.textContent = 'Clear all';
  clearAll.addEventListener('click', () => form.reset());

  container.replaceChildren(label, ...chips, clearAll);
  container.hidden = false;
}

/* ---------- Status, Skeletons & Badges ---------- */
function setStatusBanner(kind, message, actionLabel, onAction) {
  const banner = $('status');
  banner.className = 'status-banner';
  if (!message) {
    banner.hidden = true;
    banner.replaceChildren();
    return;
  }
  if (kind === 'error') banner.classList.add('is-error');
  if (kind === 'empty') banner.classList.add('is-empty');

  const msgWrap = document.createElement('div');
  msgWrap.className = 'status-banner-msg';
  if (kind === 'error' || kind === 'empty') msgWrap.append(ICONS.alert());
  const text = document.createElement('span');
  text.textContent = message;
  msgWrap.append(text);

  const nodes = [msgWrap];
  if (actionLabel && onAction) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'btn btn-sm';
    btn.textContent = actionLabel;
    btn.addEventListener('click', onAction);
    nodes.push(btn);
  }
  banner.replaceChildren(...nodes);
  banner.hidden = false;
}

function showError(err) {
  setStatusBanner('error', err.message || 'Unable to load mobility data.', 'Retry', () => refresh());
}

function showInitialSkeletons() {
  const skelCards = Array.from({ length: 5 }, () => {
    const card = document.createElement('article');
    card.className = 'kpi-card';
    const l = document.createElement('div');
    l.className = 'skeleton skel-line';
    const n = document.createElement('div');
    n.className = 'skeleton skel-num';
    card.append(l, n);
    return card;
  });
  $('cards').replaceChildren(...skelCards);

  ['demand', 'speed', 'heatmap'].forEach((id) => {
    const sk = document.createElement('div');
    sk.className = 'skeleton skel-chart';
    $(id).replaceChildren(sk);
  });
}

function setLoadingState(loading) {
  const apply = $('applyBtn');
  apply.disabled = loading;
  apply.textContent = loading ? 'Applying…' : 'Apply filters';
  document.querySelectorAll('.panel').forEach((p) => {
    p.classList.toggle('is-busy', loading);
    p.setAttribute('aria-busy', String(loading));
  });
}

function validateFilters() {
  const errBox = $('filterValidationError');
  const fields = ['startDate', 'endDate', 'hourFrom', 'hourTo', 'minDistance', 'maxDistance', 'minDuration', 'maxDuration'];
  fields.forEach((name) => form.elements[name]?.classList.remove('is-invalid'));

  const v = (name) => form.elements[name].value.trim();
  const num = (name) => (v(name) === '' ? null : Number(v(name)));
  const fail = (names, msg) => {
    names.forEach((n) => form.elements[n]?.classList.add('is-invalid'));
    errBox.textContent = msg;
    errBox.hidden = false;
    form.elements[names[0]]?.focus();
    return false;
  };

  if (v('startDate') && v('endDate') && v('startDate') > v('endDate')) {
    return fail(['startDate', 'endDate'], '"From date" must be on or before "To date".');
  }
  const hFrom = num('hourFrom');
  const hTo = num('hourTo');
  if ((hFrom !== null && (hFrom < 0 || hFrom > 23)) || (hTo !== null && (hTo < 0 || hTo > 23))) {
    return fail(['hourFrom', 'hourTo'], 'Hours must be between 0 and 23.');
  }
  if (hFrom !== null && hTo !== null && hFrom > hTo) {
    return fail(['hourFrom', 'hourTo'], '"Hour from" must be less than or equal to "Hour to".');
  }
  const minD = num('minDistance');
  const maxD = num('maxDistance');
  if ((minD !== null && minD < 0) || (maxD !== null && maxD < 0)) {
    return fail(['minDistance', 'maxDistance'], 'Distance values cannot be negative.');
  }
  if (minD !== null && maxD !== null && minD > maxD) {
    return fail(['minDistance', 'maxDistance'], '"Min km" cannot exceed "Max km".');
  }
  const minDur = num('minDuration');
  const maxDur = num('maxDuration');
  if ((minDur !== null && minDur < 0) || (maxDur !== null && maxDur < 0)) {
    return fail(['minDuration', 'maxDuration'], 'Duration values cannot be negative.');
  }
  if (minDur !== null && maxDur !== null && minDur > maxDur) {
    return fail(['minDuration', 'maxDuration'], '"Min minutes" cannot exceed "Max minutes".');
  }

  errBox.hidden = true;
  errBox.textContent = '';
  return true;
}

function parseFlags(reasonText) {
  if (!reasonText) return [];
  return String(reasonText)
    .split(/[;,]/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function renderFlagBadges(reasonText, showClean = false) {
  const flags = parseFlags(reasonText);
  const wrap = document.createElement('div');
  wrap.className = 'badge-list';
  if (!flags.length) {
    if (showClean) {
      const clean = document.createElement('span');
      clean.className = 'clean-tag';
      clean.append(ICONS.check(), document.createTextNode('Normal'));
      wrap.append(clean);
    }
    return wrap;
  }
  flags.forEach((raw) => {
    const badge = document.createElement('span');
    badge.className = 'flag-badge';
    badge.append(ICONS.alert(), document.createTextNode(FLAG_LABELS[raw] || raw.replace(/_/g, ' ')));
    wrap.append(badge);
  });
  return wrap;
}

/* ---------- KPI Summary Strip ---------- */
function showCards(s) {
  const totalTrips = s.trips || 0;
  const suspicious = s.suspicious || 0;
  const suspiciousPct = totalTrips > 0 ? ((suspicious / totalTrips) * 100).toFixed(1) : '0.0';
  $('headerTripCount').textContent = `${totalTrips.toLocaleString()} trips`;

  const items = [
    {
      label: 'Total trips',
      value: s.trips === null ? '—' : totalTrips.toLocaleString(),
      unit: '',
      sub: totalTrips > 0 ? 'Matching current scope' : 'No matching trips',
      icon: ICONS.trips(),
      warn: false,
    },
    {
      label: 'Avg duration',
      value: s.avg_minutes === null ? '—' : Number(s.avg_minutes).toFixed(1),
      unit: 'min',
      sub: 'Metered trip length',
      icon: ICONS.clock(),
      warn: false,
    },
    {
      label: 'Avg distance',
      value: s.avg_km === null ? '—' : Number(s.avg_km).toFixed(2),
      unit: 'km',
      sub: 'Straight-line haversine',
      icon: ICONS.route(),
      warn: false,
    },
    {
      label: 'Avg speed',
      value: s.avg_speed === null ? '—' : Number(s.avg_speed).toFixed(1),
      unit: 'km/h',
      sub: 'Distance ÷ duration',
      icon: ICONS.gauge(),
      warn: false,
    },
    {
      label: 'Suspicious trips',
      value: s.suspicious === null ? '—' : suspicious.toLocaleString(),
      unit: '',
      sub: `${suspiciousPct}% flagged in scope`,
      icon: ICONS.alert(),
      warn: suspicious > 0,
    },
  ];

  $('cards').replaceChildren(...items.map((item) => {
    const card = document.createElement('article');
    card.className = item.warn ? 'kpi-card is-warn' : 'kpi-card';

    const head = document.createElement('div');
    head.className = 'kpi-head';
    const label = document.createElement('span');
    label.className = 'kpi-label';
    label.textContent = item.label;
    const iconWrap = document.createElement('span');
    iconWrap.className = 'kpi-icon';
    iconWrap.append(item.icon);
    head.append(label, iconWrap);

    const valRow = document.createElement('div');
    valRow.className = 'kpi-value-row';
    const strong = document.createElement('strong');
    strong.className = 'kpi-value';
    strong.textContent = item.value;
    valRow.append(strong);
    if (item.unit && item.value !== '—') {
      const unit = document.createElement('span');
      unit.className = 'kpi-unit';
      unit.textContent = item.unit;
      valRow.append(unit);
    }

    const sub = document.createElement('div');
    sub.className = 'kpi-sub';
    sub.textContent = item.sub;

    card.append(head, valRow, sub);
    return card;
  }));
}

/* ---------- Cross-Filter Handlers ---------- */
function toggleHourFilter(hour) {
  const current = activeHourFilter();
  if (current === hour) {
    form.elements.hourFrom.value = '';
    form.elements.hourTo.value = '';
  } else {
    form.elements.hourFrom.value = String(hour);
    form.elements.hourTo.value = String(hour);
  }
  syncPresetButtons();
  page = 1;
  refresh();
}

function selectZone(zoneId, label, toggle = false) {
  const select = $('zone');
  if (toggle && select.value === String(zoneId)) {
    select.value = '';
    return;
  }
  if (![...select.options].some((o) => o.value === String(zoneId))) {
    select.add(new Option(label, zoneId));
  }
  select.value = String(zoneId);
}

/* ---------- Routes & Trips Tables ---------- */
function splitZoneLabel(label) {
  const match = String(label).match(/^(Near .+?)\s*\(([^)]+)\)$/);
  if (match) return { primary: match[1], coords: match[2] };
  return { primary: label, coords: '' };
}

function renderRoutesTable(routes) {
  const table = $('routes');
  table.replaceChildren();
  const thead = table.createTHead().insertRow();
  ['#', 'Corridor', 'Trips', 'Min', 'km/h'].forEach((heading, idx) => {
    const th = document.createElement('th');
    th.textContent = heading;
    if (idx >= 2) th.className = 'num';
    thead.append(th);
  });

  const tbody = table.createTBody();
  if (!routes.length) {
    const row = tbody.insertRow();
    const cell = row.insertCell();
    cell.colSpan = 5;
    cell.className = 'table-empty-cell';
    cell.textContent = 'No corridors match current filters.';
    return;
  }

  const maxTrips = Math.max(...routes.map((r) => r.trips), 1);
  const selectedZone = filters().zone;

  routes.forEach((r, idx) => {
    const tr = tbody.insertRow();
    tr.className = 'is-clickable';
    if (selectedZone && String(selectedZone) === String(r.from_id)) {
      tr.classList.add('is-selected');
    }
    tr.tabIndex = 0;
    tr.setAttribute('aria-label', `Route ${idx + 1}: ${r.from} to ${r.to}, ${r.trips} trips. Press Enter to filter pickup zone.`);

    const rank = tr.insertCell();
    rank.className = 'route-rank';
    rank.textContent = String(idx + 1).padStart(2, '0');

    const corridor = tr.insertCell();
    const wrap = document.createElement('div');
    wrap.className = 'route-corridor';
    const ends = document.createElement('div');
    ends.className = 'route-endpoints';
    const fromInfo = splitZoneLabel(r.from);
    const toInfo = splitZoneLabel(r.to);
    const fromSpan = document.createElement('span');
    fromSpan.textContent = fromInfo.primary;
    const arrow = document.createElement('span');
    arrow.className = 'route-arrow';
    arrow.append(ICONS.arrowRight());
    const toSpan = document.createElement('span');
    toSpan.textContent = toInfo.primary;
    ends.append(fromSpan, arrow, toSpan);

    const nodes = [ends];
    if (fromInfo.primary === toInfo.primary && (fromInfo.coords || toInfo.coords)) {
      const coordsEl = document.createElement('div');
      coordsEl.className = 'route-coords';
      coordsEl.textContent = `${fromInfo.coords || '—'} → ${toInfo.coords || '—'}`;
      nodes.push(coordsEl);
    }

    const track = document.createElement('div');
    track.className = 'route-bar-track';
    const fill = document.createElement('div');
    fill.className = 'route-bar-fill';
    fill.style.width = `${Math.max(4, Math.round((r.trips / maxTrips) * 100))}%`;
    track.append(fill);
    nodes.push(track);

    wrap.append(...nodes);
    corridor.append(wrap);

    const tripsCell = tr.insertCell();
    tripsCell.className = 'num';
    tripsCell.textContent = r.trips.toLocaleString();

    const minCell = tr.insertCell();
    minCell.className = 'num';
    minCell.textContent = Number(r.avg_minutes).toFixed(1);

    const speedCell = tr.insertCell();
    speedCell.className = 'num';
    speedCell.textContent = Number(r.avg_speed).toFixed(1);

    const activate = () => {
      selectZone(r.from_id, r.from, true);
      page = 1;
      refresh();
    };
    tr.addEventListener('click', activate);
    tr.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        activate();
      }
    });
  });
}

function renderTripsTable(data) {
  const table = $('trips');
  table.replaceChildren();
  const sortField = $('sort').value;
  const sortOrder = $('order').value;

  const columns = [
    { label: 'Pickup', sortKey: 'time', num: false },
    { label: 'Duration (min)', sortKey: 'duration', num: true },
    { label: 'Distance (km)', sortKey: 'distance', num: true },
    { label: 'Speed (km/h)', sortKey: 'speed', num: true },
    { label: 'Passengers', sortKey: null, num: true },
    { label: 'Flags', sortKey: null, num: false },
  ];

  const thead = table.createTHead().insertRow();
  columns.forEach((col) => {
    const th = document.createElement('th');
    if (col.num) th.className = 'num';
    if (!col.sortKey) {
      th.textContent = col.label;
      thead.append(th);
      return;
    }
    const isActive = sortField === col.sortKey;
    th.setAttribute('aria-sort', isActive ? (sortOrder === 'asc' ? 'ascending' : 'descending') : 'none');

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'sort-btn';
    btn.dataset.active = String(isActive);
    const arrow = isActive ? (sortOrder === 'asc' ? ' ↑' : ' ↓') : '';
    btn.textContent = `${col.label}${arrow}`;
    btn.addEventListener('click', () => {
      if (sortField === col.sortKey) {
        $('order').value = sortOrder === 'desc' ? 'asc' : 'desc';
      } else {
        $('sort').value = col.sortKey;
        $('order').value = 'desc';
      }
      page = 1;
      loadTrips().catch(showError);
    });
    th.append(btn);
    thead.append(th);
  });

  const tbody = table.createTBody();
  if (!data.trips.length) {
    const tr = tbody.insertRow();
    const td = tr.insertCell();
    td.colSpan = columns.length;
    td.className = 'table-empty-cell';
    const inner = document.createElement('div');
    inner.className = 'table-empty-inner';
    const msg = document.createElement('span');
    msg.textContent = 'No individual trips match current filters.';
    inner.append(msg);
    if (Object.keys(filters()).length > 0) {
      const resetBtn = document.createElement('button');
      resetBtn.type = 'button';
      resetBtn.className = 'btn btn-sm';
      resetBtn.textContent = 'Reset filters';
      resetBtn.addEventListener('click', () => form.reset());
      inner.append(resetBtn);
    }
    td.append(inner);
    $('tripRangeInfo').textContent = '0 rows on this page';
    return;
  }

  const startRow = (data.page - 1) * 20 + 1;
  const endRow = startRow + data.trips.length - 1;
  $('tripRangeInfo').textContent = `Showing rows ${startRow}–${endRow} · Click any row to inspect`;

  data.trips.forEach((t) => {
    const tr = tbody.insertRow();
    tr.className = 'is-clickable';
    tr.tabIndex = 0;
    tr.setAttribute('aria-label', `Trip ${t.trip_id} at ${t.pickup_datetime}. Press Enter for details.`);

    const cPickup = tr.insertCell();
    cPickup.className = 'mono';
    cPickup.textContent = t.pickup_datetime;

    const cDur = tr.insertCell();
    cDur.className = 'num';
    cDur.textContent = (t.trip_duration / 60).toFixed(1);

    const cDist = tr.insertCell();
    cDist.className = 'num';
    cDist.textContent = Number(t.distance_km).toFixed(2);

    const cSpeed = tr.insertCell();
    cSpeed.className = 'num';
    cSpeed.textContent = Number(t.speed_kmh).toFixed(1);

    const cPax = tr.insertCell();
    cPax.className = 'num';
    cPax.textContent = String(t.passenger_count);

    const cFlags = tr.insertCell();
    cFlags.append(renderFlagBadges(t.suspicious_reason, true));

    const open = () => showDetail(t.trip_id).catch(showError);
    tr.addEventListener('click', open);
    tr.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        open();
      }
    });
  });
}

/* ---------- Trip Detail Dialog ---------- */
async function showDetail(id) {
  const t = await Api.get(`trips/${encodeURIComponent(id)}`);
  $('detailTitle').textContent = `Trip ${t.trip_id}`;
  $('detailSub').textContent = `${t.pickup_datetime} → ${t.dropoff_datetime}`;
  $('detailBadges').replaceChildren(renderFlagBadges(t.suspicious_reason, true));

  const metrics = document.createElement('div');
  metrics.className = 'detail-metrics';
  [
    ['Duration', `${(t.trip_duration / 60).toFixed(1)} min`],
    ['Distance', `${Number(t.distance_km).toFixed(2)} km`],
    ['Avg speed', `${Number(t.speed_kmh).toFixed(1)} km/h`],
  ].forEach(([label, val]) => {
    const box = document.createElement('div');
    box.className = 'detail-stat';
    const s = document.createElement('span');
    s.textContent = label;
    const st = document.createElement('strong');
    st.textContent = val;
    box.append(s, st);
    metrics.append(box);
  });

  const corridor = document.createElement('div');
  corridor.className = 'detail-corridor';
  const fromBox = document.createElement('div');
  fromBox.className = 'detail-corridor-end';
  const fromLbl = document.createElement('span');
  fromLbl.textContent = 'Pickup zone';
  const fromVal = document.createElement('strong');
  fromVal.textContent = t.pickup_zone;
  fromBox.append(fromLbl, fromVal);

  const arrow = document.createElement('span');
  arrow.className = 'route-arrow';
  arrow.append(ICONS.arrowRight());

  const toBox = document.createElement('div');
  toBox.className = 'detail-corridor-end';
  const toLbl = document.createElement('span');
  toLbl.textContent = 'Dropoff zone';
  const toVal = document.createElement('strong');
  toVal.textContent = t.dropoff_zone;
  toBox.append(toLbl, toVal);

  corridor.append(fromBox, arrow, toBox);
  $('detailHighlights').replaceChildren(metrics, corridor);

  const rows = {
    Vendor: `Vendor ${t.vendor_id}`,
    Passengers: String(t.passenger_count),
    'Time of day': String(t.time_of_day).replace(/_/g, ' '),
    'Raw seconds': `${t.trip_duration.toLocaleString()} s`,
    'Store & forward': t.store_and_fwd ? 'Yes' : 'No',
    Flags: parseFlags(t.suspicious_reason).map((f) => FLAG_LABELS[f] || f).join(', ') || 'None',
  };

  $('detailBody').replaceChildren(...Object.entries(rows).flatMap(([k, v]) => {
    const dt = document.createElement('dt');
    dt.textContent = k;
    const dd = document.createElement('dd');
    dd.textContent = v;
    return [dt, dd];
  }));

  $('detail').showModal();
}

/* ---------- Visual Rendering & Data Refresh ---------- */
function syncActiveHourLegends(activeHour) {
  document.querySelectorAll('.legend-active-hour').forEach((el) => {
    el.hidden = activeHour === null;
  });
}

function renderHours(hours, summary) {
  if (!hours) return;
  const activeHour = activeHourFilter();
  syncActiveHourLegends(activeHour);
  const series = (key) => Array.from({ length: 24 },
    (_, h) => hours.find((r) => r.pickup_hour === h)?.[key] ?? 0);

  const demandValues = series('trips');
  const speedValues = series('avg_speed');

  const peakTrips = Math.max(...demandValues);
  const peakDemandHour = demandValues.indexOf(peakTrips);
  if (peakTrips > 0) {
    $('demandMeta').textContent = `Peak ${String(peakDemandHour).padStart(2, '0')}h · ${peakTrips.toLocaleString()}`;
    $('demandMeta').classList.add('is-signal');
    $('demandMeta').hidden = false;
  } else {
    $('demandMeta').hidden = true;
  }

  const positiveSpeeds = speedValues.filter((v) => v > 0);
  if (positiveSpeeds.length) {
    const maxS = Math.max(...positiveSpeeds);
    const minS = Math.min(...positiveSpeeds);
    $('speedMeta').textContent = `${minS.toFixed(1)}–${maxS.toFixed(1)} km/h`;
    $('speedMeta').hidden = false;
  } else {
    $('speedMeta').hidden = true;
  }

  Charts.hourBars($('demand'), demandValues, 'trips', {
    activeHour,
    onSelectHour: toggleHourFilter,
  });

  Charts.hourBars($('speed'), speedValues, 'km/h', {
    activeHour,
    meanValue: summary ? summary.avg_speed : null,
    precision: 1,
    onSelectHour: toggleHourFilter,
  });
}

function renderHeatmap(dayHour) {
  if (!dayHour) return;
  Charts.heatmap($('heatmap'), dayHour, {
    legendTarget: $('heatmapLegend'),
    activeHour: activeHourFilter(),
    onSelectHour: toggleHourFilter,
  });
}

function renderZones(zones) {
  if (!zones) return;
  const selectedZoneId = filters().zone || null;
  zoneAt = Charts.zoneMap($('map'), zones, {
    zoom: mapZoom,
    selectedZoneId,
    legendTarget: $('mapLegend'),
  });
  if (zones.length) {
    const busiest = zones.reduce((a, b) => (b.trips > a.trips ? b : a), zones[0]);
    const labelInfo = splitZoneLabel(busiest.label);
    $('mapSummary').textContent = `${zones.length.toLocaleString()} active zones · Busiest: ${labelInfo.primary} (${busiest.trips.toLocaleString()} pickups)`;
  } else {
    $('mapSummary').textContent = '0 active zones for current filters';
  }
}

function renderVisuals(data) {
  renderHours(data.hours, data.summary);
  renderHeatmap(data.dayHour);
  renderZones(data.zones);
  if (data.routes) renderRoutesTable(data.routes);
}

async function loadTrips(targetPage = page) {
  const ticket = ++tripsLatest;
  const panel = $('tripsPanel');
  panel.classList.add('is-busy');
  panel.setAttribute('aria-busy', 'true');
  $('prev').disabled = true;
  $('next').disabled = true;
  $('sort').disabled = true;
  $('order').disabled = true;

  try {
    const data = await Api.get('trips', {
      ...filters(),
      page: targetPage,
      sort: $('sort').value,
      order: $('order').value,
    });
    if (ticket !== tripsLatest) return;
    page = data.page;
    renderTripsTable(data);
    $('page').textContent = `Page ${data.page}`;
    $('prev').disabled = page <= 1;
    $('next').disabled = !data.hasMore;
    if ($('status').classList.contains('is-error')) setStatusBanner(null, '');
  } catch (err) {
    if (ticket === tripsLatest) {
      $('prev').disabled = page <= 1;
      $('next').disabled = false;
      showError(err);
    }
  } finally {
    if (ticket === tripsLatest) {
      panel.classList.remove('is-busy');
      panel.setAttribute('aria-busy', 'false');
      $('sort').disabled = false;
      $('order').disabled = false;
    }
  }
}

async function refresh() {
  if (!validateFilters()) return;
  const ticket = ++latest;
  renderActiveFilters();
  syncPresetButtons();
  setLoadingState(true);
  if (!hasRenderedOnce) showInitialSkeletons();

  const f = filters();
  let summaryData = null;

  const jobs = [
    Api.get('summary', f).then((s) => {
      if (ticket !== latest) return;
      summaryData = s;
      lastData.summary = s;
      showCards(s);
      if (lastData.hours) renderHours(lastData.hours, s);
      if (!s.trips) {
        setStatusBanner('empty', 'No trips match these filters.', 'Reset filters', () => form.reset());
      } else {
        setStatusBanner(null, '');
      }
    }),
    Api.get('by-hour', f).then((hours) => {
      if (ticket !== latest) return;
      lastData.hours = hours;
      renderHours(hours, summaryData);
    }),
    Api.get('by-day-hour', f).then((dayHour) => {
      if (ticket !== latest) return;
      lastData.dayHour = dayHour;
      renderHeatmap(dayHour);
    }),
    Api.get('zones', f).then((zones) => {
      if (ticket !== latest) return;
      lastData.zones = zones;
      renderZones(zones);
    }),
    Api.get('routes/top', { ...f, k: 10 }).then((routes) => {
      if (ticket !== latest) return;
      lastData.routes = routes;
      renderRoutesTable(routes);
    }),
    loadTrips(page),
  ];

  try {
    await Promise.all(jobs);
    if (ticket !== latest) return;
    hasRenderedOnce = true;
  } catch (err) {
    if (ticket === latest) showError(err);
  } finally {
    if (ticket === latest) setLoadingState(false);
  }
}

/* ---------- Event Wiring ---------- */
$('themeToggle').addEventListener('click', toggleTheme);

$('sidebarToggle').addEventListener('click', () => {
  if (isCompactViewport()) {
    setSidebarOpen(!$('appShell').classList.contains('drawer-open'));
  } else {
    setSidebarOpen($('appShell').classList.contains('sidebar-collapsed'));
  }
});

$('sidebarCloseBtn').addEventListener('click', () => {
  setSidebarOpen(false);
  $('sidebarToggle').focus();
});

$('sidebarBackdrop').addEventListener('click', () => setSidebarOpen(false));
$('headerResetBtn').addEventListener('click', () => form.reset());
$('mapClearZone').addEventListener('click', () => clearSingleFilter('zone'));

document.querySelectorAll('.preset-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    form.elements.hourFrom.value = btn.dataset.hourFrom;
    form.elements.hourTo.value = btn.dataset.hourTo;
    syncPresetButtons();
    page = 1;
    refresh();
  });
});

[form.elements.hourFrom, form.elements.hourTo].forEach((input) => {
  input.addEventListener('input', syncPresetButtons);
});

[form.elements.passengers, form.elements.vendor, form.elements.zone, form.elements.excludeSuspicious].forEach((el) => {
  el.addEventListener('change', () => {
    page = 1;
    refresh();
  });
});

form.addEventListener('submit', (e) => {
  e.preventDefault();
  if (!validateFilters()) return;
  page = 1;
  if (isCompactViewport()) setSidebarOpen(false);
  refresh();
});

form.addEventListener('reset', () => {
  setTimeout(() => {
    $('filterValidationError').hidden = true;
    form.querySelectorAll('.is-invalid').forEach((el) => el.classList.remove('is-invalid'));
    syncPresetButtons();
    page = 1;
    refresh();
  });
});

['sort', 'order'].forEach((id) => {
  $(id).addEventListener('change', () => {
    loadTrips(1);
  });
});
$('prev').addEventListener('click', () => loadTrips(Math.max(1, page - 1)));
$('next').addEventListener('click', () => loadTrips(page + 1));

/* Map Hover, Click & Zoom */
function updateMapZoomButtons() {
  $('mapZoomOut').disabled = mapZoom <= 1;
  $('mapZoomReset').disabled = mapZoom === 1;
  $('mapZoomIn').disabled = mapZoom >= 2.4;
  $('mapZoomReset').textContent = `${mapZoom.toFixed(mapZoom % 1 === 0 ? 0 : 1)}×`;
}

$('mapZoomIn').addEventListener('click', () => {
  mapZoom = mapZoom < 1.6 ? 1.6 : 2.4;
  updateMapZoomButtons();
  if (zoneAt.redraw) zoneAt.redraw({ zoom: mapZoom });
});
$('mapZoomOut').addEventListener('click', () => {
  mapZoom = mapZoom > 1.6 ? 1.6 : 1;
  updateMapZoomButtons();
  if (zoneAt.redraw) zoneAt.redraw({ zoom: mapZoom });
});
$('mapZoomReset').addEventListener('click', () => {
  mapZoom = 1;
  updateMapZoomButtons();
  if (zoneAt.redraw) zoneAt.redraw({ zoom: mapZoom });
});

let lastHoveredZoneId = null;
$('map').addEventListener('mousemove', (e) => {
  const zone = zoneAt(e);
  const nextId = zone ? zone.zone_id : null;
  if (nextId !== lastHoveredZoneId) {
    lastHoveredZoneId = nextId;
    if (zoneAt.redraw) zoneAt.redraw({ hoveredZoneId: nextId });
  }
  if (zone) {
    const isSelected = String(filters().zone || '') === String(zone.zone_id);
    $('mapInfo').textContent = `${zone.label}: ${zone.trips.toLocaleString()} pickups`;
    Charts.showTooltip(
      zone.label,
      [`${zone.trips.toLocaleString()} pickups`, isSelected ? 'Click to clear zone filter' : 'Click to filter this area'],
      { x: e.clientX, y: e.clientY },
    );
  } else {
    Charts.hideTooltip();
    $('mapInfo').textContent = 'Hover over a cell. Click to filter by pickup area.';
  }
});

$('map').addEventListener('mouseleave', () => {
  Charts.hideTooltip();
  if (lastHoveredZoneId !== null) {
    lastHoveredZoneId = null;
    if (zoneAt.redraw) zoneAt.redraw({ hoveredZoneId: null });
  }
  $('mapInfo').textContent = 'Hover over a cell. Click to filter by pickup area.';
});

$('map').addEventListener('click', (e) => {
  const zone = zoneAt(e);
  if (!zone) return;
  Charts.hideTooltip();
  selectZone(zone.zone_id, zone.label, true);
  page = 1;
  refresh();
});

/* Dialog Backdrop Click & Escape Handling */
$('detail').addEventListener('click', (e) => {
  if (e.target === $('detail')) $('detail').close();
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    Charts.hideTooltip();
    if (isCompactViewport() && $('appShell').classList.contains('drawer-open')) {
      setSidebarOpen(false);
      $('sidebarToggle').focus();
    }
  }
});

window.addEventListener('resize', () => {
  const compact = isCompactViewport();
  if (compact === wasCompact) return;
  wasCompact = compact;
  if (!compact) {
    $('appShell').classList.remove('drawer-open');
    $('sidebarBackdrop').hidden = true;
    initSidebarState();
  } else {
    setSidebarOpen(false);
  }
});

/* ---------- Boot ---------- */
(() => {
  wasCompact = isCompactViewport();
  syncThemeButton();
  initSidebarState();
  updateMapZoomButtons();

  // Fetch meta and dashboard data in parallel so the UI isn't blocked by /api/meta
  Api.get('meta')
    .then((meta) => {
      const zoneSelect = $('zone');
      const existing = new Set([...zoneSelect.options].map((o) => o.value));
      meta.zones.forEach((z) => {
        if (!existing.has(String(z.zone_id))) {
          zoneSelect.add(new Option(z.label, z.zone_id));
        }
      });
      ['startDate', 'endDate'].forEach((name) => {
        form.elements[name].min = meta.first_date;
        form.elements[name].max = meta.last_date;
      });
    })
    .catch(showError);

  refresh();
})();
