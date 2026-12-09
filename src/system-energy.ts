import { finiteNonNegative, positive } from './numeric-input.ts';
import { boundedHours, fraction, pipeHeatLossKwh } from './system-input.ts';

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

/** Direct cooling with no distribution system or pretreatment (Appendix В.17–В.18). */
export function directCoolingEnergy(input: DirectCoolingInput): DirectCoolingEnergy {
  const demand = finiteNonNegative(input.annualDemandKwh, 'annualDemandKwh');
  const control = fraction(input.controlEfficiency, 'controlEfficiency', false);
  const generator = positive(input.generationEfficiency, 'generationEfficiency');
  const auxiliaryFactor = finiteNonNegative(
    input.emissionAuxiliaryFactor,
    'emissionAuxiliaryFactor',
  );
  const hours = boundedHours(input.operatingHours, 'operatingHours');
  if (hours === 0 && demand > 0) throw new RangeError('Cooling demand requires operatingHours');
  const generatorOutputKwh = finiteNonNegative(demand / control, 'generatorOutputKwh');
  const useKwh = finiteNonNegative(generatorOutputKwh / generator, 'cooling useKwh');
  const auxiliaryElectricityKwh = finiteNonNegative(
    auxiliaryFactor * generatorOutputKwh * (hours / 1000),
    'cooling auxiliaryElectricityKwh',
  );

  return {
    generatorOutputKwh,
    generationAdjustmentKwh: useKwh - generatorOutputKwh,
    useKwh,
    auxiliaryElectricityKwh,
  };
}

/** Fan electricity only (142), (145), (146); each period belongs to a defined fan or fan group. */
export function ventilationFanEnergy(periods: readonly VentilationFanPeriod[]): number {
  const useKwh = periods.reduce((total, period) => {
    const airflowM3PerHour = finiteNonNegative(period.airflowM3PerHour, 'airflowM3PerHour');
    const specificFanPower = finiteNonNegative(
      period.specificFanPowerKwPerM3PerSecond,
      'specificFanPowerKwPerM3PerSecond',
    );
    const hours = boundedHours(period.operatingHours, 'operatingHours');
    return total + (airflowM3PerHour / 3600) * specificFanPower * hours;
  }, 0);
  return finiteNonNegative(useKwh, 'ventilation useKwh');
}

/** Area-based DHW demand and distribution plus generation: §16.1 and (154)–(155). */
export function domesticHotWaterEnergy(input: DomesticHotWaterInput): DomesticHotWaterEnergy {
  const area = positive(input.conditionedAreaM2, 'conditionedAreaM2');
  const intensity = finiteNonNegative(input.demandKwhPerM2Year, 'demandKwhPerM2Year');
  const generation = positive(input.generationEfficiency, 'generationEfficiency');
  const drawOffLoss = finiteNonNegative(input.drawOffLossKwh, 'drawOffLossKwh');
  const circulationOffLoss = finiteNonNegative(
    input.circulationOffLossKwh,
    'circulationOffLossKwh',
  );
  const auxiliaryElectricityKwh = finiteNonNegative(
    input.auxiliaryElectricityKwh,
    'auxiliaryElectricityKwh',
  );
  const demandKwh = finiteNonNegative(area * intensity, 'demandKwh');
  const distributionLossKwh = finiteNonNegative(
    input.distributionPeriods.reduce(
      (total, pipe) =>
        total +
        pipeHeatLossKwh(
          pipe.lengthM,
          pipe.linearLossWPerMK,
          pipe.meanWaterTemperatureC,
          pipe.ambientTemperatureC,
          pipe.operatingHours,
        ),
      0,
    ),
    'distributionLossKwh',
  );
  const useKwh = finiteNonNegative(
    (demandKwh + distributionLossKwh + drawOffLoss + circulationOffLoss) / generation,
    'DHW useKwh',
  );
  return {
    demandKwh,
    distributionLossKwh,
    useKwh,
    auxiliaryElectricityKwh,
    totalUseKwh: finiteNonNegative(useKwh + auxiliaryElectricityKwh, 'DHW totalUseKwh'),
  };
}

/** Whole-zone installed lighting plus emergency-charging and controls (156)–(158). */
export function lightingEnergy(input: LightingInput): LightingEnergy {
  const area = positive(input.conditionedAreaM2, 'conditionedAreaM2');
  const installedPower = finiteNonNegative(input.installedPowerWPerM2, 'installedPowerWPerM2');
  const constIlluminance = fraction(input.constantIlluminanceFactor, 'constantIlluminanceFactor');
  const occupancy = fraction(input.occupancyFactor, 'occupancyFactor');
  const daylight = fraction(input.daylightFactor, 'daylightFactor');
  const dayHours = boundedHours(input.daytimeHours, 'daytimeHours');
  const nightHours = boundedHours(input.nighttimeHours, 'nighttimeHours');
  boundedHours(dayHours + nightHours, 'totalLightingHours');
  const emergencyArea = finiteNonNegative(input.emergencyLightingAreaM2, 'emergencyLightingAreaM2');
  const controlledArea = finiteNonNegative(
    input.controlledLightingAreaM2,
    'controlledLightingAreaM2',
  );
  if (emergencyArea > area)
    throw new RangeError('emergencyLightingAreaM2 exceeds the conditioned area');
  if (controlledArea > area)
    throw new RangeError('controlledLightingAreaM2 exceeds the conditioned area');
  const emergencyRate = finiteNonNegative(
    input.emergencyLightingKwhPerM2Year,
    'emergencyLightingKwhPerM2Year',
  );
  const controlsRate = finiteNonNegative(input.controlKwhPerM2Year, 'controlKwhPerM2Year');

  const artificialLightingKwh =
    installedPower *
    constIlluminance *
    occupancy *
    (dayHours * daylight + nightHours) *
    (area / 1000);
  const emergencyChargingKwh = emergencyArea * emergencyRate;
  const controlsKwh = controlledArea * controlsRate;
  return {
    artificialLightingKwh,
    emergencyChargingKwh,
    controlsKwh,
    totalUseKwh: finiteNonNegative(
      artificialLightingKwh + emergencyChargingKwh + controlsKwh,
      'lighting totalUseKwh',
    ),
  };
}
