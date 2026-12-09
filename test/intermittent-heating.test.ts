import assert from 'node:assert/strict';
import test from 'node:test';
import { resolveHeatingSchedule } from '../src/heating-schedule.ts';
import { calculateMonthlyDemand, type MonthlyDemandInput } from '../src/monthly-demand.ts';
import { appendixBMonthlyInput, stated } from './fixtures/monthly-appendix-b.ts';

const given = (value: number) => stated(value, 'independent synthetic setback example');

function base(tau: number, gainsKwh = 3600): MonthlyDemandInput {
  const example = appendixBMonthlyInput();
  // Both mode conductances are 1000 W/K. Each month is 720 hours in this fixture.
  return {
    ...example,
    remainingTransmissionWPerK: given(
      1000 - example.envelope.totals.wallAndWindowTransmissionWPerK,
    ),
    occupiedInternalGainsWPerM2: given(0),
    heatCapacityWhPerM2K: given((tau * 1000) / example.envelope.conditionedFloorAreaM2),
    heating: { setpointC: given(20), ventilationWPerK: given(0) },
    cooling: { setpointC: given(26), ventilationWPerK: given(0) },
    applySmallDemandCutoff: false,
    months: example.months.map((month) => ({
      ...month,
      hours: given(720),
      outdoorTemperatureC: given(10),
      heatingSolarGainsKwh: given(gainsKwh),
      coolingSolarGainsKwh: given(0),
    })),
  };
}

const schedule = {
  setbackTemperatureC: given(15),
  periods: [
    { kind: 'normal', hours: 84 },
    { kind: 'setback', hours: 84 },
  ],
} satisfies NonNullable<MonthlyDemandInput['operationalHeatingSchedule']>;

function near(actual: number | undefined, expected: number): void {
  assert.ok(Math.abs((actual ?? NaN) - expected) < 1e-8, `Expected ${expected}, got ${actual}`);
}

await test('corrects the normal monthly balance by (83)–(84), not simply by operating hours', () => {
  const continuous = calculateMonthlyDemand(base(45));
  const result = calculateMonthlyDemand({ ...base(45), operationalHeatingSchedule: schedule });
  // tau=45h, γ=0.5, normal fraction=0.5, aH=4, η=(1-.5^4)/(1-.5^5)=30/31.
  // aRed=1−3×15/45×0.5×0.5=0.75.
  near(result.heatingSchedule?.normalFraction, 0.5);
  assert.equal(result.heatingSchedule?.strategy, 'intermittent');
  near(result.months[0]?.heating.heatingReductionFactor, 0.75);
  near(result.months[0]?.heating.demandKwh, (7200 - (30 / 31) * 3600) * 0.75);
  near(result.annualHeatingDemandKwh, (7200 - (30 / 31) * 3600) * 0.75 * 12);
  near(result.annualCoolingDemandKwh, continuous.annualCoolingDemandKwh);
});

await test('uses a time-weighted setpoint in mode A and the normal setpoint in mode B', () => {
  const a = calculateMonthlyDemand({ ...base(10, 0), operationalHeatingSchedule: schedule });
  assert.equal(a.heatingSchedule?.strategy, 'mode-a'); // 10 h < 0.2 × 84 h
  near(a.heatingSchedule?.effectiveSetpointC, 17.5);
  near(a.months[0]?.heating.demandKwh, 5400);

  const b = calculateMonthlyDemand({ ...base(300, 0), operationalHeatingSchedule: schedule });
  assert.equal(b.heatingSchedule?.strategy, 'mode-b'); // 300 h > 3 × 84 h
  near(b.heatingSchedule?.effectiveSetpointC, 20);
  near(b.months[0]?.heating.demandKwh, 7200);
});

await test('merges setback intervals spanning the end of a cyclic week', () => {
  const result = calculateMonthlyDemand({
    ...base(10, 0),
    operationalHeatingSchedule: {
      ...schedule,
      periods: [
        { kind: 'setback', hours: 42 },
        { kind: 'normal', hours: 84 },
        { kind: 'setback', hours: 42 },
      ],
    },
  });
  assert.equal(result.heatingSchedule?.strategy, 'mode-a');
  assert.equal(result.heatingSchedule?.shortestSetbackHours, 84);
  assert.equal(result.heatingSchedule?.longestSetbackHours, 84);
});

await test('bounds reduction and applies the small-load cutoff after the schedule', () => {
  const low = calculateMonthlyDemand({ ...base(20), operationalHeatingSchedule: schedule });
  near(low.months[0]?.heating.heatingReductionFactor, 0.5);
  const noGains = calculateMonthlyDemand({ ...base(45, 0), operationalHeatingSchedule: schedule });
  near(noGains.months[0]?.heating.heatingReductionFactor, 1);
  const cutoff = calculateMonthlyDemand({
    ...base(20, 3600),
    applySmallDemandCutoff: true,
    operationalHeatingSchedule: schedule,
    months: base(20).months.map((month) => ({
      ...month,
      outdoorTemperatureC: given(19.6),
      heatingSolarGainsKwh: given(144),
    })),
  });
  // Instead of relying on fixture area, also assert that the post-adjustment raw load was positive.
  assert.ok((cutoff.months[0]?.heating.rawDemandKwh ?? 0) > 0);
  assert.equal(cutoff.months[0]?.heating.demandKwh, 0);
});

await test('validates the week and makes the ambiguous quasi-continuous choice explicit', () => {
  const invalidWeek = { ...schedule, periods: [{ kind: 'normal' as const, hours: 167 }] };
  assert.throws(
    () => calculateMonthlyDemand({ ...base(45), operationalHeatingSchedule: invalidWeek }),
    /168/,
  );
  const overlap = { ...schedule, setbackTemperatureC: given(18) };
  assert.throws(
    () => calculateMonthlyDemand({ ...base(300), operationalHeatingSchedule: overlap }),
    /Both.*mode/,
  );
  const chosen = calculateMonthlyDemand({
    ...base(300),
    operationalHeatingSchedule: { ...overlap, quasiContinuousOverlap: 'mode-a' },
  });
  near(chosen.heatingSchedule?.effectiveSetpointC, 19);
});

await test('rejects a weekly schedule mixed with unresolved central heating credits', () => {
  const zone = base(45);
  assert.throws(
    () =>
      calculateMonthlyDemand({
        ...zone,
        operationalHeatingSchedule: schedule,
        months: zone.months.map((month) => ({
          ...month,
          centralSupplyAirKwh: { heating: 2, cooling: 0 },
        })),
      }),
    /central preheating/,
  );
});

await test('uses strict comparison at the three quasi-continuous thresholds', () => {
  const exactlyThree = { ...schedule, setbackTemperatureC: given(17) };
  for (const tau of [0.2 * 84, 3 * 84]) {
    assert.equal(resolveHeatingSchedule(exactlyThree, 20, tau).strategy, 'intermittent');
  }
});
