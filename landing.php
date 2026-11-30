<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>SchoolPool: share the school run with nearby families</title>
<link rel="stylesheet" href="style.css">
</head>
<body>

<header class="site-head">
  <a class="logo" href="landing.php">SchoolPool</a>
  <nav>
    <a href="#how">How it works</a>
    <a href="#safety">Safety</a>
    <a href="#cost">Cost</a>
    <a href="app.php">Log in</a>
  </nav>
</header>

<!-- Fixed 3D scene, driven by scrolling the page -->
<div id="stage3d" class="stage3d">
  <div class="fallback">The 3D scene needs an internet connection and the model files.</div>
  <div id="journey-caption" class="journey-caption">Scroll to follow the school run</div>
</div>

<main class="col">
  <section class="hero" id="hero">
    <h1>Share the school run with nearby families, and split the car cost.</h1>
    <p class="lede">SchoolPool connects parents who live close together and whose children start school at similar times. Families agree on pickup times and a monthly cost in the app, and every adult is verified first.</p>
    <div class="actions">
      <a class="btn-primary" href="app.php">Start with your child</a>
      <a class="btn-ghost" href="app.php">Log in</a>
    </div>
  </section>

  <section class="section" id="how">
    <h2>How a group forms</h2>
    <p class="intro">Each family completes its own steps. A group only starts when every family has accepted the agreement. Hover a step to see it in the scene.</p>
    <ol class="numbered">
      <li data-step="1"><span class="n">1</span><div><b>Verify and save your home</b><span>Phone and ID checks, then one point on the map. Other families see the distance, not your address.</span></div></li>
      <li data-step="2"><span class="n">2</span><div><b>Add your child once the school approves them</b><span>Set the school start time and the pickup time for each child.</span></div></li>
      <li data-step="3"><span class="n">3</span><div><b>Join or start a group</b><span>The app checks that every pickup and drop-off fits the school start times before anyone can join.</span></div></li>
      <li data-step="4"><span class="n">4</span><div><b>Confirm each morning</b><span>Confirm by 06:30, or report a delay until 07:15. The car does not wait for families who have not confirmed.</span></div></li>
    </ol>
  </section>

  <section class="section" id="safety">
    <h2>Safety is checked before the first ride</h2>
    <p class="intro">Only verified adults can drive or join. Children must be on the school's enrolment list.</p>
    <ul class="check-list">
      <li><svg class="ico" viewBox="0 0 24 24"><path d="M12 3l7 3v5c0 4.5-3 8-7 10-4-2-7-5.5-7-10V6l7-3z"/><path d="M9 12l2 2 4-4"/></svg>
        <div><b>Verified adults</b><span>Phone, ID and, for drivers, licence and vehicle, reviewed by an admin.</span></div></li>
      <li><svg class="ico" viewBox="0 0 24 24"><path d="M12 21s-6-5.3-6-10a6 6 0 0 1 12 0c0 4.7-6 10-6 10z"/><circle cx="12" cy="11" r="2.2"/></svg>
        <div><b>Live location for the trip</b><span>Parents see the car on the map. When GPS is weak, the last checkpoint is shown.</span></div></li>
      <li><svg class="ico" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>
        <div><b>Boarding and drop-off log</b><span>Every child's pickup and arrival is recorded, so a late child can be traced.</span></div></li>
      <li><svg class="ico" viewBox="0 0 24 24"><circle cx="9" cy="8" r="3"/><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6"/><path d="M16 11a3 3 0 1 0 0-6"/><path d="M17.5 14.2c2 .7 3.5 2.6 3.5 5.8"/></svg>
        <div><b>Trusted contacts and reports</b><span>Share a trip link with family, and report a concern to the admin team in one step.</span></div></li>
    </ul>
  </section>

  <section class="section" id="cost">
    <h2>Costs are split by child, not by distance</h2>
    <p class="intro">The monthly running cost is divided equally between the children in the car. A family with two children pays for both shares.</p>
    <div class="example">
      <span class="mute">Example</span>
      <div class="sum">90,000 kyat a month</div>
      <div class="mute">Two families, one child each</div>
      <table>
        <tr><td>Each child's share</td><td>45,000 kyat</td></tr>
        <tr><td>Family A (one child)</td><td>45,000 kyat</td></tr>
        <tr><td>Family B (one child)</td><td>45,000 kyat</td></tr>
      </table>
    </div>
  </section>

  <section class="closing">
    <h2>Start a group for your child's school</h2>
    <div class="actions">
      <a class="btn-primary" href="app.php">Create an account</a>
      <a class="btn-ghost" href="app.php">Log in</a>
    </div>
  </section>
</main>

<footer class="site-foot col">SchoolPool is a community project in development. Map data © OpenStreetMap contributors.</footer>

<script src="https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js"></script>
<script src="https://unpkg.com/three@0.128.0/examples/js/loaders/GLTFLoader.js"></script>
<script src="scene-3d.js"></script>
</body>
</html>
