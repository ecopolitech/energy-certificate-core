export interface SourcedNumber {
  readonly value: number;
  readonly source: {
    readonly kind: 'measurement' | 'document' | 'reference' | 'assumption';
    readonly reference: string;
  };
}

export type SurfaceGeometry =
  | { readonly kind: 'area'; readonly areaM2: SourcedNumber }
  | { readonly kind: 'rectangle'; readonly widthM: SourcedNumber; readonly heightM: SourcedNumber };

export interface WallLayer {
  readonly thicknessM: SourcedNumber;
  readonly conductivityWPerMK: SourcedNumber;
}

export type WallThermalInput =
  | { readonly kind: 'effective-resistance'; readonly resistanceM2KPerW: SourcedNumber }
  | {
      readonly kind: 'homogeneous-layers';
      readonly internalSurfaceResistanceM2KPerW: SourcedNumber;
      readonly externalSurfaceResistanceM2KPerW: SourcedNumber;
      readonly layers: readonly WallLayer[];
    };

export type WindowThermalInput =
  | { readonly kind: 'whole-window-u'; readonly transmittanceWPerM2K: SourcedNumber }
  | { readonly kind: 'whole-window-r'; readonly resistanceM2KPerW: SourcedNumber };

export interface ExteriorWindowInput {
  readonly id: string;
  readonly geometry: SurfaceGeometry;
  readonly thermal: WindowThermalInput;
}

export interface ExteriorWallInput {
  readonly id: string;
  readonly grossGeometryIncludingWindows: SurfaceGeometry;
  readonly thermal: WallThermalInput;
  readonly windows: readonly ExteriorWindowInput[];
}

export interface SingleZoneEnvelopeInput {
  readonly conditionedFloorAreaM2: SourcedNumber;
  readonly conditionedVolumeM3: SourcedNumber;
  readonly exteriorWalls: readonly ExteriorWallInput[];
}

export interface ElementTransmission {
  readonly id: string;
  readonly areaM2: number;
  readonly resistanceM2KPerW: number;
  readonly transmittanceWPerM2K: number;
  readonly transmissionWPerK: number;
}

export interface WallTransmission extends ElementTransmission {
  readonly grossAreaM2: number;
  readonly windows: readonly ElementTransmission[];
}

export interface SingleZoneEnvelopeResult {
  readonly scope: 'exterior-walls-and-windows';
  readonly conditionedFloorAreaM2: number;
  readonly conditionedVolumeM3: number;
  readonly walls: readonly WallTransmission[];
  readonly totals: {
    readonly opaqueWallAreaM2: number;
    readonly windowAreaM2: number;
    readonly opaqueWallTransmissionWPerK: number;
    readonly windowTransmissionWPerK: number;
    readonly wallAndWindowTransmissionWPerK: number;
  };
}

const sourceKinds = ['measurement', 'document', 'reference', 'assumption'] as const;

function finiteNonNegative(value: number, field: string): number {
  if (!Number.isFinite(value) || value < 0) {
    throw new RangeError(`${field} must be finite and non-negative`);
  }
  return value;
}

function positive(value: number, field: string): number {
  if (!Number.isFinite(value) || value <= 0) {
    throw new RangeError(`${field} must be finite and positive`);
  }
  return value;
}

function sourced(input: SourcedNumber, field: string, allowZero = false): number {
  if (!sourceKinds.includes(input.source?.kind) || !input.source.reference.trim()) {
    throw new TypeError(`${field} requires a valid source and a non-empty reference`);
  }
  return allowZero ? finiteNonNegative(input.value, field) : positive(input.value, field);
}

function surfaceArea(geometry: SurfaceGeometry, field: string): number {
  if (geometry.kind === 'area') {
    return sourced(geometry.areaM2, `${field}.areaM2`);
  }
  const widthM = sourced(geometry.widthM, `${field}.widthM`);
  const heightM = sourced(geometry.heightM, `${field}.heightM`);
  return positive(widthM * heightM, `${field}.areaM2`);
}

function wallResistance(thermal: WallThermalInput, path: string): number {
  if (thermal.kind === 'effective-resistance') {
    return sourced(thermal.resistanceM2KPerW, `${path}.resistanceM2KPerW`);
  }
  if (thermal.layers.length === 0) {
    throw new RangeError(`${path}.layers must contain at least one homogeneous layer`);
  }
  const internal = sourced(
    thermal.internalSurfaceResistanceM2KPerW,
    `${path}.internalSurfaceResistanceM2KPerW`,
    true,
  );
  const external = sourced(
    thermal.externalSurfaceResistanceM2KPerW,
    `${path}.externalSurfaceResistanceM2KPerW`,
    true,
  );
  const assemblyResistance = thermal.layers.reduce((sum, layer, index) => {
    const layerPath = `${path}.layers[${index}]`;
    const thickness = sourced(layer.thicknessM, `${layerPath}.thicknessM`);
    const conductivity = sourced(layer.conductivityWPerMK, `${layerPath}.conductivityWPerMK`);
    return sum + thickness / conductivity;
  }, internal + external);
  return positive(assemblyResistance, `${path}.resistanceM2KPerW`);
}

function elementTransmission(
  id: string,
  areaM2: number,
  resistanceM2KPerW: number,
  transmittanceWPerM2K: number,
): ElementTransmission {
  return {
    id,
    areaM2,
    resistanceM2KPerW: positive(resistanceM2KPerW, `${id}.resistanceM2KPerW`),
    transmittanceWPerM2K: positive(transmittanceWPerM2K, `${id}.transmittanceWPerM2K`),
    transmissionWPerK: finiteNonNegative(areaM2 * transmittanceWPerM2K, `${id}.transmissionWPerK`),
  };
}

function windowTransmission(window: ExteriorWindowInput): ElementTransmission {
  const path = `window[${window.id}]`;
  const areaM2 = surfaceArea(window.geometry, `${path}.geometry`);
  if (window.thermal.kind === 'whole-window-u') {
    const u = sourced(window.thermal.transmittanceWPerM2K, `${path}.transmittanceWPerM2K`);
    return elementTransmission(window.id, areaM2, 1 / u, u);
  }
  const r = sourced(window.thermal.resistanceM2KPerW, `${path}.resistanceM2KPerW`);
  return elementTransmission(window.id, areaM2, r, 1 / r);
}

function sum(values: readonly number[], field: string): number {
  return finiteNonNegative(
    values.reduce((total, value) => total + value, 0),
    field,
  );
}

/** Partial direct exterior transmission, DSTU 9190:2022 §8.2; not the whole zone Htr. */
export function calculateSingleZoneEnvelope(
  input: SingleZoneEnvelopeInput,
): SingleZoneEnvelopeResult {
  const conditionedFloorAreaM2 = sourced(input.conditionedFloorAreaM2, 'conditionedFloorAreaM2');
  const conditionedVolumeM3 = sourced(input.conditionedVolumeM3, 'conditionedVolumeM3');
  if (input.exteriorWalls.length === 0) {
    throw new RangeError('exteriorWalls must contain at least one wall');
  }

  const elementIds = new Set<string>();
  function claimId(id: string): void {
    if (id.trim() === '' || id.trim() !== id) {
      throw new TypeError('Element ID must be non-empty and have no outer whitespace');
    }
    if (elementIds.has(id)) {
      throw new TypeError(`Duplicate element ID: ${id}`);
    }
    elementIds.add(id);
  }

  const walls = input.exteriorWalls.map((wall): WallTransmission => {
    claimId(wall.id);
    const path = `wall[${wall.id}]`;
    const grossAreaM2 = surfaceArea(wall.grossGeometryIncludingWindows, `${path}.grossGeometry`);
    const windows = wall.windows.map((window) => {
      claimId(window.id);
      return windowTransmission(window);
    });
    const windowAreaM2 = sum(
      windows.map((window) => window.areaM2),
      `${path}.windowAreaM2`,
    );
    const opaqueAreaM2 = grossAreaM2 - windowAreaM2;
    // Avoid rejecting 0.1 + 0.2 m² in a 0.3 m² host due to binary rounding.
    const areaTolerance = 8 * Number.EPSILON * Math.max(grossAreaM2, windowAreaM2);
    if (opaqueAreaM2 < -areaTolerance) {
      throw new RangeError(`${path}: window areas exceed the gross wall area`);
    }
    const resistance = wallResistance(wall.thermal, `${path}.thermal`);
    return {
      ...elementTransmission(wall.id, Math.max(0, opaqueAreaM2), resistance, 1 / resistance),
      grossAreaM2,
      windows,
    };
  });

  const windows = walls.flatMap((wall) => wall.windows);
  const opaqueWallTransmissionWPerK = sum(
    walls.map((wall) => wall.transmissionWPerK),
    'opaqueWallTransmissionWPerK',
  );
  const windowTransmissionWPerK = sum(
    windows.map((window) => window.transmissionWPerK),
    'windowTransmissionWPerK',
  );

  return {
    scope: 'exterior-walls-and-windows',
    conditionedFloorAreaM2,
    conditionedVolumeM3,
    walls,
    totals: {
      opaqueWallAreaM2: sum(
        walls.map((wall) => wall.areaM2),
        'opaqueWallAreaM2',
      ),
      windowAreaM2: sum(
        windows.map((window) => window.areaM2),
        'windowAreaM2',
      ),
      opaqueWallTransmissionWPerK,
      windowTransmissionWPerK,
      wallAndWindowTransmissionWPerK: sum(
        [opaqueWallTransmissionWPerK, windowTransmissionWPerK],
        'wallAndWindowTransmissionWPerK',
      ),
    },
  };
}
