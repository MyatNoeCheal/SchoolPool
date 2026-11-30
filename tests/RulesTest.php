<?php
// Run from the schoolpool folder after install.php:  vendor/bin/phpunit tests
use PHPUnit\Framework\TestCase;
require_once __DIR__.'/../lib.php';

final class RulesTest extends TestCase {
    const SCHOOL = [16.8409, 96.1294];

    public function testStopOnTheDirectLineIsAllowed() {
        [$ok, $extra] = detourCheck([[16.78, 96.156], [16.81, 96.1429], self::SCHOOL]);
        $this->assertTrue($ok);
        $this->assertLessThan(0.5, $extra);
    }

    public function testStopFarOffTheRouteIsRejected() {
        [$ok, $extra, $direct] = detourCheck([[16.78, 96.156], [16.78, 96.25], self::SCHOOL]);
        $this->assertFalse($ok);
        $this->assertGreaterThan($direct * 0.25 + 0.5, $extra);
    }

    public function testPointOnRouteHasZeroDistance() {
        $d = routeDist([16.81, 96.1429], [[16.78, 96.156], self::SCHOOL]);
        $this->assertEqualsWithDelta(0, $d, 0.01);
    }

    public function testLoginLocksAfterFiveFailures() {
        $e = 'phpunit-lock@test.invalid';
        q('DELETE FROM login_attempts WHERE email=?', [$e]);
        for ($i = 0; $i < 4; $i++) logAttempt($e);
        $this->assertFalse(tooManyAttempts($e));
        logAttempt($e);
        $this->assertTrue(tooManyAttempts($e));
        q('DELETE FROM login_attempts WHERE email=?', [$e]);
    }
}
