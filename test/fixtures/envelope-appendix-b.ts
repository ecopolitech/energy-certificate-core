import type { SingleZoneEnvelopeInput, SourcedNumber } from '../../src/envelope.ts';

function published(value: number, reference: string): SourcedNumber {
  return { value, source: { kind: 'reference', reference } };
}

export const appendixBEnvelope = {
  input: {
    conditionedFloorAreaM2: published(1372.5, 'DSTU 9190:2022, Appendix B (В), §B.3.2'),
    conditionedVolumeM3: published(4035.15, 'DSTU 9190:2022, Appendix B (В), §B.3.2'),
    exteriorWalls: [
      {
        id: 'aggregate-exterior-wall',
        grossGeometryIncludingWindows: {
          kind: 'area',
          // Reconstruct the API's gross area from the two published net element areas.
          areaM2: published(1055.67, 'DSTU 9190:2022, Table B.1: 880.17 + 175.50'),
        },
        thermal: {
          kind: 'effective-resistance',
          resistanceM2KPerW: published(4, 'DSTU 9190:2022, Table B.2: exterior walls'),
        },
        windows: [
          {
            id: 'aggregate-windows',
            geometry: { kind: 'area', areaM2: published(175.5, 'DSTU 9190:2022, Table B.1') },
            thermal: {
              kind: 'whole-window-r',
              resistanceM2KPerW: published(0.75, 'DSTU 9190:2022, Table B.2: glazing'),
            },
          },
        ],
      },
    ],
  } satisfies SingleZoneEnvelopeInput,
  expected: {
    opaqueWallAreaM2: 880.17,
    windowAreaM2: 175.5,
    opaqueWallTransmissionWPerK: 220.0425,
    windowTransmissionWPerK: 234,
    wallAndWindowTransmissionWPerK: 454.0425,
  },
} as const;
