<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>SchoolPool — a calmer school run for families</title>
<link rel="stylesheet" href="style.css">
</head>
<body class="landing-page">

<header class="site-head">
  <a class="logo" href="landing.php" aria-label="SchoolPool home">
    <span class="logo-mark">SP</span><span>SchoolPool</span>
  </a>
  <nav aria-label="Main navigation">
    <a href="#how">How it works</a>
    <a href="#safety">Safety</a>
    <a href="#cost">Cost</a>
    <a class="nav-login" href="app.php">Log in</a>
  </nav>
</header>

<div id="stage3d" class="stage3d" aria-label="3D school run preview">
  <div class="fallback">The 3D scene needs an internet connection and the model files.</div>
  <div class="journey-status">
    <span class="status-dot"></span>
    <span id="journey-caption">A simpler school morning</span>
  </div>
  <div class="scene-note">Live route preview</div>
</div>

<main class="landing-content">

  <section class="hero landing-section" id="hero">
    <div class="eyebrow"><span></span> Built for parents who share the school run</div>
    <h1>A school run that feels <em>less complicated.</em></h1>
    <p class="lede">SchoolPool helps nearby families share a parent-driven car, agree on pickup times and split the running cost — with verification and trip tracking built in.</p>

    <div class="actions">
      <a class="btn-primary" href="app.php">Start with your child</a>
      <a class="btn-ghost" href="#how">See how it works</a>
    </div>

    <div class="trust-row">
      <div><strong>Verified adults</strong><span>before the first ride</span></div>
      <div><strong>Live trip view</strong><span>for parents</span></div>
      <div><strong>Clear monthly cost</strong><span>shared by child</span></div>
    </div>
  </section>

  <section class="section landing-section" id="how">
    <div class="section-kicker">01 · Getting started</div>
    <h2>Everything families need before the first morning.</h2>
    <p class="intro">No complicated setup. Each family completes the important checks, then the group only becomes active when everyone agrees.</p>

    <ol class="numbered">
      <li data-step="1"><span class="n">01</span><div><b>Verify and save your home</b><span>Phone and ID checks come first. Other families see distance information, not your exact address.</span></div></li>
      <li data-step="2"><span class="n">02</span><div><b>Add your child</b><span>Set the school, start time and preferred pickup time once.</span></div></li>
      <li data-step="3"><span class="n">03</span><div><b>Join or start a group</b><span>SchoolPool checks that the route and timing work for the children in the group.</span></div></li>
      <li data-step="4"><span class="n">04</span><div><b>Confirm each morning</b><span>Families confirm their ride before departure, so the driver knows who is actually travelling.</span></div></li>
    </ol>
  </section>

  <section class="section landing-section" id="safety">
    <div class="section-kicker">02 · Peace of mind</div>
    <h2>Parents should know what is happening on the road.</h2>
    <p class="intro">The important trip information stays visible without making the experience feel like a control panel.</p>

    <ul class="check-list">
      <li><svg class="ico" viewBox="0 0 24 24"><path d="M12 3l7 3v5c0 4.5-3 8-7 10-4-2-7-5.5-7-10V6l7-3z"/><path d="M9 12l2 2 4-4"/></svg>
        <div><b>Verified adults</b><span>Phone, ID and driver details are reviewed before an adult can drive or join.</span></div></li>
      <li><svg class="ico" viewBox="0 0 24 24"><path d="M12 21s-6-5.3-6-10a6 6 0 0 1 12 0c0 4.7-6 10-6 10z"/><circle cx="12" cy="11" r="2.2"/></svg>
        <div><b>Live location</b><span>Parents can see the car moving during an active school run.</span></div></li>
      <li><svg class="ico" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>
        <div><b>Boarding and drop-off</b><span>Each child's pickup and arrival is recorded as part of the trip.</span></div></li>
      <li><svg class="ico" viewBox="0 0 24 24"><circle cx="9" cy="8" r="3"/><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6"/><path d="M16 11a3 3 0 1 0 0-6"/><path d="M17.5 14.2c2 .7 3.5 2.6 3.5 5.8"/></svg>
        <div><b>Family-friendly reporting</b><span>Share trip information with trusted family members and report a concern when needed.</span></div></li>
    </ul>
  </section>

  <section class="section landing-section" id="cost">
    <div class="section-kicker">03 · The cost</div>
    <h2>One clear number for the month.</h2>
    <p class="intro">The running cost is divided equally between the children travelling in the car, so families can understand their share before agreeing to a group.</p>

    <div class="cost-card">
      <div>
        <span class="cost-label">Example monthly running cost</span>
        <strong class="cost-number">90,000 <small>kyat</small></strong>
        <span class="cost-note">Two families · one child each</span>
      </div>
      <div class="cost-breakdown">
        <div><span>Child 1</span><b>45,000 kyat</b></div>
        <div><span>Child 2</span><b>45,000 kyat</b></div>
      </div>
    </div>
  </section>

  <section class="closing landing-section">
    <div>
      <div class="section-kicker">Ready when you are</div>
      <h2>Make tomorrow morning a little easier.</h2>
      <p>Set up your child's profile and find a school-run group that fits your family.</p>
    </div>
    <div class="actions">
      <a class="btn-primary" href="app.php">Create an account</a>
      <a class="btn-ghost" href="app.php">Log in</a>
    </div>
  </section>

</main>

<footer class="site-foot landing-section">SchoolPool is a community project in development. Map data © OpenStreetMap contributors.</footer>

<script src="https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js"></script>
<script src="https://unpkg.com/three@0.128.0/examples/js/loaders/GLTFLoader.js"></script>
<script src="scene-3d.js"></script>
</body>
</html>
