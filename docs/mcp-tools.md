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

## Cloudflare pilot

`wrangler.jsonc` enables only the account's standard `workers.dev` route
at `/mcp`. It does not set custom domains, attach storage or enable preview
URLs. The HTTP adapter is stateless, accepts
only JSON POST requests up to 64 KiB, and refuses calls without the
configured `MCP_BEARER_TOKEN`.

For local development, put a test-only 64-digit lowercase hex token
in the ignored `.dev.vars` file and run `npm run dev:worker`.
For a deployment, set the secret to a random 32-byte value encoded as
lowercase hex. On the first upload pass a private JSON file containing
`MCP_BEARER_TOKEN` via `npx wrangler deploy --secrets-file <file>`;
never commit the file. To rotate an existing secret manually, run
`npx wrangler secret put MCP_BEARER_TOKEN` and supply the new value.

Use Streamable HTTP and send the token in the
`Authorization: Bearer <token>` header, not in the URL. This shared secret
is intended for a controlled pilot; clients that only support interactive
OAuth need a separate integration. The Worker does not log request bodies.
Cloudflare invocation logs provide CPU time for pilot requests. Do not put
audit data in headers, URLs or query strings.

## Deployment from GitHub

The Check workflow verifies pull requests and pushes to `main`. Only a
successful `main` push can run the deployment job; merging a PR produces
such a push. Deployments are serialized, and rerunning a superseded commit
does not redeploy it.

Set the GitHub environment `cloudflare-production` to allow only the
`main` branch. Configure the environment variable `CLOUDFLARE_ACCOUNT_ID`
and the environment secret `CLOUDFLARE_API_TOKEN` with a deployment token
scoped to the existing Worker. This token is not the MCP bearer token:
`MCP_BEARER_TOKEN` stays in Cloudflare, is required by Wrangler, and is not
replaced by subsequent deploys.
