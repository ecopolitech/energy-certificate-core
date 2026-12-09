import assert from 'node:assert/strict';
import test from 'node:test';
import { calculateMultiZoneDemand, type ThermalZoneInput } from '../src/multi-zone-demand.ts';
import { appendixBEnvelope } from './fixtures/envelope-appendix-b.ts';
import { appendixBZoneDemandInput, stated } from './fixtures/monthly-appendix-b.ts';

function referenceZone(): ThermalZoneInput {
  return {
    id: 'appendix-b',
    systemCombinationId: 'shared',
    envelope: appendixBEnvelope.input,
    demand: appendixBZoneDemandInput(),
  };
}

function syntheticZone(
  id: string,
  transmissionWPerK: number,
  systemCombinationId = 'shared',
): ThermalZoneInput {
  const number = (value: number) => stated(value, 'independent synthetic example');
  const base = referenceZone();
  return {
    id,
    systemCombinationId,
    envelope: {
      conditionedFloorAreaM2: number(100),
      conditionedVolumeM3: number(250),
      exteriorWalls: [
        {
          id: 'wall',
          grossGeometryIncludingWindows: { kind: 'area', areaM2: number(1) },
          thermal: { kind: 'effective-resistance', resistanceM2KPerW: number(1) },
          windows: [],
        },
      ],
    },
    demand: {
      ...base.demand,
      heating: { setpointC: number(20), ventilationWPerK: number(0) },
      cooling: { setpointC: number(26), ventilationWPerK: number(0) },
      remainingTransmissionWPerK: number(transmissionWPerK - 1),
      occupiedInternalGainsWPerM2: number(0),
      months: base.demand.months.map((month) => ({
        ...month,
        hours: number(720),
        outdoorTemperatureC: number(month.month <= 6 ? 10 : 31),
        heatingSolarGainsKwh: number(0),
        coolingSolarGainsKwh: number(0),
      })),
    },
  };
}

await test('sums independent zone balances by shared system combination and building', () => {
  // With no gains each cold month needs H × 10 × 720 / 1000.
  // Each hot month needs H × 5 × 720 / 1000 in cooling.
  const result = calculateMultiZoneDemand([
    syntheticZone('north', 100),
    syntheticZone('south', 200),
    syntheticZone('annex', 50, 'separate'),
  ]);
  assert.equal(result.conditionedFloorAreaM2, 300);
  assert.equal(result.conditionedVolumeM3, 750);
  assert.equal(result.zones[0]?.demand.months[0]?.heating.demandKwh, 720);
  assert.deepEqual(
    result.systemCombinations.map((group) => ({
      id: group.id,
      zones: group.zoneIds,
      heating: group.annualHeatingDemandKwh,
      cooling: group.annualCoolingDemandKwh,
    })),
    [
      { id: 'shared', zones: ['north', 'south'], heating: 12960, cooling: 6480 },
      { id: 'separate', zones: ['annex'], heating: 2160, cooling: 1080 },
    ],
  );
  assert.equal(result.building.annualHeatingDemandKwh, 15120);
  assert.equal(result.building.annualCoolingDemandKwh, 7560);
  assert.deepEqual(result.building.months[0], { month: 1, heatingKwh: 2520, coolingKwh: 0 });
  assert.deepEqual(result.building.months[11], { month: 12, heatingKwh: 0, coolingKwh: 1260 });
});

await test('applies the optional cutoff to each zone before grouping', () => {
  const smallZone = syntheticZone('small', 1);
  const other = syntheticZone('other', 1);
  // 7.2 kWh per zone is below its 10 kWh cutoff. Do not pool cutoffs or uncut loads.
  const active = { ...other, demand: { ...other.demand, applySmallDemandCutoff: false } };
  const result = calculateMultiZoneDemand([smallZone, active]);
  assert.ok(Math.abs((result.building.months[0]?.heatingKwh ?? NaN) - 7.2) < 1e-12);
});

await test('preserves the published Appendix B single-zone regression through the same entry point', () => {
  const { building, systemCombinations } = calculateMultiZoneDemand([referenceZone()]);
  assert.ok(Math.abs(building.annualHeatingDemandKwh - 103379.5) < 0.5);
  assert.ok(Math.abs(building.annualCoolingDemandKwh - 4624.7) < 0.08);
  assert.deepEqual(systemCombinations[0]?.months, building.months);
});

await test('rejects missing zones, duplicate zone identifiers and missing combination identifiers', () => {
  const zone = syntheticZone('north', 100);
  assert.throws(() => calculateMultiZoneDemand([]), /at least one/);
  assert.throws(() => calculateMultiZoneDemand([zone, zone]), /Duplicate.*north/);
  assert.throws(() => calculateMultiZoneDemand([{ ...zone, id: ' ' }]), /zone id/);
  assert.throws(
    () => calculateMultiZoneDemand([{ ...zone, systemCombinationId: '' }]),
    /systemCombinationId/,
  );
});

await test('rejects different calendar durations before aggregating monthly figures', () => {
  const north = syntheticZone('north', 100);
  const south = syntheticZone('south', 100);
  const months = south.demand.months.map((month) =>
    month.month === 2 ? { ...month, hours: stated(672, 'different February duration') } : month,
  );
  assert.throws(
    () => calculateMultiZoneDemand([north, { ...south, demand: { ...south.demand, months } }]),
    /south.*month 2.*hours/,
  );
});

await test('does not net simultaneous heating and cooling across zones with different setpoints', () => {
  const warm = syntheticZone('warm', 100);
  const chilled = syntheticZone('chilled', 100);
  const { building } = calculateMultiZoneDemand([
    warm,
    {
      ...chilled,
      demand: {
        ...chilled.demand,
        heating: { ...chilled.demand.heating, setpointC: stated(4, 'synthetic cold zone') },
        cooling: { ...chilled.demand.cooling, setpointC: stated(5, 'synthetic cold zone') },
      },
    },
  ]);
  assert.deepEqual(building.months[0], { month: 1, heatingKwh: 720, coolingKwh: 360 });
});
