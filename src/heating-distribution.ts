const REFERENCE_OPERATING_HOURS = 5000;

export interface HeatingDistributionAuxiliaryEnergyInput {
  /** Dimensionless operating-mode factor for the distribution system. */
  readonly operatingModeFactor: number;
  /** Reference auxiliary energy, in kWh, at 5,000 operating hours. */
  readonly referenceEnergyKwhAt5000Hours: number;
  /** Dimensionless ratio A_f / A_f,z, supplied by the caller. */
  readonly serviceAreaRatio: number;
  readonly annualOperatingHours: number;
}

/** Annual auxiliary energy in kWh for the DSTU 9190:2022 equation (117) case. */
export function annualHeatingDistributionAuxiliaryEnergyKwh(
  input: HeatingDistributionAuxiliaryEnergyInput,
): number {
  const {
    operatingModeFactor,
    referenceEnergyKwhAt5000Hours,
    serviceAreaRatio,
    annualOperatingHours,
  } = input;

  for (const [field, value] of Object.entries({
    operatingModeFactor,
    referenceEnergyKwhAt5000Hours,
    annualOperatingHours,
  })) {
    if (!Number.isFinite(value) || value < 0) {
      throw new RangeError(`${field} must be finite and non-negative`);
    }
  }

  if (!Number.isFinite(serviceAreaRatio) || serviceAreaRatio <= 0) {
    throw new RangeError('serviceAreaRatio must be finite and positive');
  }

  const annualEnergy =
    operatingModeFactor *
    referenceEnergyKwhAt5000Hours *
    serviceAreaRatio *
    (annualOperatingHours / REFERENCE_OPERATING_HOURS);
  if (!Number.isFinite(annualEnergy)) {
    throw new RangeError('Expected finite energy in kWh per year');
  }
  return annualEnergy;
}
