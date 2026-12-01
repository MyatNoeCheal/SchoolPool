/* SchoolPool automatic presentation demo.
   Runs the existing simulated GPS route automatically so the presenter does not
   have to press "Move to next stop" repeatedly. It uses the real trip APIs. */

(function () {
  'use strict';

  let autoDemo = {
    running: false,
    gid: null,
    points: [],
    pointIndex: 0,
    timer: null,
    cancelled: false
  };

  function escDemo(v) {
    return typeof esc === 'function' ? esc(v) : String(v ?? '');
  }

  function stopAutoDemo(silent) {
    autoDemo.cancelled = true;
    autoDemo.running = false;
    if (autoDemo.timer) {
      clearTimeout(autoDemo.timer);
      autoDemo.timer = null;
    }
    if (!silent && typeof toast === 'function') toast('Automatic demo stopped.');
  }

  function phaseFor(index, total) {
    if (index <= 0) return { title: 'Ready to depart', detail: 'Driver is at home.' };
    if (index >= total - 1) return { title: 'Arriving at school', detail: 'The car has reached the school.' };
    return { title: 'Driving to pickup', detail: 'The simulated car is moving along the route.' };
  }

  function demoCard(gid) {
    const d = autoDemo;
    const active = d.running && d.gid === gid;
    const current = d.points[d.pointIndex];
    const pct = d.points.length ? Math.round((d.pointIndex / Math.max(1, d.points.length - 1)) * 100) : 0;
    const phase = phaseFor(d.pointIndex, d.points.length);

    return `
      <div class="auto-demo-card" id="auto_demo_${gid}">
        <div class="auto-demo-head">
          <div>
            <div class="auto-demo-kicker">PRESENTATION MODE</div>
            <b>Automatic trip demonstration</b>
          </div>
          <span class="auto-demo-live">${active ? '● RUNNING' : 'READY'}</span>
        </div>

        <div class="auto-demo-route">
          <div class="auto-demo-dot"></div>
          <div>
            <b>${escDemo(phase.title)}</b>
            <div class="mute">${escDemo(current?.label || phase.detail)}</div>
          </div>
        </div>

        <div class="auto-demo-progress">
          <div class="auto-demo-progress-fill" style="width:${pct}%"></div>
        </div>

        <div class="auto-demo-meta">
          <span>${pct}% complete</span>
          <span>${d.points.length ? d.pointIndex + 1 + ' / ' + d.points.length + ' route points' : 'Ready'}</span>
        </div>

        <div class="auto-demo-actions">
          ${active
            ? '<button class="d" onclick="window.stopSchoolPoolAutoDemo()">Stop demo</button>'
            : '<button class="p" onclick="window.startSchoolPoolAutoDemo(' + gid + ')">▶ Run automatic demo</button>'}
        </div>

        <div class="auto-demo-note">
          The route is simulated locally for presentations. No physical driving is required.
        </div>
      </div>`;
  }

  const originalTripPanelHtml = window.tripPanelHtml;

  window.tripPanelHtml = function (gid, tv) {
    const html = originalTripPanelHtml ? originalTripPanelHtml(gid, tv) : '';
    if (!tv || !tv.is_driver) return html;

    if (!tv.trip) {
      return html.replace(
        '</div>',
        '</div>' + demoCard(gid)
      );
    }

    if (tv.trip.status === 'en_route') {
      return html + demoCard(gid);
    }

    return html;
  };

  async function renderDemo(gid) {
    const box = document.getElementById('trip_' + gid);
    if (!box) return;
    try {
      const tv = await papi('trip_view', { group_id: gid }, true);
      box.innerHTML = tripPanelHtml(gid, tv);
      if (typeof updateTripMarker === 'function') updateTripMarker(tv);
    } catch (_) {}
  }

  async function postPoint(gid, point) {
    await papi('trip_location', {
      group_id: gid,
      lat: point.lat,
      lng: point.lng,
      acc: 8
    }, true);
  }

  async function animateLeg(gid, from, to, milliseconds) {
    const steps = 12;
    for (let i = 1; i <= steps; i++) {
      if (autoDemo.cancelled) return false;

      const t = i / steps;
      // Smoothstep makes the movement look more natural than a linear jump.
      const eased = t * t * (3 - 2 * t);

      const point = {
        lat: from.lat + (to.lat - from.lat) * eased,
        lng: from.lng + (to.lng - from.lng) * eased
      };

      await postPoint(gid, point);

      // Refresh the parent/driver view so the marker visibly moves.
      if (typeof refreshTrips === 'function') await refreshTrips();

      await new Promise(resolve => setTimeout(resolve, Math.max(180, milliseconds / steps)));
    }
    return true;
  }

  async function run(gid) {
    autoDemo.cancelled = false;
    autoDemo.running = true;
    autoDemo.gid = gid;

    try {
      // If there is no trip yet, start today's real trip first.
      const before = await papi('trip_view', { group_id: gid }, true);
      if (!before.trip) {
        await papi('trip_start', { group_id: gid });
        if (typeof stopSharing === 'function') stopSharing();
      }

      const route = await papi('trip_demo_points', { group_id: gid });
      if (!route.points || route.points.length < 2) {
        throw new Error('Demo route points are not available.');
      }

      autoDemo.points = route.points;
      autoDemo.pointIndex = 0;

      // Put the marker at the driver's home immediately.
      await postPoint(gid, route.points[0]);
      await renderDemo(gid);

      // Give the examiner a moment to see the starting state.
      await new Promise(resolve => setTimeout(resolve, 1200));

      for (let i = 1; i < route.points.length; i++) {
        if (autoDemo.cancelled) return;

        autoDemo.pointIndex = i;
        await renderDemo(gid);

        const from = route.points[i - 1];
        const to = route.points[i];

        const ok = await animateLeg(gid, from, to, 2600);
        if (!ok) return;

        await postPoint(gid, to);
        await renderDemo(gid);

        // Pause at each pickup/drop-off so the location label can be read.
        await new Promise(resolve => setTimeout(resolve, 1000));
      }

      if (!autoDemo.cancelled) {
        // Finish the actual trip after the simulated car reaches school.
        await papi('trip_end', { group_id: gid });
        if (typeof stopSharing === 'function') stopSharing();
        autoDemo.running = false;
        await renderDemo(gid);
        if (typeof toast === 'function') toast('Automatic SchoolPool demo completed.');
      }
    } catch (e) {
      console.error('SchoolPool automatic demo:', e);
      autoDemo.running = false;
      if (typeof toast === 'function') toast(e.message || 'Automatic demo failed.');
      await renderDemo(gid);
    } finally {
      if (autoDemo.running === false) {
        autoDemo.timer = null;
      }
    }
  }

  window.startSchoolPoolAutoDemo = function (gid) {
    if (autoDemo.running) stopAutoDemo(true);
    run(Number(gid));
  };

  window.stopSchoolPoolAutoDemo = function () {
    stopAutoDemo(false);
  };

  // Re-render the automatic-demo panel whenever the existing 5-second trip
  // refresh runs, while preserving the running state.
  const originalRefreshTrips = window.refreshTrips;
  if (originalRefreshTrips) {
    window.refreshTrips = async function () {
      await originalRefreshTrips();
      if (autoDemo.running && autoDemo.gid) {
        const box = document.getElementById('trip_' + autoDemo.gid);
        if (box) {
          const tv = await papi('trip_view', { group_id: autoDemo.gid }, true).catch(() => null);
          if (tv) {
            box.innerHTML = tripPanelHtml(autoDemo.gid, tv);
            if (typeof updateTripMarker === 'function') updateTripMarker(tv);
          }
        }
      }
    };
  }

  // Small presentation-focused styles are injected here so the feature does
  // not require changing the existing stylesheet.
  const css = document.createElement('style');
  css.textContent = `
    .auto-demo-card {
      margin-top: 12px;
      padding: 14px;
      border: 1px solid rgba(196,105,31,.28);
      border-radius: 16px;
      background: linear-gradient(135deg, rgba(196,105,31,.09), rgba(255,255,255,.02));
    }
    .auto-demo-head, .auto-demo-meta {
      display:flex;
      justify-content:space-between;
      align-items:center;
      gap:10px;
    }
    .auto-demo-kicker {
      font-size:10px;
      letter-spacing:.12em;
      font-weight:800;
      opacity:.7;
      margin-bottom:3px;
    }
    .auto-demo-live {
      font-size:11px;
      font-weight:800;
      white-space:nowrap;
    }
    .auto-demo-route {
      display:flex;
      gap:10px;
      align-items:center;
      margin:13px 0 10px;
    }
    .auto-demo-dot {
      width:10px;
      height:10px;
      border-radius:50%;
      background:var(--accent,#c4691f);
      box-shadow:0 0 0 6px rgba(196,105,31,.12);
      flex:0 0 auto;
    }
    .auto-demo-progress {
      height:7px;
      border-radius:999px;
      background:rgba(127,127,127,.16);
      overflow:hidden;
    }
    .auto-demo-progress-fill {
      height:100%;
      border-radius:inherit;
      background:var(--accent,#c4691f);
      transition:width .25s ease;
    }
    .auto-demo-meta {
      margin-top:6px;
      font-size:11px;
      opacity:.7;
    }
    .auto-demo-actions {
      margin-top:12px;
      display:flex;
      gap:8px;
    }
    .auto-demo-actions button {
      width:100%;
    }
    .auto-demo-note {
      margin-top:9px;
      font-size:11px;
      opacity:.65;
      line-height:1.45;
    }
  `;
  document.head.appendChild(css);
})();