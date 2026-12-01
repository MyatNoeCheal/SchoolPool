/* Shared school rides (parent side). Loaded after app.js. */
let srHomePt = null, srHomeMk = null;
let srHomeName = 'Home', srHomeSearchTimer = null;
let srTripMk = null, srTripWatch = null, srLastPost = 0, srActiveIds = [];

const srLabels = {
  student_id: 'child', school_no: 'school enrolment number', school_id: 'school', name: 'name',
  email: 'email', pass: 'password', lat: 'location on the map', lng: 'location on the map',
  group_id: 'group', monthly_cost: 'monthly running cost', school_start: 'school start time',
  pickup_time: 'pickup time', status: 'status', layer: 'document type', detail: 'reference number', day: 'date',
  request_id: 'request'
};
function friendly(m) {
  const f = /^Missing field: (\w+)/.exec(m);
  if (f) return 'Please fill in the ' + (srLabels[f[1]] || f[1].replace(/_/g, ' ')) + '.';
  if (/^Server error/.test(m)) return 'Something went wrong. Please try again.';
  return m;
}
async function papi(a, d, quiet) {
  const r = await fetch('parent_api.php?a=' + a, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Auth-Token': sessionStorage.getItem('tok') || '' }, body: JSON.stringify(d || {}) });
  const j = await readJson(r);
  if (r.status === 401) { handleUnauthorized(); throw new Error(j.error || 'Please log in again.'); }
  if (j.error) { if (!quiet) toast(friendly(j.error)); throw new Error(j.error); }
  return j;
}
const srMoney = n => Math.round(Number(n || 0)).toLocaleString() + ' kyat';
const srStatus = { confirmed: 'Coming', late: 'Running late', absent: 'Not today', 'no reply': 'No reply yet', waiting: 'Waiting' };
function dayLabel(day) { return new Date(day + 'T00:00').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }); }

// Keep exactly one home marker on the map
function setHomeMarker(ll) {
  if (srHomeMk) grp.removeLayer(srHomeMk);
  srHomeMk = L.marker(ll).addTo(grp).bindTooltip('Your home').openTooltip();
}

async function readAll() { await papi('notif_read'); sharedView(); }
async function openNotifications() {
  const notes = await papi('notifs');
  const content = notes.length ? notes.map(n => `<div class="log"><div>${esc(n.text)}</div><small class="mute">${esc(n.created)}${n.read_at ? '' : ' · New'}</small></div>`).join('') : '<p class="mute">No notifications yet.</p>';
  P(`<div class="card"><div class="row"><h2>Notifications</h2><button class="link" onclick="sharedView()">Back</button></div>${content}<button class="s" onclick="readAll()">Mark all as read</button></div>`);
  await papi('notif_read');
}
async function openMessagesInbox() {
  const groups = await papi('my_groups');
  P(`<div class="card"><div class="row"><h2>Messages</h2><button class="link" onclick="sharedView()">Back</button></div>${groups.length ? groups.map(g => `<div class="item"><b>${esc(g.driver)}</b><div class="mute">Shared ride · ${g.members.length} children</div><button class="p" onclick="groupMessagesView(${g.id})">Open messages</button></div>`).join('') : '<p class="mute">Join or start a shared ride to message its parents and driver.</p>'}</div>`);
}
window.openNotifications = openNotifications;
window.openMessagesInbox = openMessagesInbox;

// ---------- page ----------
const srH = t => `<h4 style="margin:14px 0 6px;font-size:14px;color:var(--mute)">${t}</h4>`;

// Shows a loading message, and the real error on the page if something fails
async function sharedView() {
  P('<div class="card"><p class="mute">Loading Shared rides…</p></div>');
  try { await loadSharedView(); }
  catch (e) {
    console.error('Shared rides:', e);
    P(`<div class="card"><h3>Shared rides could not load</h3><p class="mute">${esc(e.message)}</p>
       <p class="mute">Press F12 and check the Network tab for parent_api.php.</p>
       <button class="p" onclick="sharedView()">Try again</button></div>`);
  }
}

async function loadSharedView() {
  const [s, acct, notes, reqs] = await Promise.all([papi('setup'), api('verif_list'), papi('notifs'), papi('my_requests')]);
  const kids = s.children;
  const timesSet = kids.length > 0 && kids.every(c => c.school_start && c.pickup_time);
  const steps = [
    { done: acct.verified, text: 'Verify your phone and ID' },
    { done: !!s.home.lat, text: 'Save your home on the map' },
    { done: kids.length > 0, text: 'Get a child approved by the school' },
    { done: timesSet, text: 'Set school and pickup times' }
  ];
  const next = steps.find(x => !x.done);
  const ready = !next;
  const unread = notes.filter(n => !n.read_at);
  const safetyHtml = await childSafetyHtml(kids);

  P(`
    ${unread.length ? `<details class="card alert">
        <summary><b>${unread.length} new ${unread.length === 1 ? 'message' : 'messages'}</b></summary>
        <div>${unread.slice(0, 5).map(n => `<div class="log">${esc(n.text)}</div>`).join('')}
          <button class="link" onclick="readAll()">Mark all as read</button></div>
      </details>` : ''}
    <button class="link" onclick="openNotifications()">Notifications (${unread.length} unread)</button>

    <div class="card">
      <div class="row"><h2>Shared school rides</h2>
        <button class="link" onclick="toggleMap()" id="mapToggle">Hide map</button></div>
      ${next ? `<div class="share"><b>Next:</b> ${next.text}</div>` : '<div class="share">All set. Search your school above to see family cars, or check your rides below.</div>'}
      ${acct.can_drive ? '' : '<p class="mute" style="margin-top:8px">Want to drive and start your own car? Add your licence and vehicle in Verification.</p>'}
    </div>

    <details class="card" ${next ? 'open' : ''}>
      <summary><b>Setup</b></summary>
      <div>
        <p class="mute">Add your street or city, choose the matching place, or use your device location. The map will show your selection.</p>
        <label>Home location<input id="homeSearch" autocomplete="off" placeholder="Street name, neighborhood, or city" oninput="searchHomePlaces()"></label>
        <div id="homeResults" class="home-results"></div>
        <button class="s" onclick="locateHome()">Use my location</button>
        <p id="homeSelected" class="mute">${s.home.lat ? `Saved home: ${esc(s.home.name || 'Home')}` : 'No home location selected yet.'}</p>
        <button class="p" onclick="saveHome()">Save home</button>
        ${kids.length ? kids.map(c => `<div class="kid" style="display:block">
            <div><b>${esc(c.name)}</b> <span class="mute">${esc(c.school)}</span></div>
            <div class="row" style="margin-top:6px">
              <label style="flex:1">School starts<input type="time" id="st_${c.id}" value="${c.school_start}"></label>
              <label style="flex:1">Pickup at<input type="time" id="pt_${c.id}" value="${c.pickup_time}"></label>
            </div>
            <button class="s" onclick="saveTimes(${c.id})">Save times</button></div>`).join('')
          : '<div class="empty">No approved children yet. Add one on the Children tab.</div>'}
      </div>
    </details>

    ${reqs.length ? `<div class="card"><h3>Requests you sent</h3>${reqs.map(r => `<div class="kid">
        <span style="flex:1">${esc(r.child)} → car of ${esc(r.driver)} <span class="mute">waiting for reply</span></span>
        <button class="link" onclick="cancelRequest(${r.id})">Cancel</button></div>`).join('')}</div>` : ''}

    ${kids.length ? `<details class="card">
        <summary><b>Find a new group</b></summary>
        <div>
          <label>Your child<select id="gc">${kids.map(c => `<option value="${c.id}">${esc(c.name)}</option>`).join('')}</select></label>
          <button class="p" ${ready ? '' : 'disabled'} onclick="findPartners()">Find nearby families</button>
          ${ready ? '' : '<p class="weak">Finish setup first.</p>'}
          <div id="pr"></div>
        </div>
      </details>` : ''}

    <details class="card">
      <summary><b>Child safety</b> <span class="mute">seat, drop-off code, who may collect</span></summary>
      <div>${safetyHtml}</div>
    </details>

    <h3 style="margin:18px 0 4px">Your groups</h3>
    <div id="mg"></div>`);

  onClick = ll => { srHomePt = ll; srHomeName = 'Pinned map location'; setHomeMarker(ll); $('#homeSelected').textContent = 'Selected location on map'; };
  if (s.home.lat) { srHomePt = L.latLng(+s.home.lat, +s.home.lng); srHomeName = s.home.name || 'Home'; setHomeMarker([s.home.lat, s.home.lng]); map.setView([s.home.lat, s.home.lng], 15); }
  loadGroups();
  if (timer) clearInterval(timer);
  timer = setInterval(refreshTrips, 5000);
}

async function saveHome() {
  if (!srHomePt) return toast('Click the map to choose your home first.');
  await papi('home_save', { lat: srHomePt.lat, lng: srHomePt.lng, name: srHomeName });
  toast('Home saved'); sharedView();
}
async function searchHomePlaces() {
  clearTimeout(srHomeSearchTimer);
  const query = val('homeSearch').trim();
  if (query.length < 3) { $('#homeResults').innerHTML = ''; return; }
  srHomeSearchTimer = setTimeout(async () => {
    try {
      const url = 'https://nominatim.openstreetmap.org/search?format=jsonv2&limit=5&q=' + encodeURIComponent(query);
      const r = await fetch(url, { headers: { 'Accept-Language': 'en' } });
      const places = await r.json();
      if (val('homeSearch').trim() !== query) return;
      $('#homeResults').innerHTML = places.map((p, i) => `<button type="button" class="home-result" onclick="chooseHomePlace(${i})">${esc(p.display_name)}</button>`).join('') || '<div class="mute">No matching places found.</div>';
      window.srHomePlaces = places;
    } catch (e) { $('#homeResults').innerHTML = '<div class="mute">Could not search locations. You can choose directly on the map.</div>'; }
  }, 350);
}
function chooseHomePlace(i) {
  const p = window.srHomePlaces?.[i]; if (!p) return;
  srHomePt = L.latLng(+p.lat, +p.lon); srHomeName = p.display_name;
  setHomeMarker(srHomePt); map.setView(srHomePt, 16);
  $('#homeSearch').value = p.display_name; $('#homeResults').innerHTML = '';
  $('#homeSelected').textContent = 'Selected: ' + p.display_name;
}
function locateHome() {
  if (!navigator.geolocation) return toast('This device cannot provide your location. Search or click the map instead.');
  navigator.geolocation.getCurrentPosition(async p => {
    srHomePt = L.latLng(p.coords.latitude, p.coords.longitude); srHomeName = 'My current location';
    setHomeMarker(srHomePt); map.setView(srHomePt, 16); $('#homeSelected').textContent = 'Selected your current location.';
    try {
      const r = await fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${p.coords.latitude}&lon=${p.coords.longitude}`);
      const j = await r.json(); if (j.display_name) { srHomeName = j.display_name; $('#homeSelected').textContent = 'Selected: ' + j.display_name; }
    } catch (_) {}
  }, () => toast('Could not get your location. Search for your street or click the map.'), { enableHighAccuracy: true, timeout: 10000 });
}
async function saveTimes(id) {
  if (!val('st_' + id) || !val('pt_' + id)) return toast('Set both the school start and the pickup time.');
  await papi('child_schedule', { student_id: id, school_start: val('st_' + id), pickup_time: val('pt_' + id) });
  toast('Times saved'); sharedView();
}

// ---------- one family car, as other parents see it (used by "Find" and by the school search) ----------
function rideCardHtml(g, sid, onRequest) {
  const state = g.status === 'active' ? badge('Running', '') : badge('Forming', 'b');
  let action = '';
  if (g.mine) action = '<div class="mute" style="margin-top:6px">Your child is in this car.</div>';
  else if (g.request === 'pending') action = `<div style="margin-top:6px">${badge('Request sent', 'w')}</div>`;
  else if (g.seats_left < 1) action = '<div class="mute" style="margin-top:6px">No seats left.</div>';
  else if (!sid) action = '';
  else if (g.fits === false) action = `<div class="weak" style="margin-top:6px">${esc(g.warnings.join(' '))}</div>`;
  else if (g.fits === null) action = '<div class="mute" style="margin-top:6px">Save your home and your child\'s times to check if this car fits.</div>';
  else action = `${g.request === 'declined' ? '<p class="mute">Your earlier request was declined.</p>' : ''}
      <label>Message to the driver<textarea id="jm_${g.group_id}" maxlength="300" placeholder="Optional: introduce your family or ask a question"></textarea></label>
      <button class="p" onclick="${onRequest}(${g.group_id},${sid})">Request to join</button>`;
  return `<div class="item">
    <div class="row"><b>${esc(g.driver)}'s car</b>${g.verified ? badge('Verified driver') : badge('Driver not verified', 'w')}</div>
    <div class="mute">${state} Leaves ${esc(g.depart)} · ${g.children} child(ren) · ${g.seats_left} seat(s) left${g.km != null ? ' · ' + g.km + ' km from your home' : ''}</div>
    ${g.schools && g.schools.length ? `<div class="mute">Schools: ${g.schools.map(esc).join(', ')}</div>` : ''}
    ${!g.mine && g.seats_left > 0 ? `<div class="share">${srMoney(g.cost_per_child_after)} per child per month if your child joins</div>` : ''}
    ${action}</div>`;
}

// ---------- finding and joining ----------
async function findPartners() {
  const sid = val('gc');
  if (!sid) return toast('Add a child first (Children tab).');
  const [partners, open] = await Promise.all([papi('partners', { student_id: sid }), papi('groups_open', { student_id: sid })]);
  $('#pr').innerHTML = `
    <h3 style="margin-top:16px">Nearby children with matching times</h3>
    ${partners.map(x => `<div class="item">
      <div class="row"><b>${esc(x.name)}</b>${badge(x.km + ' km away', 'b')}</div>
      <div class="mute">${esc(x.school)} · school starts ${x.start}</div>
      <label>Monthly running cost (kyat)<input id="cost_${x.id}" type="number" min="1" placeholder="e.g. 90000"></label>
      <button class="p" onclick="createGroup(${sid},${x.id})">Start a group with this child</button>
    </div>`).join('') || '<div class="empty">No nearby children with matching times yet.</div>'}

    <h3 style="margin-top:20px">Family cars with a free seat</h3>
    ${open.map(g => rideCardHtml(g, sid, 'joinGroup')).join('') || '<div class="empty">No family cars with free seats yet.</div>'}`;
}

async function createGroup(sid, pid) {
  const cost = val('cost_' + pid);
  if (!(+cost > 0)) return toast('Enter the monthly running cost first.');
  try { await papi('group_create', { student_ids: [sid, pid], monthly_cost: cost }, true); }
  catch (e) {
    if (/verified licence and vehicle/i.test(e.message)) return toast('To start a car, get your licence and vehicle approved in Verification. You can still ask to join another family\'s car.');
    return toast(friendly(e.message));
  }
  toast('Group started. The other family must accept.');
  loadGroups();
}
async function joinGroup(gid, sid) {
  const box = document.getElementById('jm_' + gid);
  await papi('group_join', { group_id: gid, student_id: sid, message: box ? box.value.trim() : '' });
  toast('Request sent. The driver will reply in your notifications.');
  findPartners();
}
async function cancelRequest(id) {
  if (!confirm('Cancel this request?')) return;
  await papi('join_cancel', { request_id: id });
  toast('Request cancelled'); sharedView();
}
async function decideJoin(id, decision) {
  if (decision === 'decline' && !confirm('Decline this family?')) return;
  await papi('join_decide', { request_id: id, decision });
  toast(decision === 'approve' ? 'Child added to your car. The families have been told.' : 'Request declined');
  loadGroups();
}
async function accept(gid) { await papi('group_accept', { group_id: gid }); toast('Agreement accepted'); loadGroups(); }
async function leave(gid, sid) {
  if (!confirm('Leave this group? Active groups keep you for one month from the start date.')) return;
  await papi('group_leave', { group_id: gid, student_id: sid });
  toast('You left the group'); loadGroups();
}

// ---------- school search: family cars going to one school ----------
async function showSchoolRides(schoolId, studentId) {
  if (!U || U.role === 'admin' || !window.showPop) return;
  let r;
  try { r = await papi('school_rides', { school_id: schoolId, student_id: studentId || 0 }); } catch (e) { return; }
  const kids = r.children;
  const kid = kids.find(k => k.id === r.student_id);
  let head = '';
  if (!kids.length) head = `<div class="share">You have no approved child at ${esc(r.school.name)}. Add one on the Children tab to ask to join a car.</div>`;
  else {
    if (kids.length > 1) head += `<label>Your child<select onchange="showSchoolRides(${r.school.id}, this.value)">${kids.map(k => `<option value="${k.id}" ${k.id === r.student_id ? 'selected' : ''}>${esc(k.name)}</option>`).join('')}</select></label>`;
    if (!r.verified) head += '<p class="weak">Verify your phone and ID before asking to join a car.</p>';
    else if (kid && kid.in_group) head += `<p class="mute">${esc(kid.name)} is already in a car.</p>`;
    else if (kid && !kid.ready) head += '<p class="weak">Save your home and this child\'s times in Shared rides › Setup first.</p>';
  }
  const canAsk = kid && kid.ready && !kid.in_group && r.verified;
  const rides = r.rides.map(g => rideCardHtml(g, canAsk ? kid.id : 0, 'requestFromSearch')).join('')
    || '<div class="empty">No family cars go to this school yet. A parent who drives can start one from Shared rides.</div>';
  showPop(`Family cars to ${esc(r.school.name)}`, `${head}<p class="mute">Ask to join a car. The driving parent decides, and you will get a notification.</p>${rides}`);
  window.srSearchSchool = r.school.id;
}
async function requestFromSearch(gid, sid) {
  const box = document.getElementById('jm_' + gid);
  await papi('group_join', { group_id: gid, student_id: sid, message: box ? box.value.trim() : '' });
  toast('Request sent. The driver will reply in your notifications.');
  showSchoolRides(window.srSearchSchool, sid);
  if (cur === 'shared') sharedView();
}
window.showSchoolRides = showSchoolRides;

// ---------- daily status ----------
async function confirmDay(gid, sid, status, lateMin) {
  await papi('confirm_day', { group_id: gid, student_id: sid, status, late_min: lateMin });
  toast('Saved'); loadGroups();
}
async function late(gid, sid) {
  const m = prompt('How many minutes late?', '5');
  if (m) confirmDay(gid, sid, 'late', +m);
}
async function volunteer(gid) {
  await papi('driver_join', { group_id: gid });
  toast('You are on the driver list for this group'); loadGroups();
}
async function cantDrive(gid, day) {
  if (!confirm('Ask another family to take this day?')) return;
  const r = await papi('rota_absent', { group_id: gid, day });
  toast(r.driver_id ? 'Another family is covering this day' : 'Nobody is covering yet. Families have been told.');
  loadGroups();
}

function todayHtml(g, t, mine) {
  const line = t.members.map(m => `${esc(m.name)}: ${esc(srStatus[m.status] || m.status)}`).join(' · ');
  const btns = mine.map(m => `<div class="kid">
      <span style="flex:1">${esc(m.name)}</span>
      <button class="s" onclick="confirmDay(${g.id},${m.id},'confirmed')">Coming</button>
      <button class="s" onclick="late(${g.id},${m.id})">Late</button>
      <button class="d" onclick="confirmDay(${g.id},${m.id},'absent')">Not today</button></div>`).join('');
  return `<p class="mute">${line || 'No children yet.'}</p>${btns}`;
}

function rotaHtml(g, r) {
  const rows = r.slice(0, 5).map(x => {
    const isMe = String(x.driver_id) === String(U.id);
    return `<div class="kid">
      <span style="flex:1">${esc(dayLabel(x.day))} · ${x.driver ? esc(x.driver) : '<span class="weak">Not covered</span>'}</span>
      ${isMe ? `<button class="link" onclick="cantDrive(${g.id},'${x.day}')">I can't drive</button>` : ''}</div>`;
  }).join('') || '<div class="empty">No school days scheduled yet.</div>';
  return `${rows}<button class="s" onclick="volunteer(${g.id})">I can drive for this group</button>`;
}

// ---------- live trip ----------
function tripPanelHtml(gid, tv) {
  const t = tv.trip;
  const label = { waiting: 'Waiting', onboard: 'On the car', arrived: 'At school' };
  const tone = { waiting: 'w', onboard: 'b', arrived: '' };
  let head;
  if (!t) head = '<div class="mute">The ride has not started today.</div>';
  else if (t.status === 'completed') head = `<div><b>Ride finished</b> · started ${t.started}</div>`;
  else {
    let loc = '<div class="mute">Waiting for the first location.</div>';
    if (tv.location) {
      const age = tv.location.age;
      loc = age > 120
        ? `<div class="weak">Last location ${Math.round(age / 60)} min ago. Check with the driver.</div>`
        : `<div class="live">● Live · updated ${age < 10 ? 'just now' : age + ' s ago'}</div>`;
    }
    head = `<div><b>Ride in progress</b> · started ${t.started}</div>${loc}`;
  }
  const rows = tv.children.map(c => `<div class="kid">
      <span style="flex:1"><b>${esc(c.name)}</b> <span class="mute">${seatLabel(c.seat)}</span>${c.guardians && c.guardians.length ? `<br><span class="mute">Collected by: ${c.guardians.map(esc).join(', ')}</span>` : ''}</span>
      ${badge(label[c.state], tone[c.state])}
      ${c.boarded ? `<span class="mute">on ${c.boarded}</span>` : ''}${c.dropped ? `<span class="mute">at ${c.dropped}</span>` : ''}</div>`).join('');
  let actions = '';
  if (tv.is_driver && t && t.status === 'en_route') {
    actions = tv.children.map(c => `<div class="kid">
        <span style="flex:1">${esc(c.name)}</span>
        ${c.state === 'waiting' ? `<button class="s" onclick="checkin(${gid},${c.id},'boarded')">Got on</button>` : ''}
        ${c.state === 'onboard' ? `<button class="s" onclick="dropOff(${gid},${c.id})">At school</button>` : ''}
      </div>`).join('') + `<button class="d" onclick="endTrip(${gid})">End ride</button>`;
  }
  const start = tv.is_driver && !t ? `<button class="p" onclick="startTrip(${gid})">Start today's ride</button>` : '';
  return `<div class="share" style="margin-top:10px">${head}</div>${demoGpsPanel(gid, tv)}${rows}${actions}${start}`;
}

// ---------- demo GPS simulator ----------
let srDemo = { enabled: false, points: [], index: 0, gid: null, timer: null };

function demoGpsPanel(gid, tv) {
  if (!tv.is_driver || !tv.trip || tv.trip.status !== 'en_route') return '';
  const label = srDemo.enabled ? (srDemo.points[srDemo.index]?.label || 'Simulated location') : 'Real GPS';
  return `
    <div class="demo-gps">
      <div class="row">
        <div><b>Demo GPS</b><div class="mute">Use simulated movement for presentations</div></div>
        <span class="badge b">${srDemo.enabled ? 'SIMULATION ON' : 'OFF'}</span>
      </div>
      <div class="demo-gps-current">📍 ${esc(label)}</div>
      <div class="demo-gps-actions">
        <button class="s" onclick="enableDemoGps(${gid})">${srDemo.enabled ? 'Reset' : 'Start simulation'}</button>
        ${srDemo.enabled ? `
          <button class="p" onclick="demoGpsNext(${gid})" ${srDemo.index >= srDemo.points.length - 1 ? 'disabled' : ''}>Move to next stop</button>
          <button class="link" onclick="disableDemoGps()">Use real GPS</button>
        ` : ''}
      </div>
      <div class="demo-gps-note">Presentation mode only. No physical travel is required.</div>
    </div>`;
}

async function enableDemoGps(gid) {
  stopSharing();
  const data = await papi('trip_demo_points', { group_id: gid });
  if (!data.points || data.points.length < 2) return toast('Demo route points are not available.');
  srDemo = { enabled: true, points: data.points, index: 0, gid, timer: null };
  await postDemoGps();
  refreshTrips();
  toast('Demo GPS started at your home.');
}

async function postDemoGps() {
  if (!srDemo.enabled || !srDemo.points[srDemo.index]) return;
  const p = srDemo.points[srDemo.index];
  await papi('trip_location', { group_id: srDemo.gid, lat: p.lat, lng: p.lng, acc: 8 }, true);
}

async function demoGpsNext(gid) {
  if (!srDemo.enabled || srDemo.gid !== gid) return;
  if (srDemo.index >= srDemo.points.length - 1) return toast('Demo route is complete.');
  srDemo.index++;
  await postDemoGps();
  refreshTrips();
  toast('Simulated location: ' + srDemo.points[srDemo.index].label);
}

function disableDemoGps() {
  srDemo = { enabled: false, points: [], index: 0, gid: null, timer: null };
  refreshTrips();
  toast('Real GPS mode selected.');
}

function updateTripMarker(tv) {
  if (srTripMk) { grp.removeLayer(srTripMk); srTripMk = null; }
  if (tv.location && tv.trip && tv.trip.status === 'en_route') {
    srTripMk = L.circleMarker([tv.location.lat, tv.location.lng], { radius: 9, color: '#fff', weight: 3, fillColor: '#c4691f', fillOpacity: 1 })
      .addTo(grp).bindTooltip('The car' + (tv.driver ? ': ' + tv.driver : ''));
  }
}

async function refreshTrips() {
  for (const gid of srActiveIds) {
    const el = document.getElementById('trip_' + gid);
    if (!el) continue;
    try {
      const tv = await papi('trip_view', { group_id: gid }, true);
      el.innerHTML = tripPanelHtml(gid, tv);
      updateTripMarker(tv);
      if (tv.is_driver && tv.trip && tv.trip.status === 'en_route') startSharing(gid);
    } catch (e) { /* keep the last view */ }
  }
}

// The driver's phone shares its position about every 5 seconds
function startSharing(gid) {
  if (srDemo.enabled && srDemo.gid === gid) return;
  if (srTripWatch !== null) return;
  if (!navigator.geolocation) { toast('This device cannot share location. Use the buttons to log each child.'); return; }
  srTripWatch = navigator.geolocation.watchPosition(p => {
    if (Date.now() - srLastPost < 5000) return;
    srLastPost = Date.now();
    papi('trip_location', { group_id: gid, lat: p.coords.latitude, lng: p.coords.longitude, acc: p.coords.accuracy }, true).catch(() => {});
  }, () => toast('Location is off. Families will see the last check-in instead.'),
  { enableHighAccuracy: true, maximumAge: 5000, timeout: 20000 });
}
function stopSharing() {
  if (srTripWatch !== null) { navigator.geolocation.clearWatch(srTripWatch); srTripWatch = null; }
}

async function startTrip(gid) {
  await papi('trip_start', { group_id: gid });
  toast('Ride started. Your location is shared with the families.');
  startSharing(gid); loadGroups();
}
async function checkin(gid, sid, kind, code) {
  await papi('trip_checkin', { group_id: gid, student_id: sid, kind, code: code || '' });
  toast(kind === 'boarded' ? 'Logged: got on the car' : 'Logged: arrived at school');
  refreshTrips();
}
async function endTrip(gid) {
  if (!confirm('End today\'s ride? Families will be told it has finished.')) return;
  await papi('trip_end', { group_id: gid });
  stopSharing(); toast('Ride finished'); loadGroups();
}

// ---------- group cards ----------
function requestsHtml(g) {
  if (!g.requests || !g.requests.length) return '';
  return `<div style="margin-top:10px"><b>Families asking to join</b>${g.requests.map(r => `<div class="share" style="margin-top:8px">
      <div><b>${esc(r.parent)}</b> with ${esc(r.child)} <span class="mute">(${esc(r.school)})</span></div>
      ${r.message ? `<div class="mute">“${esc(r.message)}”</div>` : ''}
      <div class="row"><button class="p" onclick="decideJoin(${r.id},'approve')" ${g.seats_left < 1 ? 'disabled' : ''}>Approve</button>
        <button class="d" onclick="decideJoin(${r.id},'decline')">Decline</button></div></div>`).join('')}
      ${g.seats_left < 1 ? '<p class="weak">Your car is full. Decline, or wait for a seat to free up.</p>' : ''}</div>`;
}

function groupCard(g, mine, extra) {
  const active = g.status === 'active';
  const needAccept = mine.some(m => !m.accepted);
  const accepted = g.members.filter(m => m.accepted).length;
  const members = g.members.map(m => `<div class="kid">
      <span class="${m.mine ? 'b' : ''}"><b>${esc(m.name)}</b></span>
      <span class="mute">pickup ${m.pickup} · school ${m.start}</span>
      ${m.accepted ? '' : badge('pending', 'w')}</div>`).join('');
  const leaveBtns = mine.map(m => `<button class="link" onclick="leave(${g.id},${m.id})">Leave with ${esc(m.name)}</button>`).join(' ');
  return `<div class="item">
    <div class="row"><b>${active ? 'Active' : 'Waiting for families'}${g.is_driver ? ' · you drive' : ''}</b>${badge(srMoney(g.monthly_cost) + ' / month', active ? '' : 'w')}</div>
    <div class="mute">Your share ${srMoney(g.my_share)} / month · ${accepted} of ${g.members.length} children accepted · ${g.seats_left} seat(s) free</div>
    ${needAccept ? `<button class="p" onclick="accept(${g.id})">Accept agreement</button>` : ''}
    ${requestsHtml(g)}
    <details class="box"><summary>Details</summary>
      <div>${members}${extra}${leaveBtns ? `<div style="margin-top:10px">${leaveBtns}</div>` : ''}</div>
    </details>
  </div>`;
}

async function loadGroups() {
  const gs = await papi('my_groups');
  srActiveIds = [];
  if (!gs.length) { $('#mg').innerHTML = '<div class="empty">No groups yet. Search your school above, or use "Find a new group".</div>'; return; }
  const html = await Promise.all(gs.map(async g => {
    const mine = g.members.filter(m => m.mine);
    let extra = '';
    if (g.status === 'active') {
      srActiveIds.push(g.id);
      const [t, r, tv] = await Promise.all([papi('today', { group_id: g.id }), papi('rota_list', { group_id: g.id }), papi('trip_view', { group_id: g.id })]);
      extra = srH('Today') + todayHtml(g, t, mine) + `<div id="trip_${g.id}">${tripPanelHtml(g.id, tv)}</div>` + srH('Driver rota') + rotaHtml(g, r);
      updateTripMarker(tv);
      if (tv.is_driver && tv.trip && tv.trip.status === 'en_route') startSharing(g.id);
    }
    return groupCard(g, mine, extra);
  }));
  const el = $('#mg'); if (el) el.innerHTML = html.join('');
}

// Show or hide the map column so the rides can use the whole screen
function toggleMap() {
  const shell = document.querySelector('.shell');
  if (!shell) return;
  shell.classList.toggle('nomap');
  const hidden = shell.classList.contains('nomap');
  const btn = document.getElementById('mapToggle');
  if (btn) btn.textContent = hidden ? 'Show map' : 'Hide map';
  setTimeout(() => { if (map) map.invalidateSize(); }, 50);
}

// ---------- child safety ----------
function seatLabel(v) { return { booster: 'Booster seat', child_seat: 'Child seat' }[v] || ''; }

// The driver asks the adult collecting the child for the code, then types it in
function dropOff(gid, sid) {
  const code = prompt('Enter the drop-off code from the adult collecting the child');
  if (code) checkin(gid, sid, 'dropped', code.trim());
}

async function childSafetyHtml(kids) {
  if (!kids.length) return '<div class="empty">No approved children yet.</div>';
  const parts = await Promise.all(kids.map(async c => {
    const gs = await papi('guardians', { student_id: c.id });
    return `<div class="kid" style="display:block">
      <div><b>${esc(c.name)}</b></div>
      <label>Seat<select id="seat_${c.id}">${[['none', 'No seat needed'], ['booster', 'Booster seat'], ['child_seat', 'Child seat']].map(([v, l]) => `<option value="${v}" ${c.seat_need === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
      <button class="s" onclick="saveSeat(${c.id})">Save seat</button>
      <div class="mute" style="margin-top:10px">Drop-off code (give it only to the adult who collects your child):
        <b id="code_${c.id}">hidden</b></div>
      <button class="s" onclick="showCode(${c.id})">Show code</button>
      <button class="s" onclick="openGroupMessagesForChild(${c.id})">Messages with driver / parents</button>
      <div style="margin-top:10px"><b>Who may collect ${esc(c.name)}</b></div>
      ${gs.map(g => `<div class="kid"><span style="flex:1">${esc(g.name)} <span class="mute">${esc(g.phone || '')}</span></span>
        <button class="link" onclick="delGuardian(${g.id})">Remove</button></div>`).join('') || '<div class="mute">No one added yet.</div>'}
      <label>Name<input id="gn_${c.id}"></label>
      <label>Phone<input id="gp_${c.id}"></label>
      <button class="s" onclick="addGuardian(${c.id})">Add person</button>
    </div>`;
  }));
  return parts.join('');
}
async function saveSeat(id) {
  await papi('child_settings', { student_id: id, seat_need: val('seat_' + id) });
  toast('Seat saved');
}
async function showCode(id) {
  const r = await papi('drop_code', { student_id: id });
  const el = document.getElementById('code_' + id);
  if (el) el.textContent = r.drop_code;
}
async function openGroupMessagesForChild(studentId) {
  const gs = await papi('my_groups');
  const g = gs.find(x => x.members.some(m => String(m.id) === String(studentId)));
  if (!g) return toast('Join a shared ride before messaging its parents or driver.');
  await groupMessagesView(g.id);
}
async function groupMessagesView(gid) {
  const rows = await papi('group_messages', { group_id: gid });
  P(`<div class="card"><div class="row"><h2>Ride messages</h2><button class="link" onclick="sharedView()">Back</button></div><div id="thread_${gid}">${rows.reverse().map(m => `<div class="log"><b>${esc(m.sender)}</b> <small class="mute">${esc(m.created)}</small><div>${esc(m.message)}</div></div>`).join('') || '<p class="mute">No messages yet.</p>'}</div><label>Message<textarea id="msg_${gid}" maxlength="1000" placeholder="Message the other parent(s) and driver"></textarea></label><button class="p" onclick="sendGroupMessage(${gid})">Send message</button></div>`);
}
async function sendGroupMessage(gid) {
  const message = val('msg_' + gid).trim(); if (!message) return toast('Write a message first.');
  await papi('group_message_send', { group_id: gid, message }); toast('Message sent'); groupMessagesView(gid);
}
async function addGuardian(id) {
  const name = val('gn_' + id).trim();
  if (!name) return toast('Enter the name of the person.');
  await papi('guardian_add', { student_id: id, name, phone: val('gp_' + id) });
  toast('Person added'); sharedView();
}
async function delGuardian(gid) {
  if (!confirm('Remove this person from the list?')) return;
  await papi('guardian_del', { id: gid });
  sharedView();
}