export interface HeatingDistributionAuxiliaryEnergyInput {
  readonly operatingModeFactor: number;
  readonly referenceEnergyKwhAt5000Hours: number;
  readonly serviceAreaRatio: number;
  readonly annualOperatingHours: number;
}

export function annualHeatingDistributionAuxiliaryEnergyKwh(
  _input: HeatingDistributionAuxiliaryEnergyInput,
): number {
  throw new Error('Not implemented');
}
