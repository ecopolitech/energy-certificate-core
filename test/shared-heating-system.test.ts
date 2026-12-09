import assert from 'node:assert/strict';
import test from 'node:test';
import { annualAssessment, type DeliveredEnergyFlow } from '../src/annual-assessment.ts';
import { calculateSharedHeating, type SharedHeatingInput } from '../src/shared-heating-system.ts';
import { appendixBZoneDemandInput, stated } from './fixtures/monthly-appendix-b.ts';

const given = (value: number) => stated(value, 'synthetic two-zone heating calculation');

function input(): SharedHeatingInput {
  const demand = appendixBZoneDemandInput();
  const zone = (id: string, conductance: number, hydraulicFactor: number) => ({
    zone: {
      id,
      systemCombinationId: 'shared',
      envelope: {
        conditionedFloorAreaM2: given(100),
        conditionedVolumeM3: given(250),
        exteriorWalls: [
          {
            id: 'wall',
            grossGeometryIncludingWindows: { kind: 'area' as const, areaM2: given(conductance) },
            thermal: { kind: 'effective-resistance' as const, resistanceM2KPerW: given(1) },
            windows: [],
          },
        ],
      },
      demand: {
        ...demand,
        remainingTransmissionWPerK: given(0),
        occupiedInternalGainsWPerM2: given(0),
        heating: { setpointC: given(20), ventilationWPerK: given(0) },
        cooling: { setpointC: given(26), ventilationWPerK: given(0) },
        months: demand.months.map((month) => ({
          ...month,
          hours: given(720),
          outdoorTemperatureC: given(month.month === 1 ? 10 : 20),
          heatingSolarGainsKwh: given(0),
          coolingSolarGainsKwh: given(0),
        })),
      },
    },
    emission: {
      verticalTemperatureEfficiency: 1,
      controlEfficiency: 1,
      envelopeEfficiency: 1,
      hydraulicFactor,
      operationFactor: 1,
      radiantFactor: 1,
    },
  });
  return {
    zones: [zone('north', 100, 1), zone('south', 200, 1.25)],
    months: demand.months.map(({ month }) =>
      month === 1
        ? { month, kind: 'full-month', operatingHours: 720, meanWaterTemperatureC: 60 }
        : { month, kind: 'off' },
    ),
    pipes: [
      {
        id: 'trunk',
        lengthM: 50,
        linearLossWPerMK: 0.5,
        ambientTemperatureC: 20,
        location: { kind: 'unconditioned' },
      },
      {
        id: 'south-pipe',
        lengthM: 25,
        linearLossWPerMK: 1,
        ambientTemperatureC: 20,
        location: { kind: 'conditioned', zoneId: 'south' },
      },
    ],
    generationEfficiency: 0.8,
    carrier: 'fossil-gas',
    distributionPump: {
      operatingModeFactor: 1,
      referenceEnergyKwhAt5000Hours: 100,
      serviceAreaRatio: 1,
    },
  };
}

function close(actual: number | undefined, expected: number): void {
  assert.ok(Math.abs((actual ?? NaN) - expected) < 1e-8, `Expected ${expected}; got ${actual}`);
}

await test('runs two zone balances through one network, one generator and one pump into the annual ledger', () => {
  const result = calculateSharedHeating(input());
  // Useful demand: H × (20−10) × 720/1000: 720 + 1440.
  // South emitter loses 360, recovers 288. Both pipes lose 720 each; south recovers 648.
  // Generator: (2160 + 72 + 720 + 72)/0.8 = 3780. Pump: 100 × 720/5000 = 14.4.
  const first = result.months[0];
  close(result.demand.building.annualHeatingDemandKwh, 2160);
  close(first?.servedDemandKwh, 2160);
  close(first?.zones[0].emissionLossKwh, 0);
  close(first?.zones[1].emissionLossKwh, 360);
  close(first?.zones[1].recoveredEmissionLossKwh, 288);
  close(first?.distributionLossUnconditionedKwh, 720);
  close(first?.distributionLossConditionedKwh, 720);
  close(first?.recoveredDistributionLossKwh, 648);
  close(result.annualUseKwh, 3780);
  close(result.auxiliaryElectricityKwh, 14.4);
  assert.equal(result.delivered.length, 2);

  const absent = ['cooling', 'ventilation', 'domesticHotWater', 'lighting'] as const;
  const otherFlows = absent.map((service): DeliveredEnergyFlow => ({
    service,
    carrier: 'electricity',
    component: 'main',
    energyKwh: 0,
  }));
  const report = annualAssessment({
    buildingUse: 'residential',
    conditionedFloorAreaM2: given(result.demand.conditionedFloorAreaM2),
    conditionedVolumeM3: given(result.demand.conditionedVolumeM3),
    needs: {
      heatingKwh: result.demand.building.annualHeatingDemandKwh,
      coolingKwh: 0,
      domesticHotWaterKwh: 0,
    },
    delivered: [...result.delivered, ...otherFlows],
    exportedElectricity: [],
    referenceLimit: null,
  });
  close(report.annual.deliveredKwh, 3794.4);
  close(report.annual.primaryKwh, 4194);
  close(report.annual.co2Kg, 837.648);
  close(report.classification.observed, 18.9);
});

await test('uses resolved partial-period loads and the receiving zone recovery factor', () => {
  const base = input();
  const result = calculateSharedHeating({
    ...base,
    months: base.months.map((month) =>
      month.month !== 1
        ? month
        : {
            month: 1,
            kind: 'resolved',
            operatingHours: 360,
            meanWaterTemperatureC: 60,
            byZone: {
              north: { servedDemandKwh: 300, heatGainUtilization: 0.5 },
              south: { servedDemandKwh: 600, heatGainUtilization: 0.75 },
            },
          },
    ),
  });
  close(result.demand.building.annualHeatingDemandKwh, 2160);
  close(result.annualServedDemandKwh, 900);
  close(result.months[0]?.recoveredDistributionLossKwh, 243); // 360 × 0.9 × 0.75
  close(result.annualUseKwh, 1796.25); // (900 + (150 − 90) + 360 + (360 − 243)) / 0.8
  close(result.auxiliaryElectricityKwh, 7.2);
});

await test('does not calculate pipe losses or pump work in off months', () => {
  const base = input();
  const result = calculateSharedHeating({
    ...base,
    months: base.months.map(({ month }) => ({ month, kind: 'off' })),
  });
  close(result.annualServedDemandKwh, 0);
  close(result.annualUseKwh, 0);
  close(result.auxiliaryElectricityKwh, 0);
  close(result.demand.building.annualHeatingDemandKwh, 2160);
});

await test('rejects repeated pipe sections and a conditioned pipe outside the two zones', () => {
  const base = input();
  assert.throws(
    () => calculateSharedHeating({ ...base, pipes: [...base.pipes, ...base.pipes] }),
    /Duplicate pipe id: trunk/,
  );
  assert.throws(
    () =>
      calculateSharedHeating({
        ...base,
        pipes: base.pipes.map((pipe) => ({
          ...pipe,
          location: { kind: 'conditioned', zoneId: 'unknown' },
        })),
      }),
    /unknown zone/,
  );
});

await test('rejects partial hours in full-month mode and missing resolved zone data', () => {
  const base = input();
  assert.throws(
    () =>
      calculateSharedHeating({
        ...base,
        months: base.months.map((month) =>
          month.kind === 'full-month' ? { ...month, operatingHours: 719 } : month,
        ),
      }),
    /month 1.*full-month/,
  );
  assert.throws(
    () =>
      calculateSharedHeating({
        ...base,
        months: base.months.map((month) =>
          month.month !== 1
            ? month
            : {
                month: 1,
                kind: 'resolved',
                operatingHours: 360,
                meanWaterTemperatureC: 60,
                byZone: { north: { servedDemandKwh: 300, heatGainUtilization: 0.5 } },
              },
        ),
      }),
    /month 1.*both zones/,
  );
});
