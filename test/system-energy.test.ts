import assert from 'node:assert/strict';
import test from 'node:test';
import { heatingSystemEnergy } from '../src/heating-system.ts';
import { annualHeatingDistributionAuxiliaryEnergyKwh } from '../src/heating-distribution.ts';
import { calculateMonthlyDemand } from '../src/monthly-demand.ts';
import {
  directCoolingEnergy,
  domesticHotWaterEnergy,
  lightingEnergy,
  ventilationFanEnergy,
} from '../src/system-energy.ts';
import { appendixBMonthlyInput } from './fixtures/monthly-appendix-b.ts';
import {
  appendixBDhw,
  appendixBHeatingInput,
  appendixBHeatingRows,
  appendixBLighting,
} from './fixtures/system-appendix-b.ts';

function close(value: number, expected: number, tolerance: number, label: string): void {
  assert.ok(
    Math.abs(value - expected) <= tolerance,
    `${label}: expected ${expected}, got ${value}`,
  );
}

await test('heating reproduces all 12 Table В.8 rows without premature rounding', () => {
  const actual = heatingSystemEnergy(appendixBHeatingInput);
  close(actual.emissionEfficiency, 1 / 1.19, 1e-12, 'emission efficiency (104)');
  for (const [i, expected] of appendixBHeatingRows.entries()) {
    const row = actual.months[i];
    assert.ok(row);
    assert.equal(row.month, i + 1);
    const values = [
      row.emissionLossKwh,
      row.emissionInputKwh,
      row.distributionInputKwh,
      row.generationAdjustmentKwh,
      row.useKwh,
    ];
    for (const [j, value] of expected.entries())
      close(values[j] ?? NaN, value, 0.11, `month ${i + 1} column ${j}`);
  }
  close(actual.annualUseKwh, 107130.8, 0.11, 'annual heating use');
  close(actual.annualServedDemandKwh, 94151.8, 0.01, 'annual served demand');
  close(actual.auxiliaryElectricityKwh, 336.6, 0.05, 'annual pump electricity');
});

await test('conditioned pipe losses are partly recovered, but unconditioned losses are not', () => {
  const result = heatingSystemEnergy(appendixBHeatingInput).months[0];
  assert.ok(result);
  close(result.distributionLossConditionedKwh, 7423.3, 0.1, 'conditioned losses');
  close(
    result.recoveredDistributionLossKwh,
    0.9 * result.distributionLossConditionedKwh,
    1e-10,
    'recovered losses',
  );
  close(
    result.distributionInputKwh - result.emissionInputKwh,
    result.distributionLossUnconditionedKwh + 0.1 * result.distributionLossConditionedKwh,
    1e-9,
    'energy balance',
  );
});

await test('heating requires an explicit served demand consistent with equipment hours', () => {
  const may = appendixBHeatingInput.months[4];
  assert.ok(may);
  assert.throws(
    () =>
      heatingSystemEnergy({
        ...appendixBHeatingInput,
        months: appendixBHeatingInput.months.map((m) =>
          m.month === may.month ? { ...m, servedDemandKwh: 400 } : m,
        ),
      }),
    /month 5.*operating hours/i,
  );
});

await test('additional 2015 comparison: pump reference scaling with an explicit neutral operation factor', () => {
  assert.equal(
    annualHeatingDistributionAuxiliaryEnergyKwh({
      operatingModeFactor: 1,
      referenceEnergyKwhAt5000Hours: 250,
      serviceAreaRatio: 12,
      annualOperatingHours: 4500,
    }),
    2700,
  );
});

await test('connects stage 2 cooling demand to energy and auxiliary electricity (В.17–В.18)', () => {
  const demand = calculateMonthlyDemand(appendixBMonthlyInput()).annualCoolingDemandKwh;
  const result = directCoolingEnergy({
    annualDemandKwh: demand,
    controlEfficiency: 0.93,
    generationEfficiency: 2.25,
    emissionAuxiliaryFactor: 0.06,
    operatingHours: 829,
  });
  close(result.generatorOutputKwh, 4972.8, 0.1, 'cooling generator output');
  close(result.generationAdjustmentKwh, -2762.7, 0.1, 'cooling generation adjustment');
  close(result.useKwh, 2210.1, 0.1, 'cooling electricity');
  close(result.auxiliaryElectricityKwh, 247.3, 0.1, 'cooling auxiliary electricity');
});

await test('computes ventilation electricity directly from airflow, without rounding fan power early', () => {
  const result = ventilationFanEnergy([
    { airflowM3PerHour: 136.08, specificFanPowerKwPerM3PerSecond: 1, operatingHours: 8760 },
  ]);
  close(result, 331.128, 1e-9, 'ventilation electricity');
  close(
    ventilationFanEnergy([
      { airflowM3PerHour: 136.8, specificFanPowerKwPerM3PerSecond: 1, operatingHours: 8760 },
    ]),
    332.88,
    1e-9,
    'Appendix rounded-power comparison',
  );
});

await test('DHW reproduces intermediate values and evaluates formula (154) instead of copying the inconsistent printed total', () => {
  const result = domesticHotWaterEnergy(appendixBDhw);
  assert.equal(result.demandKwh, 27450);
  close(result.distributionLossKwh, 3725.12, 1e-9, 'DHW distribution');
  close(result.useKwh, 31811.34693877551, 1e-9, 'DHW actual formula (154)');
  assert.equal(result.totalUseKwh, result.useKwh);
});

await test('DHW accounts for discharge, circulation-off losses and electricity only once', () => {
  const result = domesticHotWaterEnergy({
    ...appendixBDhw,
    conditionedAreaM2: 50,
    distributionPeriods: [],
    drawOffLossKwh: 50,
    circulationOffLossKwh: 75,
    generationEfficiency: 0.9,
    auxiliaryElectricityKwh: 20,
  });
  assert.equal(result.useKwh, 1250);
  assert.equal(result.totalUseKwh, 1270);
});

await test('lighting separates artificial lighting, emergency charging and controls (В.22)', () => {
  const result = lightingEnergy(appendixBLighting);
  close(result.artificialLightingKwh, 25291.74375, 1e-8, 'artificial lighting');
  close(result.emergencyChargingKwh + result.controlsKwh, 5066.8, 1e-8, 'standby');
  close(result.totalUseKwh, 30358.5, 0.05, 'total lighting');
});

await test('rejects negative hours, zero efficiencies and impossible lighting areas', () => {
  assert.throws(
    () =>
      ventilationFanEnergy([
        { airflowM3PerHour: 100, specificFanPowerKwPerM3PerSecond: 1, operatingHours: -1 },
      ]),
    /operatingHours/,
  );
  assert.throws(
    () =>
      directCoolingEnergy({
        annualDemandKwh: 100,
        controlEfficiency: 0,
        generationEfficiency: 2,
        emissionAuxiliaryFactor: 0.06,
        operatingHours: 100,
      }),
    /controlEfficiency/,
  );
  assert.throws(
    () => lightingEnergy({ ...appendixBLighting, controlledLightingAreaM2: 2000 }),
    /controlledLightingAreaM2/,
  );
  assert.throws(
    () => domesticHotWaterEnergy({ ...appendixBDhw, generationEfficiency: 0 }),
    /generationEfficiency/,
  );
});
