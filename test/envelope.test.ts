import assert from 'node:assert/strict';
import test from 'node:test';
import {
  calculateSingleZoneEnvelope,
  type ExteriorWallInput,
  type SingleZoneEnvelopeInput,
  type SourcedNumber,
} from '../src/envelope.ts';
import { appendixBEnvelope } from './fixtures/envelope-appendix-b.ts';

function close(actual: number, expected: number): void {
  assert.ok(Math.abs(actual - expected) < 1e-9, `expected ${expected}, got ${actual}`);
}

const measured = (value: number): SourcedNumber => ({
  value,
  source: { kind: 'measurement', reference: 'Synthetic geometry' },
});
const dimension = (value: number): SourcedNumber => ({
  value,
  source: { kind: 'document', reference: 'Synthetic thermal specification' },
});

const wall = {
  id: 'north',
  grossGeometryIncludingWindows: { kind: 'rectangle', widthM: measured(5), heightM: measured(4) },
  thermal: {
    kind: 'homogeneous-layers',
    internalSurfaceResistanceM2KPerW: dimension(0.13),
    externalSurfaceResistanceM2KPerW: dimension(0.04),
    layers: [
      { thicknessM: dimension(0.2), conductivityWPerMK: dimension(0.5) },
      { thicknessM: dimension(0.08), conductivityWPerMK: dimension(0.04) },
    ],
  },
  windows: [
    {
      id: 'north-window',
      geometry: { kind: 'rectangle', widthM: measured(1.5), heightM: measured(2) },
      thermal: { kind: 'whole-window-u', transmittanceWPerM2K: dimension(1.2) },
    },
  ],
} as const satisfies ExteriorWallInput;

const zone = (walls: readonly ExteriorWallInput[]): SingleZoneEnvelopeInput => ({
  conditionedFloorAreaM2: measured(50),
  conditionedVolumeM3: measured(150),
  exteriorWalls: walls,
});

await test('matches the first-stage Appendix B wall and glazing rows, without early rounding', () => {
  const result = calculateSingleZoneEnvelope(appendixBEnvelope.input);
  assert.equal(result.scope, 'exterior-walls-and-windows');
  assert.equal(result.conditionedFloorAreaM2, 1372.5);
  assert.equal(result.conditionedVolumeM3, 4035.15);
  for (const key of Object.keys(
    appendixBEnvelope.expected,
  ) as (keyof typeof appendixBEnvelope.expected)[]) {
    close(result.totals[key], appendixBEnvelope.expected[key]);
  }
  assert.equal(result.totals.opaqueWallTransmissionWPerK.toFixed(2), '220.04');
  assert.equal(result.totals.windowTransmissionWPerK.toFixed(2), '234.00');
});

await test('subtracts openings and computes the plane wall R, U and transmission', () => {
  const result = calculateSingleZoneEnvelope(zone([wall])).walls[0];
  assert.ok(result);
  assert.equal(result.grossAreaM2, 20);
  assert.equal(result.areaM2, 17);
  close(result.resistanceM2KPerW, 2.57);
  close(result.transmittanceWPerM2K, 0.38910505836575876);
  close(result.transmissionWPerK, 6.614785992217898);
  assert.equal(result.windows[0]?.areaM2, 3);
  close(result.windows[0]?.transmissionWPerK ?? Number.NaN, 3.6);
});

await test('aggregates multiple walls and openings only once', () => {
  const result = calculateSingleZoneEnvelope(
    zone([wall, { ...wall, id: 'south', windows: [{ ...wall.windows[0], id: 'south-window' }] }]),
  );
  assert.equal(result.totals.opaqueWallAreaM2, 34);
  assert.equal(result.totals.windowAreaM2, 6);
  close(result.totals.wallAndWindowTransmissionWPerK, 20.429571984435796);
});

await test('handles an opaque wall without windows', () => {
  const result = calculateSingleZoneEnvelope(zone([{ ...wall, windows: [] }]));
  assert.equal(result.totals.opaqueWallAreaM2, 20);
  assert.equal(result.totals.windowTransmissionWPerK, 0);
});

await test('handles a completely glazed host without a tiny negative residual', () => {
  const result = calculateSingleZoneEnvelope(
    zone([
      {
        ...wall,
        grossGeometryIncludingWindows: { kind: 'area', areaM2: measured(0.3) },
        windows: [0.1, 0.2].map((area, i) => ({
          ...wall.windows[0],
          id: `window-${i}`,
          geometry: { kind: 'area', areaM2: measured(area) },
        })),
      },
    ]),
  );
  assert.equal(result.totals.opaqueWallAreaM2, 0);
  close(result.totals.wallAndWindowTransmissionWPerK, 0.36);
});

const invalidCases = [
  ['no exterior walls', zone([]), /exteriorWalls/],
  [
    'zero zone volume',
    { ...zone([wall]), conditionedVolumeM3: measured(0) },
    /conditionedVolumeM3/,
  ],
  [
    'missing provenance',
    {
      ...zone([wall]),
      conditionedFloorAreaM2: { value: 50, source: { kind: 'measurement', reference: '  ' } },
    },
    /conditionedFloorAreaM2.*source/,
  ],
  [
    'non-finite wall width',
    zone([
      {
        ...wall,
        grossGeometryIncludingWindows: {
          kind: 'rectangle',
          widthM: measured(Infinity),
          heightM: measured(4),
        },
      },
    ]),
    /widthM/,
  ],
  [
    'opening larger than its wall',
    zone([
      {
        ...wall,
        windows: [{ ...wall.windows[0], geometry: { kind: 'area', areaM2: measured(21) } }],
      },
    ]),
    /exceed.*gross/i,
  ],
  [
    'duplicate wall and window ID',
    zone([{ ...wall, windows: [{ ...wall.windows[0], id: wall.id }] }]),
    /duplicate/i,
  ],
  [
    'zero conductivity',
    zone([
      {
        ...wall,
        thermal: {
          ...wall.thermal,
          layers: [{ thicknessM: dimension(0.2), conductivityWPerMK: dimension(0) }],
        },
      },
    ]),
    /conductivityWPerMK/,
  ],
  [
    'empty homogeneous assembly',
    zone([{ ...wall, thermal: { ...wall.thermal, layers: [] } }]),
    /layers/,
  ],
  [
    'negative whole-window U',
    zone([
      {
        ...wall,
        windows: [
          {
            ...wall.windows[0],
            thermal: {
              kind: 'whole-window-u',
              transmittanceWPerM2K: dimension(-1),
            },
          },
        ],
      },
    ]),
    /transmittanceWPerM2K/,
  ],
] as const satisfies readonly (readonly [string, SingleZoneEnvelopeInput, RegExp])[];

for (const [name, input, error] of invalidCases) {
  await test(`rejects ${name}`, () => {
    assert.throws(() => calculateSingleZoneEnvelope(input), error);
  });
}
