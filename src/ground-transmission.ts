export interface SteadyCrawlSpaceInput {
  readonly floorAreaM2: number;
  readonly exposedPerimeterM: number;
  readonly suspendedFloorU: number;
  readonly groundSideU: number;
  readonly outdoorSideU: number;
  readonly perimeterBridgeWPerMK: number;
}

export function steadyCrawlSpaceTransmission(_input: SteadyCrawlSpaceInput): {
  readonly equivalentU: number;
  readonly groundTransmissionWPerK: number;
} {
  throw new Error('Not implemented');
}
