import { finiteNonNegative, sourced, type SourcedNumber } from './numeric-input.ts';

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

const deliveredFactors = {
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
export const deliveredCarriers = Object.freeze(Object.keys(deliveredFactors) as DeliveredCarrier[]);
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
  readonly usefulDemandByServiceKwh: AssessmentInput['needs'];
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

const requiredServices = energyServices.slice(0, 5);
const electricityExportKinds = [
  'not-reused',
  'temporarily-exported',
  'excluded-from-building-assessment',
] as const;

interface Components {
  mainKwh: number;
  auxiliaryKwh: number;
}

function finite(value: number, field: string): number {
  if (!Number.isFinite(value)) throw new RangeError(`${field} must be finite`);
  return value === 0 ? 0 : value;
}

function impact(energyKwh: number, factors: readonly [number, number, number]): EnergyImpact {
  const [nonRenewable, renewable, co2GramsPerKwh] = factors;
  return {
    energyKwh,
    nonRenewablePrimaryKwh: finiteNonNegative(
      energyKwh * nonRenewable,
      'non-renewable primary energy',
    ),
    renewablePrimaryKwh: finiteNonNegative(energyKwh * renewable, 'renewable primary energy'),
    co2Kg: finiteNonNegative(energyKwh * (co2GramsPerKwh / 1000), 'CO2 mass'),
  };
}

function sumImpacts(values: readonly EnergyImpact[], key: keyof EnergyImpact): number {
  return finiteNonNegative(
    values.reduce((sum, row) => sum + row[key], 0),
    key,
  );
}

/** Table 1 boundaries on EPuse/EPp; don't round delta or EP before looking up a class. */
function energyClass(ratio: number): EnergyClass {
  if (ratio < 0.5) return 'A';
  if (ratio < 0.8) return 'B';
  if (ratio <= 1) return 'C';
  if (ratio <= 1.2) return 'D';
  if (ratio <= 1.35) return 'E';
  if (ratio <= 1.5) return 'F';
  return 'G';
}

/** Draft summary of the supplied annual carrier ledger, not an official certificate. */
export function annualAssessment(input: AssessmentInput): AnnualAssessment {
  const area = sourced(input.conditionedFloorAreaM2, 'conditionedFloorAreaM2');
  const volume = sourced(input.conditionedVolumeM3, 'conditionedVolumeM3');
  if (input.buildingUse !== 'residential' && input.buildingUse !== 'public') {
    throw new TypeError('buildingUse must be residential or public');
  }
  const basis = input.buildingUse === 'residential' ? 'm2' : 'm3';
  const thermalDenominator = basis === 'm2' ? area : volume;

  const usefulDemandByServiceKwh = {
    heatingKwh: finiteNonNegative(input.needs.heatingKwh, 'needs.heatingKwh'),
    coolingKwh: finiteNonNegative(input.needs.coolingKwh, 'needs.coolingKwh'),
    domesticHotWaterKwh: finiteNonNegative(
      input.needs.domesticHotWaterKwh,
      'needs.domesticHotWaterKwh',
    ),
  };
  const usefulDemandKwh = finiteNonNegative(
    usefulDemandByServiceKwh.heatingKwh +
      usefulDemandByServiceKwh.coolingKwh +
      usefulDemandByServiceKwh.domesticHotWaterKwh,
    'usefulDemandKwh',
  );

  const servicesWithMain = new Set<EnergyService>();
  const byService = new Map<EnergyService, Map<DeliveredCarrier, Components>>();
  const carrierTotals = new Map<DeliveredCarrier, number>();
  for (const flow of input.delivered) {
    if (!energyServices.includes(flow.service)) throw new TypeError('Unknown energy service');
    if (!Object.hasOwn(deliveredFactors, flow.carrier))
      throw new TypeError('Unknown delivered carrier');
    if (flow.component !== 'main' && flow.component !== 'auxiliary') {
      throw new TypeError('Energy component must be main or auxiliary');
    }
    const energy = finiteNonNegative(flow.energyKwh, 'delivered.energyKwh');
    if (flow.component === 'main') servicesWithMain.add(flow.service);
    const group = byService.get(flow.service) ?? new Map<DeliveredCarrier, Components>();
    const carrier = group.get(flow.carrier) ?? { mainKwh: 0, auxiliaryKwh: 0 };
    if (flow.component === 'main') carrier.mainKwh += energy;
    else carrier.auxiliaryKwh += energy;
    group.set(flow.carrier, carrier);
    byService.set(flow.service, group);
    carrierTotals.set(flow.carrier, (carrierTotals.get(flow.carrier) ?? 0) + energy);
  }
  for (const service of requiredServices) {
    if (!servicesWithMain.has(service)) {
      throw new RangeError(
        `Missing main energy flow for ${service}; provide zero for confirmed non-use`,
      );
    }
  }

  const serviceRows = energyServices.map((service): ServiceRow => {
    const carriers = Array.from(byService.get(service) ?? [], ([carrier, components]) => ({
      carrier,
      ...components,
      deliveredKwh: components.mainKwh + components.auxiliaryKwh,
    }));
    const mainKwh = finiteNonNegative(
      carriers.reduce((sum, row) => sum + row.mainKwh, 0),
      `${service}.mainKwh`,
    );
    const auxiliaryKwh = finiteNonNegative(
      carriers.reduce((sum, row) => sum + row.auxiliaryKwh, 0),
      `${service}.auxiliaryKwh`,
    );
    return {
      service,
      carriers,
      mainKwh,
      auxiliaryKwh,
      deliveredKwh: finite(mainKwh + auxiliaryKwh, `${service}.deliveredKwh`),
    };
  });
  const deliveredByCarrier = Array.from(carrierTotals, ([carrier, energy]) => ({
    carrier,
    ...impact(energy, deliveredFactors[carrier]),
  }));

  const exportTotals = new Map<ElectricityExportKind, number>();
  for (const flow of input.exportedElectricity) {
    if (!electricityExportKinds.includes(flow.kind))
      throw new TypeError('Unknown electricity export kind');
    const value = finiteNonNegative(flow.energyKwh, 'exported.energyKwh');
    exportTotals.set(flow.kind, (exportTotals.get(flow.kind) ?? 0) + value);
  }
  const exportedByKind = Array.from(exportTotals, ([kind, energy]) => ({
    kind,
    ...impact(energy, deliveredFactors.electricity),
  }));

  const net = (key: keyof EnergyImpact): number =>
    finite(sumImpacts(deliveredByCarrier, key) - sumImpacts(exportedByKind, key), key);
  const nonRenewablePrimaryKwh = net('nonRenewablePrimaryKwh');
  const renewablePrimaryKwh = net('renewablePrimaryKwh');
  const primaryKwh = finite(nonRenewablePrimaryKwh + renewablePrimaryKwh, 'primaryKwh');
  const co2Kg = net('co2Kg');

  const row = (service: EnergyService): ServiceRow => {
    const result = serviceRows.find((entry) => entry.service === service);
    if (!result) throw new Error(`Missing report row for ${service}`);
    return result;
  };
  const specific = {
    thermalBasis: basis,
    usefulDemand: finite(usefulDemandKwh / thermalDenominator, 'specific useful demand'),
    heating: finite(row('heating').mainKwh / thermalDenominator, 'specific heating'),
    cooling: finite(row('cooling').mainKwh / thermalDenominator, 'specific cooling'),
    domesticHotWater: finite(row('domesticHotWater').mainKwh / thermalDenominator, 'specific DHW'),
    ventilation: finite(
      row('ventilation').deliveredKwh / thermalDenominator,
      'specific ventilation',
    ),
    lightingKwhPerM2: finite(row('lighting').deliveredKwh / area, 'specific lighting'),
    primaryKwhPerM2: finite(primaryKwh / area, 'specific primary energy'),
    co2KgPerM2: finite(co2Kg / area, 'specific CO2'),
  } as const;

  const observed = finite(specific.heating + specific.cooling, 'EPuse');
  let classification: AnnualAssessment['classification']['result'] = null;
  if (input.referenceLimit !== null) {
    if (input.referenceLimit.basis !== basis)
      throw new RangeError('Reference limit basis must match the building indicator');
    const limit = sourced(input.referenceLimit.value, 'referenceLimit');
    const ratio = finite(observed / limit, 'EP ratio');
    classification = {
      referenceLimit: input.referenceLimit.value,
      deltaPercent: finite(((observed - limit) / limit) * 100, 'deltaPercent'),
      energyClass: energyClass(ratio),
    };
  }

  return {
    methodology: 'UA-169:2023-09-12',
    conditionedFloorAreaM2: area,
    conditionedVolumeM3: volume,
    usefulDemandByServiceKwh,
    serviceRows,
    deliveredByCarrier,
    exportedByKind,
    annual: {
      usefulDemandKwh,
      deliveredKwh: sumImpacts(deliveredByCarrier, 'energyKwh'),
      exportedKwh: sumImpacts(exportedByKind, 'energyKwh'),
      nonRenewablePrimaryKwh,
      renewablePrimaryKwh,
      primaryKwh,
      co2Kg,
    },
    specific,
    classification: { observed, result: classification },
  };
}
