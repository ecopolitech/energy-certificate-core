import type { DeliveredCarrier, DeliveredEnergyFlow } from './annual-assessment.ts';
import { calculateMonthlyDemand, type MonthlyDemandInput } from './monthly-demand.ts';
import { finiteNonNegative, sourced, sourcedFinite, type SourcedNumber } from './numeric-input.ts';
import { fraction } from './system-input.ts';
import { AIR_HEAT_CAPACITY_WH_PER_M3K } from './ventilation-transmission.ts';

interface CoilInput {
  readonly supplyTemperatureC: SourcedNumber;
  /** Airflow while running, not averaged across the schedule, and excluding infiltration. */
  readonly ventilationAirflowM3PerHour: SourcedNumber;
  readonly temperatureCorrection: SourcedNumber;
  readonly distributionAndEmissionEfficiency: SourcedNumber;
  readonly generatorEfficiency: SourcedNumber;
  readonly carrier: DeliveredCarrier;
}

interface RepresentativeMonth {
  readonly month: number;
  /** Hours of the representative day in order from midnight. */
  readonly hours: readonly {
    readonly outdoorTemperatureC: SourcedNumber;
    readonly preheatingFraction: number;
    readonly precoolingFraction: number;
  }[];
}

export interface CentralSupplyAirInput {
  readonly zone: MonthlyDemandInput;
  readonly heating: CoilInput | null;
  readonly cooling: CoilInput | null;
  readonly months: readonly RepresentativeMonth[];
}

const HOURS_PER_DAY = 24;
const WATT_HOURS_PER_KWH = 1000;
const DAYS_BY_MONTH = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31] as const;

function configureCoil(input: CoilInput, mode: 'heating' | 'cooling', zoneSetpointC: number) {
  const supplyC = sourcedFinite(input.supplyTemperatureC, `${mode}.supplyTemperatureC`);
  const heating = mode === 'heating';
  if (heating ? supplyC > zoneSetpointC : supplyC < zoneSetpointC) {
    throw new RangeError(`${mode} supply temperature must not go past the zone setpoint`);
  }
  const airflow = sourced(input.ventilationAirflowM3PerHour, `${mode}.ventilationAirflowM3PerHour`);
  const correction = fraction(
    sourced(input.temperatureCorrection, `${mode}.temperatureCorrection`, true),
    `${mode}.temperatureCorrection`,
  );
  const distributionEfficiency = fraction(
    sourced(input.distributionAndEmissionEfficiency, `${mode}.distributionAndEmissionEfficiency`),
    `${mode}.distributionAndEmissionEfficiency`,
    false,
  );
  const generatorEfficiency = sourced(input.generatorEfficiency, `${mode}.generatorEfficiency`);
  const conductance = AIR_HEAT_CAPACITY_WH_PER_M3K * airflow * correction;
  const service = heating ? 'centralPreheating' : 'centralPrecooling';
  return {
    hourlyWh(outdoorC: number, operatingFraction: number) {
      const degreeHours = Math.max(0, heating ? supplyC - outdoorC : outdoorC - supplyC);
      return conductance * degreeHours * operatingFraction;
    },
    energy(demandKwh: number) {
      const generatorOutputKwh = finiteNonNegative(
        demandKwh / distributionEfficiency,
        `${mode} generator output`,
      );
      const delivered: DeliveredEnergyFlow = {
        service,
        carrier: input.carrier,
        component: 'main',
        energyKwh: finiteNonNegative(
          generatorOutputKwh / generatorEfficiency,
          `${mode} delivered energy`,
        ),
      };
      return { demandKwh, generatorOutputKwh, delivered };
    },
  };
}

/** Sensible central air conditioning: DSTU §9.4, (3), (5), (125)–(126), (138)–(139). */
export function calculateZoneWithCentralSupplyAir(input: CentralSupplyAirInput) {
  if (input.months.length !== 12 || input.zone.months.length !== 12) {
    throw new RangeError('Expected 12 representative days and 12 zone months');
  }
  const heating =
    input.heating === null
      ? null
      : configureCoil(
          input.heating,
          'heating',
          sourcedFinite(input.zone.heating.setpointC, 'heating setpoint'),
        );
  const cooling =
    input.cooling === null
      ? null
      : configureCoil(
          input.cooling,
          'cooling',
          sourcedFinite(input.zone.cooling.setpointC, 'cooling setpoint'),
        );
  const months = input.zone.months.map((zoneMonth, index) => {
    const month = index + 1;
    const representative = input.months[index];
    if (zoneMonth.month !== month || representative?.month !== month)
      throw new RangeError(`Expected zone and representative month ${month}`);
    if (zoneMonth.centralSupplyAirKwh !== undefined)
      throw new RangeError(`Zone month ${month} already contains central supply air loads`);
    if (representative.hours.length !== HOURS_PER_DAY)
      throw new RangeError(`Expected month ${month} to have 24 representative hours`);
    const days = sourced(zoneMonth.hours, `month ${month}.hours`) / HOURS_PER_DAY;
    if (days !== DAYS_BY_MONTH[index] && !(month === 2 && days === 29))
      throw new RangeError(`Invalid calendar duration for month ${month}`);

    let heatingWhPerDay = 0;
    let coolingWhPerDay = 0;
    for (const [hourIndex, hour] of representative.hours.entries()) {
      const field = `month ${month}, hour ${hourIndex}`;
      const outdoor = sourcedFinite(hour.outdoorTemperatureC, `${field}.outdoorTemperatureC`);
      const heatingFraction = fraction(hour.preheatingFraction, `${field}.preheatingFraction`);
      const coolingFraction = fraction(hour.precoolingFraction, `${field}.precoolingFraction`);
      if ((heating === null && heatingFraction > 0) || (cooling === null && coolingFraction > 0))
        throw new RangeError(`${field}: cannot run an absent central coil`);
      heatingWhPerDay += heating?.hourlyWh(outdoor, heatingFraction) ?? 0;
      coolingWhPerDay += cooling?.hourlyWh(outdoor, coolingFraction) ?? 0;
    }
    return {
      month,
      preheatingKwh: finiteNonNegative(
        (heatingWhPerDay * days) / WATT_HOURS_PER_KWH,
        'preheatingKwh',
      ),
      precoolingKwh: finiteNonNegative(
        (coolingWhPerDay * days) / WATT_HOURS_PER_KWH,
        'precoolingKwh',
      ),
    };
  });
  const zoneInput: MonthlyDemandInput = {
    ...input.zone,
    months: input.zone.months.map((month, index) => {
      const loads = months[index];
      if (loads === undefined)
        throw new RangeError(`Missing central loads for month ${month.month}`);
      return {
        ...month,
        centralSupplyAirKwh: { heating: loads.preheatingKwh, cooling: loads.precoolingKwh },
      };
    }),
  };
  const zone = calculateMonthlyDemand(zoneInput);
  const preheating =
    heating?.energy(months.reduce((sum, month) => sum + month.preheatingKwh, 0)) ?? null;
  const precooling =
    cooling?.energy(months.reduce((sum, month) => sum + month.precoolingKwh, 0)) ?? null;
  const delivered = [preheating?.delivered, precooling?.delivered].filter(
    (row) => row !== undefined,
  );
  return { months, zoneInput, zone, preheating, precooling, delivered };
}
