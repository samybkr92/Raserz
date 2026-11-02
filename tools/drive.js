async (page) => {
  console.log('Checking engine state...');
  await page.evaluate(() => {
    const eng = window.__RASERZ_ENGINE__;
    if (eng && eng.droneIntro) {
      eng.endDrone();
    }
  });

  console.log('Waiting for green light (phase === racing)...');
  await page.waitForFunction(() => {
    const eng = window.__RASERZ_ENGINE__;
    return eng && eng.race && eng.race.phase === 'racing';
  }, { timeout: 15000 });

  console.log('Green light active! Accelerating at full throttle...');
  await page.keyboard.down('ArrowUp');
  await page.waitForTimeout(3000);

  const speedData = await page.evaluate(() => {
    const eng = window.__RASERZ_ENGINE__;
    const p = eng?.race?.player;
    return {
      speedKm: p ? Math.round(p.speed * 3.6) : 0,
      gear: p?.gear ?? '3',
      lap: eng?.race?.player?.lap ?? 1,
      place: eng?.race?.player?.place ?? 8,
    };
  });
  console.log('Telemetry at full speed:', speedData);

  await page.screenshot({ path: '.playwright-cli/gameplay_racing_180kmh.png' });
  console.log('Screenshot 1 captured: High speed chase');

  // Initiate high-speed power slide / drift into the corner
  console.log('Initiating high-speed drift...');
  await page.keyboard.down('ArrowRight');
  await page.keyboard.down('Space');
  await page.waitForTimeout(2000);

  await page.screenshot({ path: '.playwright-cli/gameplay_drifting_smoke.png' });
  console.log('Screenshot 2 captured: Power drift through corner');

  // Trigger nitro boost!
  console.log('Triggering Nitro Boost...');
  await page.keyboard.down('Shift');
  await page.waitForTimeout(1500);

  await page.screenshot({ path: '.playwright-cli/gameplay_nitro_boost.png' });
  console.log('Screenshot 3 captured: Nitro boost shockwave');

  await page.keyboard.up('Shift');
  await page.keyboard.up('Space');
  await page.keyboard.up('ArrowRight');
  await page.keyboard.up('ArrowUp');
  console.log('All gameplay action captured successfully!');
}
