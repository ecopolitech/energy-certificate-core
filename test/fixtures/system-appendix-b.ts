import type { HeatingSystemInput } from '../../src/heating-system.ts';
import type { DomesticHotWaterInput, LightingInput } from '../../src/system-energy.ts';

// DSTU 9190:2022, Tables В.6, В.8 and В.9 (the heating system window, not whole-zone demand).
// Columns: served demand, utilization factor, operating hours, mean water temperature.
const heatingMonths = [
  [21848.8, 1, 744, 51.17],
  [18154.7, 1, 672, 49.96],
  [14400.1, 1, 744, 44.9],
  [1788.9, 0.96, 240, 36.1],
  [0, 0.64, 0, 0],
  [0, 0.24, 0, 0],
  [0, 0.03, 0, 0],
  [0, 0.15, 0, 0],
  [0, 0.82, 0, 0],
  [3685.5, 0.99, 360, 37.09],
  [14495.4, 1, 720, 43.91],
  [19778.4, 1, 744, 48.75],
] as const;

export const appendixBHeatingInput: HeatingSystemInput = {
  months: heatingMonths.map(
    ([servedDemandKwh, heatGainUtilization, operatingHours, meanWaterTemperatureC], index) => ({
      month: index + 1,
      servedDemandKwh,
      heatGainUtilization,
      operatingHours,
      meanWaterTemperatureC,
    }),
  ),
  pipes: [
    { lengthM: 62.6, linearLossWPerMK: 0.2, ambientTemperatureC: 5, location: 'unconditioned' },
    { lengthM: 99, linearLossWPerMK: 0.3, ambientTemperatureC: 20, location: 'conditioned' },
    { lengthM: 726, linearLossWPerMK: 0.4, ambientTemperatureC: 20, location: 'conditioned' },
  ],
  emission: {
    verticalTemperatureEfficiency: 0.88,
    controlEfficiency: 0.93,
    envelopeEfficiency: 1,
    hydraulicFactor: 1,
    operationFactor: 0.97,
    radiantFactor: 1,
  },
  generationEfficiency: 0.96,
  distributionPump: {
    operatingModeFactor: 0.87,
    referenceEnergyKwhAt5000Hours: 229,
    serviceAreaRatio: 2,
  },
};

// Published Table В.8: emission losses, emission input, generation output, generation losses, final use.
export const appendixBHeatingRows = [
  [3371.3, 22523.1, 23695.5, 987.3, 24682.8],
  [2801.3, 18714.9, 19737.6, 822.4, 20560],
  [2221.9, 14844.5, 15809.2, 658.7, 16467.9],
  [276, 1853, 2114.6, 88.1, 2202.7],
  [0, 0, 0, 0, 0],
  [0, 0, 0, 0, 0],
  [0, 0, 0, 0, 0],
  [0, 0, 0, 0, 0],
  [0, 0, 0, 0, 0],
  [568.7, 3803.8, 4163.1, 173.5, 4336.6],
  [2236.6, 14942.7, 15844.5, 660.2, 16504.7],
  [3051.8, 20388.8, 21481, 895, 22376],
] as const;

export const appendixBDhw = {
  conditionedAreaM2: 1372.5,
  demandKwhPerM2Year: 20,
  generationEfficiency: 0.98,
  drawOffLossKwh: 0,
  circulationOffLossKwh: 0,
  auxiliaryElectricityKwh: 0,
  distributionPeriods: [
    {
      lengthM: 50,
      linearLossWPerMK: 0.4,
      meanWaterTemperatureC: 55,
      ambientTemperatureC: 20,
      operatingHours: 2816,
    },
    {
      lengthM: 50,
      linearLossWPerMK: 0.4,
      meanWaterTemperatureC: 55,
      ambientTemperatureC: 26,
      operatingHours: 3024,
    },
  ],
} satisfies DomesticHotWaterInput;

export const appendixBLighting = {
  conditionedAreaM2: 1372.5,
  installedPowerWPerM2: 10,
  constantIlluminanceFactor: 0.9,
  occupancyFactor: 0.9,
  daylightFactor: 0.9,
  daytimeHours: 2250,
  nighttimeHours: 250,
  emergencyLightingAreaM2: 191.3,
  emergencyLightingKwhPerM2Year: 1,
  controlledLightingAreaM2: 975.1,
  controlKwhPerM2Year: 5,
} satisfies LightingInput;
