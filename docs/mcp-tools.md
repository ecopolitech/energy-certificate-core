# Energy calculation over MCP

The [official MCP TypeScript SDK](https://github.com/modelcontextprotocol/typescript-sdk)
adapter runs as a local subprocess over standard input/output. It is not a
hosted connector. It does not read PDFs, fetch URLs, write files, log inputs
or store audit records. The agent supplies data it has already extracted
from documents or measurements.

## Run locally

Use Node 24.12+ and run `npm ci` in the repository. Configure a stdio-capable
MCP client with the following command and arguments (using absolute paths):

```json
{
  "command": "/path/to/node",
  "args": ["/path/to/energy-certificate-core/src/mcp/stdio.ts"]
}
```

`npm run mcp --silent` is an equivalent command from the repository root.
Use the actual Node path and avoid launchers that print to stdout. To run
the automated client/server example:

```sh
node --test test/mcp-tools.test.ts
```

## Call sequence

1. Read the full input JSON Schema published on `calculate` by `tools/list`.
   Its four sections are `envelope`, `demand`, `systems`, and `assessment`.
2. Call `validate_inputs` with `{ "input": { ...knownFields } }`. It accepts an
   incomplete object and returns `valid` and `issues` as structured data.
   An issue has a machine-readable path relative to `input`, a code
   (`missing`, `invalid`, `unknown`, or `constraint`), and a message.
   For example, `["demand", "heating", "setpointC"]` identifies the missing
   normal heating setpoint. Structural issues are reported together; once
   structure is complete, the calculation checks cross-field constraints.
3. Ask for missing or contradictory values and send an updated object. Put
   document/page/table or measurement references in the `source` fields.
   Numbers are never inferred from a different field with a similar name.
4. Call `calculate` with the complete object. It validates again independently.
   The successful result contains the envelope, 12 monthly balances, system
   calculations, annual carrier ledger, assessment, and warnings. An invalid
   call does not return a partial assessment. No case ID or session is needed.

For a system, `null` means confirmed absence; omission means the agent still
has to establish whether the system exists. A null `referenceLimit` leaves the
energy class unassigned. The tool returns a draft, not an official certificate.

## First supported case

The contract exposes the continuous single-zone chain tested against Appendix
В of DSTU 9190:2022. The heating equipment load is an explicit input for the
operating periods. Direct cooling instead consumes the calculated zone demand.
Gains, additional transmission and ventilation coefficients are supplied, not
looked up. Multi-zone, common networks, central coils and operational setback
calculations remain in the core but are not exposed by this first MCP contract.
A remote transport and connector deployment are separate work.
