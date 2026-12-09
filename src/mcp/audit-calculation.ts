import {
  annualAssessment,
  type DeliveredCarrier,
  type DeliveredEnergyFlow,
  type EnergyService,
} from '../annual-assessment.ts';
import { calculateSingleZoneEnvelope } from '../envelope.ts';
import { heatingSystemEnergy } from '../heating-system.ts';
import { calculateMonthlyDemand } from '../monthly-demand.ts';
import {
  directCoolingEnergy,
  domesticHotWaterEnergy,
  lightingEnergy,
  ventilationFanEnergy,
} from '../system-energy.ts';
import { auditInputSchema, type AuditInput } from './audit-input.ts';

type Path = readonly (string | number)[];

class SectionInputError extends Error {
  readonly path: Path;
  constructor(path: Path, message: string) {
    super(message);
    this.path = path;
  }
}

function inSection<T>(path: Path, run: () => T): T {
  try {
    return run();
  } catch (error) {
    if (error instanceof RangeError || error instanceof TypeError)
      throw new SectionInputError(path, error.message);
    throw error;
  }
}

function report(input: AuditInput) {
  const envelope = inSection(['envelope'], () => calculateSingleZoneEnvelope(input.envelope));
  const demand = inSection(['demand'], () => calculateMonthlyDemand({ ...input.demand, envelope }));
  const area = envelope.conditionedFloorAreaM2;
  const { heating, cooling, ventilation, domesticHotWater, lighting } = input.systems;
  const heat = inSection(['systems', 'heating'], () => {
    if (heating === null) return null;
    for (const [index, period] of heating.months.entries()) {
      const calendar = input.demand.months[index];
      if (calendar === undefined || period.operatingHours > calendar.hours.value)
        throw new SectionInputError(
          ['systems', 'heating', 'months', index, 'operatingHours'],
          'Operating hours exceed the calendar period',
        );
    }
    return heatingSystemEnergy(heating);
  });
  const cool = inSection(['systems', 'cooling'], () =>
    cooling === null
      ? null
      : directCoolingEnergy({ ...cooling, annualDemandKwh: demand.annualCoolingDemandKwh }),
  );
  const fans = inSection(['systems', 'ventilation'], () =>
    ventilation === null ? null : ventilationFanEnergy(ventilation.periods),
  );
  const dhw = inSection(['systems', 'domesticHotWater'], () =>
    domesticHotWater === null
      ? null
      : domesticHotWaterEnergy({ ...domesticHotWater, conditionedAreaM2: area }),
  );
  const lights = inSection(['systems', 'lighting'], () =>
    lighting === null ? null : lightingEnergy({ ...lighting, conditionedAreaM2: area }),
  );
  const delivered: DeliveredEnergyFlow[] = [];
  function add(
    service: EnergyService,
    mainKwh: number,
    carrier: DeliveredCarrier = 'electricity',
    auxKwh = 0,
  ) {
    delivered.push({ service, component: 'main', carrier, energyKwh: mainKwh });
    if (auxKwh !== 0)
      delivered.push({
        service,
        component: 'auxiliary',
        carrier: 'electricity',
        energyKwh: auxKwh,
      });
  }
  add('heating', heat?.annualUseKwh ?? 0, heating?.carrier, heat?.auxiliaryElectricityKwh);
  add('cooling', cool?.useKwh ?? 0, cooling?.carrier, cool?.auxiliaryElectricityKwh);
  add('ventilation', fans ?? 0);
  add(
    'domesticHotWater',
    dhw?.useKwh ?? 0,
    domesticHotWater?.carrier,
    dhw?.auxiliaryElectricityKwh,
  );
  add('lighting', lights?.totalUseKwh ?? 0);
  const annual = inSection(['assessment'], () =>
    annualAssessment({
      ...input.assessment,
      conditionedFloorAreaM2: input.envelope.conditionedFloorAreaM2,
      conditionedVolumeM3: input.envelope.conditionedVolumeM3,
      needs: {
        heatingKwh: demand.annualHeatingDemandKwh,
        coolingKwh: demand.annualCoolingDemandKwh,
        domesticHotWaterKwh: dhw?.demandKwh ?? 0,
      },
      delivered,
    }),
  );
  return {
    scope: 'single-zone-assessment-draft',
    standard: 'DSTU 9190:2022',
    envelope,
    demand,
    systems: {
      heating: heat,
      cooling: cool,
      ventilationKwh: fans,
      domesticHotWater: dhw,
      lighting: lights,
    },
    delivered,
    annual,
    warnings: [
      'This draft is not an issued energy certificate.',
      ...(annual.classification.result === null
        ? ['Class is unassigned: no documented reference limit was supplied.']
        : []),
      ...(demand.months.some((month) => month.cooling.usedCoolingExtension)
        ? [
            'Cooling above unity used an explicitly selected engineering extension of equation (73).',
          ]
        : []),
    ],
  };
}

interface Issue {
  readonly path: Path;
  readonly code: 'missing' | 'invalid' | 'unknown' | 'constraint';
  readonly message: string;
}

function atPath(input: unknown, path: Path): unknown {
  let value = input;
  for (const key of path) {
    if (value === null || typeof value !== 'object' || !Object.hasOwn(value, key)) return undefined;
    value = Reflect.get(value, key);
  }
  return value;
}

export function evaluateAudit(input: unknown) {
  const parsed = auditInputSchema.safeParse(input);
  if (!parsed.success) {
    const issues: Issue[] = parsed.error.issues.flatMap((issue): Issue[] => {
      const path = issue.path.map((key) => (typeof key === 'symbol' ? key.toString() : key));
      if (issue.code === 'unrecognized_keys') {
        return issue.keys.map((key) => ({
          path: [...path, key],
          code: 'unknown',
          message: 'Unknown field; remove it or use the calculation tool schema.',
        }));
      }
      return [
        {
          path,
          code: atPath(input, path) === undefined ? 'missing' : 'invalid',
          message: issue.message,
        },
      ];
    });
    return { ok: false as const, issues };
  }
  return calculateValidatedAudit(parsed.data);
}

/** Called only after the input schema has accepted the data. */
export function calculateValidatedAudit(input: AuditInput) {
  try {
    return { ok: true as const, report: report(input) };
  } catch (error) {
    if (!(error instanceof SectionInputError)) throw error;
    return {
      ok: false as const,
      issues: [{ path: error.path, code: 'constraint', message: error.message } satisfies Issue],
    };
  }
}
