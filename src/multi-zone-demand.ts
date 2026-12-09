import {
  calculateSingleZoneEnvelope,
  type SingleZoneEnvelopeInput,
  type SingleZoneEnvelopeResult,
} from './envelope.ts';
import {
  calculateMonthlyDemand,
  type MonthlyDemandInput,
  type MonthlyDemandResult,
} from './monthly-demand.ts';
import { finiteNonNegative } from './numeric-input.ts';

export interface ThermalZoneInput {
  readonly id: string;
  /** Same identifier only for zones sharing the same combination of heating, cooling and ventilation systems. */
  readonly systemCombinationId: string;
  readonly envelope: SingleZoneEnvelopeInput;
  readonly demand: Omit<MonthlyDemandInput, 'envelope'>;
}

interface CalculatedZone {
  readonly id: string;
  readonly systemCombinationId: string;
  readonly envelope: SingleZoneEnvelopeResult;
  readonly demand: MonthlyDemandResult;
}

interface DemandTotals {
  readonly months: readonly {
    readonly month: number;
    readonly heatingKwh: number;
    readonly coolingKwh: number;
  }[];
  readonly annualHeatingDemandKwh: number;
  readonly annualCoolingDemandKwh: number;
}

export interface MultiZoneDemandResult {
  readonly interzoneHeatTransfer: 'not-modelled';
  readonly conditionedFloorAreaM2: number;
  readonly conditionedVolumeM3: number;
  readonly zones: readonly CalculatedZone[];
  readonly systemCombinations: readonly (DemandTotals & {
    readonly id: string;
    readonly zoneIds: readonly string[];
  })[];
  readonly building: DemandTotals;
}

function requireId(id: string, field: string): void {
  if (id.length === 0 || id.trim() !== id)
    throw new TypeError(`${field} must be non-empty and have no outer whitespace`);
}

function sumDemand(zones: readonly CalculatedZone[]): DemandTotals {
  const months = Array.from({ length: 12 }, (_, index) => ({
    month: index + 1,
    heatingKwh: 0,
    coolingKwh: 0,
  }));
  let annualHeatingDemandKwh = 0;
  let annualCoolingDemandKwh = 0;
  for (const { demand } of zones) {
    for (const [index, month] of months.entries()) {
      const zoneMonth = demand.months[index];
      if (zoneMonth === undefined) throw new RangeError(`Missing zone month ${month.month}`);
      month.heatingKwh += zoneMonth.heating.demandKwh;
      month.coolingKwh += zoneMonth.cooling.demandKwh;
    }
    annualHeatingDemandKwh += demand.annualHeatingDemandKwh;
    annualCoolingDemandKwh += demand.annualCoolingDemandKwh;
  }
  return {
    months,
    annualHeatingDemandKwh: finiteNonNegative(annualHeatingDemandKwh, 'annualHeatingDemandKwh'),
    annualCoolingDemandKwh: finiteNonNegative(annualCoolingDemandKwh, 'annualCoolingDemandKwh'),
  };
}

/**
 * DSTU 9190:2022 §6.4.2 and §14.2 (90). The caller supplies non-overlapping,
 * independently balanced zones with adiabatic interzone boundaries.
 * This aggregates useful demand, not equipment consumption or run time.
 */
export function calculateMultiZoneDemand(
  inputs: readonly ThermalZoneInput[],
): MultiZoneDemandResult {
  const first = inputs[0];
  if (first === undefined) throw new RangeError('Expected at least one thermal zone');
  const seen = new Set<string>();
  const groups = new Map<string, CalculatedZone[]>();

  const zones = inputs.map(({ id, systemCombinationId, envelope, demand }): CalculatedZone => {
    requireId(id, 'zone id');
    requireId(systemCombinationId, 'systemCombinationId');
    if (seen.has(id)) throw new TypeError(`Duplicate zone id: ${id}`);
    seen.add(id);

    for (const [index, month] of demand.months.entries()) {
      if (month.hours.value !== first.demand.months[index]?.hours.value) {
        throw new RangeError(
          `Zone ${id}, month ${month.month}: hours must match the building calendar`,
        );
      }
    }
    const envelopeResult = calculateSingleZoneEnvelope(envelope);
    const zone = {
      id,
      systemCombinationId,
      envelope: envelopeResult,
      demand: calculateMonthlyDemand({ ...demand, envelope: envelopeResult }),
    };
    const group = groups.get(systemCombinationId);
    if (group === undefined) groups.set(systemCombinationId, [zone]);
    else group.push(zone);
    return zone;
  });

  return {
    interzoneHeatTransfer: 'not-modelled',
    conditionedFloorAreaM2: finiteNonNegative(
      zones.reduce((sum, zone) => sum + zone.envelope.conditionedFloorAreaM2, 0),
      'conditionedFloorAreaM2',
    ),
    conditionedVolumeM3: finiteNonNegative(
      zones.reduce((sum, zone) => sum + zone.envelope.conditionedVolumeM3, 0),
      'conditionedVolumeM3',
    ),
    zones,
    systemCombinations: Array.from(groups, ([id, members]) => ({
      id,
      zoneIds: members.map((zone) => zone.id),
      ...sumDemand(members),
    })),
    building: sumDemand(zones),
  };
}
