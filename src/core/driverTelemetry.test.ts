import test from 'node:test';
import assert from 'node:assert/strict';
import { getDriverMetrics, getFieldAverageMetrics, getDriverComparisonData } from '../data/driverTelemetry';
import { DRIVERS } from '../data/roster';

test('calculates valid driver metrics within 0-100 bounds for all drivers', () => {
  for (const d of DRIVERS) {
    const metrics = getDriverMetrics(d.id);
    assert.ok(metrics.handling >= 50 && metrics.handling <= 100, `Driver ${d.id} handling out of bounds`);
    assert.ok(metrics.speed >= 50 && metrics.speed <= 100, `Driver ${d.id} speed out of bounds`);
    assert.ok(metrics.accel >= 50 && metrics.accel <= 100, `Driver ${d.id} accel out of bounds`);
    assert.ok(metrics.racecraft >= 50 && metrics.racecraft <= 100, `Driver ${d.id} racecraft out of bounds`);
    assert.ok(metrics.agility >= 50 && metrics.agility <= 100, `Driver ${d.id} agility out of bounds`);
  }
});

test('computes realistic field average metrics across roster', () => {
  const avg = getFieldAverageMetrics();
  assert.ok(avg.handling >= 80 && avg.handling <= 95);
  assert.ok(avg.speed >= 80 && avg.speed <= 95);
  assert.ok(avg.accel >= 80 && avg.accel <= 95);
  assert.ok(avg.racecraft >= 80 && avg.racecraft <= 96);
  assert.ok(avg.agility >= 80 && avg.agility <= 95);
});

test('produces 5 comparative telemetry data points with delta percentages', () => {
  const comp = getDriverComparisonData('leo');
  assert.equal(comp.length, 5);
  const subjects = comp.map((c) => c.subject);
  assert.deepEqual(subjects, ['Handling', 'Speed', 'Acceleration', 'Racecraft', 'Agility']);
  for (const item of comp) {
    assert.ok(typeof item.driver === 'number');
    assert.ok(typeof item.fieldAvg === 'number');
    assert.ok(typeof item.delta === 'number');
    assert.ok(item.deltaPercent.endsWith('%'));
  }
});
