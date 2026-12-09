import type { HeatingDistributionAuxiliaryEnergyInput } from './heating-distribution.ts';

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

export function heatingSystemEnergy(_input: HeatingSystemInput): HeatingSystemEnergy {
  throw new Error('Not implemented');
}
