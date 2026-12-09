import assert from 'node:assert/strict';
import test from 'node:test';
import { annualAssessment, type DeliveredEnergyFlow } from '../src/annual-assessment.ts';
import {
  calculateZoneWithCentralSupplyAir,
  type CentralSupplyAirInput,
} from '../src/central-supply-air.ts';
import { calculateMonthlyDemand } from '../src/monthly-demand.ts';
import { appendixBMonthlyInput, stated } from './fixtures/monthly-appendix-b.ts';

const given = (value: number) => stated(value, 'independent synthetic example');

function example(): CentralSupplyAirInput {
  const base = appendixBMonthlyInput();
  // H = 1000 W/K and C = 15000 Wh/K give a = 2 in both modes.
  // No winter gains. In summer, Qgn = Qht = 5 × 744 = 3720 kWh, giving η = 2/3.
  const zone = {
    ...base,
    remainingTransmissionWPerK: given(900 - base.envelope.totals.wallAndWindowTransmissionWPerK),
    heatCapacityWhPerM2K: given(15000 / base.envelope.conditionedFloorAreaM2),
    occupiedInternalGainsWPerM2: given(0),
    heating: { setpointC: given(20), ventilationWPerK: given(100) },
    cooling: { setpointC: given(26), ventilationWPerK: given(100) },
    applySmallDemandCutoff: false,
    months: base.months.map((month) => ({
      ...month,
      outdoorTemperatureC: given(month.month === 1 ? 5 : month.month === 7 ? 21 : 20),
      heatingSolarGainsKwh: given(0),
      coolingSolarGainsKwh: given(month.month === 7 ? 3720 : 0),
    })),
  };
  return {
    zone,
    heating: {
      supplyTemperatureC: given(15),
      ventilationAirflowM3PerHour: given(500),
      temperatureCorrection: given(0.5),
      distributionAndEmissionEfficiency: given(0.96),
      generatorEfficiency: given(0.8),
      carrier: 'fossil-gas',
    },
    cooling: {
      supplyTemperatureC: given(26),
      ventilationAirflowM3PerHour: given(500),
      temperatureCorrection: given(1),
      distributionAndEmissionEfficiency: given(0.98),
      generatorEfficiency: given(2.5),
      carrier: 'electricity',
    },
    months: zone.months.map(({ month }) => ({
      month,
      hours: Array.from({ length: 24 }, (_, hour) => ({
        // The second active hour is on the wrong side of the target: clip it
        // individually, not after summing daily temperature differences.
        outdoorTemperatureC: given(
          month === 1 && hour === 1 ? 20 : month === 7 && hour === 0 ? 30 : 5,
        ),
        preheatingFraction: month === 1 && hour < 2 ? 1 : 0,
        precoolingFraction: month === 7 && hour < 2 ? 0.5 : 0,
      })),
    })),
  };
}

function near(actual: number | undefined, expected: number): void {
  assert.ok(Math.abs((actual ?? NaN) - expected) < 1e-8, `Expected ${expected}, got ${actual}`);
}

await test('uses hourly nonnegative degree-hours, distinct zone credits and separate carrier accounting', () => {
  const result = calculateZoneWithCentralSupplyAir(example());
  // January: 0.336 × 500 × 0.5 × 10 × 31 / 1000 = 26.04 kWh.
  // July: 0.336 × 500 × 1 × 4 × 0.5 × 31 / 1000 = 10.416 kWh.
  near(result.months[0]?.preheatingKwh, 26.04);
  near(result.months[6]?.precoolingKwh, 10.416);
  near(result.zone.months[0]?.heating.ventilationKwh, 1116);
  near(result.zone.months[0]?.heating.demandKwh, 11160 - 26.04);
  near(result.zone.months[6]?.cooling.utilizationFactor, 2 / 3);
  near(result.zone.months[6]?.cooling.demandKwh, 1240 - 10.416 * (2 / 3));
  near(result.delivered[0]?.energyKwh, 26.04 / 0.96 / 0.8);
  near(result.delivered[1]?.energyKwh, 10.416 / 0.98 / 2.5);

  const zeroFlows = (
    ['heating', 'cooling', 'ventilation', 'domesticHotWater', 'lighting'] as const
  ).map((service): DeliveredEnergyFlow => ({
    service,
    component: 'main',
    carrier: 'electricity',
    energyKwh: 0,
  }));
  const report = annualAssessment({
    buildingUse: 'residential',
    conditionedFloorAreaM2: given(result.zoneInput.envelope.conditionedFloorAreaM2),
    conditionedVolumeM3: given(result.zoneInput.envelope.conditionedVolumeM3),
    needs: {
      heatingKwh: result.zone.annualHeatingDemandKwh,
      coolingKwh: result.zone.annualCoolingDemandKwh,
      domesticHotWaterKwh: 0,
    },
    delivered: [...zeroFlows, ...result.delivered],
    exportedElectricity: [],
    referenceLimit: null,
  });
  near(report.annual.deliveredKwh, 26.04 / 0.96 / 0.8 + 10.416 / 0.98 / 2.5);
  assert.equal(report.classification.observed, 0);
});

await test('inactive schedules preserve the previous zone result with zero coil use', () => {
  const base = example();
  const result = calculateZoneWithCentralSupplyAir({
    ...base,
    months: base.months.map((month) => ({
      ...month,
      hours: month.hours.map((hour) => ({ ...hour, preheatingFraction: 0, precoolingFraction: 0 })),
    })),
  });
  assert.deepEqual(result.zone, calculateMonthlyDemand(base.zone));
  assert.ok(result.delivered.every(({ energyKwh }) => energyKwh === 0));
});

await test('validates the representative-day schedule and does not apply the same coil load twice', () => {
  const base = example();
  assert.throws(
    () =>
      calculateZoneWithCentralSupplyAir({
        ...base,
        months: base.months.map((m) => (m.month === 1 ? { ...m, hours: m.hours.slice(1) } : m)),
      }),
    /month 1.*24/,
  );
  assert.throws(
    () =>
      calculateZoneWithCentralSupplyAir({
        ...base,
        months: base.months.map((m) => ({
          ...m,
          hours: m.hours.map((h) => ({ ...h, precoolingFraction: 2 })),
        })),
      }),
    /precoolingFraction/,
  );
  const result = calculateZoneWithCentralSupplyAir(base);
  assert.throws(
    () => calculateZoneWithCentralSupplyAir({ ...base, zone: result.zoneInput }),
    /already contains/,
  );
});

await test('does not produce negative local demand when the central air offsets the whole load', () => {
  const base = example();
  const adjusted = calculateMonthlyDemand({
    ...base.zone,
    months: base.zone.months.map((month) => ({
      ...month,
      centralSupplyAirKwh: { heating: 20000, cooling: 4000 },
    })),
  });
  assert.equal(adjusted.months[0]?.heating.demandKwh, 0);
  assert.equal(adjusted.months[6]?.cooling.demandKwh, 0);
});

await test('does not charge energy to an absent coil and rejects schedules that run it', () => {
  const base = example();
  assert.throws(
    () => calculateZoneWithCentralSupplyAir({ ...base, cooling: null }),
    /absent central coil/,
  );
  const heatOnly = calculateZoneWithCentralSupplyAir({
    ...base,
    cooling: null,
    months: base.months.map((month) => ({
      ...month,
      hours: month.hours.map((hour) => ({ ...hour, precoolingFraction: 0 })),
    })),
  });
  assert.equal(heatOnly.precooling, null);
  assert.deepEqual(
    heatOnly.delivered.map((row) => row.service),
    ['centralPreheating'],
  );
});
