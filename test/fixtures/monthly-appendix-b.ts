import { calculateSingleZoneEnvelope, type SourcedNumber } from '../../src/envelope.ts';
import type { MonthlyDemandInput } from '../../src/monthly-demand.ts';
import { appendixBEnvelope } from './envelope-appendix-b.ts';

export const stated = (value: number, reference: string): SourcedNumber => ({
  value,
  source: { kind: 'reference', reference: `DSTU 9190:2022, Appendix В, ${reference}` },
});

const climateRows = [
  [-4.7, 744, 598.4, 779.3],
  [-3.6, 672, 1061.1, 1306.2],
  [1, 744, 1978.3, 2359.3],
  [9, 720, 2433.1, 2856.4],
  [15.2, 744, 3424.1, 3957.6],
  [18.3, 720, 3509.7, 4032.5],
  [19.8, 744, 3559.9, 4097],
  [19, 744, 3088.5, 3604.2],
  [13.9, 720, 2240.1, 2668.6],
  [8.1, 744, 1222.3, 1511.2],
  [1.9, 720, 407, 545.1],
  [-2.5, 744, 318.2, 442.9],
] as const;

export function appendixBZoneDemandInput(): Omit<MonthlyDemandInput, 'envelope'> {
  return {
    remainingTransmissionWPerK: stated(197.35, 'Table В.2: roof 39.21, door 3.90, ground 154.24'),
    heatCapacityWhPerM2K: stated(50, '§В.8.2'),
    occupiedInternalGainsWPerM2: stated(5.8, '§В.6.1'),
    occupiedHoursPerWeek: stated(112, '§В.6.2'),
    heating: { setpointC: stated(20, '§В.9.1'), ventilationWPerK: stated(784.84, '§В.5.6') },
    cooling: { setpointC: stated(26, '§В.9.2'), ventilationWPerK: stated(1097.57, '§В.5.6') },
    coolingAboveUnity: 'reject',
    applySmallDemandCutoff: true,
    months: climateRows.map(([temperature, hours, heatingSolar, coolingSolar], index) => ({
      month: index + 1,
      outdoorTemperatureC: stated(temperature, 'Table В.5'),
      hours: stated(hours, 'Table В.5'),
      heatingSolarGainsKwh: stated(heatingSolar, 'Table В.6'),
      coolingSolarGainsKwh: stated(coolingSolar, 'Table В.7'),
    })),
  };
}

export function appendixBMonthlyInput(): MonthlyDemandInput {
  return {
    ...appendixBZoneDemandInput(),
    envelope: calculateSingleZoneEnvelope(appendixBEnvelope.input),
  };
}

// Independently published values: transmission, ventilation, total gains, γ, η, demand.
export const expectedHeating = [
  [11970.4, 14422.9, 4546.8, 0.17, 1, 21848.8],
  [10330.5, 12447, 4627.4, 0.2, 1, 18154.7],
  [9208, 11094.5, 5926.7, 0.29, 1, 14400.1],
  [5159, 6215.9, 6254.1, 0.55, 0.96, 5361.9],
  [2326.2, 2802.8, 7372.5, 1.44, 0.64, 403.3],
  [797.3, 960.6, 7330.7, 4.17, 0.24, 0],
  [96.9, 116.8, 7508.3, 35.1, 0.03, 0],
  [484.6, 583.9, 7036.9, 6.59, 0.15, 0],
  [2860.9, 3447, 6061.1, 0.96, 0.82, 1320.2],
  [5767.1, 6948.7, 5170.7, 0.41, 0.99, 7616.7],
  [8488.9, 10228.1, 4228, 0.23, 1, 14495.4],
  [10904.2, 13138.2, 4266.6, 0.18, 1, 19778.4],
] as const;

export const expectedCooling = [
  [14878.2, 25069.4, 4727.7, 0.12, 0.12, 0],
  [12956.9, 21832, 4872.5, 0.14, 0.14, 0],
  [12115.8, 20414.8, 6307.7, 0.19, 0.19, 0],
  [7973, 13434.3, 6677.4, 0.31, 0.31, 0],
  [5234, 8819.2, 7906, 0.56, 0.53, 464.7],
  [3611.3, 6084.9, 7853.5, 0.81, 0.69, 1119.8],
  [3004.7, 5062.9, 8045.4, 1, 0.78, 1734.3],
  [3392.4, 5716.1, 7552.6, 0.83, 0.7, 1132.3],
  [5674.9, 9562, 6489.7, 0.43, 0.41, 173.5],
  [8674.9, 14617, 5459.6, 0.23, 0.23, 0],
  [11302.9, 19045, 4366.1, 0.14, 0.14, 0],
  [13812, 23272.9, 4391.3, 0.12, 0.12, 0],
] as const;
