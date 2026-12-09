import { positive, sourcedFinite, type SourcedNumber } from './numeric-input.ts';

export const HOURS_PER_WEEK = 168;
export const REFERENCE_TIME_CONSTANT_HOURS = 15;

export interface OperationalHeatingSchedule {
  readonly setbackTemperatureC: SourcedNumber;
  /** Repeating week, starting at any boundary between periods. */
  readonly periods: readonly { readonly kind: 'normal' | 'setback'; readonly hours: number }[];
  /** Required only if both quasi-continuous conditions apply. */
  readonly quasiContinuousOverlap?: 'mode-a' | 'mode-b';
}

export interface HeatingScheduleResult {
  readonly strategy: 'mode-a' | 'mode-b' | 'intermittent' | 'continuous';
  readonly effectiveSetpointC: number;
  readonly normalFraction: number;
  readonly shortestSetbackHours: number;
  readonly longestSetbackHours: number;
}

/** DSTU 9190:2022 §§13.2–13.3, for an operational estimate rather than certification. */
export function resolveHeatingSchedule(
  schedule: OperationalHeatingSchedule,
  normalTemperatureC: number,
  timeConstantHours: number,
): HeatingScheduleResult {
  const setback = sourcedFinite(schedule.setbackTemperatureC, 'setbackTemperatureC');
  if (setback > normalTemperatureC)
    throw new RangeError('Heating setback temperature cannot exceed the normal setpoint');

  let totalHours = 0;
  let normalHours = 0;
  let firstNormalIndex = -1;
  for (const [index, period] of schedule.periods.entries()) {
    const hours = positive(period.hours, `heating period ${index + 1}.hours`);
    totalHours += hours;
    if (period.kind === 'normal') {
      normalHours += hours;
      if (firstNormalIndex === -1) firstNormalIndex = index;
    } else if (period.kind !== 'setback') {
      throw new TypeError('Heating periods must be normal or setback');
    }
  }
  if (Math.abs(totalHours - HOURS_PER_WEEK) > 1e-9)
    throw new RangeError('Heating schedule must cover exactly 168 hours per week');
  if (firstNormalIndex === -1)
    throw new RangeError('Heating schedule must have at least one normal period');

  // Rotate to a normal period so a setback spanning the week boundary forms one run.
  const periods = [
    ...schedule.periods.slice(firstNormalIndex + 1),
    ...schedule.periods.slice(0, firstNormalIndex + 1),
  ];
  const setbackRuns: number[] = [];
  let setbackHours = 0;
  for (const period of periods) {
    if (period.kind === 'setback') setbackHours += period.hours;
    else if (setbackHours > 0) {
      setbackRuns.push(setbackHours);
      setbackHours = 0;
    }
  }
  const normalFraction = normalHours / totalHours;
  if (setbackRuns.length === 0) {
    return {
      strategy: 'continuous',
      effectiveSetpointC: normalTemperatureC,
      normalFraction,
      shortestSetbackHours: 0,
      longestSetbackHours: 0,
    };
  }

  const shortestSetbackHours = Math.min(...setbackRuns);
  const longestSetbackHours = Math.max(...setbackRuns);
  const fitsA = normalTemperatureC - setback < 3 || timeConstantHours < 0.2 * shortestSetbackHours;
  const fitsB = timeConstantHours > 3 * longestSetbackHours;
  let strategy: HeatingScheduleResult['strategy'] = 'intermittent';
  if (fitsA && fitsB) {
    if (
      schedule.quasiContinuousOverlap !== 'mode-a' &&
      schedule.quasiContinuousOverlap !== 'mode-b'
    )
      throw new RangeError('Both quasi-continuous modes apply; choose mode-a or mode-b explicitly');
    strategy = schedule.quasiContinuousOverlap;
  } else if (fitsA) strategy = 'mode-a';
  else if (fitsB) strategy = 'mode-b';

  return {
    strategy,
    effectiveSetpointC:
      strategy === 'mode-a'
        ? normalTemperatureC * normalFraction + setback * (1 - normalFraction)
        : normalTemperatureC,
    normalFraction,
    shortestSetbackHours,
    longestSetbackHours,
  };
}

/** Equation (84). A nonpositive gain-to-transfer ratio implies no reduction. */
export function intermittentHeatingReduction(
  gainToTransferRatio: number,
  timeConstantHours: number,
  normalFraction: number,
): number {
  if (gainToTransferRatio <= 0 || normalFraction === 1) return 1;
  const reduction =
    ((3 * REFERENCE_TIME_CONSTANT_HOURS) / timeConstantHours) *
    gainToTransferRatio *
    (1 - normalFraction);
  return Math.max(normalFraction, 1 - reduction);
}
