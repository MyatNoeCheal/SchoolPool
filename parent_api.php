<?php
/* Shared school rides: homes, children's times, groups, join requests, agreement, cost share, daily confirmations. */
require 'lib.php';
$in = json_decode(file_get_contents('php://input'), true) ?: [];
$a = $_GET['a'] ?? '';

function req($k, $in) { if (!isset($in[$k]) || $in[$k] === '') out(['error' => "Missing field: $k"], 422); return $in[$k]; }
function mins($t) { $p = array_map('intval', explode(':', substr((string)$t, 0, 5))); return $p[0] * 60 + $p[1]; }
function hhmm($m) { return sprintf('%02d:%02d', intdiv($m, 60) % 24, $m % 60); }
function kidSql($where) {
  return "SELECT st.id,st.name,st.status,st.parent_id,st.school_id,st.school_start,st.pickup_time,st.seat_need,u.home_lat,u.home_lng,u.name parent_name,sc.name school_name,sc.lat school_lat,sc.lng school_lng FROM students st JOIN users u ON u.id=st.parent_id JOIN schools sc ON sc.id=st.school_id WHERE $where";
}
function kidFor($id) { return q(kidSql('st.id=?'), [$id])->fetch(); }
function kidsInGroup($gid) { return q(kidSql('st.id IN (SELECT student_id FROM group_members WHERE group_id=?)'), [$gid])->fetchAll(); }
function kidReady($k) { return $k && $k['home_lat'] && $k['school_start'] && $k['pickup_time']; }
function myStudent($id, $uid) { $s = q('SELECT id FROM students WHERE id=? AND parent_id=?', [$id, $uid])->fetch(); if (!$s) out(['error' => 'That child is not on your account.'], 404); return $s; }
function homeOf($uid) { return q('SELECT home_lat,home_lng FROM users WHERE id=?', [$uid])->fetch(); }
function todayRota($gid) { return q('SELECT r.driver_id,u.name driver FROM group_rota r LEFT JOIN users u ON u.id=r.driver_id WHERE r.group_id=? AND r.day=CURDATE()', [$gid])->fetch() ?: ['driver_id' => null, 'driver' => null]; }
function todayTrip($gid) { return q('SELECT * FROM group_trips WHERE group_id=? AND trip_date=CURDATE()', [$gid])->fetch(); }
function isMember($gid, $uid) { return (bool)q('SELECT 1 FROM group_members WHERE group_id=? AND parent_id=?', [$gid, $uid])->fetch(); }
function groupRow($gid) { return q('SELECT * FROM sharing_groups WHERE id=?', [$gid])->fetch(); }
function groupMemberParents($gid) { return array_map('intval', array_column(q('SELECT DISTINCT parent_id FROM group_members WHERE group_id=?', [$gid])->fetchAll(), 'parent_id')); }
function inOpenGroup($sid) { return (bool)q('SELECT 1 FROM group_members gm JOIN sharing_groups g ON g.id=gm.group_id WHERE gm.student_id=? AND g.status<>"closed"', [$sid])->fetch(); }
function userName($uid) { return (string)q('SELECT name FROM users WHERE id=?', [$uid])->fetchColumn(); }
// Drivers for the rota: the creator first, then families who volunteered (in id order)
function drivingPool($gid) {
  $ids = array_map('intval', array_column(q('SELECT parent_id FROM group_drivers WHERE group_id=? ORDER BY parent_id', [$gid])->fetchAll(), 'parent_id'));
  $g = groupRow($gid); array_unshift($ids, (int)$g['driver_id']);
  return array_values(array_unique($ids));
}
function notify($uids, $text) {
  foreach (array_unique(array_map('intval', $uids)) as $uid) if ($uid) q('INSERT INTO notifications(user_id,text) VALUES(?,?)', [$uid, substr($text, 0, 200)]);
}
// When every child in a forming group has accepted, the agreement starts.
function activateIfReady($gid) {
  $g = groupRow($gid);
  if (!$g || $g['status'] !== 'forming') return false;
  if (q('SELECT 1 FROM group_members WHERE group_id=? AND accepted=0', [$gid])->fetch()) return false;
  q("UPDATE sharing_groups SET status='active',start_date=CURDATE() WHERE id=?", [$gid]);
  notify(groupMemberParents($gid), 'Your shared school ride is now active. Open Shared rides to see the driver rota.');
  return true;
}
// Next 20 school days (Mon-Fri) for an active group, taking turns through the driver pool. Existing days are kept.
function ensureRota($gid) {
  $g = groupRow($gid);
  if (!$g || $g['status'] !== 'active') return;
  $pool = drivingPool($gid);
  if (!$pool) return;
  $d = new DateTime('today'); $i = 0; $n = 0;
  while ($n < 20) {
    if ((int)$d->format('N') <= 5) {
      q('INSERT IGNORE INTO group_rota(group_id,day,driver_id) VALUES(?,?,?)', [$gid, $d->format('Y-m-d'), $pool[$i % count($pool)]]);
      $i++; $n++;
    }
    $d->modify('+1 day');
  }
}

// Real road route from OSRM (longitude,latitude order). Returns null if the service cannot be reached.
function osrmRoute($pts) {
  if (count($pts) < 2 || !function_exists('curl_init')) return null;
  $coords = [];
  foreach ($pts as $p) {
    $coords[] = rawurlencode(number_format((float)$p[1], 6, '.', '') . ',' . number_format((float)$p[0], 6, '.', ''));
  }
  $url = 'https://router.project-osrm.org/route/v1/driving/' . implode(';', $coords)
       . '?overview=false&steps=false&annotations=false';
  $ch = curl_init($url);
  curl_setopt_array($ch, [
    CURLOPT_RETURNTRANSFER => true,
    CURLOPT_CONNECTTIMEOUT => 3,
    CURLOPT_TIMEOUT => 8,
    CURLOPT_HTTPHEADER => ['User-Agent: SchoolPool/1.0 (local development)'],
    CURLOPT_FOLLOWLOCATION => true
  ]);
  $body = curl_exec($ch);
  $http = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
  curl_close($ch);
  if (!$body || $http !== 200) return null;
  $j = json_decode($body, true);
  if (!is_array($j) || ($j['code'] ?? '') !== 'Ok' || empty($j['routes'][0])) return null;
  $route = $j['routes'][0];
  return [
    'distance_km' => ((float)$route['distance']) / 1000,
    'duration_min' => ((float)$route['duration']) / 60,
    'legs' => $route['legs'] ?? []
  ];
}

// Pick children up nearest-first from the driver's home, then drop each school in start order.
// Uses real road times when OSRM is reachable; otherwise straight-line x1.3 at 20 km/h.
function scheduleCheck($home, $kids, $depart) {
  $kmPerMin = 20 / 60;
  $warn = []; $eta = [];

  $pos = $home; $left = array_values($kids); $pickupOrder = [];
  while ($left) {
    $best = 0; $bd = INF;
    foreach ($left as $i => $k) {
      $d = hav($pos[0], $pos[1], (float)$k['home_lat'], (float)$k['home_lng']);
      if ($d < $bd) { $bd = $d; $best = $i; }
    }
    $k = $left[$best];
    array_splice($left, $best, 1);
    $pickupOrder[] = $k;
    $pos = [(float)$k['home_lat'], (float)$k['home_lng']];
  }

  $sorted = $kids;
  usort($sorted, fn($x, $y) => mins($x['school_start']) <=> mins($y['school_start']));
  $schoolOrder = []; $done = [];
  foreach ($sorted as $k) {
    if (isset($done[$k['school_id']])) continue;
    $done[$k['school_id']] = true;
    $schoolOrder[] = $k;
  }

  $routePts = [$home];
  foreach ($pickupOrder as $k) $routePts[] = [(float)$k['home_lat'], (float)$k['home_lng']];
  foreach ($schoolOrder as $k) $routePts[] = [(float)$k['school_lat'], (float)$k['school_lng']];

  $road = osrmRoute($routePts);
  if ($road !== null) {
    $t = $depart; $leg = 0;
    $legMin = function ($leg) use ($road) {
      $s = (float)($road['legs'][$leg]['duration'] ?? 0);
      if (!$s && isset($road['legs'][$leg]['distance'])) $s = ((float)$road['legs'][$leg]['distance'] / 1000) / 20 * 3600;
      return $s / 60;
    };
    foreach ($pickupOrder as $k) {
      $t += $legMin($leg++) + 3;
      $eta[$k['id']] = hhmm($t);
      if ($t > mins($k['pickup_time']) + 5)
        $warn[] = $k['name'] . ' would be picked up at ' . hhmm($t) . ', later than the set pickup time.';
    }
    foreach ($schoolOrder as $k) {
      $t += $legMin($leg++);
      foreach ($kids as $c) {
        if ($c['school_id'] == $k['school_id'] && $t > mins($c['school_start']) - 10)
          $warn[] = $c['name'] . ' would reach ' . $c['school_name'] . ' at ' . hhmm($t) . ', too late for the start.';
      }
    }
    return ['ok' => !$warn, 'warnings' => array_values(array_unique($warn)), 'eta' => $eta,
      'route' => ['source' => 'road', 'distance_km' => round($road['distance_km'], 2), 'duration_min' => round($road['duration_min'])]];
  }

  $t = $depart; $pos = $home;
  foreach ($pickupOrder as $k) {
    $d = hav($pos[0], $pos[1], (float)$k['home_lat'], (float)$k['home_lng']);
    $t += $d * 1.3 / $kmPerMin + 3;
    $eta[$k['id']] = hhmm($t);
    if ($t > mins($k['pickup_time']) + 5)
      $warn[] = $k['name'] . ' would be picked up at ' . hhmm($t) . ', later than the set pickup time.';
    $pos = [(float)$k['home_lat'], (float)$k['home_lng']];
  }
  foreach ($schoolOrder as $k) {
    $t += hav($pos[0], $pos[1], (float)$k['school_lat'], (float)$k['school_lng']) * 1.3 / $kmPerMin;
    $pos = [(float)$k['school_lat'], (float)$k['school_lng']];
    foreach ($kids as $c) {
      if ($c['school_id'] == $k['school_id'] && $t > mins($c['school_start']) - 10)
        $warn[] = $c['name'] . ' would reach ' . $c['school_name'] . ' at ' . hhmm($t) . ', too late for the start.';
    }
  }
  return ['ok' => !$warn, 'warnings' => array_values(array_unique($warn)), 'eta' => $eta,
    'route' => ['source' => 'estimate', 'distance_km' => null, 'duration_min' => null]];
}

// One family car as other parents see it. No addresses: only the driver's name and the distance from your home.
function rideSummary($g, $uid, $me) {
  $mem = kidsInGroup($g['id']);
  $left = (int)$g['seats'] - count($mem);
  $mine = in_array((int)$uid, array_map('intval', array_column($mem, 'parent_id')));
  $myHome = homeOf($uid); $dh = homeOf($g['driver_id']);
  $km = ($myHome && $myHome['home_lat'] && $dh && $dh['home_lat'])
    ? round(hav((float)$myHome['home_lat'], (float)$myHome['home_lng'], (float)$dh['home_lat'], (float)$dh['home_lng']), 1) : null;
  $fits = null; $warn = [];
  if (!$mine && $left > 0 && kidReady($me) && $dh && $dh['home_lat']) {
    $chk = scheduleCheck([(float)$dh['home_lat'], (float)$dh['home_lng']], array_merge($mem, [$me]), mins($g['depart_time']));
    $fits = $chk['ok']; $warn = $chk['warnings'];
  }
  $request = $me ? (q("SELECT status FROM join_requests WHERE group_id=? AND student_id=? ORDER BY id DESC LIMIT 1", [$g['id'], $me['id']])->fetchColumn() ?: null) : null;
  return ['group_id' => (int)$g['id'], 'status' => $g['status'], 'driver' => userName($g['driver_id']),
    'verified' => isVerified($g['driver_id'], 'driver'), 'depart' => substr($g['depart_time'], 0, 5),
    'children' => count($mem), 'seats_left' => $left, 'monthly_cost' => (float)$g['monthly_cost'],
    'cost_per_child_after' => round($g['monthly_cost'] / (count($mem) + 1), 2),
    'schools' => array_values(array_unique(array_column($mem, 'school_name'))),
    'km' => $km, 'mine' => $mine, 'fits' => $fits, 'warnings' => $warn, 'request' => $request];
}

try { switch ($a) {

case 'setup': {
  $u = need();
  $h = q('SELECT home_lat lat,home_lng lng,home_name name FROM users WHERE id=?', [$u['id']])->fetch();
  $kids = q(kidSql('st.parent_id=? AND st.status="approved"'), [$u['id']])->fetchAll();
  out(['home' => $h, 'children' => array_map(fn($k) => [
    'id' => $k['id'], 'name' => $k['name'], 'school' => $k['school_name'],
    'school_start' => $k['school_start'] ? substr($k['school_start'], 0, 5) : '',
    'pickup_time' => $k['pickup_time'] ? substr($k['pickup_time'], 0, 5) : '', 'seat_need' => $k['seat_need']], $kids)]);
}

case 'home_save': {
  $u = need();
  $lat = (float)req('lat', $in); $lng = (float)req('lng', $in);
  if (abs($lat) > 90 || abs($lng) > 180) out(['error' => 'Bad location.'], 422);
  q('UPDATE users SET home_lat=?,home_lng=?,home_name=? WHERE id=?', [$lat, $lng, substr(trim($in['name'] ?? 'Home'), 0, 100), $u['id']]);
  out(['ok' => 1]);
}

case 'child_schedule': {
  $u = need();
  $s = myStudent((int)req('student_id', $in), $u['id']);
  $st = $in['school_start'] ?? ''; $pt = $in['pickup_time'] ?? '';
  if (!preg_match('/^\d{2}:\d{2}$/', $st) || !preg_match('/^\d{2}:\d{2}$/', $pt)) out(['error' => 'Enter times as HH:MM.'], 422);
  q('UPDATE students SET school_start=?,pickup_time=? WHERE id=?', [$st . ':00', $pt . ':00', $s['id']]);
  out(['ok' => 1]);
}

// Children nearby with compatible times. Other families' names and addresses are not shown, only the child and distance.
case 'partners': {
  $u = need();
  $s = myStudent((int)req('student_id', $in), $u['id']);
  $me = kidFor($s['id']);
  if (!kidReady($me)) out(['error' => 'Save your home location and this child\'s times first.'], 422);
  $rows = q(kidSql('st.status="approved" AND st.parent_id<>? AND u.home_lat IS NOT NULL AND st.school_start IS NOT NULL AND st.pickup_time IS NOT NULL'), [$u['id']])->fetchAll();
  $res = [];
  foreach ($rows as $r) {
    if (inOpenGroup($r['id'])) continue;
    $d = hav((float)$me['home_lat'], (float)$me['home_lng'], (float)$r['home_lat'], (float)$r['home_lng']);
    $gap = abs(mins($me['school_start']) - mins($r['school_start']));
    if ($d <= 3 && $gap <= 60) $res[] = ['id' => $r['id'], 'name' => $r['name'], 'school' => $r['school_name'], 'km' => round($d, 2), 'start' => substr($r['school_start'], 0, 5)];
  }
  usort($res, fn($x, $y) => $x['km'] <=> $y['km']);
  out($res);
}

// Groups with a free seat (forming or already running) that this child could ask to join.
case 'groups_open': {
  $u = need();
  $sid = (int)req('student_id', $in);
  myStudent($sid, $u['id']);
  $me = kidFor($sid);
  $res = [];
  foreach (q("SELECT * FROM sharing_groups WHERE status IN ('forming','active')")->fetchAll() as $g) {
    $r = rideSummary($g, $u['id'], $me);
    if ($r['mine'] || $r['seats_left'] < 1) continue;
    $res[] = $r;
  }
  usort($res, fn($x, $y) => ($x['km'] ?? 999) <=> ($y['km'] ?? 999));
  out($res);
}

// School search: every family car with a child at this school, so parents can find each other.
case 'school_rides': {
  $u = need();
  $school = (int)req('school_id', $in);
  $sc = q('SELECT id,name FROM schools WHERE id=?', [$school])->fetch();
  if (!$sc) out(['error' => 'School not found.'], 404);
  $myKids = q(kidSql('st.parent_id=? AND st.status="approved" AND st.school_id=?'), [$u['id'], $school])->fetchAll();
  $me = null;
  foreach ($myKids as $k) if ((int)$k['id'] === (int)($in['student_id'] ?? 0)) $me = $k;
  if (!$me && $myKids) $me = $myKids[0];
  $rides = [];
  foreach (q("SELECT * FROM sharing_groups WHERE status IN ('forming','active') ORDER BY id DESC LIMIT 30")->fetchAll() as $g) {
    $schoolIds = array_map('intval', array_column(kidsInGroup($g['id']), 'school_id'));
    if (!in_array($school, $schoolIds, true)) continue;
    $rides[] = rideSummary($g, $u['id'], $me);
  }
  usort($rides, fn($x, $y) => ($x['km'] ?? 999) <=> ($y['km'] ?? 999));
  out(['school' => $sc,
    'children' => array_map(fn($k) => ['id' => (int)$k['id'], 'name' => $k['name'], 'ready' => (bool)kidReady($k), 'in_group' => inOpenGroup($k['id'])], $myKids),
    'student_id' => $me ? (int)$me['id'] : null, 'verified' => isVerified($u['id'], 'rider'), 'rides' => $rides]);
}

// Starting a group: the creator must be a parent with an approved licence and vehicle, a saved home,
// and one of their own children in the car.
case 'group_create': {
  $u = need();
  $ids = array_values(array_unique(array_map('intval', $in['student_ids'] ?? [])));
  $cost = (float)req('monthly_cost', $in);
  if (count($ids) < 2) out(['error' => 'Pick at least two children for a shared car.'], 422);
  if ($cost <= 0) out(['error' => 'Enter the monthly running cost.'], 422);
  if (!isVerified($u['id'], 'driver')) out(['error' => 'Only a parent with a verified licence and vehicle can start and drive a group. You can still join an open group.'], 403);
  $home = homeOf($u['id']);
  if (!$home['home_lat']) out(['error' => 'Save your home location first.'], 422);
  $veh = q('SELECT seats FROM vehicles WHERE user_id=?', [$u['id']])->fetch();
  if (!$veh) out(['error' => 'Add your vehicle details in Verification first.'], 422);
  $seats = (int)$veh['seats'] - 1;
  if ($seats < 1) out(['error' => 'Your vehicle needs at least one seat besides the driver.'], 422);
  $kids = []; $own = false;
  foreach ($ids as $id) {
    $k = kidFor($id);
    if (!$k || $k['status'] !== 'approved' || !kidReady($k))
      out(['error' => 'Every child needs approved status, a home location and times.'], 422);
    if (inOpenGroup($id)) out(['error' => $k['name'] . ' is already in a group.'], 409);
    if ($k['parent_id'] == $u['id']) $own = true;
    $kids[] = $k;
  }
  if (!$own) out(['error' => 'Include at least one of your own children.'], 422);
  if (count($kids) > $seats) out(['error' => "The car has room for $seats children."], 422);
  $depart = min(array_map(fn($k) => mins($k['pickup_time']), $kids)) - 20;
  $chk = scheduleCheck([(float)$home['home_lat'], (float)$home['home_lng']], $kids, $depart);
  if (!$chk['ok']) out(['error' => implode(' ', $chk['warnings'])], 422);
  $pdo->beginTransaction();
  q('INSERT INTO sharing_groups(driver_id,monthly_cost,depart_time,seats) VALUES(?,?,?,?)', [$u['id'], $cost, hhmm($depart) . ':00', $seats]);
  $gid = $pdo->lastInsertId();
  foreach ($kids as $k) {
    $mine = $k['parent_id'] == $u['id'];
    q('INSERT INTO group_members(group_id,student_id,parent_id,accepted,accepted_at) VALUES(?,?,?,?,?)', [$gid, $k['id'], $k['parent_id'], $mine ? 1 : 0, $mine ? date('Y-m-d H:i:s') : null]);
  }
  $pdo->commit();
  notify(array_map(fn($k) => (int)$k['parent_id'], array_filter($kids, fn($k) => $k['parent_id'] != $u['id'])), 'A family started a shared ride with your child. Accept the agreement on Shared rides.');
  out(['group_id' => $gid, 'eta' => $chk['eta']]);
}

// Ask to join a car. The driving parent approves or declines; nothing changes for the group until then.
case 'group_join': {
  $u = need();
  if (!isVerified($u['id'], 'rider')) out(['error' => 'Verify your phone and ID first.'], 403);
  $gid = (int)req('group_id', $in); $sid = (int)req('student_id', $in);
  myStudent($sid, $u['id']);
  $g = groupRow($gid);
  if (!$g || !in_array($g['status'], ['forming', 'active'])) out(['error' => 'This car is not taking new children.'], 409);
  $mem = kidsInGroup($gid);
  if (count($mem) >= (int)$g['seats']) out(['error' => 'This car is full.'], 409);
  $me = kidFor($sid);
  if ($me['status'] !== 'approved') out(['error' => 'This child is still waiting for school approval.'], 403);
  if (!kidReady($me)) out(['error' => 'Set your home location and this child\'s times first.'], 422);
  if (inOpenGroup($sid)) out(['error' => 'This child is already in a group.'], 409);
  if (q("SELECT 1 FROM join_requests WHERE group_id=? AND student_id=? AND status='pending'", [$gid, $sid])->fetch())
    out(['error' => 'You already asked to join this car. Wait for the driver to reply.'], 409);
  $h = homeOf($g['driver_id']);
  $chk = scheduleCheck([(float)$h['home_lat'], (float)$h['home_lng']], array_merge($mem, [$me]), mins($g['depart_time']));
  if (!$chk['ok']) out(['error' => implode(' ', $chk['warnings'])], 422);
  q('INSERT INTO join_requests(group_id,student_id,parent_id,message) VALUES(?,?,?,?)', [$gid, $sid, $u['id'], substr(trim((string)($in['message'] ?? '')), 0, 300)]);
  notify([$g['driver_id']], userName($u['id']) . ' asked to join your shared ride with ' . $me['name'] . '. Open Shared rides to reply.');
  out(['ok' => 1]);
}

// Driving parent answers a join request.
case 'join_decide': {
  $u = need();
  $rid = (int)req('request_id', $in);
  $approve = ($in['decision'] ?? '') === 'approve';
  $r = q('SELECT jr.*,g.driver_id,g.status gstatus,g.seats,g.monthly_cost FROM join_requests jr JOIN sharing_groups g ON g.id=jr.group_id WHERE jr.id=?', [$rid])->fetch();
  if (!$r || (int)$r['driver_id'] !== (int)$u['id']) out(['error' => 'Only the driver of this car can answer requests.'], 403);
  if ($r['status'] !== 'pending') out(['error' => 'This request was already answered.'], 409);
  $child = q('SELECT name FROM students WHERE id=?', [$r['student_id']])->fetchColumn();
  if (!$approve) {
    q("UPDATE join_requests SET status='declined' WHERE id=?", [$rid]);
    notify([$r['parent_id']], "The driver could not take $child in their car. You can search your school for other cars.");
    out(['ok' => 1]);
  }
  if ($r['gstatus'] === 'closed') out(['error' => 'This group is closed.'], 409);
  $gid = (int)$r['group_id'];
  $pdo->beginTransaction();
  q('SELECT id FROM sharing_groups WHERE id=? FOR UPDATE', [$gid]);
  if (count(kidsInGroup($gid)) >= (int)$r['seats']) { $pdo->rollBack(); out(['error' => 'The car is full now.'], 409); }
  if (inOpenGroup($r['student_id'])) {
    q("UPDATE join_requests SET status='cancelled' WHERE id=?", [$rid]); $pdo->commit();
    out(['error' => "$child has already joined another car."], 409);
  }
  q("UPDATE join_requests SET status='approved' WHERE id=?", [$rid]);
  // The requesting family agreed to the per-child cost when it asked, so the child joins as accepted.
  q('INSERT INTO group_members(group_id,student_id,parent_id,accepted,accepted_at) VALUES(?,?,?,1,NOW())', [$gid, $r['student_id'], $r['parent_id']]);
  q("UPDATE join_requests SET status='cancelled' WHERE student_id=? AND status='pending'", [$r['student_id']]);
  $pdo->commit();
  $per = round($r['monthly_cost'] / max(1, count(kidsInGroup($gid))));
  notify([$r['parent_id']], "$child is in the car. Open Shared rides to see the group.");
  notify(array_diff(groupMemberParents($gid), [(int)$r['parent_id'], (int)$u['id']]), "$child joined your shared ride. The cost is now " . number_format($per) . ' kyat per child per month.');
  if (!activateIfReady($gid)) ensureRota($gid);
  out(['ok' => 1]);
}

case 'my_requests': {
  $u = need();
  out(q("SELECT jr.id,jr.status,jr.created,st.name child,d.name driver FROM join_requests jr JOIN students st ON st.id=jr.student_id JOIN sharing_groups g ON g.id=jr.group_id JOIN users d ON d.id=g.driver_id WHERE jr.parent_id=? AND jr.status='pending' ORDER BY jr.id DESC", [$u['id']])->fetchAll());
}

case 'join_cancel': {
  $u = need();
  q("UPDATE join_requests SET status='cancelled' WHERE id=? AND parent_id=? AND status='pending'", [(int)req('request_id', $in), $u['id']]);
  out(['ok' => 1]);
}

// Each family accepts for its own children. When every child has accepted, the agreement starts.
case 'group_accept': {
  $u = need();
  if (!isVerified($u['id'], 'rider')) out(['error' => 'Verify your phone and ID before accepting.'], 403);
  $gid = (int)req('group_id', $in);
  $g = groupRow($gid);
  if (!$g || $g['status'] !== 'forming') out(['error' => 'Nothing to accept in this group.'], 409);
  $n = q('UPDATE group_members SET accepted=1,accepted_at=NOW() WHERE group_id=? AND parent_id=?', [$gid, $u['id']])->rowCount();
  if (!$n && !isMember($gid, $u['id'])) out(['error' => 'You have no child in this group.'], 404);
  activateIfReady($gid);
  out(['ok' => 1]);
}

// Minimum commitment: a child cannot leave an active group for one month after the agreement starts.
case 'group_leave': {
  $u = need();
  $gid = (int)req('group_id', $in); $sid = (int)req('student_id', $in);
  myStudent($sid, $u['id']);
  $g = groupRow($gid);
  if (!$g) out(['error' => 'Group not found.'], 404);
  if ($g['status'] === 'active' && $g['start_date']) {
    $until = date('Y-m-d', strtotime($g['start_date'] . ' +1 month'));
    if (date('Y-m-d') < $until) out(['error' => "This child is committed until $until."], 409);
  }
  q('DELETE FROM group_members WHERE group_id=? AND student_id=?', [$gid, $sid]);
  if (!q('SELECT 1 FROM group_members WHERE group_id=?', [$gid])->fetch()) q("UPDATE sharing_groups SET status='closed' WHERE id=?", [$gid]);
  else notify(array_diff(groupMemberParents($gid), [(int)$u['id']]), 'A child left your shared ride. The cost per child has changed.');
  out(['ok' => 1]);
}

// Cutoffs (Yangon time): coming confirmation until 06:30, delay reports until 07:15.
case 'confirm_day': {
  $u = need();
  $gid = (int)req('group_id', $in); $sid = (int)req('student_id', $in);
  myStudent($sid, $u['id']);
  $st = $in['status'] ?? '';
  if (!in_array($st, ['confirmed', 'late', 'absent'])) out(['error' => 'Unknown status.'], 422);
  $now = date('H:i');
  if ($st === 'confirmed' && $now > '06:30') out(['error' => 'The 06:30 confirmation time has passed. Call the driver to join today.'], 409);
  if ($st === 'late' && $now > '07:15') out(['error' => 'Too late to report a delay.'], 409);
  if (!q('SELECT 1 FROM group_members WHERE group_id=? AND student_id=?', [$gid, $sid])->fetch()) out(['error' => 'Child is not in this group.'], 404);
  $late = $st === 'late' ? max(1, min(60, (int)($in['late_min'] ?? 5))) : null;
  q('INSERT INTO daily_status(group_id,student_id,day,status,late_min,note) VALUES(?,?,CURDATE(),?,?,?) ON DUPLICATE KEY UPDATE status=VALUES(status),late_min=VALUES(late_min),note=VALUES(note),ts=NOW()',
    [$gid, $sid, $st, $late, substr($in['note'] ?? '', 0, 120)]);
  $cn = q('SELECT name FROM students WHERE id=?', [$sid])->fetchColumn();
  $drv = q('SELECT driver_id FROM group_rota WHERE group_id=? AND day=CURDATE()', [$gid])->fetchColumn();
  $msg = $st === 'late' ? "$cn is running late by $late min." : ($st === 'absent' ? "$cn is not coming today." : "$cn is coming today.");
  if ($drv) notify([$drv], $msg);
  out(['ok' => 1]);
}

case 'my_groups': {
  $u = need();
  $gs = q("SELECT DISTINCT g.* FROM sharing_groups g JOIN group_members gm ON gm.group_id=g.id WHERE gm.parent_id=? AND g.status<>'closed' ORDER BY g.id DESC", [$u['id']])->fetchAll();
  foreach ($gs as $i => $g) {
    $kids = kidsInGroup($g['id']);
    $per = round($g['monthly_cost'] / max(1, count($kids)), 2);
    $mineCount = count(array_filter($kids, fn($k) => $k['parent_id'] == $u['id']));
    $isDriver = (int)$g['driver_id'] === (int)$u['id'];
    $gs[$i]['per_child'] = $per;
    $gs[$i]['my_share'] = round($per * $mineCount, 2);
    $gs[$i]['driver'] = userName($g['driver_id']);
    $gs[$i]['is_driver'] = $isDriver;
    $gs[$i]['seats_left'] = (int)$g['seats'] - count($kids);
    $gs[$i]['requests'] = $isDriver
      ? q("SELECT jr.id,jr.message,jr.created,st.name child,sc.name school,p.name parent FROM join_requests jr JOIN students st ON st.id=jr.student_id JOIN schools sc ON sc.id=st.school_id JOIN users p ON p.id=jr.parent_id WHERE jr.group_id=? AND jr.status='pending' ORDER BY jr.id", [$g['id']])->fetchAll()
      : [];
    $gs[$i]['members'] = [];
    foreach ($kids as $k) {
      $acc = q('SELECT accepted FROM group_members WHERE group_id=? AND student_id=?', [$g['id'], $k['id']])->fetchColumn();
      $today = q('SELECT status,late_min FROM daily_status WHERE group_id=? AND student_id=? AND day=CURDATE()', [$g['id'], $k['id']])->fetch();
      $gs[$i]['members'][] = ['id' => $k['id'], 'name' => $k['name'], 'school' => $k['school_name'],
        'start' => substr($k['school_start'], 0, 5), 'pickup' => substr($k['pickup_time'], 0, 5),
        'mine' => $k['parent_id'] == $u['id'], 'accepted' => (bool)$acc, 'today' => $today ?: null];
    }
  }
  out($gs);
}

case 'driver_join': {
  $u = need();
  $gid = (int)req('group_id', $in);
  if (!isVerified($u['id'], 'driver')) out(['error' => 'You need a verified licence and vehicle to drive.'], 403);
  if (!isMember($gid, $u['id'])) out(['error' => 'Only a family in this group can volunteer to drive.'], 403);
  q('INSERT IGNORE INTO group_drivers(group_id,parent_id) VALUES(?,?)', [$gid, $u['id']]);
  ensureRota($gid);
  out(['ok' => 1]);
}

case 'rota_list': {
  $u = need();
  $gid = (int)req('group_id', $in);
  if (!isMember($gid, $u['id'])) out(['error' => 'Not in this group.'], 403);
  ensureRota($gid);
  out(q("SELECT r.day,r.driver_id,r.note,u.name driver FROM group_rota r LEFT JOIN users u ON u.id=r.driver_id WHERE r.group_id=? AND r.day>=CURDATE() ORDER BY r.day LIMIT 20", [$gid])->fetchAll());
}

// The rota driver cannot drive that day: the next verified family in the pool takes it, and everyone is told.
case 'rota_absent': {
  $u = need();
  $gid = (int)req('group_id', $in);
  $day = req('day', $in);
  if (!preg_match('/^\d{4}-\d{2}-\d{2}$/', $day)) out(['error' => 'Bad date.'], 422);
  $row = q('SELECT * FROM group_rota WHERE group_id=? AND day=?', [$gid, $day])->fetch();
  if (!$row || (int)$row['driver_id'] !== (int)$u['id']) out(['error' => 'You are not the driver for that day.'], 403);
  if ($day < date('Y-m-d')) out(['error' => 'That day has already passed.'], 409);
  $pool = drivingPool($gid);
  $idx = array_search((int)$u['id'], $pool);
  $next = null;
  for ($k = 1; $k < count($pool); $k++) {
    $cand = $pool[((int)$idx + $k) % count($pool)];
    if ($cand != $u['id'] && isVerified($cand, 'driver')) { $next = $cand; break; }
  }
  q('UPDATE group_rota SET driver_id=?,note=? WHERE group_id=? AND day=?', [$next, $next ? 'Covered by another family' : 'Not covered yet', $gid, $day]);
  $when = date('D j M', strtotime($day));
  if ($next) notify([$next], "You are driving on $when, covering for a family.");
  notify(groupMemberParents($gid), $next ? "The driver for $when has changed." : "No driver is covering $when yet. Families, please arrange.");
  out(['ok' => 1, 'driver_id' => $next]);
}

// Today's status for the group. After 06:30, children with no reply are marked and the driver is told once.
case 'today': {
  $u = need();
  $gid = (int)req('group_id', $in);
  if (!isMember($gid, $u['id'])) out(['error' => 'Not in this group.'], 403);
  $statuses = [];
  foreach (q('SELECT student_id,status,late_min FROM daily_status WHERE group_id=? AND day=CURDATE()', [$gid])->fetchAll() as $r) $statuses[(int)$r['student_id']] = $r;
  $pastCutoff = date('H:i') > '06:30';
  $members = []; $missing = 0;
  foreach (kidsInGroup($gid) as $k) {
    $s = $statuses[(int)$k['id']] ?? null;
    if ($s) $label = $s['status'];
    elseif ($pastCutoff) { $label = 'no reply'; $missing++; }
    else $label = 'waiting';
    $members[] = ['id' => $k['id'], 'name' => $k['name'], 'mine' => $k['parent_id'] == $u['id'], 'status' => $label, 'late_min' => $s['late_min'] ?? null];
  }
  $rota = todayRota($gid);
  if ($missing > 0 && $rota['driver_id']) {
    $sent = q("SELECT 1 FROM notifications WHERE user_id=? AND text LIKE 'Not confirmed yet%' AND DATE(created)=CURDATE()", [$rota['driver_id']])->fetch();
    if (!$sent) notify([(int)$rota['driver_id']], "Not confirmed yet today: $missing child(ren). Check with the families before 07:00.");
  }
  out(['members' => $members, 'driver' => $rota['driver'], 'driver_id' => $rota['driver_id']]);
}

case 'notifs': {
  $u = need();
  out(q('SELECT id,text,created,read_at FROM notifications WHERE user_id=? ORDER BY id DESC LIMIT 20', [$u['id']])->fetchAll());
}

case 'group_messages': {
  $u = need(); $gid = (int)req('group_id', $in);
  if (!isMember($gid, $u['id'])) out(['error' => 'You are not part of this shared ride.'], 403);
  out(q('SELECT m.id,m.sender_id,m.message,m.created,u.name sender FROM group_messages m JOIN users u ON u.id=m.sender_id WHERE m.group_id=? ORDER BY m.id DESC LIMIT 100', [$gid])->fetchAll());
}
case 'group_message_send': {
  $u = need(); $gid = (int)req('group_id', $in); $message = trim((string)req('message', $in));
  if (!isMember($gid, $u['id'])) out(['error' => 'You are not part of this shared ride.'], 403);
  if (mb_strlen($message) > 1000) out(['error' => 'Messages can be up to 1000 characters.'], 422);
  q('INSERT INTO group_messages(group_id,sender_id,message) VALUES(?,?,?)', [$gid, $u['id'], $message]);
  notify(array_values(array_diff(groupMemberParents($gid), [(int)$u['id']])), userName($u['id']) . ' sent a message in your shared ride.');
  out(['ok' => 1]);
}

case 'notif_read': {
  $u = need();
  q('UPDATE notifications SET read_at=NOW() WHERE user_id=? AND read_at IS NULL', [$u['id']]);
  out(['ok' => 1]);
}

case 'trip_start': {
  $u = need();
  $gid = (int)req('group_id', $in);
  $g = groupRow($gid);
  if (!$g || $g['status'] !== 'active') out(['error' => 'The group is not active yet.'], 409);
  $rota = todayRota($gid);
  if ((int)$rota['driver_id'] !== (int)$u['id']) out(['error' => "Only today's driver can start the trip."], 403);
  $old = todayTrip($gid);
  if ($old && $old['status'] === 'completed') out(['error' => "Today's trip has already finished."], 409);
  $st = q('INSERT IGNORE INTO group_trips(group_id,driver_id,trip_date) VALUES(?,?,CURDATE())', [$gid, $u['id']]);
  if ($st->rowCount() > 0) notify(groupMemberParents($gid), 'The school run has started. Follow it on Shared rides.');
  out(['trip_id' => todayTrip($gid)['id']]);
}

// Demo GPS: the route points (driver home, each pickup, each school) for presentations
case 'trip_demo_points': {
  $u = need();
  $gid = (int)req('group_id', $in);
  $g = groupRow($gid);
  if (!$g || $g['status'] !== 'active') out(['error' => 'The group is not active.'], 409);
  $rota = todayRota($gid);
  if ((int)$rota['driver_id'] !== (int)$u['id']) out(['error' => 'Only today\'s driver can use the demo GPS.'], 403);
  $home = homeOf($u['id']);
  if (!$home || $home['home_lat'] === null || $home['home_lng'] === null) out(['error' => 'Save your home location first.'], 422);
  $points = [['label' => 'Driver home', 'lat' => (float)$home['home_lat'], 'lng' => (float)$home['home_lng']]];
  $kids = kidsInGroup($gid);
  foreach ($kids as $k) $points[] = ['label' => $k['name'] . ' pickup', 'lat' => (float)$k['home_lat'], 'lng' => (float)$k['home_lng']];
  $schools = [];
  foreach ($kids as $k) if (!isset($schools[$k['school_id']])) $schools[$k['school_id']] = ['label' => $k['school_name'] . ' drop-off', 'lat' => (float)$k['school_lat'], 'lng' => (float)$k['school_lng']];
  foreach ($schools as $s) $points[] = $s;
  out(['points' => $points]);
}

// Driver's phone posts its position while the trip is running
case 'trip_location': {
  $u = need();
  $gid = (int)req('group_id', $in);
  $t = todayTrip($gid);
  if (!$t || (int)$t['driver_id'] !== (int)$u['id'] || $t['status'] !== 'en_route') out(['error' => 'No trip in progress for you.'], 403);
  $la = (float)req('lat', $in); $ln = (float)req('lng', $in);
  if (abs($la) > 90 || abs($ln) > 180) out(['error' => 'Bad location.'], 422);
  q('INSERT INTO group_locations(trip_id,lat,lng,acc) VALUES(?,?,?,?)', [$t['id'], $la, $ln, isset($in['acc']) ? (float)$in['acc'] : null]);
  out(['ok' => 1]);
}

// Driver logs each child: got on the car, then arrived at school. The parent gets a message each time.
case 'trip_checkin': {
  $u = need();
  $gid = (int)req('group_id', $in); $sid = (int)req('student_id', $in);
  $kind = $in['kind'] ?? '';
  if (!in_array($kind, ['boarded', 'dropped'])) out(['error' => 'Unknown check-in.'], 422);
  $t = todayTrip($gid);
  if (!$t || (int)$t['driver_id'] !== (int)$u['id'] || $t['status'] !== 'en_route') out(['error' => 'No trip in progress for you.'], 403);
  if (!q('SELECT 1 FROM group_members WHERE group_id=? AND student_id=?', [$gid, $sid])->fetch()) out(['error' => 'Child is not in this group.'], 404);
  if ($kind === 'dropped') {
    $real = q('SELECT drop_code FROM students WHERE id=?', [$sid])->fetchColumn();
    if (!$real) out(['error' => 'The parent has not set a drop-off code yet.'], 409);
    if ((string)($in['code'] ?? '') !== (string)$real) out(['error' => 'Wrong drop-off code. Ask the adult collecting the child for the code.'], 403);
  }
  if ($kind === 'dropped' && !q("SELECT 1 FROM group_checkins WHERE trip_id=? AND student_id=? AND kind='boarded'", [$t['id'], $sid])->fetch())
    out(['error' => 'Log "Got on" before arrival.'], 409);
  if (q('SELECT 1 FROM group_checkins WHERE trip_id=? AND student_id=? AND kind=?', [$t['id'], $sid, $kind])->fetch()) out(['ok' => 1]);
  q('INSERT INTO group_checkins(trip_id,student_id,kind) VALUES(?,?,?)', [$t['id'], $sid, $kind]);
  $cn = q('SELECT name,parent_id FROM students WHERE id=?', [$sid])->fetch();
  $time = date('H:i');
  notify([$cn['parent_id']], $kind === 'boarded' ? "{$cn['name']} got on the car at $time." : "{$cn['name']} arrived at school at $time.");
  out(['ok' => 1]);
}

case 'trip_end': {
  $u = need();
  $gid = (int)req('group_id', $in);
  $t = todayTrip($gid);
  if (!$t || (int)$t['driver_id'] !== (int)$u['id']) out(['error' => 'Only the driver can end the trip.'], 403);
  if ($t['status'] === 'en_route') {
    q("UPDATE group_trips SET status='completed' WHERE id=?", [$t['id']]);
    notify(groupMemberParents($gid), 'The school run has finished.');
  }
  out(['ok' => 1]);
}

// What the families see: trip state, the car's last position and age, each child's status
case 'trip_view': {
  $u = need();
  $gid = (int)req('group_id', $in);
  if (!isMember($gid, $u['id'])) out(['error' => 'Not in this group.'], 403);
  $t = todayTrip($gid);
  $loc = null; $checks = [];
  if ($t) {
    $loc = q('SELECT lat,lng,acc,TIMESTAMPDIFF(SECOND,ts,NOW()) age FROM group_locations WHERE trip_id=? ORDER BY id DESC LIMIT 1', [$t['id']])->fetch() ?: null;
    foreach (q('SELECT student_id,kind,ts FROM group_checkins WHERE trip_id=? ORDER BY id', [$t['id']])->fetchAll() as $c)
      $checks[(int)$c['student_id']][$c['kind']] = substr($c['ts'], 11, 5);
  }
  $kids = [];
  foreach (kidsInGroup($gid) as $k) {
    $c = $checks[(int)$k['id']] ?? [];
    $state = isset($c['dropped']) ? 'arrived' : (isset($c['boarded']) ? 'onboard' : 'waiting');
    $gnames = array_column(q('SELECT name FROM child_guardians WHERE student_id=?', [$k['id']])->fetchAll(), 'name');
    $kids[] = ['id' => $k['id'], 'name' => $k['name'], 'mine' => $k['parent_id'] == $u['id'], 'state' => $state, 'seat' => $k['seat_need'], 'guardians' => $gnames,
      'boarded' => $c['boarded'] ?? null, 'dropped' => $c['dropped'] ?? null];
  }
  $rota = todayRota($gid);
  out(['trip' => $t ? ['id' => $t['id'], 'status' => $t['status'], 'started' => substr($t['started'], 11, 5)] : null,
    'location' => $loc, 'children' => $kids, 'driver' => $rota['driver'],
    'is_driver' => (int)$rota['driver_id'] === (int)$u['id']]);
}

case 'child_settings': {
  $u = need();
  $s = myStudent((int)req('student_id', $in), $u['id']);
  $seat = in_array($in['seat_need'] ?? '', ['none', 'booster', 'child_seat']) ? $in['seat_need'] : 'none';
  q('UPDATE students SET seat_need=? WHERE id=?', [$seat, $s['id']]);
  out(['ok' => 1]);
}

// The drop-off code: shown only to the parent, given to the adult who collects the child
case 'drop_code': {
  $u = need();
  $s = myStudent((int)req('student_id', $in), $u['id']);
  $code = q('SELECT drop_code FROM students WHERE id=?', [$s['id']])->fetchColumn();
  if (!$code) { $code = str_pad((string)random_int(0, 9999), 4, '0', STR_PAD_LEFT); q('UPDATE students SET drop_code=? WHERE id=?', [$code, $s['id']]); }
  out(['drop_code' => $code]);
}

case 'guardians': {
  $u = need();
  $s = myStudent((int)req('student_id', $in), $u['id']);
  out(q('SELECT id,name,phone FROM child_guardians WHERE student_id=? ORDER BY id', [$s['id']])->fetchAll());
}

case 'guardian_add': {
  $u = need();
  $s = myStudent((int)req('student_id', $in), $u['id']);
  $name = trim(req('name', $in));
  q('INSERT INTO child_guardians(student_id,name,phone) VALUES(?,?,?)', [$s['id'], substr($name, 0, 80), substr(trim($in['phone'] ?? ''), 0, 30)]);
  out(['ok' => 1]);
}

case 'guardian_del': {
  $u = need();
  q('DELETE FROM child_guardians WHERE id=? AND student_id IN (SELECT id FROM students WHERE parent_id=?)', [(int)req('id', $in), $u['id']]);
  out(['ok' => 1]);
}

default: out(['error' => 'Unknown action'], 404);
} } catch (Throwable $e) {
  if ($pdo->inTransaction()) $pdo->rollBack();
  out(['error' => 'Server error: ' . $e->getMessage()], 500);
}