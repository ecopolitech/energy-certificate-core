import assert from 'node:assert/strict';
import test from 'node:test';
import { calculateMonthlyDemand, type MonthlyDemandInput } from '../src/monthly-demand.ts';
import { ventilationConductance } from '../src/ventilation-transmission.ts';
import { steadyCrawlSpaceTransmission } from '../src/ground-transmission.ts';
import {
  appendixBMonthlyInput,
  expectedHeating,
  expectedCooling,
  stated,
} from './fixtures/monthly-appendix-b.ts';

function close(actual: number, expected: number, tolerance: number, label: string): void {
  assert.ok(
    Math.abs(actual - expected) <= tolerance,
    `${label}: expected ${expected} ±${tolerance}; got ${actual}`,
  );
}

await test('matches both modes for all 12 months in Tables В.6–В.7 and the annual demand', () => {
  const result = calculateMonthlyDemand(appendixBMonthlyInput());
  close(result.transmissionWPerK, 651.39, 0.005, 'transmission');
  close(result.heatCapacityWhPerK, 68625, 1e-8, 'capacity');
  close(result.heatingTimeConstantHours, 47.78, 0.006, 'heating τ');
  close(result.coolingTimeConstantHours, 39.24, 0.006, 'cooling τ');
  close(result.heatingExponent, 4.19, 0.006, 'heating a');
  close(result.coolingExponent, 3.62, 0.006, 'cooling a');
  assert.equal(result.months.length, 12);
  for (const [mode, expected] of [
    ['heating', expectedHeating],
    ['cooling', expectedCooling],
  ] as const) {
    for (const [index, [tr, ve, gains, ratio, eta, demand]] of expected.entries()) {
      const month = result.months[index];
      assert.ok(month);
      assert.equal(month.month, index + 1);
      const value = month[mode];
      const label = `${mode}, month ${month.month}`;
      close(value.transmissionKwh, tr, 0.15, `${label} transmission`);
      close(value.ventilationKwh, ve, 0.08, `${label} ventilation`);
      close(value.totalGainsKwh, gains, 0.07, `${label} gains`);
      close(
        value.gainToTransferRatio ?? NaN,
        ratio,
        mode === 'heating' && index === 6 ? 0.05 : 0.006,
        `${label} γ`,
      );
      close(value.utilizationFactor, eta, 0.006, `${label} η`);
      if (demand === 0) assert.equal(value.demandKwh, 0, label);
      else close(value.demandKwh, demand, 0.15, `${label} demand`);
    }
  }
  close(result.annualHeatingDemandKwh, 103379.5, 0.5, 'heating annual');
  close(result.annualCoolingDemandKwh, 4624.7, 0.08, 'cooling annual');
});

function artificial(overrides: Partial<MonthlyDemandInput> = {}): MonthlyDemandInput {
  const base = appendixBMonthlyInput();
  const zero = stated(0, 'synthetic');
  const area = base.envelope.conditionedFloorAreaM2;
  const mode = { setpointC: stated(20, 'synthetic'), ventilationWPerK: zero };
  return {
    ...base,
    occupiedInternalGainsWPerM2: zero,
    heatCapacityWhPerM2K: stated((15 * 1000) / area, 'synthetic'),
    remainingTransmissionWPerK: stated(
      1000 - base.envelope.totals.wallAndWindowTransmissionWPerK,
      'synthetic',
    ),
    heating: mode,
    cooling: mode,
    applySmallDemandCutoff: false,
    months: base.months.map((month) => ({
      ...month,
      hours: stated(720, 'synthetic'),
      outdoorTemperatureC: stated(10, 'synthetic'),
      heatingSolarGainsKwh: stated(7200, 'synthetic'),
      coolingSolarGainsKwh: stated(7200, 'synthetic'),
    })),
    ...overrides,
  };
}

await test('handles γ = 1 by the finite analytical limit for each utilization factor', () => {
  const first = calculateMonthlyDemand(artificial()).months[0];
  assert.ok(first);
  for (const mode of [first.heating, first.cooling]) {
    close(mode.utilizationFactor, 2 / 3, 1e-12, 'η');
    close(mode.demandKwh, 2400, 1e-9, 'demand');
  }
});

await test('uses stable arithmetic on both sides of γ = 1', () => {
  const base = artificial();
  const months = base.months.map((month, i) => ({
    ...month,
    heatingSolarGainsKwh: stated(7200 * (i % 2 === 0 ? 1 + 1e-10 : 1 - 1e-10), 'synthetic'),
    coolingSolarGainsKwh: stated(7200 * (1 - 1e-10), 'synthetic'),
  }));
  for (const month of calculateMonthlyDemand({ ...base, months }).months) {
    close(month.heating.utilizationFactor, 2 / 3, 1e-9, 'heating η near 1');
    close(month.cooling.utilizationFactor, 2 / 3, 1e-9, 'cooling η near 1');
  }
});

await test('requires explicit approval for the γC > 1 continuation and records its use', () => {
  const base = artificial();
  const months = base.months.map((month) => ({
    ...month,
    coolingSolarGainsKwh: stated(14400, 'synthetic'),
  }));
  assert.throws(() => calculateMonthlyDemand({ ...base, months }), /month 1.*γC > 1/);
  const result = calculateMonthlyDemand({
    ...base,
    months,
    coolingAboveUnity: 'extend-equation-73',
  });
  assert.ok(result.months.every((month) => month.cooling.usedCoolingExtension));
  close(result.months[0]?.cooling.utilizationFactor ?? NaN, 6 / 7, 1e-12, 'continued η');
});

await test('keeps signed transfer and models zero transfer without division by zero', () => {
  const base = artificial();
  const months = base.months.map((month, i) => ({
    ...month,
    outdoorTemperatureC: stated(i === 0 ? 22 : 20, 'synthetic'),
  }));
  const [warm, equal] = calculateMonthlyDemand({ ...base, months }).months;
  assert.ok(warm && equal);
  assert.equal(warm.heating.demandKwh, 0);
  assert.equal(warm.cooling.ventilationKwh, 0);
  assert.equal(warm.cooling.transmissionKwh, -1440);
  assert.equal(warm.cooling.demandKwh, 8640);
  assert.equal(equal.cooling.gainToTransferRatio, null);
  assert.equal(equal.cooling.demandKwh, 7200);
});

await test('small values are cut off only when explicitly enabled', () => {
  const base = appendixBMonthlyInput();
  const raw = calculateMonthlyDemand({ ...base, applySmallDemandCutoff: false });
  const cutoff = calculateMonthlyDemand(base);
  assert.ok((raw.months[5]?.heating.demandKwh ?? 0) > 0);
  assert.equal(cutoff.months[5]?.heating.demandKwh, 0);
  assert.equal(cutoff.months[5]?.heating.rawDemandKwh, raw.months[5]?.heating.rawDemandKwh);
});

await test('rejects incomplete or repeated months, invalid inputs and zero conductance', () => {
  const base = artificial();
  assert.throws(
    () => calculateMonthlyDemand({ ...base, months: base.months.slice(1) }),
    /12 months/,
  );
  const last = base.months[11];
  assert.ok(last);
  assert.throws(
    () =>
      calculateMonthlyDemand({
        ...base,
        months: [...base.months.slice(0, 11), { ...last, month: 11 }],
      }),
    /month 12/,
  );
  assert.throws(
    () => calculateMonthlyDemand({ ...base, occupiedHoursPerWeek: stated(169, 'synthetic') }),
    /occupiedHoursPerWeek/,
  );
  assert.throws(
    () =>
      calculateMonthlyDemand({
        ...base,
        envelope: {
          ...base.envelope,
          totals: { ...base.envelope.totals, wallAndWindowTransmissionWPerK: 0 },
        },
        remainingTransmissionWPerK: stated(0, 'synthetic'),
      }),
    /heat transfer coefficient/,
  );
});

await test('ground subtotal independently checks Appendix Г.3.7–Г.3.8 from stated U-values', () => {
  const input = {
    floorAreaM2: 274.5,
    exposedPerimeterM: 72,
    suspendedFloorU: 0.67,
    groundSideU: 0.535,
    outdoorSideU: 0.119,
    perimeterBridgeWPerMK: 0.88,
  };
  const result = steadyCrawlSpaceTransmission(input);
  close(result.equivalentU, 0.331, 0.0005, 'Г.3.7');
  close(
    result.groundTransmissionWPerK,
    154.24,
    0.04,
    'Г.3.8: source uses rounded intermediate U-values',
  );
  assert.throws(() => steadyCrawlSpaceTransmission({ ...input, floorAreaM2: 0 }), /floorAreaM2/);
});

await test('ventilation adjustment acts on ventilation airflow, not infiltration', () => {
  const result = ventilationConductance({
    timeAveragedVentilationM3PerHour: 900,
    timeAveragedInfiltrationM3PerHour: 100,
    temperatureCorrection: 0.75,
  });
  close(result, 260.4, 1e-10, 'ventilation conductance');
});

await test('ventilation conductance rejects invalid correction and negative infiltration', () => {
  const input = {
    timeAveragedVentilationM3PerHour: 900,
    timeAveragedInfiltrationM3PerHour: 100,
    temperatureCorrection: 0.75,
  };
  assert.throws(
    () => ventilationConductance({ ...input, temperatureCorrection: 1.1 }),
    /temperatureCorrection/,
  );
  assert.throws(
    () => ventilationConductance({ ...input, timeAveragedInfiltrationM3PerHour: -1 }),
    /Infiltration/,
  );
});
