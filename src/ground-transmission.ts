import { finiteNonNegative, positive } from './numeric-input.ts';

export interface SteadyCrawlSpaceInput {
  readonly floorAreaM2: number;
  readonly exposedPerimeterM: number;
  readonly suspendedFloorU: number;
  readonly groundSideU: number;
  readonly outdoorSideU: number;
  readonly perimeterBridgeWPerMK: number;
}

/** DSTU 9190:2022 (Б.19) and (Б.5), with pre-calculated U-values. */
export function steadyCrawlSpaceTransmission(input: SteadyCrawlSpaceInput): {
  readonly equivalentU: number;
  readonly groundTransmissionWPerK: number;
} {
  const area = positive(input.floorAreaM2, 'floorAreaM2');
  const perimeter = finiteNonNegative(input.exposedPerimeterM, 'exposedPerimeterM');
  const floor = positive(input.suspendedFloorU, 'suspendedFloorU');
  const ground = positive(input.groundSideU, 'groundSideU');
  const outdoors = finiteNonNegative(input.outdoorSideU, 'outdoorSideU');
  // ψ can be signed, depending on the reference dimensions of the adjoining components.
  const equivalentU = positive(1 / (1 / floor + 1 / (ground + outdoors)), 'equivalentU');
  const groundTransmissionWPerK = finiteNonNegative(
    area * equivalentU + perimeter * input.perimeterBridgeWPerMK,
    'groundTransmissionWPerK',
  );
  return { equivalentU, groundTransmissionWPerK };
}
