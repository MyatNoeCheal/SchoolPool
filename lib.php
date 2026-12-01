<?php
date_default_timezone_set('Asia/Yangon');
$pdo=new PDO('mysql:host=127.0.0.1;dbname=carpool;charset=utf8mb4','root','',[PDO::ATTR_ERRMODE=>PDO::ERRMODE_EXCEPTION,PDO::ATTR_DEFAULT_FETCH_MODE=>PDO::FETCH_ASSOC,PDO::MYSQL_ATTR_INIT_COMMAND=>"SET time_zone = '+06:30'"]);
function q($sql,$p=[]){global $pdo;$s=$pdo->prepare($sql);$s->execute($p);return $s;}
function out($d,$c=200){http_response_code($c);header('Content-Type: application/json');echo json_encode($d);exit;}
// Per-tab auth: the browser sends the token in the X-Auth-Token header. Cookies are not used,
// so two accounts can be open in two tabs of the same browser, and cross-site forms cannot act as the user.
function bearer(){return $_SERVER['HTTP_X_AUTH_TOKEN']??'';}
function userById($id){return q('SELECT id,name,email,phone,role,suspended FROM users WHERE id=?',[$id])->fetch()?:null;}
function me(){$t=bearer();if($t==='')return null;$uid=q('SELECT user_id FROM auth_tokens WHERE token_hash=? AND expires>NOW()',[hash('sha256',$t)])->fetchColumn();return $uid?userById($uid):null;}
function issueToken($uid){$t=bin2hex(random_bytes(32));q('INSERT INTO auth_tokens(token_hash,user_id,expires) VALUES(?,?,NOW()+INTERVAL 14 DAY)',[hash('sha256',$t),$uid]);return $t;}
function tooManyAttempts($email){return (int)q("SELECT COUNT(*) FROM login_attempts WHERE email=? AND ts>NOW()-INTERVAL 15 MINUTE",[$email])->fetchColumn()>=5;}
function logAttempt($email){q('INSERT INTO login_attempts(email) VALUES(?)',[$email]);}
// Detour rule: extra distance must stay within 25% of the direct drive (plus 0.5 km). Returns [ok, extra_km, direct_km].
function detourCheck($pts){$n=count($pts)-1;$direct=hav($pts[0][0],$pts[0][1],$pts[$n][0],$pts[$n][1]);$extra=pathLen($pts)-$direct;return [$extra<=$direct*0.25+0.5,$extra,$direct];}
// Families have one account type, 'parent'. Old 'rider'/'driver' checks accept a parent;
// whether a parent may DRIVE is decided by isVerified($id,'driver') (approved licence + vehicle).
function need($role=null){$u=me();if(!$u)out(['error'=>'Please log in first.'],401);
 $ok=!$role||$u['role']==='admin'||$u['role']===$role||($u['role']==='parent'&&in_array($role,['rider','driver']));
 if(!$ok)out(['error'=>'This action is not available for your account type.'],403);return $u;}
function hav($a,$b,$c,$d){$r=6371;$p=M_PI/180;$x=sin(($c-$a)*$p/2)**2+cos($a*$p)*cos($c*$p)*sin(($d-$b)*$p/2)**2;return 2*$r*asin(sqrt($x));}
function segDist($p,$a,$b){ // km from point to segment, local flat projection
 $k=111.32*cos($a[0]*M_PI/180);$f=fn($t)=>[($t[1]-$a[1])*$k,($t[0]-$a[0])*110.57];
 [$px,$py]=$f($p);[$bx,$by]=$f($b);$l=$bx*$bx+$by*$by;$t=$l?max(0,min(1,($px*$bx+$py*$by)/$l)):0;
 return hypot($px-$t*$bx,$py-$t*$by);}
function routeDist($p,$pts){$m=1e9;for($i=0;$i<count($pts)-1;$i++)$m=min($m,segDist($p,$pts[$i],$pts[$i+1]));return $m;}
function pathLen($pts){$s=0;for($i=0;$i<count($pts)-1;$i++)$s+=hav($pts[$i][0],$pts[$i][1],$pts[$i+1][0],$pts[$i+1][1]);return $s;}
function verifiedLayers($uid){return array_column(q("SELECT layer FROM verifications WHERE user_id=? AND status='approved' AND (expires IS NULL OR expires>=CURDATE())",[$uid])->fetchAll(),'layer');}
function isVerified($uid,$role){$need=$role==='driver'?['phone','id','license','vehicle']:['phone','id'];if(q('SELECT suspended FROM users WHERE id=?',[$uid])->fetchColumn())return false;return !array_diff($need,verifiedLayers($uid));}
// Uploaded documents live outside the web root (C:\xampp\schoolpool_private), so nobody can open them by URL.
function privateDir(){$d=dirname(__DIR__,2).'/schoolpool_private';if(!is_dir($d))mkdir($d,0700,true);return $d;}
function seatsLeft($sid){return (int)q("SELECT s.seats_total-(SELECT COUNT(*) FROM bookings b WHERE b.schedule_id=s.id AND b.status='active' AND b.end_date>=CURDATE()) n FROM schedules s WHERE id=?",[$sid])->fetchColumn();}
function routePts($sid){$s=q('SELECT origin_lat,origin_lng FROM schedules WHERE id=?',[$sid])->fetch();$p=[[(float)$s['origin_lat'],(float)$s['origin_lng']]];foreach(q('SELECT lat,lng FROM stops WHERE schedule_id=? ORDER BY seq',[$sid])->fetchAll() as $t)$p[]=[(float)$t['lat'],(float)$t['lng']];return $p;}
function rating($did){return q('SELECT ROUND(AVG(stars),1) avg,COUNT(*) n FROM ratings WHERE driver_id=?',[$did])->fetch();}
function tripStatus($sid){
 $b=q("SELECT b.*,s.depart_time,s.driver_id,sc.name school,st.name student,u.name driver,u.phone driver_phone,v.make,v.model,v.plate,v.color FROM bookings b JOIN schedules s ON s.id=b.schedule_id JOIN schools sc ON sc.id=s.school_id JOIN students st ON st.id=b.student_id JOIN users u ON u.id=s.driver_id LEFT JOIN vehicles v ON v.user_id=s.driver_id WHERE b.student_id=? AND b.status='active' AND CURDATE() BETWEEN b.start_date AND b.end_date LIMIT 1",[$sid])->fetch();
 if(!$b)return ['state'=>'none'];
 $stops=q('SELECT * FROM stops WHERE schedule_id=? ORDER BY seq',[$b['schedule_id']])->fetchAll();
 $t=q('SELECT * FROM trips WHERE schedule_id=? AND trip_date=CURDATE()',[$b['schedule_id']])->fetch();
 $r=['booking'=>$b,'stops'=>$stops,'state'=>$t?$t['status']:'not_started','trip_id'=>$t['id']??null,'live'=>false,'checkins'=>[],'verified'=>isVerified($b['driver_id'],'driver')];
 if($t){
  foreach(['driver','child'] as $src){$r['loc_'.$src]=q("SELECT lat,lng,acc,TIMESTAMPDIFF(SECOND,ts,NOW()) age FROM locations WHERE trip_id=? AND source=? ORDER BY id DESC LIMIT 1",[$t['id'],$src])->fetch()?:null;}
  $r['checkins']=q("SELECT kind,stop_name,booking_id,ts FROM checkins WHERE trip_id=? AND (booking_id=? OR booking_id IS NULL) ORDER BY id",[$t['id'],$b['id']])->fetchAll();
  foreach(['loc_driver','loc_child'] as $k)if($r[$k]&&$r[$k]['age']<=120&&($r[$k]['acc']===null||$r[$k]['acc']<=300))$r['live']=true;
  $names=array_column(array_filter($r['checkins'],fn($c)=>$c['kind']==='checkpoint'),'stop_name');
  $idx=-1;foreach($stops as $i=>$s)if(in_array($s['name'],$names))$idx=$i;
  $r['last_checkpoint']=$idx>=0?$stops[$idx]:null;$r['next_stop']=$stops[min($idx+1,count($stops)-1)];
  $kinds=array_column($r['checkins'],'kind');
  $r['child_state']=in_array('dropped',$kinds)?'Dropped off':(in_array('boarded',$kinds)?'On board':'Waiting for pickup');
 }
 return $r;}