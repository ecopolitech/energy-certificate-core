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

export function calculateSingleZoneEnvelope(
  _input: SingleZoneEnvelopeInput,
): SingleZoneEnvelopeResult {
  throw new Error('Not implemented');
}
