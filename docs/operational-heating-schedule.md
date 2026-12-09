# Operational heating with weekly setbacks

DSTU 9190:2022 §13.1.3 says to disregard intermittency and non-use periods for
energy certification. The optional `operationalHeatingSchedule` is therefore
for operational estimates only. Omit it in certification calculations and
use the applicable prepared setpoint (§13.4). Existing callers that omit
the schedule retain the continuous model.

Give the weekly normal and setback periods in order, using hours that total
168, plus a sourced setback temperature. The week is cyclic: neighbouring
setback periods, including a run spanning the start and end of the week,
are treated as one interval. Normal heating hours are not occupancy hours
or pump operating hours.

- **Mode A (§13.2.2):** use the time-weighted normal/setback temperature if
  the difference is below 3 K or the heating time constant is below 0.2
  times the shortest setback.
- **Mode B (§13.2.3):** keep the normal setpoint if the heating time
  constant exceeds three times the longest setback. If both conditions
  apply, supply `quasiContinuousOverlap` explicitly.
- **Intermittent (§13.3.1, equations 83–84):** run the monthly continuous
  balance, then multiply its nonnegative heat demand by the reduction
  factor computed from the time constant, gain-to-transfer ratio and
  normal-hour fraction. Bound the factor between that fraction and one.
  Apply the optional §14.1 small-load cutoff after this correction.

The result shows the chosen strategy, effective setpoint and normal-hour
fraction, and exposes monthly factors when equations (83)–(84) are used.

This slice handles a repeating heating setback only. It does not change
cooling, model long holiday shutdowns, select regulatory temperatures, or
infer equipment run times. A non-continuous schedule with nonzero central
heating credits is rejected until the interaction is modelled explicitly.
