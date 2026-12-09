import { finiteNonNegative } from './numeric-input.ts';

export const AIR_HEAT_CAPACITY_WH_PER_M3K = 0.336;

export interface VentilationConductanceInput {
  readonly timeAveragedVentilationM3PerHour: number;
  readonly timeAveragedInfiltrationM3PerHour: number;
  /** Temperature correction associated with ventilation heat recovery, between zero and one. */
  readonly temperatureCorrection: number;
}

/** DSTU 9190:2022 formulas (27) and (28) from already resolved airflows. */
export function ventilationConductance(input: VentilationConductanceInput): number {
  const ventilation = finiteNonNegative(
    input.timeAveragedVentilationM3PerHour,
    'timeAveragedVentilationM3PerHour',
  );
  const infiltration = finiteNonNegative(
    input.timeAveragedInfiltrationM3PerHour,
    'timeAveragedInfiltrationM3PerHour',
  );
  const correction = finiteNonNegative(input.temperatureCorrection, 'temperatureCorrection');
  if (correction > 1) throw new RangeError('temperatureCorrection must not exceed one');
  return finiteNonNegative(
    AIR_HEAT_CAPACITY_WH_PER_M3K * (ventilation * correction + infiltration),
    'ventilationWPerK',
  );
}
