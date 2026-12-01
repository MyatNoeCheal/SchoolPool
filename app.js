const $=s=>document.querySelector(s),esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let U,map,grp,onClick=null,timer=null,watch=null,schools=[],cur='',pickup=null,pickMk=null,draft={origin:null,stops:[]},lastPost=0,fitted=false;
// Families have one account type ('parent'). Driving is unlocked in Verification (licence + vehicle).
const TABS={parent:[['shared','Shared rides'],['students','Children'],['trust','Trusted contacts'],['verify','Verification']],
 rider:[['shared','Shared rides'],['students','Children'],['trust','Trusted contacts'],['verify','Verification']],
 driver:[['shared','Shared rides'],['students','Children'],['trust','Trusted contacts'],['verify','Verification']],
 admin:[['review','Review queue']]};
function toast(m){const t=$('#toast');t.textContent=m;t.classList.add('on');clearTimeout(t._t);t._t=setTimeout(()=>t.classList.remove('on'),3800)}
let authExpired=false;
function handleUnauthorized(){if(authExpired)return;const hadToken=!!sessionStorage.getItem('tok');authExpired=true;sessionStorage.removeItem('tok');clearInterval(timer);if(watch!==null&&navigator.geolocation)navigator.geolocation.clearWatch(watch);watch=null;authView();if(hadToken)toast('Your session expired. Please log in again.')}
// Reads JSON safely: a PHP warning or an HTML error page becomes a readable message instead of a crash.
async function readJson(r){const txt=await r.text();try{return JSON.parse(txt)}catch(e){console.error('Non-JSON response:',txt);return {error:'Server error: the server sent an unexpected reply.'}}}
async function api(a,d){const r=await fetch('api.php?a='+a,{method:'POST',headers:{'Content-Type':'application/json','X-Auth-Token':sessionStorage.getItem('tok')||''},body:JSON.stringify(d||{})});const j=await readJson(r);if(r.status===401){handleUnauthorized();if(a==='me')return {user:null};throw new Error(j.error||'Please log in again.')}if(j.error){toast(friendly(j.error));throw new Error(j.error)}return j}
const val=id=>$('#'+id).value;
async function boot(){const sp=new URLSearchParams(location.search);if(sp.get('share'))return shareView(sp.get('share'));
 U=(await api('me')).user;if(!U)return authView();schools=await api('schools');shell()}
function authView(){$('#app').innerHTML=`<div class="auth card"><h2>SchoolPool</h2><p class="mute">Share the school run with nearby families and split the car cost.</p>
<label>Email<input id="em" type="email" autocomplete="email"></label><label>Password<input id="pw" type="password" autocomplete="current-password"></label>
<button class="p" onclick="login()">Log in</button><hr>
<h3>New here?</h3><p class="mute">One account for your family. If you will also drive, add your licence and vehicle later in Verification.</p>
<label>Your name<input id="nm"></label><label>Phone<input id="ph"></label>
<button class="s" onclick="signup()">Create account</button><p class="mute">Demo: parent@demo.test / driver@demo.test / admin@demo.test, password demo1234</p></div>`}
async function login(){const r=await api('login',{email:val('em'),pass:val('pw')});sessionStorage.setItem('tok',r.token);authExpired=false;boot()}
async function signup(){const r=await api('register',{email:val('em'),pass:val('pw'),name:val('nm'),phone:val('ph')});sessionStorage.setItem('tok',r.token);authExpired=false;boot()}
async function logout(){stopWatch();await api('logout');sessionStorage.removeItem('tok');location.href='landing.php'}
const SVG=p=>`<svg class="ico" viewBox="0 0 24 24" aria-hidden="true">${p}</svg>`;
const ICON={
 shared:SVG('<circle cx="9" cy="8" r="3"/><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6"/><path d="M16 11a3 3 0 1 0 0-6"/><path d="M17.5 14.2c2 .7 3.5 2.6 3.5 5.8"/>'),
 drive:SVG('<path d="M5 15l1.6-5.2A2 2 0 0 1 8.5 8.4h7a2 2 0 0 1 1.9 1.4L19 15"/><rect x="3" y="15" width="18" height="4" rx="1.5"/><circle cx="7.5" cy="17" r=".6"/><circle cx="16.5" cy="17" r=".6"/>'),
 students:SVG('<path d="M3 9l9-5 9 5-9 5z"/><path d="M7 11.5V16c2.5 2 7.5 2 10 0v-4.5"/>'),
 trust:SVG('<path d="M12 3l7 3v5c0 4.5-3 8-7 10-4-2-7-5.5-7-10V6l7-3z"/><path d="M9 12l2 2 4-4"/>'),
 verify:SVG('<circle cx="12" cy="12" r="9"/><path d="M8 12l3 3 5-6"/>'),
 review:SVG('<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 3h6v3H9z"/><path d="M9 12h6M9 16h4"/>'),
 bell:SVG('<path d="M6 16v-5a6 6 0 0 1 12 0v5l2 2H4z"/><path d="M10 21h4"/>'),
 msg:SVG('<path d="M4 5h16v11H9l-5 4z"/>'),
 out:SVG('<path d="M15 4h4v16h-4"/><path d="M10 8l-4 4 4 4"/><path d="M6 12h10"/>')
};
function shell(){const tabs=TABS[U.role]||TABS.parent;
 $('#app').innerHTML=`<div class="shell"><header>
  <h1><span class="mark">SP</span><span>SchoolPool<span class="who">${esc(U.name)}</span></span></h1>
  <nav>${tabs.map(t=>`<button data-t="${t[0]}" title="${t[1]}">${ICON[t[0]]||''}<span>${t[1]}</span></button>`).join('')}</nav>
  <button class="s" onclick="logout()" title="Log out">${ICON.out}<span>Log out</span></button></header>
  <div class="workspace"><div class="top-actions">
   <button class="icon-btn" title="Notifications" aria-label="Notifications" onclick="openNotifications()">${ICON.bell}</button>
   <button class="icon-btn" title="Messages" aria-label="Messages" onclick="openMessagesInbox()">${ICON.msg}</button></div>
  <div id="panel"></div></div><div id="map"></div></div>`;
 initMap();document.querySelectorAll('nav button').forEach(b=>b.onclick=()=>go(b.dataset.t));go(tabs[0][0])}
function initMap(){map=L.map('map').setView([16.81,96.15],12);L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{attribution:'© OpenStreetMap'}).addTo(map);grp=L.layerGroup().addTo(map);map.on('click',e=>onClick&&onClick(e.latlng))}
function go(t){cur=t;clearInterval(timer);if(window.City3D)City3D.hide();onClick=null;grp.clearLayers();fitted=false;document.querySelectorAll('nav button').forEach(b=>b.classList.toggle('on',b.dataset.t===t));$('#panel').innerHTML='';window[t+'View']()}
const P=h=>$('#panel').innerHTML=h;
const badge=(t,c='')=>`<span class="badge ${c}">${esc(t)}</span>`;
const schoolOpts=()=>schools.map(s=>`<option value="${s.id}">${esc(s.name)}</option>`).join('');
const mk=(ll,c,t)=>L.circleMarker(ll,{radius:8,color:'#fff',weight:2,fillColor:c,fillOpacity:1}).bindTooltip(t).addTo(grp);
function driveView(){P(`<div class="card"><h2>Offer to drive</h2><p>Use the Shared rides page to find families and start a group. To drive, get your licence and vehicle approved in Verification.</p><button class="p" onclick="go('verify')">Complete driver verification</button><button class="s" onclick="go('shared')">Find families / manage groups</button></div>`)}

// ---------- verification ----------
const LAYERS={phone:['Phone number','+95 9 …'],id:['Government ID number','ID / NRC number'],license:['Driving licence','Licence number'],vehicle:['Vehicle registration','Registration / blue-book number']};
async function verifyView(){const r=await api('verif_list');const need=['phone','id','license','vehicle'];const st=Object.fromEntries(r.layers.map(l=>[l.layer,l.status]));const ex=await api('expiring');const today=new Date().toISOString().slice(0,10);
 const status=U.suspended?'<span class="weak">Your account is suspended pending review. You cannot join or drive until an admin reactivates it.</span>'
  :r.verified?(r.can_drive?'Verified, including driving.':'Verified to join rides. Add your licence and vehicle only if you will drive.')
  :'Verify your phone and ID to join rides.';
 P(`<div class="card"><h2>Verification</h2><p class="mute">${status}</p>
 ${ex.map(x=>`<p class="weak">⚠ ${esc(LAYERS[x.layer][0])} ${x.days<0?'expired on '+esc(x.expires)+'. Upload a new one.':'expires in '+x.days+' day(s).'}</p>`).join('')}
 ${need.map(l=>`<div class="card" style="margin-top:8px"><div class="row"><h3>${LAYERS[l][0]}</h3>${badge(st[l]||'not submitted',st[l]==='approved'?'':'w')}</div>
 ${l==='license'||l==='vehicle'?'<p class="mute">Only needed if you will drive.</p>':''}
 <input id="v_${l}" placeholder="${LAYERS[l][1]}">
 ${l==='phone'?`<button class="s" onclick="vsub('${l}')">Submit for review</button>`:`<label>Photo or PDF of the document (max 5 MB)<input id="f_${l}" type="file" accept=".jpg,.jpeg,.png,.pdf"></label><label>Expiry date on the document<input id="e_${l}" type="date" min="${today}"></label><button class="p" onclick="vup('${l}')">Upload for review</button>`}</div>`).join('')}</div>
 <div class="card"><h3>Vehicle details</h3><p class="mute">Only needed if you will drive.</p>${['make','model','plate','color','year','seats'].map(f=>`<label>${f==='seats'?'Total seats (incl. driver)':f}<input id="c_${f}" value="${esc(r.vehicle?.[f]??'')}"></label>`).join('')}<button class="p" onclick="vsave()">Save vehicle</button></div>`)}
async function vup(l){const f=$('#f_'+l).files[0];if(!f)return toast('Choose a file first.');const fd=new FormData();fd.append('layer',l);fd.append('doc',f);fd.append('expires',val('e_'+l));fd.append('detail',val('v_'+l));
 const r=await fetch('api.php?a=verif_upload',{method:'POST',headers:{'X-Auth-Token':sessionStorage.getItem('tok')||''},body:fd});const j=await readJson(r);if(j.error)return toast(friendly(j.error));toast('Uploaded for review');verifyView()}
async function vsub(l){await api('verif_submit',{layer:l,detail:val('v_'+l)});toast('Submitted for review');verifyView()}
async function vsave(){const d={};['make','model','plate','color','year','seats'].forEach(f=>d[f]=val('c_'+f));await api('vehicle_save',d);toast('Vehicle saved');verifyView()}

// ---------- parent: children ----------
async function studentsView(){const s=await api('students');
 P(`<div class="card"><h2>Children</h2>${s.map(x=>`<div class="row" style="margin:6px 0"><span>${esc(x.name)} <span class="mute">${esc(x.school)}, ${esc(x.grade)}</span></span>${badge(x.status,x.status==='approved'?'':'w')}</div>`).join('')||'<p class="mute">Add your child to start.</p>'}</div>
 <div class="card"><h3>Add a child</h3><label>Name<input id="sn"></label><label>Grade<input id="sg"></label><label>School<select id="ss">${schoolOpts()}</select></label><label>School enrolment number<input id="sno"></label><button class="p" onclick="sadd()">Submit for verification</button></div>`)}
async function sadd(){const r=await api('student_add',{name:val('sn'),grade:val('sg'),school_id:val('ss'),school_no:val('sno')});toast(r.auto_approved?'Approved: found on the school roster.':'Sent to the school for approval.');studentsView()}

// ---------- legacy: find & book a published schedule (not in the menu) ----------
function findView(){P(`<div class="card"><h2>Find a monthly ride</h2><p class="mute">Choose the school, then click the map to mark where your child gets picked up.</p><label>School<select id="fs">${schoolOpts()}</select></label><button class="p" onclick="search()">Match routes</button></div><div id="res"></div><div id="detail"></div>`);
 pickup=null;onClick=ll=>{pickup=ll;pickMk&&grp.removeLayer(pickMk);pickMk=L.marker(ll).addTo(grp).bindTooltip('Pickup point').openTooltip()};
 $('#fs').onchange=()=>{const s=schools.find(x=>x.id==val('fs'));map.setView([s.lat,s.lng],13)};$('#fs').onchange()}
async function search(){const d={school_id:val('fs')};if(pickup){d.lat=pickup.lat;d.lng=pickup.lng}
 const r=await api('search',d);grp.clearLayers();pickup&&(pickMk=L.marker(pickup).addTo(grp));const cols=['#2f9e63','#5b73c7','#f08a3c','#a35bc7'];
 r.forEach((x,i)=>{L.polyline(x.route,{color:cols[i%4],weight:4,opacity:.8}).addTo(grp).bindTooltip(x.driver);x.stops.forEach(s=>mk([s.lat,s.lng],'#f08a3c',s.name))});
 $('#res').innerHTML=r.map(x=>`<div class="card" style="margin-top:10px"><div class="row"><h3>${esc(x.driver)} ${x.verified?badge('Verified'):badge('Unverified','w')}</h3><b>${Number(x.price).toLocaleString()}/mo</b></div>
 <div class="mute">${esc(x.days)} · depart ${x.depart} · ${x.seats_left} seat(s) left · min ${x.commit_months} month(s) · ★ ${x.rating.avg??'new'} (${x.rating.n})</div>${x.why.map(w=>badge(w,'b')).join('')}
 <div class="row"><button class="s" onclick="inspect(${x.driver_id})">Inspect driver</button><button class="p" onclick='bookForm(${JSON.stringify({id:x.id,stops:x.stops,c:x.commit_months})})'>Book monthly</button></div></div>`).join('')||'<div class="card mute">No matching routes with open seats yet.</div>';
 $('#detail').innerHTML=''}
async function inspect(id){const p=await api('driver_profile',{id});const v=p.vehicle;
 $('#detail').innerHTML=`<div class="card" style="margin-top:10px"><h2>${esc(p.driver.name)}</h2><div>${p.layers.map(l=>badge(LAYERS[l][0]+' ✓')).join('')||badge('No verified layers','w')}</div>
 <div class="kv" style="margin-top:8px"><b>Vehicle</b><span>${v?esc(`${v.color} ${v.make} ${v.model} ${v.year}, plate ${v.plate}, ${v.seats} seats`):'Not added'}</span><b>Consistency</b><span>${p.consistency.completed} of ~${p.consistency.expected} expected runs in 30 days (${p.consistency.pct}%)</span><b>Rating</b><span>★ ${p.rating.avg??'no ratings'} from ${p.rating.n} parent(s)</span><b>Member since</b><span>${esc(p.driver.created.slice(0,10))}</span></div>
 ${p.reviews.map(r=>`<div class="log">★${r.stars} ${esc(r.comment)}</div>`).join('')}</div>`;$('#detail').scrollIntoView({behavior:'smooth'})}
async function bookForm(s){const st=(await api('students')).filter(x=>x.status==='approved');if(!st.length)return toast('You need an approved child first (Children tab).');
 const t=new Date().toISOString().slice(0,10);
 $('#detail').innerHTML=`<div class="card" style="margin-top:10px"><h2>Monthly agreement</h2><label>Child<select id="bs">${st.map(x=>`<option value="${x.id}">${esc(x.name)}</option>`).join('')}</select></label>
 <label>Start date<input id="bd" type="date" min="${t}" value="${t}"></label><label>Months (minimum ${s.c})<input id="bm" type="number" min="${s.c}" value="${s.c}"></label>
 <label>Drop-off stop<select id="bo">${s.stops.map(x=>`<option value="${x.id}" ${x===s.stops.at(-1)?'selected':''}>${esc(x.name)}</option>`).join('')}</select></label>
 <label>Pickup description<input id="bp" placeholder="e.g. Front gate of Block B"></label>
 <p class="mute">By confirming you commit to the full period. Cancelling early is not possible; the seat is reserved for your child.</p><button class="p" onclick="book(${s.id})">Confirm and reserve seat</button></div>`}
async function book(id){const d={schedule_id:id,student_id:val('bs'),start_date:val('bd'),months:val('bm'),dropoff_stop_id:val('bo'),pickup_name:val('bp')||'Pickup'};if(pickup){d.lat=pickup.lat;d.lng=pickup.lng}
 const r=await api('book',d);toast(`Reserved until ${r.end}`);go('bookings')}
async function bookingsView(){const b=await api('bookings');
 P(`<div class="card"><h2>Bookings</h2>${b.map(x=>`<div class="card" style="margin-top:8px"><div class="row"><h3>${esc(x.student)} → ${esc(x.school)}</h3>${badge(x.status,x.status==='active'?'':'w')}</div>
 <div class="mute">Driver ${esc(x.driver)} · ${x.depart_time.slice(0,5)} · ${x.monthly_price}/mo</div><div>Agreement: ${x.start_date} to ${x.end_date}</div>
 <div class="row"><button class="s" onclick="cancelB(${x.id})">Cancel</button><button class="s" onclick="rateB(${x.id})">${x.rated>0?'Update rating':'Rate driver'}</button></div></div>`).join('')||'<p class="mute">No bookings yet.</p>'}</div>`)}
async function cancelB(id){await api('cancel_booking',{id});bookingsView()}
async function rateB(id){const s=prompt('Rate the driver 1-5');if(!s)return;await api('rate',{booking_id:id,stars:s,comment:prompt('Comment (optional)')||''});toast('Thanks for rating')}

// ---------- legacy live tracking ----------
const vIcon=L.divIcon({className:'',html:'<div class="veh">🚐</div>',iconSize:[26,26],iconAnchor:[13,13]});
function drawTrip(t,fit){grp.clearLayers();const ll=t.stops.map(s=>[s.lat,s.lng]);L.polyline(ll,{color:'#2f9e63',weight:5,opacity:.8}).addTo(grp);
 t.stops.forEach((s,i)=>mk([s.lat,s.lng],i==t.stops.length-1?'#5b73c7':'#f08a3c',s.name));let pts=[...ll];
 if(t.live){if(t.loc_driver){const p=[t.loc_driver.lat,t.loc_driver.lng];L.marker(p,{icon:vIcon}).addTo(grp).bindTooltip('Vehicle');pts.push(p)}
  if(t.loc_child){const p=[t.loc_child.lat,t.loc_child.lng];L.circleMarker(p,{radius:9,color:'#fff',fillColor:'#d64545',fillOpacity:1}).addTo(grp).bindTooltip("Child's phone");pts.push(p)}}
 else if(t.state!=='not_started'){const s=t.last_checkpoint||t.stops[0];L.circle([s.lat,s.lng],{radius:150,color:'#b5651d',dashArray:'6'}).addTo(grp).bindTooltip('Last known checkpoint: '+s.name)}
 if(fit&&!fitted){map.fitBounds(pts,{padding:[40,40]});fitted=true}}
function statusHtml(t){if(t.state==='none')return '<p class="mute">No active booking for today.</p>';const b=t.booking,live=t.live;
 const gps=t.state==='not_started'?'Trip not started':live?'<span class="live">● Live GPS active</span>':'<span class="weak">● GPS weak — showing last checkpoint</span>';
 return `<div class="kv"><b>Driver</b><span>${esc(b.driver)} ${t.verified?badge('Verified'):''}</span><b>Vehicle</b><span>${esc(`${b.make||''} ${b.model||''} (${b.plate||''})`)}</span><b>Child</b><span>${esc(b.student)}: <b style="color:var(--ink)">${t.child_state||'Trip not started'}</b></span><b>Status</b><span>${t.state==='en_route'?'En route':t.state==='completed'?'Completed':'Not started'}</span><b>Next stop</b><span>${esc(t.next_stop?.name||b.school)}</span><b>Location</b><span>${gps}</span></div>
 ${(t.checkins||[]).slice(-6).map(c=>`<div class="log">${c.ts.slice(11,16)} ${c.kind==='checkpoint'?'Reached '+esc(c.stop_name):c.kind==='boarded'?'Boarded':'Dropped off'}</div>`).join('')}`}
async function trackView(){const s=(await api('students')).filter(x=>x.status==='approved');if(!s.length)return P('<div class="card"><h2>Where is my child?</h2><p class="mute">Add and verify a child first.</p></div>');
 P(`<div class="card"><h2>Where is my child?</h2><label>Child<select id="ts">${s.map(x=>`<option value="${x.id}">${esc(x.name)}</option>`).join('')}</select></label></div><div class="card"><h3>Active trip monitor</h3><div id="st"></div><button class="s" onclick="toggle3D()">Show 3D city view</button></div>
 <div class="card"><button class="d" onclick="alertForm()">Safety alert</button> <button class="s" id="cg" onclick="childGps()">Use this phone as child's GPS</button><div id="af"></div></div>`);
 $('#ts').onchange=()=>{fitted=false;poll()};poll();timer=setInterval(poll,5000)}
let lastT=null;async function poll(){if(cur!=='track')return;const t=lastT=await api('trip_status',{student_id:val('ts')});$('#st').innerHTML=statusHtml(t);if(t.state!=='none')drawTrip(t,true);if(window.City3D&&City3D.visible())City3D.update(t)}
function alertForm(){$('#af').innerHTML=`<label>What happened?<select id="ac"><option>Driver behaviour</option><option>Unsafe driving</option><option>Wrong route or stop</option><option>Child not dropped off</option><option>Other</option></select></label><label>Details<textarea id="ad" rows="3"></textarea></label><button class="p" onclick="sendAlert()">Send report</button><p class="mute">In immediate danger, call your local emergency number first.</p>`}
async function sendAlert(){await api('report',{category:val('ac'),detail:val('ad'),trip_id:lastT?.trip_id,schedule_id:lastT?.booking?.schedule_id});$('#af').innerHTML='';toast('Report sent to the safety team')}
function childGps(){if(!lastT?.trip_id)return toast('Trip has not started yet.');startWatch(lastT.trip_id,'child',null);$('#cg').textContent="Sharing this phone's location";}
function postLoc(tid,src,p){if(Date.now()-lastPost<4000)return;lastPost=Date.now();api('loc',{trip_id:tid,source:src,lat:p.coords.latitude,lng:p.coords.longitude,acc:p.coords.accuracy}).catch(()=>{})}
function startWatch(tid,src,msgEl){stopWatch();if(!navigator.geolocation){msgEl&&(msgEl.innerHTML='<span class="weak">Geolocation unsupported. Use the checkpoint buttons.</span>');return}
 const ok=p=>{postLoc(tid,src,p);msgEl&&(msgEl.innerHTML=`<span class="live">● GPS live (±${Math.round(p.coords.accuracy)} m)</span>`)};
 const bad=e=>msgEl&&(msgEl.innerHTML='<span class="weak">GPS '+(e.code===1?'denied':'weak')+': tap "Arrived" at each stop so parents still see progress.</span>');
 navigator.geolocation.getCurrentPosition(ok,bad,{enableHighAccuracy:true,timeout:10000});watch=navigator.geolocation.watchPosition(ok,bad,{enableHighAccuracy:true,maximumAge:5000,timeout:20000})}
function stopWatch(){if(watch!==null)navigator.geolocation.clearWatch(watch);watch=null}

// ---------- trusted contacts ----------
async function trustView(){const c=await api('contacts');
 P(`<div class="card"><h2>Trusted contacts</h2><p class="mute">Each contact gets a private read-only link showing live trip progress.</p>${c.map(x=>{const u=location.origin+location.pathname+'?share='+x.token;return `<div class="card" style="margin-top:8px"><div class="row"><h3>${esc(x.name)}</h3><button class="s" onclick="cdel(${x.id})">Remove</button></div><input readonly value="${esc(u)}" onclick="this.select()"><button class="s" onclick="navigator.clipboard.writeText('${esc(u)}');toast('Link copied')">Copy link</button></div>`}).join('')}</div>
 <div class="card"><h3>Add contact</h3><label>Name<input id="cn"></label><label>Phone<input id="cp"></label><button class="p" onclick="cadd()">Create sharing link</button></div>`)}
async function cadd(){await api('contact_add',{name:val('cn'),phone:val('cp')});trustView()}
async function cdel(id){await api('contact_del',{id});trustView()}
async function shareView(tok){$('#app').innerHTML='<div class="shell" style="grid-template-rows:auto 1fr"><header><h1>Shared trip (read-only)</h1></header><div id="panel"></div><div id="map"></div></div>';initMap();cur='share';
 const run=async()=>{const r=await api('share_view',{token:tok});$('#panel').innerHTML=r.trips.map(t=>`<div class="card"><h2>${esc(t.booking.student)}</h2>${statusHtml(t)}</div>`).join('')||`<div class="card">Hi ${esc(r.for)}, no trip is active right now.</div>`;if(r.trips[0])drawTrip(r.trips[0],true)};run().catch(()=>{});setInterval(()=>run().catch(()=>{}),8000)}

// ---------- legacy: driver posts a schedule (not in the menu) ----------
async function postView(){
 P(`<div class="card"><h2>Post a monthly schedule</h2><p class="mute">Click the map: first click sets where you start, each next click adds a drop-off stop on your usual way to school.</p>
 <label>School<select id="ps">${schoolOpts()}</select></label><label>Start point name<input id="pn" value="Home"></label>
 <div class="row"><label style="flex:1">Departs<input id="pt" type="time" value="07:30"></label><label style="flex:1">Seat units<input id="pk" type="number" min="1" value="2"></label></div>
 <div class="row"><label style="flex:1">Monthly price<input id="pp" type="number" min="1"></label><label style="flex:1">Min. months<input id="pc" type="number" min="1" value="1"></label></div>
 <label>Days<input id="pd" value="Mon,Tue,Wed,Thu,Fri"></label><div id="pl"></div><button class="s" onclick="draft={origin:null,stops:[]};drawDraft()">Reset route</button> <button class="p" onclick="psave()">Publish schedule</button></div>`);
 $('#ps').onchange=()=>{const s=schools.find(x=>x.id==val('ps'));map.setView([s.lat,s.lng],13);drawDraft()};$('#ps').onchange();draft={origin:null,stops:[]};onClick=ll=>{if(!draft.origin)draft.origin=ll;else draft.stops.push({lat:ll.lat,lng:ll.lng,name:prompt('Name this drop-off stop')||'Stop '+(draft.stops.length+1)});drawDraft()};drawDraft()}
function drawDraft(){grp.clearLayers();const s=schools.find(x=>x.id==val('ps'));mk([s.lat,s.lng],'#5b73c7',s.name);const pts=[];if(draft.origin){pts.push([draft.origin.lat,draft.origin.lng]);mk(pts[0],'#2f9e63','Start')}
 draft.stops.forEach(x=>{pts.push([x.lat,x.lng]);mk([x.lat,x.lng],'#f08a3c',x.name)});pts.push([s.lat,s.lng]);L.polyline(pts,{color:'#2f9e63',weight:4}).addTo(grp);$('#pl').innerHTML=`<p class="mute">${draft.origin?'Start set':'Start not set'} · ${draft.stops.length} stop(s): ${draft.stops.map(x=>esc(x.name)).join(', ')}</p>`}
async function psave(){if(!draft.origin)return toast('Click the map to set your start point.');if(!(+val('pp')>0))return toast('Enter a monthly price in kyat, for example 90000.');const r=await api('schedule_save',{school_id:val('ps'),origin_name:val('pn'),origin_lat:draft.origin.lat,origin_lng:draft.origin.lng,stops:draft.stops,depart_time:val('pt'),seats:val('pk'),price:val('pp'),commit_months:val('pc'),days:val('pd')});toast(`Published (detour ${r.detour_km} km)`);go('mine')}

// ---------- legacy: driver runs ----------
async function mineView(){const r=await api('my_schedules');
 P(r.map(s=>`<div class="card"><div class="row"><h3>To ${esc(s.school)} · ${s.depart_time.slice(0,5)}</h3><b>${Number(s.monthly_price).toLocaleString()}/mo</b></div><div class="mute">${esc(s.days)} · ${s.seats_left}/${s.seats_total} seats open · min ${s.commit_months} month(s)</div>
 ${s.passengers.map(p=>`<div class="row log"><span>${esc(p.student)} <span class="mute">${esc(p.pickup_name)} · until ${p.end_date}${p.last_kind?' · '+p.last_kind:''}</span></span>${s.trip&&s.trip.status==='en_route'?`<span><button class="s" onclick="ci(${s.trip.id},'boarded',${p.booking_id})">Boarded</button> <button class="s" onclick="ci(${s.trip.id},'dropped',${p.booking_id})">Dropped</button></span>`:''}</div>`).join('')||'<p class="mute">No passengers yet.</p>'}
 ${s.trip&&s.trip.status==='en_route'?`<div id="gps" class="mute"></div>${s.stops.map(x=>`<button class="s" onclick="ci(${s.trip.id},'checkpoint',0,'${esc(x.name).replace(/'/g,'')}')">Arrived: ${esc(x.name)}</button> `).join('')}<br><button class="d" onclick="tend(${s.trip.id})">End trip</button>`:s.trip?'<span class="badge">Today completed</span>':`<button class="p" onclick="tstart(${s.id})">Start today's trip</button>`}</div>`).join('')||'<div class="card">No schedules yet.</div>');
 const live=r.find(s=>s.trip&&s.trip.status==='en_route');if(live){drawTrip({stops:live.stops,live:false,state:'x'},true);if(watch===null)startWatch(live.trip.id,'driver',$('#gps'))}}
async function tstart(id){const r=await api('trip_start',{schedule_id:id});startWatch(r.trip_id,'driver',null);mineView()}
async function ci(tid,kind,bid,stop){await api('checkin',{trip_id:tid,kind,booking_id:bid,stop_name:stop});toast('Logged');mineView()}
async function tend(id){await api('trip_end',{trip_id:id});stopWatch();mineView()}

// ---------- admin ----------
async function reviewView(){const r=await api('admin_pending');const b=(k,id)=>`<button class="s" onclick="rev('${k}',${id},'approved')">Approve</button> <button class="d" onclick="rev('${k}',${id},'rejected')">Reject</button>`;
 P(`<div class="card"><h2>Verification queue</h2>${r.verifs.map(v=>`<div class="log">${esc(v.name)} · ${esc(v.layer)}: ${esc(v.detail)}${v.expires?' · expires '+esc(v.expires):''}<br>${v.file_path?`<button class="s" onclick="viewDoc(${v.id})">View document</button> `:'<span class="mute">no document</span> '}${b('verif',v.id)}</div>`).join('')||'<p class="mute">Nothing pending.</p>'}</div>
 <div class="card"><h3>Children awaiting enrolment check</h3>${r.students.map(s=>`<div class="log">${esc(s.name)} at ${esc(s.school)} · no. ${esc(s.school_no)} · parent ${esc(s.parent)} · ${s.roster_match?'<span class="live">on school roster</span>':'<span class="weak">not on roster</span>'}<br>${b('student',s.id)}</div>`).join('')||'<p class="mute">None.</p>'}</div>
 <div class="card"><h3>Import school roster</h3><p class="mute">One student per line: enrolment number, comma, full name. Matching children are approved automatically.</p><label>School<select id="rs">${schoolOpts()}</select></label><textarea id="rt" rows="4" placeholder="S-1001, Su Myat"></textarea><button class="s" onclick="rosterImport()">Import roster</button></div>
 <div class="card"><h3>Suspended accounts</h3>${r.suspended.map(s=>`<div class="log">${esc(s.name)}: ${esc(s.suspended_reason)}<br><button class="s" onclick="unsus(${s.id})">Reactivate</button></div>`).join('')||'<p class="mute">None.</p>'}</div>
 <div class="card"><h3>Open safety reports</h3>${r.reports.map(x=>`<div class="log"><b>${esc(x.category)}</b> from ${esc(x.reporter)} (${x.created})<br>${esc(x.detail)}<br><button class="s" onclick="rev('report',${x.id},'reviewed')">Mark reviewed</button></div>`).join('')||'<p class="mute">None.</p>'}</div>`)}
async function viewDoc(id){const w=window.open('','_blank');const r=await fetch('api.php?a=doc_view&id='+id,{headers:{'X-Auth-Token':sessionStorage.getItem('tok')||''}});if(!r.ok){w&&w.close();return toast('Could not open document.')}w.location=URL.createObjectURL(await r.blob())}
async function rosterImport(){const rows=val('rt').split('\n').map(l=>l.split(',')).filter(p=>p.length>=2).map(p=>({enrol_no:p[0],name:p.slice(1).join(',')}));const r=await api('admin_roster',{school_id:val('rs'),rows});toast(`Imported ${r.imported} row(s)`);reviewView()}
async function unsus(id){await api('admin_review',{kind:'unsuspend',id});reviewView()}
async function rev(kind,id,status){await api('admin_review',{kind,id,status});reviewView()}
boot();

function toggle3D(){if(!window.THREE)return toast('3D view needs an internet connection to load.');const on=City3D.toggle($('#map'));if(on&&lastT)City3D.update(lastT);}