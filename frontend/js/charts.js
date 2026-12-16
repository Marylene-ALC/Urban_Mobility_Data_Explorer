/** Small hand-written charts (SVG, HTML table, canvas). No libraries needed. */
const Charts = (() => {
  const SVG = 'http://www.w3.org/2000/svg';

  function el(name, attrs = {}, text) {
    const node = document.createElementNS(SVG, name);
    Object.entries(attrs).forEach(([k, v]) => node.setAttribute(k, v));
    if (text !== undefined) node.textContent = text;
    return node;
  }

  /** 24 bars, one per hour. `values` is an array indexed by hour. */
  function hourBars(target, values, unit) {
    const width = 600;
    const height = 240;
    const left = 50;
    const bottom = 22;
    const max = Math.max(...values, 1);
    const step = (width - left) / 24;
    const svg = el('svg', { viewBox: `0 0 ${width} ${height}`, role: 'img', 'aria-label': unit });

    [0, 0.5, 1].forEach((f) => {
      const y = height - bottom - f * (height - bottom - 10);
      svg.append(el('line', { x1: left, x2: width, y1: y, y2: y, stroke: '#dde2e8' }));
      svg.append(el('text', { x: left - 6, y: y + 4, 'text-anchor': 'end' }, Math.round(f * max).toLocaleString()));
    });

    values.forEach((value, hour) => {
      const h = (value / max) * (height - bottom - 10);
      const bar = el('rect', { x: left + hour * step + 2, y: height - bottom - h, width: step - 4, height: h });
      bar.append(el('title', {}, `${hour}:00 - ${value.toLocaleString()} ${unit}`));
      svg.append(bar);
      if (hour % 3 === 0) {
        svg.append(el('text', { x: left + hour * step + step / 2, y: height - 6, 'text-anchor': 'middle' }, `${hour}h`));
      }
    });
    target.replaceChildren(svg);
  }

  /** Day x hour grid. One hue only: the slower the traffic, the darker. */
  function heatmap(target, rows) {
    const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    const speeds = rows.map((r) => r.avg_speed);
    const min = Math.min(...speeds);
    const max = Math.max(...speeds);
    const table = document.createElement('table');
    table.className = 'heat';
    const head = table.insertRow();
    head.append(document.createElement('th'));
    for (let h = 0; h < 24; h += 1) {
      const th = document.createElement('th');
      th.textContent = h;
      head.append(th);
    }
    days.forEach((day, d) => {
      const tr = table.insertRow();
      const th = document.createElement('th');
      th.textContent = day;
      tr.append(th);
      for (let h = 0; h < 24; h += 1) {
        const cell = tr.insertCell();
        const found = rows.find((r) => r.day_of_week === d && r.pickup_hour === h);
        if (!found) continue;
        const slowness = max === min ? 0.5 : (max - found.avg_speed) / (max - min);
        cell.style.background = `hsl(212 64% ${92 - slowness * 67}%)`;
        cell.title = `${day} ${h}:00 - ${found.avg_speed} km/h, ${found.trips} trips`;
      }
    });
    target.replaceChildren(table);
  }

  /**
   * Draws each pickup zone as a square at its real position. Darker = busier
   * (log scale, so quiet areas stay visible). Returns a lookup for the mouse.
   */
  function zoneMap(canvas, zones) {
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    // Fixed window over the core of the city, airports included
    const view = { minLat: 40.62, maxLat: 40.86, minLng: -74.05, maxLng: -73.75 };
    const x = (lng) => ((lng - view.minLng) / (view.maxLng - view.minLng)) * canvas.width;
    const y = (lat) => ((view.maxLat - lat) / (view.maxLat - view.minLat)) * canvas.height;
    const w = x(view.minLng + 0.01);
    const h = y(view.maxLat - 0.01);
    const max = Math.log(Math.max(...zones.map((z) => z.trips), 2));

    const squares = zones.map((z) => {
      const square = { x: x(z.lng) - w / 2, y: y(z.lat) - h / 2, w, h, zone: z };
      ctx.fillStyle = `hsl(212 64% ${90 - (Math.log(z.trips) / max) * 70}%)`;
      ctx.fillRect(square.x, square.y, w, h);
      return square;
    });

    return (event) => {
      const box = canvas.getBoundingClientRect();
      const px = ((event.clientX - box.left) * canvas.width) / box.width;
      const py = ((event.clientY - box.top) * canvas.height) / box.height;
      const hit = squares.find((s) => px >= s.x && px < s.x + s.w && py >= s.y && py < s.y + s.h);
      return hit ? hit.zone : null;
    };
  }

  return { hourBars, heatmap, zoneMap };
})();
