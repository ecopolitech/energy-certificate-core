import assert from 'node:assert/strict';
import test from 'node:test';
import { annualHeatingDistributionAuxiliaryEnergyKwh } from '../src/heating-distribution.ts';
import { appendixB138 } from './fixtures/dstu-9190.ts';

const { input } = appendixB138;

await test('reproduces the independently worked DSTU Appendix B.13.8 example', () => {
  const result = annualHeatingDistributionAuxiliaryEnergyKwh(input);
  assert.ok(Math.abs(result - appendixB138.expectedKwhPerYear) < 1e-9, `got ${result}`);
  assert.equal(Number(result.toFixed(1)), appendixB138.publishedKwhPerYear);
});

await test('returns the reference energy at reference hours and unit multipliers', () => {
  assert.equal(
    annualHeatingDistributionAuxiliaryEnergyKwh({
      operatingModeFactor: 1,
      referenceEnergyKwhAt5000Hours: 100,
      serviceAreaRatio: 1,
      annualOperatingHours: 5000,
    }),
    100,
  );
});

await test('zero annual operating hours produces zero auxiliary energy', () => {
  assert.equal(
    annualHeatingDistributionAuxiliaryEnergyKwh({ ...input, annualOperatingHours: 0 }),
    0,
  );
});

for (const [field, value] of [
  ['operatingModeFactor', -0.1],
  ['referenceEnergyKwhAt5000Hours', -1],
  ['serviceAreaRatio', 0],
  ['annualOperatingHours', -1],
  ['annualOperatingHours', Number.NaN],
  ['referenceEnergyKwhAt5000Hours', Number.POSITIVE_INFINITY],
] as const) {
  await test(`rejects invalid ${field} (${value})`, () => {
    assert.throws(() => annualHeatingDistributionAuxiliaryEnergyKwh({ ...input, [field]: value }), {
      name: 'RangeError',
      message: new RegExp(field),
    });
  });
}

await test('rejects a non-finite result', () => {
  assert.throws(
    () =>
      annualHeatingDistributionAuxiliaryEnergyKwh({
        ...input,
        referenceEnergyKwhAt5000Hours: Number.MAX_VALUE,
        serviceAreaRatio: 20,
      }),
    { name: 'RangeError', message: /finite energy/ },
  );
});
