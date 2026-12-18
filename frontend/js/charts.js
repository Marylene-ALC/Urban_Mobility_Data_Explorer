/** Interactive SVG, heatmap, and HiDPI canvas visualizations. No external libraries. */
const Charts = (() => {
  const SVG = 'http://www.w3.org/2000/svg';
  const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const LANDMARKS = [
    { name: 'Midtown', lat: 40.7549, lng: -73.984, dx: 8, dy: -10 },
    { name: 'Central Park', lat: 40.7812, lng: -73.9665, dx: 8, dy: -10 },
    { name: 'Harlem', lat: 40.8116, lng: -73.9465, dx: 8, dy: -10 },
    { name: 'Wall St', lat: 40.7074, lng: -74.0113, dx: -52, dy: -10 },
    { name: 'Brooklyn', lat: 40.6928, lng: -73.9903, dx: 8, dy: 12 },
    { name: 'LGA', lat: 40.7733, lng: -73.8721, dx: 8, dy: -10 },
    { name: 'JFK', lat: 40.6446, lng: -73.7822, dx: -34, dy: -10 },
  ];

  function formatCompact(value, precision) {
    if (precision > 0) return value.toFixed(precision);
    if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
    if (value >= 10_000) return `${Math.round(value / 1000)}k`;
    if (value >= 1_000) return `${(value / 1000).toFixed(1).replace(/\.0$/, '')}k`;
    return Math.round(value).toLocaleString();
  }

  function niceCeiling(maxRaw, precision) {
    if (maxRaw <= 0) return 1;
    const rawStep = maxRaw / 3;
    const mag = 10 ** Math.floor(Math.log10(rawStep));
    const norm = rawStep / mag;
    const niceNorm = norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 2.5 ? 2.5 : norm <= 5 ? 5 : 10;
    const step = niceNorm * mag;
    const ceil = step * 3;
    return precision > 0 ? Math.max(ceil, Math.ceil(maxRaw)) : Math.max(ceil, Math.ceil(maxRaw));
  }

  function cssVar(name) {
    return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  }

  function el(name, attrs = {}, text) {
    const node = document.createElementNS(SVG, name);
    Object.entries(attrs).forEach(([k, v]) => node.setAttribute(k, v));
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function parseHex(hex) {
    const clean = hex.replace('#', '');
    if (clean.length === 3) {
      return [
        parseInt(clean[0] + clean[0], 16),
        parseInt(clean[1] + clean[1], 16),
        parseInt(clean[2] + clean[2], 16),
      ];
    }
    return [
      parseInt(clean.slice(0, 2), 16),
      parseInt(clean.slice(2, 4), 16),
      parseInt(clean.slice(4, 6), 16),
    ];
  }

  function interpolateRamp(stops, t) {
    const clamped = Math.max(0, Math.min(1, t));
    const scaled = clamped * (stops.length - 1);
    const idx = Math.min(stops.length - 2, Math.floor(scaled));
    const frac = scaled - idx;
    const a = parseHex(stops[idx]);
    const b = parseHex(stops[idx + 1]);
    const rgb = a.map((v, i) => Math.round(v + (b[i] - v) * frac));
    return `rgb(${rgb[0]}, ${rgb[1]}, ${rgb[2]})`;
  }

  /* Shared fixed-position tooltip */
  function showTooltip(title, lines, anchor) {
    const tip = document.getElementById('chartTooltip');
    if (!tip) return;
    const titleEl = document.createElement('div');
    titleEl.className = 'tooltip-title';
    titleEl.textContent = title;
    const nodes = [titleEl, ...lines.map((line) => {
      const row = document.createElement('div');
      row.className = 'tooltip-row';
      row.textContent = line;
      return row;
    })];
    tip.replaceChildren(...nodes);
    tip.hidden = false;

    const pad = 12;
    const tipRect = tip.getBoundingClientRect();
    let x = anchor.x + 14;
    let y = anchor.y - tipRect.height - 10;
    if (x + tipRect.width > window.innerWidth - pad) {
      x = anchor.x - tipRect.width - 14;
    }
    if (x < pad) x = pad;
    if (y < pad) y = anchor.y + 16;
    if (y + tipRect.height > window.innerHeight - pad) {
      y = window.innerHeight - tipRect.height - pad;
    }
    tip.style.left = `${x}px`;
    tip.style.top = `${y}px`;
  }

  function hideTooltip() {
    const tip = document.getElementById('chartTooltip');
    if (tip) tip.hidden = true;
  }

  function anchorFromElement(node) {
    const r = node.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top };
  }

  function renderEmpty(target, message) {
    const box = document.createElement('div');
    box.className = 'chart-empty';
    box.textContent = message;
    target.replaceChildren(box);
  }

  /** 24 interactive bars, one per hour. `values` is indexed 0..23. */
  function hourBars(target, values, unit, options = {}) {
    const hasData = values.some((v) => v > 0);
    if (!hasData) {
      renderEmpty(target, `No ${unit} data for current filters.`);
      return;
    }

    const { activeHour = null, meanValue = null, onSelectHour = null, precision = 0 } = options;
    const width = 600;
    const height = 228;
    const left = 52;
    const top = 14;
    const bottom = 24;
    const plotH = height - top - bottom;
    const maxRaw = Math.max(...values, meanValue || 0, 1);
    const max = niceCeiling(maxRaw, precision);
    const step = (width - left) / 24;

    const gridColor = cssVar('--chart-grid');
    const barColor = cssVar('--chart-bar');
    const peakColor = cssVar('--chart-bar-peak');
    const activeColor = cssVar('--chart-bar-active');
    const meanColor = cssVar('--chart-mean');

    const peakValue = Math.max(...values);
    const peakHour = values.indexOf(peakValue);

    const svg = el('svg', {
      viewBox: `0 0 ${width} ${height}`,
      role: 'img',
      'aria-label': `Hourly ${unit} chart`,
    });

    [0, 1 / 3, 2 / 3, 1].forEach((f) => {
      const y = height - bottom - f * plotH;
      svg.append(el('line', {
        x1: left,
        x2: width,
        y1: y,
        y2: y,
        stroke: gridColor,
        'stroke-dasharray': f === 0 ? 'none' : '3 3',
      }));
      const tick = formatCompact(f * max, precision);
      svg.append(el('text', {
        x: left - 8,
        y: y + 4,
        'text-anchor': 'end',
        class: 'axis-label',
      }, tick));
    });

    values.forEach((value, hour) => {
      const barH = Math.max(value > 0 ? 2 : 0, (value / max) * plotH);
      const x = left + hour * step + 2.5;
      const y = height - bottom - barH;
      const w = step - 5;

      let fill = barColor;
      if (hour === peakHour && value > 0) fill = peakColor;
      if (activeHour === hour) fill = activeColor;

      const labelVal = precision > 0 ? value.toFixed(precision) : value.toLocaleString();
      const hourLabel = `${String(hour).padStart(2, '0')}:00 – ${String(hour).padStart(2, '0')}:59`;

      const group = el('g', {
        class: 'bar-group',
        tabindex: '0',
        role: 'button',
        'aria-pressed': activeHour === hour ? 'true' : 'false',
        'aria-label': `${hourLabel}: ${labelVal} ${unit}. Press Enter to filter by hour ${hour}.`,
      });

      // Invisible hit target covering full column height so short bars are easy to click/hover
      group.append(el('rect', {
        x: left + hour * step,
        y: top,
        width: step,
        height: plotH,
        fill: 'transparent',
      }));

      group.append(el('rect', {
        class: 'bar-rect',
        x,
        y,
        width: w,
        height: barH,
        rx: 2,
        fill,
      }));

      const showTip = (anchor) => showTooltip(hourLabel, [`${labelVal} ${unit}`, 'Click to filter this hour'], anchor);
      group.addEventListener('mouseenter', (e) => showTip({ x: e.clientX, y: e.clientY }));
      group.addEventListener('mousemove', (e) => showTip({ x: e.clientX, y: e.clientY }));
      group.addEventListener('mouseleave', hideTooltip);
      group.addEventListener('focus', () => showTip(anchorFromElement(group)));
      group.addEventListener('blur', hideTooltip);
      if (onSelectHour) {
        group.addEventListener('click', () => {
          hideTooltip();
          onSelectHour(hour);
        });
        group.addEventListener('keydown', (e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            hideTooltip();
            onSelectHour(hour);
          }
        });
      }

      svg.append(group);

      if (hour % 3 === 0) {
        svg.append(el('text', {
          x: left + hour * step + step / 2,
          y: height - 6,
          'text-anchor': 'middle',
          class: 'axis-label',
        }, `${String(hour).padStart(2, '0')}h`));
      }
    });

    if (meanValue !== null && meanValue > 0) {
      const meanY = height - bottom - (meanValue / max) * plotH;
      svg.append(el('line', {
        x1: left,
        x2: width,
        y1: meanY,
        y2: meanY,
        stroke: meanColor,
        'stroke-width': 1.5,
        'stroke-dasharray': '5 4',
        'pointer-events': 'none',
      }));
    }

    target.replaceChildren(svg);
  }

  /** Day x hour speed heatmap with 6-stop colorblind-safe ramp and legend. */
  function heatmap(target, rows, options = {}) {
    const { legendTarget = null, activeHour = null, onSelectHour = null } = options;

    if (!rows.length) {
      if (legendTarget) legendTarget.replaceChildren();
      renderEmpty(target, 'No day/hour speed observations match the active filters.');
      return;
    }

    const stops = [
      cssVar('--heat-0'),
      cssVar('--heat-1'),
      cssVar('--heat-2'),
      cssVar('--heat-3'),
      cssVar('--heat-4'),
      cssVar('--heat-5'),
    ];
    const speeds = rows.map((r) => r.avg_speed);
    const min = Math.min(...speeds);
    const max = Math.max(...speeds);

    if (legendTarget) {
      const slow = document.createElement('span');
      slow.textContent = `Slow ${min.toFixed(1)} km/h`;
      const bar = document.createElement('span');
      bar.className = 'ramp-bar';
      bar.style.background = `linear-gradient(90deg, ${stops.slice().reverse().join(', ')})`;
      const fast = document.createElement('span');
      fast.textContent = `Fast ${max.toFixed(1)} km/h`;
      legendTarget.replaceChildren(slow, bar, fast);
    }

    const lookup = new Map();
    rows.forEach((r) => lookup.set(`${r.day_of_week}:${r.pickup_hour}`, r));

    const table = document.createElement('table');
    table.className = 'heat';
    const thead = table.createTHead();
    const headRow = thead.insertRow();
    const corner = document.createElement('th');
    corner.textContent = 'Day';
    corner.className = 'heat-day';
    headRow.append(corner);

    for (let h = 0; h < 24; h += 1) {
      const th = document.createElement('th');
      th.textContent = String(h).padStart(2, '0');
      if (activeHour === h) th.classList.add('is-active-hour');
      headRow.append(th);
    }

    const tbody = table.createTBody();
    DAYS.forEach((day, d) => {
      const tr = tbody.insertRow();
      const th = document.createElement('th');
      th.scope = 'row';
      th.className = 'heat-day';
      th.textContent = day;
      tr.append(th);

      for (let h = 0; h < 24; h += 1) {
        const cell = tr.insertCell();
        if (activeHour === h) cell.classList.add('is-active-hour');
        const found = lookup.get(`${d}:${h}`);
        if (!found) {
          cell.setAttribute('aria-label', `${day} ${String(h).padStart(2, '0')}:00: no trips`);
          continue;
        }
        const slowness = max === min ? 0.5 : (max - found.avg_speed) / (max - min);
        cell.classList.add('has-data');
        cell.tabIndex = 0;
        cell.setAttribute('role', 'button');
        cell.style.background = interpolateRamp(stops, slowness);
        const title = `${day} ${String(h).padStart(2, '0')}:00`;
        const speedStr = `${found.avg_speed.toFixed(1)} km/h avg`;
        const tripsStr = `${found.trips.toLocaleString()} trips`;
        cell.setAttribute('aria-label', `${title}: ${speedStr}, ${tripsStr}. Press Enter to filter hour ${h}.`);

        const showTip = (anchor) => showTooltip(title, [speedStr, tripsStr, 'Click to filter this hour'], anchor);
        cell.addEventListener('mouseenter', (e) => showTip({ x: e.clientX, y: e.clientY }));
        cell.addEventListener('mousemove', (e) => showTip({ x: e.clientX, y: e.clientY }));
        cell.addEventListener('mouseleave', hideTooltip);
        cell.addEventListener('focus', () => showTip(anchorFromElement(cell)));
        cell.addEventListener('blur', hideTooltip);
        if (onSelectHour) {
          cell.addEventListener('click', () => {
            hideTooltip();
            onSelectHour(h);
          });
          cell.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              hideTooltip();
              onSelectHour(h);
            }
          });
        }
      }
    });

    target.replaceChildren(table);
  }

  /**
   * HiDPI NYC zone density canvas with zoom, landmark pins, and interactive redraws.
   * Returns hitTest(event) with .redraw(nextOptions).
   */
  function zoneMap(canvas, zones, initialOptions = {}) {
    let state = {
      zoom: 1,
      selectedZoneId: null,
      hoveredZoneId: null,
      legendTarget: null,
      ...initialOptions,
    };
    let squares = [];

    const BASE_VIEW = { minLat: 40.62, maxLat: 40.86, minLng: -74.05, maxLng: -73.75 };

    function computeView() {
      if (state.zoom <= 1) return BASE_VIEW;
      let centerLat = 40.7549;
      let centerLng = -73.984;
      if (state.selectedZoneId !== null) {
        const selected = zones.find((z) => String(z.zone_id) === String(state.selectedZoneId));
        if (selected) {
          centerLat = selected.lat;
          centerLng = selected.lng;
        }
      }
      const latSpan = (BASE_VIEW.maxLat - BASE_VIEW.minLat) / state.zoom;
      const lngSpan = (BASE_VIEW.maxLng - BASE_VIEW.minLng) / state.zoom;
      const minLat = Math.max(BASE_VIEW.minLat, Math.min(BASE_VIEW.maxLat - latSpan, centerLat - latSpan / 2));
      const minLng = Math.max(BASE_VIEW.minLng, Math.min(BASE_VIEW.maxLng - lngSpan, centerLng - lngSpan / 2));
      return {
        minLat,
        maxLat: minLat + latSpan,
        minLng,
        maxLng: minLng + lngSpan,
      };
    }

    function draw() {
      const logicalW = 600;
      const logicalH = 500;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      if (canvas.width !== logicalW * dpr || canvas.height !== logicalH * dpr) {
        canvas.width = logicalW * dpr;
        canvas.height = logicalH * dpr;
      }

      const ctx = canvas.getContext('2d');
      ctx.save();
      ctx.scale(dpr, dpr);

      const bgColor = cssVar('--map-bg');
      const gridColor = cssVar('--map-grid');
      const landmarkColor = cssVar('--map-landmark');
      const landmarkBg = cssVar('--map-landmark-bg');
      const selectionColor = cssVar('--map-selection');
      const textPrimary = cssVar('--text-primary');
      const stops = [
        cssVar('--map-0'),
        cssVar('--map-1'),
        cssVar('--map-2'),
        cssVar('--map-3'),
        cssVar('--map-4'),
      ];

      ctx.fillStyle = bgColor;
      ctx.fillRect(0, 0, logicalW, logicalH);

      const view = computeView();
      const xOf = (lng) => ((lng - view.minLng) / (view.maxLng - view.minLng)) * logicalW;
      const yOf = (lat) => ((view.maxLat - lat) / (view.maxLat - view.minLat)) * logicalH;
      const cellW = Math.max(2, xOf(view.minLng + 0.01) - xOf(view.minLng));
      const cellH = Math.max(2, yOf(view.maxLat - 0.01) - yOf(view.maxLat));

      // Subtle coordinate graticule
      ctx.strokeStyle = gridColor;
      ctx.lineWidth = 1;
      for (let lat = Math.ceil(view.minLat * 20) / 20; lat <= view.maxLat; lat += 0.05) {
        const py = Math.round(yOf(lat)) + 0.5;
        ctx.beginPath();
        ctx.moveTo(0, py);
        ctx.lineTo(logicalW, py);
        ctx.stroke();
      }
      for (let lng = Math.ceil(view.minLng * 20) / 20; lng <= view.maxLng; lng += 0.05) {
        const px = Math.round(xOf(lng)) + 0.5;
        ctx.beginPath();
        ctx.moveTo(px, 0);
        ctx.lineTo(px, logicalH);
        ctx.stroke();
      }

      const counts = zones.map((z) => z.trips);
      const maxTrips = counts.length ? Math.max(...counts) : 1;
      const minTrips = counts.length ? Math.min(...counts) : 0;
      const maxLog = Math.log(Math.max(maxTrips, 2));

      if (state.legendTarget) {
        if (!zones.length) {
          state.legendTarget.replaceChildren();
        } else {
          const low = document.createElement('span');
          low.textContent = minTrips.toLocaleString();
          const bar = document.createElement('span');
          bar.className = 'ramp-bar';
          bar.style.background = `linear-gradient(90deg, ${stops.join(', ')})`;
          const high = document.createElement('span');
          high.textContent = `${maxTrips.toLocaleString()} pickups`;
          state.legendTarget.replaceChildren(low, bar, high);
        }
      }

      squares = zones.map((z) => {
        const sx = xOf(z.lng) - cellW / 2;
        const sy = yOf(z.lat) - cellH / 2;
        const t = z.trips <= 0 ? 0 : Math.log(z.trips) / maxLog;
        ctx.fillStyle = interpolateRamp(stops, t);
        ctx.fillRect(sx, sy, cellW - 0.6, cellH - 0.6);
        return { x: sx, y: sy, w: cellW, h: cellH, zone: z };
      });

      // Highlight hovered or selected cell
      squares.forEach((sq) => {
        const isSelected = state.selectedZoneId !== null && String(sq.zone.zone_id) === String(state.selectedZoneId);
        const isHovered = state.hoveredZoneId !== null && String(sq.zone.zone_id) === String(state.hoveredZoneId);
        if (isSelected || isHovered) {
          ctx.save();
          ctx.strokeStyle = isSelected ? selectionColor : textPrimary;
          ctx.lineWidth = isSelected ? 2.5 : 1.75;
          ctx.strokeRect(sq.x + 0.5, sq.y + 0.5, sq.w - 1, sq.h - 1);
          ctx.restore();
        }
      });

      // Reference landmarks (drawn crisp on top)
      ctx.font = '600 10px "Fira Sans", system-ui, sans-serif';
      ctx.textBaseline = 'middle';
      LANDMARKS.forEach((lm) => {
        const px = xOf(lm.lng);
        const py = yOf(lm.lat);
        if (px < 10 || px > logicalW - 10 || py < 10 || py > logicalH - 10) return;

        ctx.beginPath();
        ctx.arc(px, py, 3, 0, Math.PI * 2);
        ctx.fillStyle = selectionColor;
        ctx.fill();
        ctx.lineWidth = 1.25;
        ctx.strokeStyle = landmarkBg;
        ctx.stroke();

        const tw = ctx.measureText(lm.name).width;
        const lx = Math.max(8, Math.min(logicalW - tw - 10, px + (lm.dx ?? 6)));
        const ly = Math.max(10, Math.min(logicalH - 10, py + (lm.dy ?? -8)));
        ctx.fillStyle = landmarkBg;
        ctx.fillRect(lx - 3, ly - 7, tw + 6, 14);
        ctx.fillStyle = landmarkColor;
        ctx.fillText(lm.name, lx, ly);
      });

      if (!zones.length) {
        ctx.fillStyle = cssVar('--text-muted');
        ctx.font = '500 13px "Fira Sans", system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('No pickup zones match current filters', logicalW / 2, logicalH / 2);
      }

      ctx.restore();
    }

    draw();

    const hitTest = (event) => {
      const box = canvas.getBoundingClientRect();
      const px = ((event.clientX - box.left) * 600) / box.width;
      const py = ((event.clientY - box.top) * 500) / box.height;
      const hit = squares.find((s) => px >= s.x && px < s.x + s.w && py >= s.y && py < s.y + s.h);
      return hit ? hit.zone : null;
    };

    hitTest.redraw = (nextOptions = {}) => {
      state = { ...state, ...nextOptions };
      draw();
    };

    return hitTest;
  }

  return { hourBars, heatmap, zoneMap, showTooltip, hideTooltip };
})();
