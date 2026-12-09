import {
  annualHeatingDistributionAuxiliaryEnergyKwh,
  type HeatingDistributionAuxiliaryEnergyInput,
} from './heating-distribution.ts';
import {
  heatingEmissionModel,
  recoveredHeatingDistributionLoss,
  type HeatingEmissionInput,
} from './heating-losses.ts';
import { finiteNonNegative, positive } from './numeric-input.ts';
import { boundedHours, finiteTemperature, fraction, pipeHeatLossKwh } from './system-input.ts';

export interface HeatingSystemMonth {
  readonly month: number;
  /** Demand actually served in the equipment's operating period, not unrestricted zone demand. */
  readonly servedDemandKwh: number;
  readonly heatGainUtilization: number;
  readonly operatingHours: number;
  readonly meanWaterTemperatureC: number;
}

export interface HeatPipe {
  readonly lengthM: number;
  readonly linearLossWPerMK: number;
  readonly ambientTemperatureC: number;
  readonly location: 'conditioned' | 'unconditioned';
}

export interface HeatingSystemInput {
  readonly months: readonly HeatingSystemMonth[];
  readonly pipes: readonly HeatPipe[];
  readonly emission: HeatingEmissionInput;
  readonly generationEfficiency: number;
  readonly distributionPump: Omit<
    HeatingDistributionAuxiliaryEnergyInput,
    'annualOperatingHours'
  > | null;
}

export interface HeatingMonthEnergy {
  readonly month: number;
  readonly servedDemandKwh: number;
  readonly emissionLossKwh: number;
  readonly recoveredEmissionLossKwh: number;
  readonly emissionInputKwh: number;
  readonly distributionLossConditionedKwh: number;
  readonly distributionLossUnconditionedKwh: number;
  readonly recoveredDistributionLossKwh: number;
  readonly distributionInputKwh: number;
  readonly generationAdjustmentKwh: number;
  readonly useKwh: number;
}

export interface HeatingSystemEnergy {
  readonly emissionEfficiency: number;
  readonly months: readonly HeatingMonthEnergy[];
  readonly annualServedDemandKwh: number;
  readonly annualUseKwh: number;
  readonly auxiliaryElectricityKwh: number;
}

/** Heating in Appendix В.12–В.16: no emission/generation auxiliary use, optional distribution pump. */
export function heatingSystemEnergy(input: HeatingSystemInput): HeatingSystemEnergy {
  if (input.months.length !== 12) throw new RangeError('Expected 12 heating months');
  const emission = heatingEmissionModel(input.emission);
  const generatorEfficiency = positive(input.generationEfficiency, 'generationEfficiency');

  const months = input.months.map((value, index): HeatingMonthEnergy => {
    const month = index + 1;
    if (value.month !== month) throw new RangeError(`Expected heating month ${month}`);
    const servedDemandKwh = finiteNonNegative(
      value.servedDemandKwh,
      `month ${month}.servedDemandKwh`,
    );
    const utilization = fraction(value.heatGainUtilization, `month ${month}.heatGainUtilization`);
    const operatingHours = boundedHours(value.operatingHours, `month ${month}.operatingHours`, 744);
    const waterTemperature = finiteTemperature(
      value.meanWaterTemperatureC,
      `month ${month}.meanWaterTemperatureC`,
    );
    if (operatingHours === 0 && servedDemandKwh > 0) {
      throw new RangeError(`Heating month ${month} has served demand but no operating hours`);
    }

    const emissionMonth = emission.month(servedDemandKwh, utilization);

    let conditionedLoss = 0;
    let unconditionedLoss = 0;
    for (const pipe of input.pipes) {
      const loss = pipeHeatLossKwh(
        pipe.lengthM,
        pipe.linearLossWPerMK,
        waterTemperature,
        pipe.ambientTemperatureC,
        operatingHours,
      );
      if (pipe.location === 'conditioned') conditionedLoss += loss;
      else if (pipe.location === 'unconditioned') unconditionedLoss += loss;
      else throw new RangeError('Pipe location must be conditioned or unconditioned');
    }
    const recoveredDistributionLossKwh = recoveredHeatingDistributionLoss(
      conditionedLoss,
      utilization,
    );
    const distributionInputKwh = finiteNonNegative(
      emissionMonth.emissionInputKwh +
        unconditionedLoss +
        (conditionedLoss - recoveredDistributionLossKwh),
      'distributionInputKwh',
    );
    const useKwh = finiteNonNegative(distributionInputKwh / generatorEfficiency, 'heating useKwh');

    return {
      month,
      servedDemandKwh,
      ...emissionMonth,
      distributionLossConditionedKwh: conditionedLoss,
      distributionLossUnconditionedKwh: unconditionedLoss,
      recoveredDistributionLossKwh,
      distributionInputKwh,
      generationAdjustmentKwh: useKwh - distributionInputKwh,
      useKwh,
    };
  });

  const annualOperatingHours = boundedHours(
    input.months.reduce((total, value) => total + value.operatingHours, 0),
    'annualOperatingHours',
  );
  const auxiliaryElectricityKwh =
    input.distributionPump === null
      ? 0
      : annualHeatingDistributionAuxiliaryEnergyKwh({
          ...input.distributionPump,
          annualOperatingHours,
        });

  return {
    emissionEfficiency: emission.efficiency,
    months,
    annualServedDemandKwh: finiteNonNegative(
      months.reduce((total, m) => total + m.servedDemandKwh, 0),
      'annualServedDemandKwh',
    ),
    annualUseKwh: finiteNonNegative(
      months.reduce((total, m) => total + m.useKwh, 0),
      'annualUseKwh',
    ),
    auxiliaryElectricityKwh,
  };
}
