import assert from 'node:assert/strict';
import test from 'node:test';
import {
  annualAssessment,
  type AssessmentInput,
  type EnergyClass,
} from '../src/annual-assessment.ts';
import { heatingSystemEnergy } from '../src/heating-system.ts';
import { calculateMonthlyDemand } from '../src/monthly-demand.ts';
import type { SourcedNumber } from '../src/numeric-input.ts';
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
  appendixBLighting,
} from './fixtures/system-appendix-b.ts';

const sourced = (value: number): SourcedNumber => ({
  value,
  source: { kind: 'reference', reference: 'Synthetic test; not a regulatory threshold' },
});
function near(actual: number, expected: number, label = 'value'): void {
  assert.ok(Math.abs(actual - expected) < 1e-8, `${label}: expected ${expected}; got ${actual}`);
}
function synthetic(heatingKwh = 800): AssessmentInput {
  return {
    buildingUse: 'residential',
    conditionedFloorAreaM2: sourced(10),
    conditionedVolumeM3: sourced(30),
    needs: { heatingKwh: 600, coolingKwh: 40, domesticHotWaterKwh: 100 },
    delivered: [
      { service: 'heating', component: 'main', carrier: 'district-heating', energyKwh: heatingKwh },
      { service: 'heating', component: 'auxiliary', carrier: 'electricity', energyKwh: 10 },
      { service: 'cooling', component: 'main', carrier: 'electricity', energyKwh: 0 },
      { service: 'ventilation', component: 'main', carrier: 'electricity', energyKwh: 20 },
      { service: 'domesticHotWater', component: 'main', carrier: 'electricity', energyKwh: 100 },
      { service: 'domesticHotWater', component: 'auxiliary', carrier: 'electricity', energyKwh: 5 },
      { service: 'lighting', component: 'main', carrier: 'electricity', energyKwh: 40 },
    ],
    exportedElectricity: [{ kind: 'not-reused', energyKwh: 25 }],
    referenceLimit: { value: sourced(100), basis: 'm2' },
  };
}

await test('groups carriers, subtracts electricity exports and keeps class independent of auxiliary use', () => {
  const result = annualAssessment(synthetic());
  assert.equal(result.annual.usefulDemandKwh, 740);
  assert.deepEqual(result.usefulDemandByServiceKwh, synthetic().needs);
  assert.equal(result.annual.deliveredKwh, 975);
  assert.equal(result.annual.exportedKwh, 25);
  near(result.annual.nonRenewablePrimaryKwh, 1385);
  near(result.annual.renewablePrimaryKwh, 30);
  near(result.annual.primaryKwh, 1415);
  near(result.annual.co2Kg, 271);
  near(result.specific.primaryKwhPerM2, 141.5);
  near(result.specific.co2KgPerM2, 27.1);
  assert.equal(result.specific.domesticHotWater, 10);
  assert.equal(result.classification.observed, 80);
  assert.equal(result.classification.result?.energyClass, 'C');
  assert.equal(result.classification.result?.deltaPercent, -20);
  assert.deepEqual(result.serviceRows.find((x) => x.service === 'heating')?.carriers, [
    { carrier: 'district-heating', mainKwh: 800, auxiliaryKwh: 0, deliveredKwh: 800 },
    { carrier: 'electricity', mainKwh: 0, auxiliaryKwh: 10, deliveredKwh: 10 },
  ]);
});

await test('uses volume only for the applicable public-building indicators, not lighting, primary or CO2', () => {
  const result = annualAssessment({
    ...synthetic(900),
    buildingUse: 'public',
    referenceLimit: { value: sourced(30), basis: 'm3' },
  });
  assert.equal(result.specific.thermalBasis, 'm3');
  assert.equal(result.specific.heating, 30);
  near(result.specific.ventilation, 2 / 3);
  assert.equal(result.specific.lightingKwhPerM2, 4);
  near(result.specific.primaryKwhPerM2, 154.5);
  near(result.specific.co2KgPerM2, 29.7);
  assert.equal(result.classification.result?.energyClass, 'C');
});

const classCases: readonly (readonly [number, EnergyClass])[] = [
  [499.999, 'A'],
  [500, 'B'],
  [799.999, 'B'],
  [800, 'C'],
  [1000, 'C'],
  [1000.001, 'D'],
  [1200, 'D'],
  [1200.001, 'E'],
  [1350, 'E'],
  [1350.001, 'F'],
  [1500, 'F'],
  [1500.001, 'G'],
];
for (const [heatingKwh, expected] of classCases) {
  await test(`Order 169 classes: ${heatingKwh} kWh maps to ${expected} without rounding`, () => {
    assert.equal(
      annualAssessment(synthetic(heatingKwh)).classification.result?.energyClass,
      expected,
    );
  });
}

await test('class remains unassigned without a documented limit and rejects a unit mismatch', () => {
  assert.equal(
    annualAssessment({ ...synthetic(), referenceLimit: null }).classification.result,
    null,
  );
  assert.throws(
    () =>
      annualAssessment({ ...synthetic(), referenceLimit: { value: sourced(100), basis: 'm3' } }),
    /basis/,
  );
});

await test('keeps a net negative export balance and distinct Annex 10 renewable factors', () => {
  const base = synthetic(0);
  const result = annualAssessment({
    ...base,
    delivered: [
      ...base.delivered,
      { service: 'heating', component: 'main', carrier: 'solar-thermal', energyKwh: 10 },
    ],
    exportedElectricity: [{ kind: 'temporarily-exported', energyKwh: 200 }],
  });
  near(result.annual.nonRenewablePrimaryKwh, -57.5);
  near(result.annual.renewablePrimaryKwh, 5);
  near(result.annual.primaryKwh, -52.5);
  near(result.annual.co2Kg, -10.5);
});

await test('rejects omitted required systems, negative flow and nonpositive geometry', () => {
  const base = synthetic();
  assert.throws(
    () =>
      annualAssessment({
        ...base,
        delivered: base.delivered.filter((f) => f.service !== 'cooling'),
      }),
    /cooling/,
  );
  assert.throws(
    () =>
      annualAssessment({
        ...base,
        delivered: [
          ...base.delivered,
          { service: 'heating', component: 'main', carrier: 'fossil-gas', energyKwh: -1 },
        ],
      }),
    /energyKwh/,
  );
  assert.throws(
    () => annualAssessment({ ...base, conditionedVolumeM3: sourced(0) }),
    /conditionedVolumeM3/,
  );
});

await test('builds the report for the same Appendix B building across the previous calculation stages', () => {
  const input = appendixBMonthlyInput();
  const demand = calculateMonthlyDemand(input);
  const heating = heatingSystemEnergy(appendixBHeatingInput);
  const cooling = directCoolingEnergy({
    annualDemandKwh: demand.annualCoolingDemandKwh,
    controlEfficiency: 0.93,
    generationEfficiency: 2.25,
    emissionAuxiliaryFactor: 0.06,
    operatingHours: 829,
  });
  const dhw = domesticHotWaterEnergy(appendixBDhw);
  const lighting = lightingEnergy(appendixBLighting);
  const ventilation = ventilationFanEnergy([
    { airflowM3PerHour: 136.08, specificFanPowerKwPerM3PerSecond: 1, operatingHours: 8760 },
  ]);
  const report = annualAssessment({
    buildingUse: 'residential',
    conditionedFloorAreaM2: sourced(input.envelope.conditionedFloorAreaM2),
    conditionedVolumeM3: sourced(input.envelope.conditionedVolumeM3),
    needs: {
      heatingKwh: demand.annualHeatingDemandKwh,
      coolingKwh: demand.annualCoolingDemandKwh,
      domesticHotWaterKwh: dhw.demandKwh,
    },
    delivered: [
      {
        service: 'heating',
        component: 'main',
        carrier: 'district-heating',
        energyKwh: heating.annualUseKwh,
      },
      {
        service: 'heating',
        component: 'auxiliary',
        carrier: 'electricity',
        energyKwh: heating.auxiliaryElectricityKwh,
      },
      { service: 'cooling', component: 'main', carrier: 'electricity', energyKwh: cooling.useKwh },
      {
        service: 'cooling',
        component: 'auxiliary',
        carrier: 'electricity',
        energyKwh: cooling.auxiliaryElectricityKwh,
      },
      { service: 'ventilation', component: 'main', carrier: 'electricity', energyKwh: ventilation },
      {
        service: 'domesticHotWater',
        component: 'main',
        carrier: 'electricity',
        energyKwh: dhw.useKwh,
      },
      {
        service: 'lighting',
        component: 'main',
        carrier: 'electricity',
        energyKwh: lighting.totalUseKwh,
      },
    ],
    exportedElectricity: [],
    referenceLimit: null,
  });
  near(report.annual.deliveredKwh, 172425.81305433385);
  near(report.annual.primaryKwh, 302507.6696790847);
  near(report.annual.co2Kg, 55277.926421920216);
  near(report.classification.observed, (heating.annualUseKwh + cooling.useKwh) / 1372.5);
  assert.equal(report.classification.result, null);
});

await test('groups repeated flows and keeps central conditioning separate from class', () => {
  const base = synthetic();
  const result = annualAssessment({
    ...base,
    delivered: [
      ...base.delivered,
      { service: 'heating', component: 'main', carrier: 'district-heating', energyKwh: 200 },
      { service: 'centralPreheating', component: 'main', carrier: 'fossil-gas', energyKwh: 100 },
    ],
  });
  assert.equal(
    result.serviceRows.find((row) => row.service === 'heating')?.carriers[0]?.mainKwh,
    1000,
  );
  assert.equal(result.classification.observed, 100);
  assert.equal(result.classification.result?.energyClass, 'C');
  assert.equal(result.annual.deliveredKwh, 1275);
});
