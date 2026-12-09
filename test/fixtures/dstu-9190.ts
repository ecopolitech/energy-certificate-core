import type { HeatingDistributionAuxiliaryEnergyInput } from '../../src/heating-distribution.ts';

export const appendixB138 = {
  source: 'DSTU 9190:2022, Appendix B (В), §B.13.8, equation (117), Table 25',
  input: {
    operatingModeFactor: 0.87,
    referenceEnergyKwhAt5000Hours: 229,
    serviceAreaRatio: 2,
    annualOperatingHours: 4224,
  } satisfies HeatingDistributionAuxiliaryEnergyInput,
  expectedKwhPerYear: 336.619008,
  publishedKwhPerYear: 336.6,
} as const;
