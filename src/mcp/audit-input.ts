import * as z from 'zod/v4';
import { deliveredCarriers } from '../annual-assessment.ts';

const number = z.number();
const nonnegative = number.nonnegative();
const positive = number.positive();
const fraction = number.min(0).max(1);
const efficiency = number.gt(0).max(1);
const yearlyHours = number.min(0).max(8784);
const monthlyHours = number.min(0).max(744);
const month = number.int().min(1).max(12);
const id = z
  .string()
  .min(1)
  .regex(/^\S(?:.*\S)?$/);
const source = z.strictObject({
  kind: z.enum(['measurement', 'document', 'reference', 'assumption']),
  reference: z
    .string()
    .min(1)
    .regex(/\S/)
    .describe('Document and location, measurement, reference, or explicit assumption'),
});
const sourced = (value: z.ZodNumber) => z.strictObject({ value, source });
const sourcedNumber = sourced(number);
const sourcedPositive = sourced(positive);
const sourcedNonnegative = sourced(nonnegative);

const geometry = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('area'), areaM2: sourcedPositive }),
  z.strictObject({
    kind: z.literal('rectangle'),
    widthM: sourcedPositive,
    heightM: sourcedPositive,
  }),
]);
const wallThermal = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('effective-resistance'), resistanceM2KPerW: sourcedPositive }),
  z.strictObject({
    kind: z.literal('homogeneous-layers'),
    internalSurfaceResistanceM2KPerW: sourcedNonnegative,
    externalSurfaceResistanceM2KPerW: sourcedNonnegative,
    layers: z
      .array(z.strictObject({ thicknessM: sourcedPositive, conductivityWPerMK: sourcedPositive }))
      .min(1),
  }),
]);
const windowThermal = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('whole-window-u'), transmittanceWPerM2K: sourcedPositive }),
  z.strictObject({ kind: z.literal('whole-window-r'), resistanceM2KPerW: sourcedPositive }),
]);

const envelope = z.strictObject({
  conditionedFloorAreaM2: sourcedPositive,
  conditionedVolumeM3: sourcedPositive,
  exteriorWalls: z
    .array(
      z.strictObject({
        id,
        grossGeometryIncludingWindows: geometry,
        thermal: wallThermal,
        windows: z.array(z.strictObject({ id, geometry, thermal: windowThermal })),
      }),
    )
    .min(1),
});

const mode = z.strictObject({ setpointC: sourcedNumber, ventilationWPerK: sourcedNonnegative });
const demand = z.strictObject({
  remainingTransmissionWPerK: sourcedNonnegative,
  heatCapacityWhPerM2K: sourcedPositive,
  occupiedInternalGainsWPerM2: sourcedNumber,
  occupiedHoursPerWeek: sourced(number.min(0).max(168)),
  heating: mode,
  cooling: mode,
  coolingAboveUnity: z.enum(['reject', 'extend-equation-73']),
  applySmallDemandCutoff: z.boolean(),
  months: z
    .array(
      z.strictObject({
        month,
        hours: sourced(monthlyHours.gt(0)),
        outdoorTemperatureC: sourcedNumber,
        heatingSolarGainsKwh: sourcedNumber,
        coolingSolarGainsKwh: sourcedNumber,
      }),
    )
    .length(12)
    .describe('January to December in order'),
});

const carrier = z.enum(deliveredCarriers);
const heating = z.strictObject({
  source,
  carrier,
  months: z
    .array(
      z.strictObject({
        month,
        servedDemandKwh: nonnegative,
        heatGainUtilization: fraction,
        operatingHours: monthlyHours,
        meanWaterTemperatureC: number,
      }),
    )
    .length(12)
    .describe('Explicit load during equipment operating periods, January to December'),
  pipes: z.array(
    z.strictObject({
      lengthM: nonnegative,
      linearLossWPerMK: nonnegative,
      ambientTemperatureC: number,
      location: z.enum(['conditioned', 'unconditioned']),
    }),
  ),
  emission: z.strictObject({
    verticalTemperatureEfficiency: efficiency,
    controlEfficiency: efficiency,
    envelopeEfficiency: efficiency,
    hydraulicFactor: positive,
    operationFactor: positive,
    radiantFactor: positive,
  }),
  generationEfficiency: positive,
  distributionPump: z
    .strictObject({
      operatingModeFactor: nonnegative,
      referenceEnergyKwhAt5000Hours: nonnegative,
      serviceAreaRatio: positive,
    })
    .nullable(),
});
const cooling = z.strictObject({
  source,
  carrier,
  controlEfficiency: efficiency,
  generationEfficiency: positive,
  emissionAuxiliaryFactor: nonnegative,
  operatingHours: yearlyHours,
});
const ventilation = z.strictObject({
  source,
  periods: z.array(
    z.strictObject({
      airflowM3PerHour: nonnegative,
      specificFanPowerKwPerM3PerSecond: nonnegative,
      operatingHours: yearlyHours,
    }),
  ),
});
const domesticHotWater = z.strictObject({
  source,
  carrier,
  demandKwhPerM2Year: nonnegative,
  generationEfficiency: positive,
  drawOffLossKwh: nonnegative,
  circulationOffLossKwh: nonnegative,
  auxiliaryElectricityKwh: nonnegative,
  distributionPeriods: z.array(
    z.strictObject({
      lengthM: nonnegative,
      linearLossWPerMK: nonnegative,
      meanWaterTemperatureC: number,
      ambientTemperatureC: number,
      operatingHours: yearlyHours,
    }),
  ),
});
const lighting = z.strictObject({
  source,
  installedPowerWPerM2: nonnegative,
  constantIlluminanceFactor: fraction,
  occupancyFactor: fraction,
  daylightFactor: fraction,
  daytimeHours: yearlyHours,
  nighttimeHours: yearlyHours,
  emergencyLightingAreaM2: nonnegative,
  emergencyLightingKwhPerM2Year: nonnegative,
  controlledLightingAreaM2: nonnegative,
  controlKwhPerM2Year: nonnegative,
});

export const auditInputSchema = z.strictObject({
  envelope,
  demand,
  systems: z
    .strictObject({
      heating: heating.nullable(),
      cooling: cooling.nullable(),
      ventilation: ventilation.nullable(),
      domesticHotWater: domesticHotWater.nullable(),
      lighting: lighting.nullable(),
    })
    .describe('Use null only for confirmed absence of a service, not missing data'),
  assessment: z.strictObject({
    buildingUse: z.enum(['residential', 'public']),
    referenceLimit: z
      .strictObject({ value: sourcedPositive, basis: z.enum(['m2', 'm3']) })
      .nullable()
      .describe(
        'Use null if no applicable documented limit is available; class will be unassigned',
      ),
    exportedElectricity: z.array(
      z.strictObject({
        kind: z.enum(['not-reused', 'temporarily-exported', 'excluded-from-building-assessment']),
        energyKwh: nonnegative,
      }),
    ),
  }),
});

export type AuditInput = z.infer<typeof auditInputSchema>;
