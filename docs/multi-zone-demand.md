# Multi-zone demand for system combinations

`calculateMultiZoneDemand` computes the envelope and the 12-month balance for each
thermal zone separately. It returns the zone results, the sums for each combination
of systems, and the building totals in kWh. The totals are useful energy demand,
not purchased or metered energy.

The calculation uses the independent-zone method in DSTU 9190:2022 §§6.3.2.1.2
and 6.4.2. No airflow or conductive transfer is modelled across interzone
boundaries. Under §14.2, equation (90), annual heating and cooling needs for a
combination of systems are sums of its individual zone needs. Monthly sums also
remain available. The optional §14.1 small-load cutoff is applied before summing,
at each zone's own floor area. Heating and cooling remain separate even if both
are needed in the same month.

## Preparing inputs

- Supply one row per non-overlapping conditioned zone, with a unique `id` and
  its wall/window, climate and remaining heat-transfer inputs. Do not put
  internal partitions between these zones into the exterior transmission inputs.
- Give zones the same `systemCombinationId` only if the same combination of
  heating, cooling and ventilation systems serves them. A distinct combination
  gets its own identifier. Sharing only a heating generator is not enough to
  treat two different combinations as one.
- Use the same calendar duration for every zone. The engine validates month
  order and matching hours; it does not decide how to split the building or
  verify that geometric zones do not overlap.

## Scope

The groups describe to which combination each zone's full assessed demand belongs.
They do not divide a zone by served volume between multiple combinations (§6.4.1),
deduce equipment schedules, allocate consumption of a generator shared across
different combinations, or sum pump/fan energy. Shared equipment must be accounted
for only once in the downstream delivered-energy ledger. For the separately modelled case of one heating network serving two zones, see
[shared heating](shared-heating-system.md). Annual classification is still
computed from the ledger, not from the demand sums.
