<?php
// Plain test runner: no Composer or internet needed.
// Run from the schoolpool folder:  C:\xampp\php\php.exe tests\run.php
require_once __DIR__.'/../lib.php';

$pass = 0; $fail = 0;
function check($name, $cond, $detail = '') {
    global $pass, $fail;
    if ($cond) { $pass++; echo "PASS  $name\n"; }
    else       { $fail++; echo "FAIL  $name  $detail\n"; }
}

$SCHOOL = [16.8409, 96.1294];

// Detour rule
[$ok, $extra] = detourCheck([[16.78, 96.156], [16.81, 96.1429], $SCHOOL]);
check('stop on the direct line is allowed', $ok && $extra < 0.5, "extra=$extra");

[$ok, $extra, $direct] = detourCheck([[16.78, 96.156], [16.78, 96.25], $SCHOOL]);
check('stop far off the route is rejected', !$ok, "extra=$extra direct=$direct");

// Route distance
$d = routeDist([16.81, 96.1429], [[16.78, 96.156], $SCHOOL]);
check('point on the route is about 0 km away', abs($d) < 0.01, "d=$d");

// Login lockout (uses the database)
$e = 'plain-lock@test.invalid';
q('DELETE FROM login_attempts WHERE email=?', [$e]);
for ($i = 0; $i < 4; $i++) logAttempt($e);
check('4 failed logins do not lock the account', !tooManyAttempts($e));
logAttempt($e);
check('5 failed logins lock the account', tooManyAttempts($e));
q('DELETE FROM login_attempts WHERE email=?', [$e]);

echo "\n$pass passed, $fail failed\n";
exit($fail ? 1 : 0);
