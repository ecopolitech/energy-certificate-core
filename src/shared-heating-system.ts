import type { DeliveredCarrier, DeliveredEnergyFlow } from './annual-assessment.ts';
import { annualHeatingDistributionAuxiliaryEnergyKwh } from './heating-distribution.ts';
import {
  heatingEmissionModel,
  recoveredHeatingDistributionLoss,
  type HeatingEmissionInput,
} from './heating-losses.ts';
import type { HeatPipe, HeatingSystemInput } from './heating-system.ts';
import { calculateMultiZoneDemand, type ThermalZoneInput } from './multi-zone-demand.ts';
import { finiteNonNegative, positive } from './numeric-input.ts';
import { boundedHours, finiteTemperature, fraction, pipeHeatLossKwh } from './system-input.ts';

interface ZoneHeatingLoad {
  readonly servedDemandKwh: number;
  readonly heatGainUtilization: number;
}

type SharedHeatingMonth =
  | { readonly month: number; readonly kind: 'off' }
  | ({
      readonly month: number;
      readonly operatingHours: number;
      readonly meanWaterTemperatureC: number;
    } & (
      | { readonly kind: 'full-month' }
      | { readonly kind: 'resolved'; readonly byZone: Readonly<Record<string, ZoneHeatingLoad>> }
    ));

interface HeatedZone {
  readonly zone: ThermalZoneInput;
  readonly emission: HeatingEmissionInput;
}

interface SharedPipe extends Omit<HeatPipe, 'location'> {
  readonly id: string;
  readonly location:
    { readonly kind: 'unconditioned' } | { readonly kind: 'conditioned'; readonly zoneId: string };
}

export interface SharedHeatingInput {
  readonly zones: readonly [HeatedZone, HeatedZone];
  readonly months: readonly SharedHeatingMonth[];
  readonly pipes: readonly SharedPipe[];
  readonly generationEfficiency: number;
  readonly carrier: DeliveredCarrier;
  readonly distributionPump: HeatingSystemInput['distributionPump'];
}

function checkPipeIds(pipes: readonly SharedPipe[], zoneIds: readonly string[]): void {
  const ids = new Set<string>();
  for (const pipe of pipes) {
    if (pipe.id.length === 0 || pipe.id.trim() !== pipe.id)
      throw new TypeError('Pipe id must be non-empty and have no outer whitespace');
    if (ids.has(pipe.id)) throw new TypeError(`Duplicate pipe id: ${pipe.id}`);
    ids.add(pipe.id);
    if (pipe.location.kind === 'conditioned') {
      if (!zoneIds.includes(pipe.location.zoneId))
        throw new RangeError(`Pipe ${pipe.id} references an unknown zone: ${pipe.location.zoneId}`);
    } else if (pipe.location.kind !== 'unconditioned') {
      throw new TypeError(`Pipe ${pipe.id} must be conditioned or unconditioned`);
    }
  }
}

/** Two independent zones, one water temperature/schedule, distribution network, pump and generator. */
export function calculateSharedHeating(input: SharedHeatingInput) {
  if (input.zones.length !== 2) throw new RangeError('Shared heating requires exactly two zones');
  const [first, second] = input.zones;
  const demand = calculateMultiZoneDemand([first.zone, second.zone]);
  const zoneIds = [first.zone.id, second.zone.id];
  checkPipeIds(input.pipes, zoneIds);
  if (input.months.length !== 12) throw new RangeError('Expected 12 shared heating months');
  const efficiency = positive(input.generationEfficiency, 'generationEfficiency');
  const firstEmission = heatingEmissionModel(first.emission);
  const secondEmission = heatingEmissionModel(second.emission);

  const months = input.months.map((period, index) => {
    const month = index + 1;
    if (period.month !== month) throw new RangeError(`Expected shared heating month ${month}`);
    const calendarHours = first.zone.demand.months[index]?.hours.value;
    if (calendarHours === undefined) throw new RangeError(`Missing calendar month ${month}`);
    const operatingHours =
      period.kind === 'off'
        ? 0
        : boundedHours(period.operatingHours, `month ${month}.operatingHours`, calendarHours);
    const waterTemperatureC =
      period.kind === 'off'
        ? 0
        : finiteTemperature(period.meanWaterTemperatureC, `month ${month}.meanWaterTemperatureC`);
    if (period.kind === 'full-month' && operatingHours !== calendarHours) {
      throw new RangeError(`Heating month ${month}: full-month mode requires all calendar hours`);
    }
    if (
      period.kind === 'resolved' &&
      (Object.keys(period.byZone).length !== 2 ||
        !zoneIds.every((id) => Object.hasOwn(period.byZone, id)))
    ) {
      throw new RangeError(`Heating month ${month}: supply resolved loads for both zones`);
    }

    function zoneEnergy(zoneIndex: 0 | 1, emission: ReturnType<typeof heatingEmissionModel>) {
      const zone = demand.zones[zoneIndex];
      const heating = zone?.demand.months[index]?.heating;
      if (zone === undefined || heating === undefined)
        throw new RangeError(`Missing zone balance for heating month ${month}`);
      const zoneId = zone.id;
      const load = period.kind === 'resolved' ? period.byZone[zoneId] : undefined;
      const servedDemandKwh = finiteNonNegative(
        period.kind === 'off'
          ? 0
          : period.kind === 'full-month'
            ? heating.demandKwh
            : (load?.servedDemandKwh ?? NaN),
        `month ${month} zone ${zoneId}.servedDemandKwh`,
      );
      const heatGainUtilization = fraction(
        period.kind === 'off'
          ? 0
          : period.kind === 'full-month'
            ? heating.utilizationFactor
            : (load?.heatGainUtilization ?? NaN),
        `month ${month} zone ${zoneId}.heatGainUtilization`,
      );
      if (operatingHours === 0 && servedDemandKwh !== 0) {
        throw new RangeError(
          `Heating month ${month}, zone ${zoneId}: served demand without operating hours`,
        );
      }
      return {
        zoneId,
        servedDemandKwh,
        heatGainUtilization,
        ...emission.month(servedDemandKwh, heatGainUtilization),
      };
    }

    const zones = [zoneEnergy(0, firstEmission), zoneEnergy(1, secondEmission)] as const;
    let distributionLossConditionedKwh = 0;
    let distributionLossUnconditionedKwh = 0;
    let recoveredDistributionLossKwh = 0;
    for (const pipe of input.pipes) {
      const loss = pipeHeatLossKwh(
        pipe.lengthM,
        pipe.linearLossWPerMK,
        waterTemperatureC,
        pipe.ambientTemperatureC,
        operatingHours,
      );
      if (pipe.location.kind === 'conditioned') {
        const receiver = pipe.location.zoneId === zones[0].zoneId ? zones[0] : zones[1];
        distributionLossConditionedKwh += loss;
        recoveredDistributionLossKwh += recoveredHeatingDistributionLoss(
          loss,
          receiver.heatGainUtilization,
        );
      } else {
        distributionLossUnconditionedKwh += loss;
      }
    }
    const distributionInputKwh = finiteNonNegative(
      zones[0].emissionInputKwh +
        zones[1].emissionInputKwh +
        distributionLossUnconditionedKwh +
        (distributionLossConditionedKwh - recoveredDistributionLossKwh),
      `month ${month}.distributionInputKwh`,
    );
    const useKwh = finiteNonNegative(distributionInputKwh / efficiency, `month ${month}.useKwh`);
    return {
      month,
      operatingHours,
      zones,
      servedDemandKwh: zones[0].servedDemandKwh + zones[1].servedDemandKwh,
      distributionLossConditionedKwh,
      distributionLossUnconditionedKwh,
      recoveredDistributionLossKwh,
      distributionInputKwh,
      generationAdjustmentKwh: useKwh - distributionInputKwh,
      useKwh,
    };
  });

  const annualOperatingHours = boundedHours(
    months.reduce((total, month) => total + month.operatingHours, 0),
    'annualOperatingHours',
  );
  const annualServedDemandKwh = finiteNonNegative(
    months.reduce((total, month) => total + month.servedDemandKwh, 0),
    'annualServedDemandKwh',
  );
  const annualUseKwh = finiteNonNegative(
    months.reduce((total, month) => total + month.useKwh, 0),
    'annualUseKwh',
  );
  const auxiliaryElectricityKwh =
    input.distributionPump === null
      ? 0
      : annualHeatingDistributionAuxiliaryEnergyKwh({
          ...input.distributionPump,
          annualOperatingHours,
        });
  const delivered: readonly DeliveredEnergyFlow[] = [
    { service: 'heating', carrier: input.carrier, component: 'main', energyKwh: annualUseKwh },
    {
      service: 'heating',
      carrier: 'electricity',
      component: 'auxiliary',
      energyKwh: auxiliaryElectricityKwh,
    },
  ];
  return {
    demand,
    months,
    annualServedDemandKwh,
    annualUseKwh,
    auxiliaryElectricityKwh,
    delivered,
  };
}
