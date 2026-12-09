# Energy Certificate Core

A deterministic TypeScript calculation core for building energy performance. It is not an official certificate issuer.

The first slice calculates annual auxiliary energy for heating distribution under DSTU
9190:2022 equation (117). It accepts already selected factors, has no runtime dependencies,
and returns unrounded kWh/year. It does not calculate a whole building or generate a report.

## Verify

With Node.js 24.12 or newer:

```sh
npm ci
npm run check
```

Run `npm run format` to apply the shared style and `npm run lint` for typed ESLint
checks. The same `npm run check` command runs in GitHub Actions on pull requests
and on pushes to `main`. Warnings fail the lint check; formatting is checked without
rewriting files in CI.

Keep the calculation core independent of the hosting runtime. Include explicit units
and a traceable reference for new formulas, and test independently sourced results and
edge cases. Do not add private legacy source or real building data to this public repository.

See [the validation plan](docs/validation.md) for source data, coverage and legacy comparison.
