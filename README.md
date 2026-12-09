# Energy Certificate Core

A deterministic TypeScript calculation core for building energy performance. It is not an official certificate issuer.

The core covers wall/window transmission, monthly heating and cooling demand for independent
thermal zones, selected engineering systems, and an annual energy assessment draft. It accepts
prepared inputs; its calculation modules have no runtime dependencies. For the boundaries of multi-zone demand and
system grouping, see [multi-zone demand](docs/multi-zone-demand.md).

The local [MCP adapter](docs/mcp-tools.md) exposes `validate_inputs` and `calculate`
so an auditor's agent can check structured data and request a draft assessment.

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
