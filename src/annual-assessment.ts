import type { SourcedNumber } from './numeric-input.ts';

export const energyServices = [
  'heating',
  'cooling',
  'ventilation',
  'domesticHotWater',
  'lighting',
  'centralPreheating',
  'centralPrecooling',
] as const;
export type EnergyService = (typeof energyServices)[number];

export const deliveredFactors = {
  'fossil-solid': [1.1, 0, 360],
  'fossil-liquid': [1.1, 0, 290],
  'fossil-gas': [1.1, 0, 220],
  'biofuel-solid': [0.2, 1, 40],
  'biofuel-liquid': [0.5, 1, 70],
  'biofuel-gas': [0.4, 1, 100],
  electricity: [2.3, 0.2, 420],
  'district-heating': [1.3, 0, 260],
  'district-cooling': [1.3, 0, 260],
  'solar-electricity': [0, 1, 0],
  'solar-thermal': [0, 1, 0],
  wind: [0, 1, 0],
  'ambient-renewable': [0, 1, 0],
} as const;
export type DeliveredCarrier = keyof typeof deliveredFactors;
export type ElectricityExportKind =
  'not-reused' | 'temporarily-exported' | 'excluded-from-building-assessment';
export type EnergyClass = 'A' | 'B' | 'C' | 'D' | 'E' | 'F' | 'G';

export interface DeliveredEnergyFlow {
  readonly service: EnergyService;
  readonly component: 'main' | 'auxiliary';
  readonly carrier: DeliveredCarrier;
  readonly energyKwh: number;
}

export interface AssessmentInput {
  readonly buildingUse: 'residential' | 'public';
  readonly conditionedFloorAreaM2: SourcedNumber;
  readonly conditionedVolumeM3: SourcedNumber;
  readonly needs: {
    readonly heatingKwh: number;
    readonly coolingKwh: number;
    readonly domesticHotWaterKwh: number;
  };
  /** Each required service has a main entry, including a zero entry for confirmed non-use. */
  readonly delivered: readonly DeliveredEnergyFlow[];
  readonly exportedElectricity: readonly { kind: ElectricityExportKind; energyKwh: number }[];
  readonly referenceLimit: { readonly value: SourcedNumber; readonly basis: 'm2' | 'm3' } | null;
}

interface EnergyImpact {
  readonly energyKwh: number;
  readonly nonRenewablePrimaryKwh: number;
  readonly renewablePrimaryKwh: number;
  readonly co2Kg: number;
}

interface ServiceRow {
  readonly service: EnergyService;
  readonly mainKwh: number;
  readonly auxiliaryKwh: number;
  readonly deliveredKwh: number;
  readonly carriers: readonly {
    carrier: DeliveredCarrier;
    mainKwh: number;
    auxiliaryKwh: number;
    deliveredKwh: number;
  }[];
}

export interface AnnualAssessment {
  readonly methodology: 'UA-169:2023-09-12';
  readonly conditionedFloorAreaM2: number;
  readonly conditionedVolumeM3: number;
  readonly serviceRows: readonly ServiceRow[];
  readonly deliveredByCarrier: readonly (EnergyImpact & { carrier: DeliveredCarrier })[];
  readonly exportedByKind: readonly (EnergyImpact & { kind: ElectricityExportKind })[];
  readonly annual: {
    readonly usefulDemandKwh: number;
    readonly deliveredKwh: number;
    readonly exportedKwh: number;
    readonly nonRenewablePrimaryKwh: number;
    readonly renewablePrimaryKwh: number;
    readonly primaryKwh: number;
    readonly co2Kg: number;
  };
  readonly specific: {
    readonly thermalBasis: 'm2' | 'm3';
    readonly usefulDemand: number;
    readonly heating: number;
    readonly cooling: number;
    readonly domesticHotWater: number;
    readonly ventilation: number;
    readonly lightingKwhPerM2: number;
    readonly primaryKwhPerM2: number;
    readonly co2KgPerM2: number;
  };
  readonly classification: {
    readonly observed: number;
    readonly result: {
      readonly referenceLimit: SourcedNumber;
      readonly deltaPercent: number;
      readonly energyClass: EnergyClass;
    } | null;
  };
}

export function annualAssessment(_input: AssessmentInput): AnnualAssessment {
  throw new Error('Not implemented');
}
