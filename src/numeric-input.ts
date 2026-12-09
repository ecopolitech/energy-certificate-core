export interface SourcedNumber {
  readonly value: number;
  readonly source: {
    readonly kind: 'measurement' | 'document' | 'reference' | 'assumption';
    readonly reference: string;
  };
}

const sourceKinds = ['measurement', 'document', 'reference', 'assumption'] as const;

export function finiteNonNegative(value: number, field: string): number {
  if (!Number.isFinite(value) || value < 0) {
    throw new RangeError(`${field} must be finite and non-negative`);
  }
  return value;
}

export function positive(value: number, field: string): number {
  if (!Number.isFinite(value) || value <= 0) {
    throw new RangeError(`${field} must be finite and positive`);
  }
  return value;
}

export function sourcedFinite(input: SourcedNumber, field: string): number {
  if (!sourceKinds.includes(input.source?.kind) || !input.source.reference.trim()) {
    throw new TypeError(`${field} requires a valid source and a non-empty reference`);
  }
  if (!Number.isFinite(input.value)) {
    throw new RangeError(`${field} must be finite`);
  }
  return input.value;
}

export function sourced(input: SourcedNumber, field: string, allowZero = false): number {
  const value = sourcedFinite(input, field);
  return allowZero ? finiteNonNegative(value, field) : positive(value, field);
}
