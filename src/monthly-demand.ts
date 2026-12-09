import type { SingleZoneEnvelopeResult, SourcedNumber } from './envelope.ts';

export interface MonthClimateAndGains {
  readonly month: number;
  readonly hours: SourcedNumber;
  readonly outdoorTemperatureC: SourcedNumber;
  readonly heatingSolarGainsKwh: SourcedNumber;
  readonly coolingSolarGainsKwh: SourcedNumber;
}

export interface ZoneModeInput {
  readonly setpointC: SourcedNumber;
  readonly ventilationWPerK: SourcedNumber;
}

export interface MonthlyDemandInput {
  readonly envelope: SingleZoneEnvelopeResult;
  /** All transmission contributions outside the wall/window scope; zero if explicitly absent. */
  readonly remainingTransmissionWPerK: SourcedNumber;
  readonly heatCapacityWhPerM2K: SourcedNumber;
  readonly occupiedInternalGainsWPerM2: SourcedNumber;
  readonly occupiedHoursPerWeek: SourcedNumber;
  readonly heating: ZoneModeInput;
  readonly cooling: ZoneModeInput;
  /** The published §12.3 does not cover γC > 1. Extension is never an implicit default. */
  readonly coolingAboveUnity: 'reject' | 'extend-equation-73';
  readonly applySmallDemandCutoff: boolean;
  readonly months: readonly MonthClimateAndGains[];
}

export interface ModeMonthResult {
  readonly transmissionKwh: number;
  readonly ventilationKwh: number;
  readonly totalHeatTransferKwh: number;
  readonly internalGainsKwh: number;
  readonly solarGainsKwh: number;
  readonly totalGainsKwh: number;
  readonly gainToTransferRatio: number | null;
  readonly utilizationFactor: number;
  readonly rawDemandKwh: number;
  readonly demandKwh: number;
  readonly usedCoolingExtension: boolean;
}

export interface MonthlyDemandResult {
  readonly transmissionWPerK: number;
  readonly heatCapacityWhPerK: number;
  readonly heatingTimeConstantHours: number;
  readonly coolingTimeConstantHours: number;
  readonly heatingExponent: number;
  readonly coolingExponent: number;
  readonly months: readonly { month: number; heating: ModeMonthResult; cooling: ModeMonthResult }[];
  readonly annualHeatingDemandKwh: number;
  readonly annualCoolingDemandKwh: number;
}

export function calculateMonthlyDemand(_input: MonthlyDemandInput): MonthlyDemandResult {
  throw new Error('Not implemented');
}
