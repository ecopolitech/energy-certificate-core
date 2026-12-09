import { finiteNonNegative, positive } from './numeric-input.ts';

const MAX_YEAR_HOURS = 8784;

export function boundedHours(value: number, field: string, maximum = MAX_YEAR_HOURS): number {
  const hours = finiteNonNegative(value, field);
  if (hours > maximum) throw new RangeError(`${field} must not exceed ${maximum}`);
  return hours;
}

export function fraction(value: number, field: string, zeroAllowed = true): number {
  const checked = zeroAllowed ? finiteNonNegative(value, field) : positive(value, field);
  if (checked > 1) throw new RangeError(`${field} must not exceed one`);
  return checked;
}

export function finiteTemperature(value: number, field: string): number {
  if (!Number.isFinite(value)) throw new RangeError(`${field} must be finite`);
  return value;
}

/** Heat loss over one period with constant mean temperatures. */
export function pipeHeatLossKwh(
  lengthM: number,
  linearLossWPerMK: number,
  waterTemperatureC: number,
  ambientTemperatureC: number,
  operatingHours: number,
): number {
  const length = finiteNonNegative(lengthM, 'lengthM');
  const transmittance = finiteNonNegative(linearLossWPerMK, 'linearLossWPerMK');
  const water = finiteTemperature(waterTemperatureC, 'meanWaterTemperatureC');
  const ambient = finiteTemperature(ambientTemperatureC, 'ambientTemperatureC');
  const hours = boundedHours(operatingHours, 'operatingHours');
  if (hours === 0 || length === 0 || transmittance === 0) return 0;
  const difference = finiteNonNegative(water - ambient, 'water-to-ambient temperature difference');
  return finiteNonNegative(length * transmittance * difference * (hours / 1000), 'pipe heat loss');
}
