import {
  annualHeatingDistributionAuxiliaryEnergyKwh,
  type HeatingDistributionAuxiliaryEnergyInput,
} from './heating-distribution.ts';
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
  readonly emission: {
    readonly verticalTemperatureEfficiency: number;
    readonly controlEfficiency: number;
    readonly envelopeEfficiency: number;
    readonly hydraulicFactor: number;
    readonly operationFactor: number;
    readonly radiantFactor: number;
  };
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

const EMISSION_RECOVERY_FACTOR = 0.8;
const DISTRIBUTION_RECOVERY_FACTOR = 0.9;

/** Heating in Appendix В.12–В.16: no emission/generation auxiliary use, optional distribution pump. */
export function heatingSystemEnergy(input: HeatingSystemInput): HeatingSystemEnergy {
  if (input.months.length !== 12) throw new RangeError('Expected 12 heating months');
  const {
    verticalTemperatureEfficiency,
    controlEfficiency,
    envelopeEfficiency,
    hydraulicFactor,
    operationFactor,
    radiantFactor,
  } = input.emission;
  const emissionEfficiency =
    1 /
    (4 -
      (fraction(verticalTemperatureEfficiency, 'verticalTemperatureEfficiency', false) +
        fraction(controlEfficiency, 'controlEfficiency', false) +
        fraction(envelopeEfficiency, 'envelopeEfficiency', false)));
  const emissionLossRatio = finiteNonNegative(
    (positive(hydraulicFactor, 'hydraulicFactor') *
      positive(operationFactor, 'operationFactor') *
      positive(radiantFactor, 'radiantFactor')) /
      emissionEfficiency -
      1,
    'emission loss ratio for the supported heating system',
  );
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

    const emissionLossKwh = finiteNonNegative(
      servedDemandKwh * emissionLossRatio,
      'emissionLossKwh',
    );
    const recoveredEmissionLossKwh = emissionLossKwh * EMISSION_RECOVERY_FACTOR * utilization;
    const emissionInputKwh = servedDemandKwh + (emissionLossKwh - recoveredEmissionLossKwh);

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
    const recoveredDistributionLossKwh =
      conditionedLoss * DISTRIBUTION_RECOVERY_FACTOR * utilization;
    const distributionInputKwh = finiteNonNegative(
      emissionInputKwh + unconditionedLoss + (conditionedLoss - recoveredDistributionLossKwh),
      'distributionInputKwh',
    );
    const useKwh = finiteNonNegative(distributionInputKwh / generatorEfficiency, 'heating useKwh');

    return {
      month,
      servedDemandKwh,
      emissionLossKwh,
      recoveredEmissionLossKwh,
      emissionInputKwh,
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
    emissionEfficiency,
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
