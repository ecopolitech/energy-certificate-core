import type { SingleZoneEnvelopeResult } from './envelope.ts';
import {
  HOURS_PER_WEEK,
  REFERENCE_TIME_CONSTANT_HOURS,
  intermittentHeatingReduction,
  resolveHeatingSchedule,
  type HeatingScheduleResult,
  type OperationalHeatingSchedule,
} from './heating-schedule.ts';
import {
  finiteNonNegative,
  positive,
  sourced,
  sourcedFinite,
  type SourcedNumber,
} from './numeric-input.ts';

export interface MonthClimateAndGains {
  readonly month: number;
  readonly hours: SourcedNumber;
  readonly outdoorTemperatureC: SourcedNumber;
  readonly heatingSolarGainsKwh: SourcedNumber;
  readonly coolingSolarGainsKwh: SourcedNumber;
  /** Optional calculated central-coil load under §9.4, not delivered energy. */
  readonly centralSupplyAirKwh?: { readonly heating: number; readonly cooling: number };
}

export interface ZoneModeInput {
  readonly setpointC: SourcedNumber;
  readonly ventilationWPerK: SourcedNumber;
}

export interface MonthlyDemandInput {
  readonly envelope: SingleZoneEnvelopeResult;
  /** All transmission contributions outside the wall/window scope; zero if explicitly absent. */
  readonly remainingTransmissionWPerK: SourcedNumber;
  readonly heatCapacityWhPerM2K: SourcedNumber;
  readonly occupiedInternalGainsWPerM2: SourcedNumber;
  readonly occupiedHoursPerWeek: SourcedNumber;
  readonly heating: ZoneModeInput;
  /** Operational estimates only; omit for certification (§13.1.3). */
  readonly operationalHeatingSchedule?: OperationalHeatingSchedule;
  readonly cooling: ZoneModeInput;
  /** The published §12.3 does not cover γC > 1. Extension is never an implicit default. */
  readonly coolingAboveUnity: 'reject' | 'extend-equation-73';
  readonly applySmallDemandCutoff: boolean;
  readonly months: readonly MonthClimateAndGains[];
}

export interface ModeMonthResult {
  readonly transmissionKwh: number;
  readonly ventilationKwh: number;
  readonly totalHeatTransferKwh: number;
  readonly internalGainsKwh: number;
  readonly solarGainsKwh: number;
  readonly totalGainsKwh: number;
  readonly gainToTransferRatio: number | null;
  readonly utilizationFactor: number;
  readonly centralSupplyAirKwh: number;
  readonly heatingReductionFactor?: number;
  readonly rawDemandKwh: number;
  readonly demandKwh: number;
  readonly usedCoolingExtension: boolean;
}

export interface MonthlyDemandResult {
  readonly transmissionWPerK: number;
  readonly heatCapacityWhPerK: number;
  readonly heatingTimeConstantHours: number;
  readonly coolingTimeConstantHours: number;
  readonly heatingExponent: number;
  readonly heatingSchedule?: HeatingScheduleResult;
  readonly coolingExponent: number;
  readonly months: readonly { month: number; heating: ModeMonthResult; cooling: ModeMonthResult }[];
  readonly annualHeatingDemandKwh: number;
  readonly annualCoolingDemandKwh: number;
}

const WATT_HOURS_PER_KWH = 1000;
const SMALL_DEMAND_KWH_PER_M2 = 0.1;

type Mode = 'heating' | 'cooling';

/** (1 − xᵃ)/(1 − xᵃ⁺¹), using the analytical limit at one and no growing exponentials. */
function stableUtilization(logRatio: number, exponent: number): number {
  if (logRatio === 0) return exponent / (exponent + 1);
  const magnitude = -Math.abs(logRatio);
  const quotient = Math.expm1(exponent * magnitude) / Math.expm1((exponent + 1) * magnitude);
  return logRatio > 0 ? Math.exp(-logRatio) * quotient : quotient;
}

function relevantUtilization(
  mode: Mode,
  gain: number,
  transfer: number,
  ratio: number | null,
  exponent: number,
): number {
  if (mode === 'heating') {
    if (transfer === 0) return gain > 0 ? 0 : 1;
    if (ratio === null || ratio <= 0) return gain > 0 ? transfer / gain : 1;
    return stableUtilization(Math.log(ratio), exponent);
  }
  if (transfer <= 0 || gain < 0) return 1;
  if (gain === 0) return 0;
  return stableUtilization(Math.log(transfer) - Math.log(gain), exponent);
}

function finite(value: number, field: string): number {
  if (!Number.isFinite(value)) throw new RangeError(`${field} must be finite`);
  return value === 0 ? 0 : value;
}

function calculateModeMonth(
  mode: Mode,
  values: {
    month: number;
    transmissionKwh: number;
    ventilationKwh: number;
    internalGainsKwh: number;
    solarGainsKwh: number;
    exponent: number;
    cutoffKwh: number;
    centralSupplyAirKwh: number;
    intermittentHeating?: { timeConstantHours: number; normalFraction: number };
    coolingAboveUnity: MonthlyDemandInput['coolingAboveUnity'];
  },
): ModeMonthResult {
  const { transmissionKwh, ventilationKwh, internalGainsKwh, solarGainsKwh, exponent } = values;
  const totalHeatTransferKwh = finite(transmissionKwh + ventilationKwh, 'totalHeatTransferKwh');
  const totalGainsKwh = finite(internalGainsKwh + solarGainsKwh, 'totalGainsKwh');
  const ratio =
    totalHeatTransferKwh === 0
      ? null
      : finite(totalGainsKwh / totalHeatTransferKwh, 'gainToTransferRatio');
  const usedCoolingExtension = mode === 'cooling' && totalHeatTransferKwh > 0 && (ratio ?? 0) > 1;
  if (usedCoolingExtension && values.coolingAboveUnity !== 'extend-equation-73') {
    throw new RangeError(
      `Cooling month ${values.month}: γC > 1 is outside the printed §12.3 conditions`,
    );
  }
  const utilizationFactor = relevantUtilization(
    mode,
    totalGainsKwh,
    totalHeatTransferKwh,
    ratio,
    exponent,
  );
  const centralSupplyAirKwh = finiteNonNegative(
    values.centralSupplyAirKwh,
    `month ${values.month} ${mode} central supply air energy`,
  );
  const balance =
    mode === 'heating'
      ? totalHeatTransferKwh - utilizationFactor * totalGainsKwh - centralSupplyAirKwh
      : totalGainsKwh - utilizationFactor * (totalHeatTransferKwh + centralSupplyAirKwh);
  const continuousDemandKwh = Math.max(0, finite(balance, 'demandKwh'));
  let heatingReductionFactor: number | undefined;
  if (values.intermittentHeating !== undefined) {
    if (ratio === null && continuousDemandKwh > 0)
      throw new RangeError(
        `Heating month ${values.month}: intermittent adjustment requires a defined gain-to-transfer ratio`,
      );
    heatingReductionFactor = intermittentHeatingReduction(
      ratio ?? 0,
      values.intermittentHeating.timeConstantHours,
      values.intermittentHeating.normalFraction,
    );
  }
  const rawDemandKwh = continuousDemandKwh * (heatingReductionFactor ?? 1);

  return {
    transmissionKwh,
    ventilationKwh,
    totalHeatTransferKwh,
    internalGainsKwh,
    solarGainsKwh,
    totalGainsKwh,
    gainToTransferRatio: ratio,
    utilizationFactor,
    centralSupplyAirKwh,
    ...(heatingReductionFactor === undefined ? {} : { heatingReductionFactor }),
    rawDemandKwh,
    demandKwh: rawDemandKwh <= values.cutoffKwh ? 0 : rawDemandKwh,
    usedCoolingExtension,
  };
}

/** Monthly sensible demand for one zone, with optional operational heating schedule, no night cooling. */
export function calculateMonthlyDemand(input: MonthlyDemandInput): MonthlyDemandResult {
  if (input.months.length !== 12) throw new RangeError('Expected 12 months in calendar order');
  const floorAreaM2 = positive(input.envelope.conditionedFloorAreaM2, 'conditionedFloorAreaM2');
  const transmissionWPerK = finiteNonNegative(
    finiteNonNegative(
      input.envelope.totals.wallAndWindowTransmissionWPerK,
      'wall/window transmission',
    ) + sourced(input.remainingTransmissionWPerK, 'remainingTransmissionWPerK', true),
    'transmissionWPerK',
  );
  const capacityDensity = sourced(input.heatCapacityWhPerM2K, 'heatCapacityWhPerM2K');
  const heatCapacityWhPerK = positive(capacityDensity * floorAreaM2, 'heatCapacityWhPerK');
  const occupiedPowerW =
    sourcedFinite(input.occupiedInternalGainsWPerM2, 'occupiedInternalGainsWPerM2') * floorAreaM2;
  const occupiedHours = sourced(input.occupiedHoursPerWeek, 'occupiedHoursPerWeek', true);
  if (occupiedHours > HOURS_PER_WEEK)
    throw new RangeError('occupiedHoursPerWeek must not exceed 168');
  const meanInternalPowerW = finite(
    occupiedPowerW * (occupiedHours / HOURS_PER_WEEK),
    'mean internal power',
  );
  const cutoffKwh = input.applySmallDemandCutoff ? floorAreaM2 * SMALL_DEMAND_KWH_PER_M2 : 0;

  function modeContext(settings: ZoneModeInput, mode: Mode) {
    const ventilation = sourced(settings.ventilationWPerK, `${mode}.ventilationWPerK`, true);
    const conductance = positive(
      transmissionWPerK + ventilation,
      `${mode} heat transfer coefficient`,
    );
    const timeConstant = positive(heatCapacityWhPerK / conductance, `${mode} time constant`);
    return {
      setpoint: sourcedFinite(settings.setpointC, `${mode}.setpointC`),
      ventilation,
      timeConstant,
      exponent: 1 + timeConstant / REFERENCE_TIME_CONSTANT_HOURS,
    };
  }

  const heating = modeContext(input.heating, 'heating');
  const cooling = modeContext(input.cooling, 'cooling');
  const heatingSchedule =
    input.operationalHeatingSchedule === undefined
      ? undefined
      : resolveHeatingSchedule(
          input.operationalHeatingSchedule,
          heating.setpoint,
          heating.timeConstant,
        );
  const months = input.months.map((month, index) => {
    if (month.month !== index + 1) throw new RangeError(`Expected calendar month ${index + 1}`);
    const hours = sourced(month.hours, `month ${month.month}.hours`);
    if (hours > 31 * 24) throw new RangeError(`Invalid hours for month ${month.month}`);
    const outdoor = sourcedFinite(
      month.outdoorTemperatureC,
      `month ${month.month}.outdoorTemperatureC`,
    );
    const internalGainsKwh = (meanInternalPowerW * hours) / WATT_HOURS_PER_KWH;

    function runMode(mode: Mode, context: typeof heating, solar: SourcedNumber): ModeMonthResult {
      const schedule = mode === 'heating' ? heatingSchedule : undefined;
      const coilLoad = month.centralSupplyAirKwh?.[mode] ?? 0;
      if (schedule !== undefined && schedule.strategy !== 'continuous' && coilLoad !== 0)
        throw new RangeError(
          'Operational heating schedules with central preheating are not supported',
        );
      const setpoint = schedule?.effectiveSetpointC ?? context.setpoint;
      const deltaTime = ((setpoint - outdoor) * hours) / WATT_HOURS_PER_KWH;
      return calculateModeMonth(mode, {
        month: month.month,
        transmissionKwh: finite(transmissionWPerK * deltaTime, 'transmissionKwh'),
        ventilationKwh: finite(context.ventilation * deltaTime, 'ventilationKwh'),
        internalGainsKwh,
        solarGainsKwh: sourcedFinite(solar, `month ${month.month}.${mode}SolarGainsKwh`),
        exponent: context.exponent,
        cutoffKwh,
        centralSupplyAirKwh: coilLoad,
        ...(schedule?.strategy === 'intermittent'
          ? {
              intermittentHeating: {
                timeConstantHours: context.timeConstant,
                normalFraction: schedule.normalFraction,
              },
            }
          : {}),
        coolingAboveUnity: input.coolingAboveUnity,
      });
    }
    return {
      month: month.month,
      heating: runMode('heating', heating, month.heatingSolarGainsKwh),
      cooling: runMode('cooling', cooling, month.coolingSolarGainsKwh),
    };
  });

  return {
    transmissionWPerK,
    heatCapacityWhPerK,
    heatingTimeConstantHours: heating.timeConstant,
    coolingTimeConstantHours: cooling.timeConstant,
    heatingExponent: heating.exponent,
    ...(heatingSchedule === undefined ? {} : { heatingSchedule }),
    coolingExponent: cooling.exponent,
    months,
    annualHeatingDemandKwh: finite(
      months.reduce((sum, month) => sum + month.heating.demandKwh, 0),
      'annualHeatingDemandKwh',
    ),
    annualCoolingDemandKwh: finite(
      months.reduce((sum, month) => sum + month.cooling.demandKwh, 0),
      'annualCoolingDemandKwh',
    ),
  };
}
