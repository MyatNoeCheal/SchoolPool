<?php
require 'lib.php';
$in=json_decode(file_get_contents('php://input'),true)?:[];
$a=$_GET['a']??'';$pdo=$GLOBALS['pdo'];
function req($k,$in){if(!isset($in[$k])||$in[$k]==='')out(['error'=>"Missing field: $k"],422);return $in[$k];}
try{switch($a){
case 'register':
 // Every family signs up as a parent. Driving is unlocked later by approved licence + vehicle.
 $e=trim($in['email']??'');$n=trim($in['name']??'');$p=$in['pass']??'';$r='parent';
 if(!$n||!filter_var($e,FILTER_VALIDATE_EMAIL)||strlen($p)<8)out(['error'=>'Enter a name, a valid email and a password of 8+ characters.'],422);
 if(q('SELECT 1 FROM users WHERE email=?',[$e])->fetch())out(['error'=>'That email is already registered.'],409);
 q('INSERT INTO users(name,email,phone,pass,role) VALUES(?,?,?,?,?)',[$n,$e,trim($in['phone']??''),password_hash($p,PASSWORD_DEFAULT),$r]);
 $id=$pdo->lastInsertId();out(['user'=>userById($id),'token'=>issueToken($id)]);
case 'login':
 $email=trim($in['email']??'');
 if(tooManyAttempts($email))out(['error'=>'Too many failed attempts. Wait 15 minutes and try again.'],429);
 $u=q('SELECT * FROM users WHERE email=?',[$email])->fetch();
 if(!$u||!password_verify($in['pass']??'',$u['pass'])){logAttempt($email);out(['error'=>'Wrong email or password.'],401);}
 q('DELETE FROM login_attempts WHERE email=?',[$email]);
 out(['user'=>userById($u['id']),'token'=>issueToken($u['id'])]);
case 'logout':q('DELETE FROM auth_tokens WHERE token_hash=?',[hash('sha256',bearer())]);out(['ok'=>1]);
case 'me':out(['user'=>me()]);
case 'schools':out(q('SELECT * FROM schools ORDER BY name')->fetchAll());

// ---- verification layers ----
case 'verif_list':$u=need();
 out(['layers'=>q('SELECT layer,detail,status FROM verifications WHERE user_id=?',[$u['id']])->fetchAll(),
  'verified'=>isVerified($u['id'],'rider'),'can_drive'=>isVerified($u['id'],'driver'),
  'vehicle'=>q('SELECT * FROM vehicles WHERE user_id=?',[$u['id']])->fetch()?:null]);
case 'verif_submit':$u=need();$l=req('layer',$in);$d=trim(req('detail',$in));
 if(!in_array($l,['phone','id','license','vehicle']))out(['error'=>'Unknown layer'],422);
 q("INSERT INTO verifications(user_id,layer,detail,status) VALUES(?,?,?,'pending') ON DUPLICATE KEY UPDATE detail=VALUES(detail),status='pending'",[$u['id'],$l,substr($d,0,200)]);out(['ok'=>1]);
case 'verif_upload':$u=need();$l=$_POST['layer']??'';
 if(!in_array($l,['phone','id','license','vehicle']))out(['error'=>'Unknown layer'],422);
 $f=$_FILES['doc']??null;
 if(!$f||$f['error']===UPLOAD_ERR_NO_FILE)out(['error'=>'Choose a photo or PDF of the document.'],422);
 if($f['error']===UPLOAD_ERR_INI_SIZE||$f['error']===UPLOAD_ERR_FORM_SIZE||$f['size']>5*1024*1024)out(['error'=>'File is larger than 5 MB.'],422);
 if($f['error']!==UPLOAD_ERR_OK)out(['error'=>'Upload failed. Try again.'],422);
 $mime=(new finfo(FILEINFO_MIME_TYPE))->file($f['tmp_name']);$ext=['image/jpeg'=>'jpg','image/png'=>'png','application/pdf'=>'pdf'][$mime]??null;
 if(!$ext)out(['error'=>'Only JPG, PNG or PDF files are accepted.'],422);
 $exp=$_POST['expires']??'';
 if($l==='phone')$exp=null;elseif(!$exp||$exp<date('Y-m-d'))out(['error'=>'Enter an expiry date that is today or later.'],422);
 $dir=privateDir();$name=bin2hex(random_bytes(16)).'.'.$ext;
 if(!move_uploaded_file($f['tmp_name'],$dir.'/'.$name))out(['error'=>'Could not save the file on the server.'],500);
 $old=q('SELECT file_path FROM verifications WHERE user_id=? AND layer=?',[$u['id'],$l])->fetchColumn();if($old)@unlink($dir.'/'.$old);
 q("INSERT INTO verifications(user_id,layer,detail,status,file_path,expires) VALUES(?,?,?,'pending',?,?) ON DUPLICATE KEY UPDATE detail=VALUES(detail),status='pending',file_path=VALUES(file_path),expires=VALUES(expires)",[$u['id'],$l,substr(trim($_POST['detail']??''),0,200),$name,$exp]);
 out(['ok'=>1]);
case 'expiring':$u=need();
 out(q("SELECT layer,expires,DATEDIFF(expires,CURDATE()) days FROM verifications WHERE user_id=? AND status='approved' AND expires IS NOT NULL AND expires<=CURDATE()+INTERVAL 30 DAY",[$u['id']])->fetchAll());
case 'doc_view':need('admin');$row=q('SELECT file_path FROM verifications WHERE id=?',[(int)($_GET['id']??0)])->fetch();
 if(!$row||!$row['file_path'])out(['error'=>'No document on file.'],404);
 $p=privateDir().'/'.basename($row['file_path']);$ext=pathinfo($p,PATHINFO_EXTENSION);
 header('Content-Type: '.(['jpg'=>'image/jpeg','png'=>'image/png','pdf'=>'application/pdf'][$ext]??'application/octet-stream'));header('Cache-Control: no-store');header('X-Content-Type-Options: nosniff');readfile($p);exit;
case 'admin_roster':need('admin');$sid=(int)req('school_id',$in);$n=0;
 foreach(($in['rows']??[]) as $r){$no=trim($r['enrol_no']??'');$nm=trim($r['name']??'');if($no===''||$nm==='')continue;
  q('INSERT INTO school_roster(school_id,enrol_no,student_name) VALUES(?,?,?) ON DUPLICATE KEY UPDATE student_name=VALUES(student_name)',[$sid,substr($no,0,40),substr($nm,0,80)]);$n++;}
 q("UPDATE students s JOIN school_roster r ON r.school_id=s.school_id AND r.enrol_no=s.school_no AND LOWER(r.student_name)=LOWER(s.name) SET s.status='approved',s.roster_match=1 WHERE s.status='pending'");
 out(['imported'=>$n]);
case 'admin_pending':need('admin');
 out(['verifs'=>q("SELECT v.id,u.name,u.role,v.layer,v.detail,v.expires,v.file_path FROM verifications v JOIN users u ON u.id=v.user_id WHERE v.status='pending'")->fetchAll(),
 'students'=>q("SELECT s.id,s.name,s.school_no,s.roster_match,sc.name school,u.name parent FROM students s JOIN schools sc ON sc.id=s.school_id JOIN users u ON u.id=s.parent_id WHERE s.status='pending'")->fetchAll(),
 'suspended'=>q("SELECT id,name,suspended_reason FROM users WHERE suspended=1")->fetchAll(),
 'reports'=>q("SELECT r.id,r.category,r.detail,r.created,u.name reporter FROM reports r JOIN users u ON u.id=r.reporter_id WHERE r.status='open' ORDER BY r.id DESC")->fetchAll()]);
case 'admin_review':need('admin');$st=in_array($in['status']??'',['approved','rejected','reviewed'])?$in['status']:'rejected';
 if(($in['kind']??'')==='unsuspend'){q('UPDATE users SET suspended=0,suspended_reason=NULL WHERE id=?',[(int)$in['id']]);out(['ok'=>1]);}
 $t=['verif'=>'verifications','student'=>'students','report'=>'reports'][$in['kind']??'']??out(['error'=>'bad kind'],422);
 if($t==='verifications'&&$st==='approved'){$v=q('SELECT expires FROM verifications WHERE id=?',[(int)$in['id']])->fetch();
  if($v&&$v['expires']!==null&&$v['expires']<date('Y-m-d'))out(['error'=>'This document has already expired. Ask for a current one.'],422);}
 if($t==='verifications'){
  $v=q('SELECT user_id,layer FROM verifications WHERE id=?',[(int)$in['id']])->fetch();
  if(!$v)out(['error'=>'Verification record not found.'],404);
  q("UPDATE verifications SET status=? WHERE id=?",[$st,(int)$in['id']]);
  $label=ucfirst($v['layer']);
  $text=$st==='approved' ? "$label verification approved. You can view your updated status in Verification." : "$label verification was not approved. Please review it and submit again.";
  q('INSERT INTO notifications(user_id,text) VALUES(?,?)',[(int)$v['user_id'],$text]);
  out(['ok'=>1]);
 }
 q("UPDATE $t SET status=? WHERE id=?",[$st,(int)$in['id']]);out(['ok'=>1]);

// ---- parent: students ----
case 'student_add':$u=need('rider');
 $sch=(int)req('school_id',$in);$no=trim(req('school_no',$in));$nm=trim(req('name',$in));
 $m=q('SELECT 1 FROM school_roster WHERE school_id=? AND enrol_no=? AND LOWER(student_name)=LOWER(?)',[$sch,$no,$nm])->fetch();
 q('INSERT INTO students(parent_id,name,grade,school_id,school_no,status,roster_match) VALUES(?,?,?,?,?,?,?)',[$u['id'],$nm,$in['grade']??'',$sch,$no,$m?'approved':'pending',$m?1:0]);out(['ok'=>1,'auto_approved'=>(bool)$m]);
case 'students':$u=need('rider');out(q('SELECT s.*,sc.name school,sc.lat,sc.lng FROM students s JOIN schools sc ON sc.id=s.school_id WHERE parent_id=?',[$u['id']])->fetchAll());

// ---- driving parent ----
case 'vehicle_save':$u=need('driver');
 $seats=(int)($in['seats']??0);if($seats<2)out(['error'=>'Enter the total number of seats, including the driver.'],422);
 if(trim($in['plate']??'')==='')out(['error'=>'Enter the number plate.'],422);
 q('INSERT INTO vehicles(user_id,make,model,plate,color,year,seats) VALUES(?,?,?,?,?,?,?) ON DUPLICATE KEY UPDATE make=VALUES(make),model=VALUES(model),plate=VALUES(plate),color=VALUES(color),year=VALUES(year),seats=VALUES(seats)',
 [$u['id'],$in['make']??'',$in['model']??'',strtoupper(trim($in['plate'])),$in['color']??'',(int)($in['year']??0),$seats]);out(['ok'=>1]);
case 'schedule_save':$u=need('driver');
 if(!isVerified($u['id'],'driver'))out(['error'=>'Complete all four verification layers (phone, ID, licence, vehicle) before publishing.'],403);
 $v=q('SELECT seats FROM vehicles WHERE user_id=?',[$u['id']])->fetch();if(!$v)out(['error'=>'Add your vehicle first.'],422);
 $sc=q('SELECT * FROM schools WHERE id=?',[(int)req('school_id',$in)])->fetch();if(!$sc)out(['error'=>'Pick a school.'],422);
 $months=(int)($in['commit_months']??1);if($months<1)out(['error'=>'Commitment must be at least 1 month.'],422);
 $seats=(int)req('seats',$in);if($seats<1||$seats>$v['seats']-1)out(['error'=>'Seat units must be between 1 and '.($v['seats']-1).' (driver keeps one seat).'],422);
 $price=(float)req('price',$in);if($price<=0)out(['error'=>'Enter a monthly price.'],422);
 $stops=$in['stops']??[];$o=[(float)$in['origin_lat'],(float)$in['origin_lng']];if(!$o[0])out(['error'=>'Click the map to set your starting point.'],422);
 $pts=[$o];foreach($stops as $s)$pts[]=[(float)$s['lat'],(float)$s['lng']];$pts[]=[(float)$sc['lat'],(float)$sc['lng']];
 [$ok,$extra,$direct]=detourCheck($pts);$path=$direct+$extra;
 if(!$ok)out(['error'=>sprintf('These stops add a %.1f km detour over your direct %.1f km drive. Keep stops along your existing path.',$extra,$direct)],422);
 $pdo->beginTransaction();
 q('INSERT INTO schedules(driver_id,school_id,origin_name,origin_lat,origin_lng,days,depart_time,seats_total,monthly_price,commit_months,max_detour_km) VALUES(?,?,?,?,?,?,?,?,?,?,?)',
 [$u['id'],$sc['id'],$in['origin_name']?:'Start',$o[0],$o[1],$in['days']?:'Mon,Tue,Wed,Thu,Fri',$in['depart_time']?:'07:30',$seats,$price,$months,(float)($in['max_detour_km']??1.5)]);
 $id=$pdo->lastInsertId();$i=1;
 foreach($stops as $s)q('INSERT INTO stops(schedule_id,seq,name,lat,lng,is_dropoff) VALUES(?,?,?,?,?,1)',[$id,$i++,$s['name']?:'Stop '.$i,$s['lat'],$s['lng']]);
 q('INSERT INTO stops(schedule_id,seq,name,lat,lng,is_dropoff) VALUES(?,?,?,?,?,1)',[$id,$i,$sc['name'],$sc['lat'],$sc['lng']]);
 $pdo->commit();out(['id'=>$id,'detour_km'=>round($path-$direct,2)]);
case 'my_schedules':$u=need('driver');
 $r=q('SELECT s.*,sc.name school FROM schedules s JOIN schools sc ON sc.id=s.school_id WHERE driver_id=? ORDER BY id DESC',[$u['id']])->fetchAll();
 foreach($r as &$s){$s['seats_left']=seatsLeft($s['id']);$s['stops']=q('SELECT * FROM stops WHERE schedule_id=? ORDER BY seq',[$s['id']])->fetchAll();
  $s['trip']=q('SELECT * FROM trips WHERE schedule_id=? AND trip_date=CURDATE()',[$s['id']])->fetch()?:null;
  $s['passengers']=q("SELECT b.id booking_id,st.name student,b.pickup_name,b.end_date,(SELECT kind FROM checkins c WHERE c.booking_id=b.id AND c.trip_id=? ORDER BY c.id DESC LIMIT 1) last_kind FROM bookings b JOIN students st ON st.id=b.student_id WHERE b.schedule_id=? AND b.status='active' AND b.end_date>=CURDATE()",[$s['trip']['id']??0,$s['id']])->fetchAll();}
 out($r);

// ---- matching & profile ----
case 'search':need();
 $school=(int)req('school_id',$in);$pl=isset($in['lat'])?[(float)$in['lat'],(float)$in['lng']]:null;$res=[];
 foreach(q("SELECT s.*,u.name driver,sc.name school FROM schedules s JOIN users u ON u.id=s.driver_id JOIN schools sc ON sc.id=s.school_id WHERE s.active=1") as $s){
  $left=seatsLeft($s['id']);if($left<1)continue;
  $pts=routePts($s['id']);$stops=q('SELECT * FROM stops WHERE schedule_id=? ORDER BY seq',[$s['id']])->fetchAll();
  $same=$s['school_id']==$school;$score=$same?50:0;$near=null;$why=[];
  if($same)$why[]='Same school';
  if($pl){$d=routeDist($pl,$pts);$near=$d;
   foreach($stops as $t)if(hav($pl[0],$pl[1],$t['lat'],$t['lng'])<=0.6&&!$same){$score+=25;$why[]='Drop-off "'.$t['name'].'" on route';break;}
   if($d<=0.5){$score+=40;$why[]=sprintf('Pickup %.0f m from route',$d*1000);}elseif($d<=$s['max_detour_km']){$score+=15;$why[]=sprintf('Small detour (%.1f km)',$d);}elseif($same)$score-=20;else continue;}
  if(!$same&&$score<25)continue;
  $r=rating($s['driver_id']);
  $res[]=['id'=>$s['id'],'driver_id'=>$s['driver_id'],'driver'=>$s['driver'],'school'=>$s['school'],'depart'=>substr($s['depart_time'],0,5),'days'=>$s['days'],'price'=>$s['monthly_price'],'seats_left'=>$left,'commit_months'=>$s['commit_months'],'score'=>$score,'why'=>$why,'verified'=>isVerified($s['driver_id'],'driver'),'rating'=>$r,'route'=>$pts,'stops'=>$stops];}
 usort($res,fn($x,$y)=>$y['score']<=>$x['score']);out($res);
case 'driver_profile':need();$id=(int)req('id',$in);
 $d=q('SELECT id,name,created FROM users WHERE id=? AND role="parent"',[$id])->fetch();if(!$d)out(['error'=>'Not found'],404);
 $days=q('SELECT days FROM schedules WHERE driver_id=? AND active=1',[$id])->fetchAll();$perWeek=0;foreach($days as $x)$perWeek+=count(explode(',',$x['days']));
 $done=(int)q("SELECT COUNT(*) FROM trips t JOIN schedules s ON s.id=t.schedule_id WHERE s.driver_id=? AND t.status='completed' AND t.trip_date>=CURDATE()-INTERVAL 30 DAY",[$id])->fetchColumn();
 $exp=max(1,round($perWeek*30/7));
 out(['driver'=>$d,'layers'=>verifiedLayers($id),'verified'=>isVerified($id,'driver'),'vehicle'=>q('SELECT make,model,color,year,seats,plate FROM vehicles WHERE user_id=?',[$id])->fetch(),
 'consistency'=>['completed'=>$done,'expected'=>$exp,'pct'=>min(100,round($done/$exp*100))],'rating'=>rating($id),
 'reviews'=>q('SELECT r.stars,r.comment,r.created FROM ratings r WHERE driver_id=? ORDER BY id DESC LIMIT 5',[$id])->fetchAll()]);

// ---- booking with atomic seat reservation ----
case 'book':$u=need('rider');
 $sid=(int)req('schedule_id',$in);$stu=q('SELECT * FROM students WHERE id=? AND parent_id=?',[(int)req('student_id',$in),$u['id']])->fetch();
 if(!$stu)out(['error'=>'Choose one of your students.'],422);
 if($stu['status']!=='approved')out(['error'=>'Student verification is still pending.'],403);
 if(!isVerified($u['id'],'rider'))out(['error'=>'Verify your phone and ID before booking.'],403);
 $months=max(1,(int)($in['months']??1));$start=$in['start_date']??date('Y-m-d');if($start<date('Y-m-d'))out(['error'=>'Start date is in the past.'],422);
 $pdo->beginTransaction();
 $s=q('SELECT * FROM schedules WHERE id=? AND active=1 FOR UPDATE',[$sid])->fetch(); // row lock = atomic
 if(!$s){$pdo->rollBack();out(['error'=>'Schedule unavailable.'],404);}
 if($months<$s['commit_months']){$pdo->rollBack();out(['error'=>"This driver requires at least {$s['commit_months']} month(s)."],422);}
 if(!isVerified($s['driver_id'],'driver')){$pdo->rollBack();out(['error'=>'Driver is not fully verified.'],403);}
 if(q("SELECT 1 FROM bookings WHERE schedule_id=? AND student_id=? AND status='active' AND end_date>=CURDATE()",[$sid,$stu['id']])->fetch()){$pdo->rollBack();out(['error'=>'Already booked on this schedule.'],409);}
 $taken=(int)q("SELECT COUNT(*) FROM bookings WHERE schedule_id=? AND status='active' AND end_date>=CURDATE()",[$sid])->fetchColumn();
 if($taken>=$s['seats_total']){$pdo->rollBack();out(['error'=>'Sorry, the last seat was just taken.'],409);}
 $end=date('Y-m-d',strtotime("$start +$months month -1 day"));
 q('INSERT INTO bookings(schedule_id,student_id,parent_id,pickup_name,pickup_lat,pickup_lng,dropoff_stop_id,start_date,end_date) VALUES(?,?,?,?,?,?,?,?,?)',[$sid,$stu['id'],$u['id'],$in['pickup_name']??'Pickup',$in['lat']??null,$in['lng']??null,(int)($in['dropoff_stop_id']??0)?:null,$start,$end]);
 $pdo->commit();out(['ok'=>1,'start'=>$start,'end'=>$end,'seats_left'=>$s['seats_total']-$taken-1]);
case 'bookings':$u=need('rider');
 out(q("SELECT b.*,st.name student,s.depart_time,s.monthly_price,s.driver_id,d.name driver,sc.name school,(SELECT COUNT(*) FROM ratings r WHERE r.booking_id=b.id) rated FROM bookings b JOIN students st ON st.id=b.student_id JOIN schedules s ON s.id=b.schedule_id JOIN users d ON d.id=s.driver_id JOIN schools sc ON sc.id=s.school_id WHERE b.parent_id=? ORDER BY b.id DESC",[$u['id']])->fetchAll());
case 'cancel_booking':$u=need('rider');$b=q('SELECT * FROM bookings WHERE id=? AND parent_id=?',[(int)$in['id'],$u['id']])->fetch();
 if(!$b)out(['error'=>'Not found'],404);if($b['end_date']>=date('Y-m-d')&&$b['status']==='active')out(['error'=>'The minimum commitment runs until '.$b['end_date'].'. You can cancel after that date.'],409);
 q("UPDATE bookings SET status='ended' WHERE id=?",[$b['id']]);out(['ok'=>1]);
case 'rate':$u=need('rider');$b=q('SELECT b.id,s.driver_id FROM bookings b JOIN schedules s ON s.id=b.schedule_id WHERE b.id=? AND b.parent_id=?',[(int)$in['booking_id'],$u['id']])->fetch();
 if(!$b)out(['error'=>'Not found'],404);$st=max(1,min(5,(int)$in['stars']));
 q('INSERT INTO ratings(booking_id,driver_id,parent_id,stars,comment) VALUES(?,?,?,?,?) ON DUPLICATE KEY UPDATE stars=VALUES(stars),comment=VALUES(comment)',[$b['id'],$b['driver_id'],$u['id'],$st,substr($in['comment']??'',0,300)]);out(['ok'=>1]);

// ---- trips, GPS, check-ins ----
case 'trip_start':$u=need('driver');$sid=(int)req('schedule_id',$in);
 if(!q('SELECT 1 FROM schedules WHERE id=? AND driver_id=?',[$sid,$u['id']])->fetch())out(['error'=>'Not your schedule'],403);
 q('INSERT IGNORE INTO trips(schedule_id,trip_date) VALUES(?,CURDATE())',[$sid]);out(['trip_id'=>q('SELECT id FROM trips WHERE schedule_id=? AND trip_date=CURDATE()',[$sid])->fetchColumn()]);
case 'trip_end':$u=need('driver');q("UPDATE trips t JOIN schedules s ON s.id=t.schedule_id SET t.status='completed' WHERE t.id=? AND s.driver_id=?",[(int)$in['trip_id'],$u['id']]);out(['ok'=>1]);
case 'loc':$u=need();$tid=(int)req('trip_id',$in);$src=($in['source']??'')==='child'?'child':'driver';
 $ok=$src==='driver'?q('SELECT 1 FROM trips t JOIN schedules s ON s.id=t.schedule_id WHERE t.id=? AND s.driver_id=?',[$tid,$u['id']])->fetch()
  :q('SELECT 1 FROM trips t JOIN bookings b ON b.schedule_id=t.schedule_id WHERE t.id=? AND b.parent_id=? AND b.status="active"',[$tid,$u['id']])->fetch();
 if(!$ok)out(['error'=>'Not allowed to post location for this trip'],403);
 $la=(float)$in['lat'];$ln=(float)$in['lng'];if(abs($la)>90||abs($ln)>180)out(['error'=>'Bad coordinates'],422);
 q('INSERT INTO locations(trip_id,source,lat,lng,acc) VALUES(?,?,?,?,?)',[$tid,$src,$la,$ln,isset($in['acc'])?(float)$in['acc']:null]);out(['ok'=>1]);
case 'checkin':$u=need();$tid=(int)req('trip_id',$in);$kind=$in['kind']??'';if(!in_array($kind,['boarded','dropped','checkpoint']))out(['error'=>'bad kind'],422);
 $t=q('SELECT t.id,s.driver_id,t.schedule_id FROM trips t JOIN schedules s ON s.id=t.schedule_id WHERE t.id=?',[$tid])->fetch();
 if(!$t)out(['error'=>'Trip not found'],404);
 if($t['driver_id']!=$u['id'])out(['error'=>'Only the driver can log check-ins.'],403);
 $bid=null;
 if($kind!=='checkpoint'){$bid=(int)($in['booking_id']??0);
  if(!q('SELECT 1 FROM bookings WHERE id=? AND schedule_id=? AND status="active"',[$bid,$t['schedule_id']])->fetch())out(['error'=>'That passenger is not on this trip.'],422);}
 q('INSERT INTO checkins(trip_id,booking_id,kind,stop_name) VALUES(?,?,?,?)',[$tid,$bid,$kind,$in['stop_name']??null]);out(['ok'=>1]);
case 'trip_status':$u=need('rider');$sid=(int)req('student_id',$in);
 if(!q('SELECT 1 FROM students WHERE id=? AND parent_id=?',[$sid,$u['id']])->fetch())out(['error'=>'Not your student'],403);out(tripStatus($sid));

// ---- trusted contacts & safety ----
case 'contact_add':$u=need('rider');q('INSERT INTO contacts(parent_id,name,phone,token) VALUES(?,?,?,?)',[$u['id'],trim(req('name',$in)),$in['phone']??'',bin2hex(random_bytes(16))]);out(['ok'=>1]);
case 'contacts':$u=need('rider');out(q('SELECT * FROM contacts WHERE parent_id=?',[$u['id']])->fetchAll());
case 'contact_del':$u=need('rider');q('DELETE FROM contacts WHERE id=? AND parent_id=?',[(int)$in['id'],$u['id']]);out(['ok'=>1]);
case 'share_view': // public, read-only via secret token
 $c=q('SELECT parent_id,name FROM contacts WHERE token=?',[$in['token']??''])->fetch();if(!$c)out(['error'=>'This sharing link is invalid or was removed.'],404);
 $o=[];foreach(q('SELECT id FROM students WHERE parent_id=?',[$c['parent_id']])->fetchAll() as $s){$t=tripStatus($s['id']);if($t['state']!=='none'){unset($t['booking']['driver_phone']);$o[]=$t;}}out(['for'=>$c['name'],'trips'=>$o]);
case 'report':$u=need();$tid=(int)($in['trip_id']??0)?:null;$sid=(int)($in['schedule_id']??0)?:null;
 if(!$sid&&$tid){$sid=(int)q('SELECT schedule_id FROM trips WHERE id=?',[$tid])->fetchColumn()?:null;}
 q('INSERT INTO reports(reporter_id,trip_id,schedule_id,category,detail) VALUES(?,?,?,?,?)',[$u['id'],$tid,$sid,substr($in['category']??'other',0,40),substr($in['detail']??'',0,1000)]);
 if($sid){$d=q('SELECT driver_id FROM schedules WHERE id=?',[$sid])->fetchColumn();
  if($d){$n=(int)q("SELECT COUNT(DISTINCT r.reporter_id) FROM reports r JOIN schedules s ON s.id=r.schedule_id WHERE s.driver_id=? AND r.created>NOW()-INTERVAL 30 DAY",[$d])->fetchColumn();
   if($n>=3)q("UPDATE users SET suspended=1,suspended_reason='Safety reports from 3 parents in 30 days. Under review.' WHERE id=? AND suspended=0",[$d]);}}
 out(['ok'=>1]);
default:out(['error'=>'Unknown action'],404);
}}catch(Throwable $e){if($pdo->inTransaction())$pdo->rollBack();out(['error'=>'Server error: '.$e->getMessage()],500);}