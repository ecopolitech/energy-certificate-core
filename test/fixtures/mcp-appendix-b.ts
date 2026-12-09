import type { AuditInput } from '../../src/mcp/audit-input.ts';
import { appendixBEnvelope } from './envelope-appendix-b.ts';
import { appendixBZoneDemandInput } from './monthly-appendix-b.ts';
import { appendixBDhw, appendixBHeatingInput, appendixBLighting } from './system-appendix-b.ts';

export function appendixBMcpInput(): AuditInput {
  const ref = (reference: string) => ({
    kind: 'reference' as const,
    reference: `DSTU 9190:2022, Appendix В, ${reference}`,
  });
  const demand = appendixBZoneDemandInput();
  // The existing heating fixture is readonly; this fixture provides a JSON-shaped copy.
  return {
    envelope: {
      ...appendixBEnvelope.input,
      exteriorWalls: appendixBEnvelope.input.exteriorWalls.map((wall) => ({
        ...wall,
        windows: [...wall.windows],
      })),
    },
    demand: { ...demand, months: [...demand.months] },
    systems: {
      heating: {
        ...appendixBHeatingInput,
        months: [...appendixBHeatingInput.months],
        pipes: [...appendixBHeatingInput.pipes],
        source: ref('В.12–В.16'),
        carrier: 'district-heating',
      },
      cooling: {
        source: ref('В.17–В.18'),
        carrier: 'electricity',
        controlEfficiency: 0.93,
        generationEfficiency: 2.25,
        emissionAuxiliaryFactor: 0.06,
        operatingHours: 829,
      },
      ventilation: {
        source: ref('В.19'),
        periods: [
          { airflowM3PerHour: 136.08, specificFanPowerKwPerM3PerSecond: 1, operatingHours: 8760 },
        ],
      },
      domesticHotWater: {
        source: ref('В.20–В.21'),
        carrier: 'electricity',
        demandKwhPerM2Year: appendixBDhw.demandKwhPerM2Year,
        generationEfficiency: appendixBDhw.generationEfficiency,
        drawOffLossKwh: appendixBDhw.drawOffLossKwh,
        circulationOffLossKwh: appendixBDhw.circulationOffLossKwh,
        auxiliaryElectricityKwh: appendixBDhw.auxiliaryElectricityKwh,
        distributionPeriods: [...appendixBDhw.distributionPeriods],
      },
      lighting: {
        source: ref('В.22'),
        installedPowerWPerM2: appendixBLighting.installedPowerWPerM2,
        constantIlluminanceFactor: appendixBLighting.constantIlluminanceFactor,
        occupancyFactor: appendixBLighting.occupancyFactor,
        daylightFactor: appendixBLighting.daylightFactor,
        daytimeHours: appendixBLighting.daytimeHours,
        nighttimeHours: appendixBLighting.nighttimeHours,
        emergencyLightingAreaM2: appendixBLighting.emergencyLightingAreaM2,
        emergencyLightingKwhPerM2Year: appendixBLighting.emergencyLightingKwhPerM2Year,
        controlledLightingAreaM2: appendixBLighting.controlledLightingAreaM2,
        controlKwhPerM2Year: appendixBLighting.controlKwhPerM2Year,
      },
    },
    assessment: { buildingUse: 'residential', referenceLimit: null, exportedElectricity: [] },
  };
}
