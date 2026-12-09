export interface DirectCoolingInput {
  readonly annualDemandKwh: number;
  readonly controlEfficiency: number;
  readonly generationEfficiency: number;
  readonly emissionAuxiliaryFactor: number;
  readonly operatingHours: number;
}

export interface DirectCoolingEnergy {
  readonly generatorOutputKwh: number;
  readonly generationAdjustmentKwh: number;
  readonly useKwh: number;
  readonly auxiliaryElectricityKwh: number;
}

export interface VentilationFanPeriod {
  readonly airflowM3PerHour: number;
  readonly specificFanPowerKwPerM3PerSecond: number;
  readonly operatingHours: number;
}

export interface DomesticHotWaterInput {
  readonly conditionedAreaM2: number;
  readonly demandKwhPerM2Year: number;
  readonly generationEfficiency: number;
  readonly distributionPeriods: readonly {
    readonly lengthM: number;
    readonly linearLossWPerMK: number;
    readonly meanWaterTemperatureC: number;
    readonly ambientTemperatureC: number;
    readonly operatingHours: number;
  }[];
  readonly drawOffLossKwh: number;
  readonly circulationOffLossKwh: number;
  readonly auxiliaryElectricityKwh: number;
}

export interface DomesticHotWaterEnergy {
  readonly demandKwh: number;
  readonly distributionLossKwh: number;
  readonly useKwh: number;
  readonly auxiliaryElectricityKwh: number;
  readonly totalUseKwh: number;
}

export interface LightingInput {
  readonly conditionedAreaM2: number;
  readonly installedPowerWPerM2: number;
  readonly constantIlluminanceFactor: number;
  readonly occupancyFactor: number;
  readonly daylightFactor: number;
  readonly daytimeHours: number;
  readonly nighttimeHours: number;
  readonly emergencyLightingAreaM2: number;
  readonly emergencyLightingKwhPerM2Year: number;
  readonly controlledLightingAreaM2: number;
  readonly controlKwhPerM2Year: number;
}

export interface LightingEnergy {
  readonly artificialLightingKwh: number;
  readonly emergencyChargingKwh: number;
  readonly controlsKwh: number;
  readonly totalUseKwh: number;
}

export function directCoolingEnergy(_input: DirectCoolingInput): DirectCoolingEnergy {
  throw new Error('Not implemented');
}

export function ventilationFanEnergy(_periods: readonly VentilationFanPeriod[]): number {
  throw new Error('Not implemented');
}

export function domesticHotWaterEnergy(_input: DomesticHotWaterInput): DomesticHotWaterEnergy {
  throw new Error('Not implemented');
}

export function lightingEnergy(_input: LightingInput): LightingEnergy {
  throw new Error('Not implemented');
}
