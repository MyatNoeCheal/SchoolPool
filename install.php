<?php // Run once: http://localhost/schoolpool/install.php  (XAMPP MySQL: root, no password)
date_default_timezone_set('Asia/Yangon');
$pdo=new PDO('mysql:host=127.0.0.1;charset=utf8mb4','root','',[PDO::ATTR_ERRMODE=>PDO::ERRMODE_EXCEPTION,PDO::MYSQL_ATTR_INIT_COMMAND=>"SET time_zone = '+06:30'"]);
$pdo->exec('DROP DATABASE IF EXISTS carpool');
$pdo->exec(file_get_contents(__DIR__.'/schema.sql'));
$pdo->exec('USE carpool');
$pdo->exec("INSERT INTO schools(name,lat,lng) VALUES('MIS Primary (demo)',16.8409,96.1294),('Yangon Int. School (demo)',16.8105,96.1561),('Bahan High School (demo)',16.8160,96.1470)");
$h=password_hash('demo1234',PASSWORD_DEFAULT);
$u=$pdo->prepare('INSERT INTO users(name,email,phone,pass,role) VALUES(?,?,?,?,?)');
// One family account type. Aung can drive because his licence and vehicle are approved; Su Myat joins rides only.
foreach([['Admin','admin@demo.test','',$h,'admin'],['Aung (Parent, drives)','driver@demo.test','+95 9 111',$h,'parent'],['Su Myat (Parent)','parent@demo.test','+95 9 222',$h,'parent']] as $r)$u->execute($r);
foreach([2=>['phone','id','license','vehicle'],3=>['phone','id']] as $id=>$ls)foreach($ls as $l)$pdo->exec("INSERT INTO verifications(user_id,layer,detail,status) VALUES($id,'$l','demo','approved')");
$pdo->exec("INSERT INTO vehicles(user_id,make,model,plate,color,year,seats) VALUES(2,'Toyota','Probox','1A/1234','White',2018,4)");
$pdo->exec("UPDATE users SET home_lat=16.8250,home_lng=96.1330,home_name='Home' WHERE id=2");
$pdo->exec("UPDATE users SET home_lat=16.8230,home_lng=96.1305,home_name='Home' WHERE id=3");
$pdo->exec("INSERT INTO students(parent_id,name,grade,school_id,school_no,status,school_start,pickup_time) VALUES(3,'Su','Grade 4',1,'S-1001','approved','08:00:00','07:35:00'),(2,'Min Min','Grade 3',1,'S-1002','approved','08:00:00','07:30:00')");
$pdo->exec("INSERT INTO schedules(driver_id,school_id,origin_name,origin_lat,origin_lng,depart_time,seats_total,monthly_price,commit_months,max_detour_km) VALUES(2,1,'Yangon Central',16.7800,96.1560,'07:30',3,90000,1,1.5)");
$pdo->exec("INSERT INTO stops(schedule_id,seq,name,lat,lng) VALUES(1,1,'Kyauktada Corner',16.8000,96.1500),(1,2,'Hlaing Junction',16.8200,96.1350),(1,3,'MIS Primary (demo)',16.8409,96.1294)");
echo 'Installed. Logins (password demo1234): admin@demo.test, driver@demo.test, parent@demo.test. <a href="app.php">Open app</a>. Delete install.php when done.';