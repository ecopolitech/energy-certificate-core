import { finiteNonNegative, positive } from './numeric-input.ts';
import { fraction } from './system-input.ts';

export interface HeatingEmissionInput {
  readonly verticalTemperatureEfficiency: number;
  readonly controlEfficiency: number;
  readonly envelopeEfficiency: number;
  readonly hydraulicFactor: number;
  readonly operationFactor: number;
  readonly radiantFactor: number;
}

const EMISSION_RECOVERY_FACTOR = 0.8;
const DISTRIBUTION_RECOVERY_FACTOR = 0.9;

export function heatingEmissionModel(input: HeatingEmissionInput) {
  const {
    verticalTemperatureEfficiency,
    controlEfficiency,
    envelopeEfficiency,
    hydraulicFactor,
    operationFactor,
    radiantFactor,
  } = input;
  const efficiency =
    1 /
    (4 -
      (fraction(verticalTemperatureEfficiency, 'verticalTemperatureEfficiency', false) +
        fraction(controlEfficiency, 'controlEfficiency', false) +
        fraction(envelopeEfficiency, 'envelopeEfficiency', false)));
  const lossRatio = finiteNonNegative(
    (positive(hydraulicFactor, 'hydraulicFactor') *
      positive(operationFactor, 'operationFactor') *
      positive(radiantFactor, 'radiantFactor')) /
      efficiency -
      1,
    'emission loss ratio for the supported heating system',
  );

  return {
    efficiency,
    month(servedDemandKwh: number, utilization: number) {
      const emissionLossKwh = finiteNonNegative(servedDemandKwh * lossRatio, 'emissionLossKwh');
      const recoveredEmissionLossKwh = emissionLossKwh * EMISSION_RECOVERY_FACTOR * utilization;
      return {
        emissionLossKwh,
        recoveredEmissionLossKwh,
        emissionInputKwh: servedDemandKwh + (emissionLossKwh - recoveredEmissionLossKwh),
      };
    },
  };
}

export function recoveredHeatingDistributionLoss(conditionedLossKwh: number, utilization: number) {
  return conditionedLossKwh * DISTRIBUTION_RECOVERY_FACTOR * utilization;
}
