/** Page logic: reads the filters, calls the API, updates the dashboard. */
const $ = (id) => document.getElementById(id);
const form = $('filters');
let page = 1;
let zoneAt = () => null;
let latest = 0; // ignores replies from older, slower requests

/** Current filter values, without the empty ones. */
function filters() {
  return Object.fromEntries([...new FormData(form)].filter(([, v]) => v !== ''));
}

/** Builds a table safely (textContent, never innerHTML). */
function fillTable(table, headers, rows, onClick) {
  table.replaceChildren();
  const head = table.createTHead().insertRow();
  headers.forEach((text) => {
    const th = document.createElement('th');
    th.textContent = text;
    head.append(th);
  });
  const body = table.createTBody();
  rows.forEach((cells, i) => {
    const tr = body.insertRow();
    cells.forEach((value) => { tr.insertCell().textContent = value; });
    if (onClick) {
      tr.tabIndex = 0;
      tr.addEventListener('click', () => onClick(i));
      tr.addEventListener('keydown', (e) => { if (e.key === 'Enter') onClick(i); });
    }
  });
}

function showCards(s) {
  const items = [
    ['Trips', s.trips], ['Average duration (min)', s.avg_minutes],
    ['Average distance (km)', s.avg_km], ['Average speed (km/h)', s.avg_speed],
    ['Suspicious trips', s.suspicious],
  ];
  $('cards').replaceChildren(...items.map(([name, value]) => {
    const card = document.createElement('section');
    card.className = 'card';
    const label = document.createElement('span');
    label.textContent = name;
    const number = document.createElement('strong');
    number.textContent = value === null ? '-' : value.toLocaleString();
    card.append(label, number);
    return card;
  }));
}

async function showDetail(id) {
  const t = await Api.get(`trips/${encodeURIComponent(id)}`);
  const rows = {
    ID: t.trip_id, Vendor: t.vendor_id, Pickup: t.pickup_datetime, Dropoff: t.dropoff_datetime,
    From: t.pickup_zone, To: t.dropoff_zone, Passengers: t.passenger_count,
    'Duration (min)': (t.trip_duration / 60).toFixed(1), 'Distance (km)': t.distance_km.toFixed(2),
    'Speed (km/h)': t.speed_kmh.toFixed(1), Period: t.time_of_day.replace('_', ' '),
    'Stored before sending': t.store_and_fwd ? 'Yes' : 'No', Flags: t.suspicious_reason || 'None',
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

async function loadTrips() {
  const data = await Api.get('trips', {
    ...filters(), page, sort: $('sort').value, order: $('order').value,
  });
  fillTable(
    $('trips'),
    ['Pickup', 'Minutes', 'Km', 'Km/h', 'Passengers', 'Flags'],
    data.trips.map((t) => [t.pickup_datetime, (t.trip_duration / 60).toFixed(1),
      t.distance_km.toFixed(2), t.speed_kmh.toFixed(1), t.passenger_count, t.suspicious_reason || '']),
    (i) => showDetail(data.trips[i].trip_id).catch(showError),
  );
  $('page').textContent = `Page ${data.page}`;
  $('prev').disabled = page === 1;
  $('next').disabled = !data.hasMore;
}

function showError(err) {
  $('status').textContent = err.message;
}

async function refresh() {
  const ticket = ++latest;
  $('status').textContent = 'Loading...';
  try {
    const f = filters();
    const [summary, hours, dayHour, zones, routes] = await Promise.all([
      Api.get('summary', f), Api.get('by-hour', f), Api.get('by-day-hour', f),
      Api.get('zones', f), Api.get('routes/top', { ...f, k: 10 }),
    ]);
    if (ticket !== latest) return;

    const series = (key) => Array.from({ length: 24 },
      (_, h) => hours.find((r) => r.pickup_hour === h)?.[key] ?? 0);
    showCards(summary);
    Charts.hourBars($('demand'), series('trips'), 'trips');
    Charts.hourBars($('speed'), series('avg_speed'), 'km/h');
    Charts.heatmap($('heatmap'), dayHour);
    zoneAt = Charts.zoneMap($('map'), zones);
    fillTable($('routes'), ['From', 'To', 'Trips', 'Avg min', 'Avg km/h'],
      routes.map((r) => [r.from, r.to, r.trips, r.avg_minutes, r.avg_speed]));
    await loadTrips();
    $('status').textContent = summary.trips ? '' : 'No trips match these filters.';
  } catch (err) {
    if (ticket === latest) showError(err);
  }
}

/** Adds an area to the dropdown if needed, then selects it. */
function selectZone(zone) {
  const select = $('zone');
  if (![...select.options].some((o) => o.value === String(zone.zone_id))) {
    select.add(new Option(zone.label, zone.zone_id));
  }
  select.value = String(zone.zone_id);
}

form.addEventListener('submit', (e) => { e.preventDefault(); page = 1; refresh(); });
// "reset" fires before the fields are cleared, so wait one tick
form.addEventListener('reset', () => setTimeout(() => { page = 1; refresh(); }));

const reloadTrips = () => loadTrips().catch(showError);
['sort', 'order'].forEach((id) => $(id).addEventListener('change', () => { page = 1; reloadTrips(); }));
$('prev').addEventListener('click', () => { page -= 1; reloadTrips(); });
$('next').addEventListener('click', () => { page += 1; reloadTrips(); });

$('map').addEventListener('mousemove', (e) => {
  const zone = zoneAt(e);
  $('mapInfo').textContent = zone
    ? `${zone.label}: ${zone.trips.toLocaleString()} pickups`
    : 'Hover over a square. Click to filter by that area.';
});
$('map').addEventListener('click', (e) => {
  const zone = zoneAt(e);
  if (!zone) return;
  selectZone(zone);
  page = 1;
  refresh();
});

(async () => {
  try {
    const meta = await Api.get('meta');
    meta.zones.forEach((z) => $('zone').add(new Option(z.label, z.zone_id)));
    ['startDate', 'endDate'].forEach((name) => {
      form.elements[name].min = meta.first_date;
      form.elements[name].max = meta.last_date;
    });
  } catch (err) {
    showError(err);
  }
  refresh();
})();
