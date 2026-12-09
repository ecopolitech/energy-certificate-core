# Energy Certificate Core

A deterministic TypeScript calculation core for building energy performance. This repository is private. It is not an official certificate issuer.

The first slice calculates annual auxiliary energy for heating distribution under DSTU
9190:2022 equation (117). It accepts already selected factors, has no runtime dependencies,
and returns unrounded kWh/year. It does not calculate a whole building or generate a report.

## Verify

With Node.js 24.12 or newer:

```sh
npm ci
npm run check
```

See [the validation plan](docs/validation.md) for source data, coverage and legacy comparison.
