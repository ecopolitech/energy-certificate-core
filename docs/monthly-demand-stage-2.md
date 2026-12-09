# Stage 2: monthly demand for a single zone

`calculateMonthlyDemand` combines the stage 1 wall/window result with the sourced
remaining transmission coefficient, setpoints, ventilation coefficients, thermal
capacity, occupancy gains and 12 months of climate and net solar gains for each mode.
It returns the signed transmission and ventilation, internal and solar gains, ratio,
utilization factor, raw and reported demand per month, and annual totals. Formulas
(3), (5), (7)–(10), (25)–(26), (56), (67)–(80), (82) and (89) are used within this
scope. There is no fixed heating or cooling calendar.

The base scenario uses continuous fixed setpoints and a constant weekly occupied
fraction, with no night cooling or long shutdowns. A separate optional
[operational heating schedule](operational-heating-schedule.md) models weekly
setbacks outside certification. Central preheating and
precooling loads may now be supplied from the
[central supply-air calculation](central-supply-air.md).
Solar gains, climate, adjusted ventilation and the contributions outside walls and
windows enter as sourced data, not implicit zeros or estimates. The separate
`ventilationConductance` helper implements (27)–(28) from prepared airflows and the
temperature correction; it does not derive infiltration or choose flow rates.

## Appendix В regression

| Source/input            | Use                                                                                                                               |
| ----------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| Tables В.1–В.2 and §В.3 | Stage 1 result plus roof, door and ground contributions from the worked example                                                   |
| §В.5.6                  | Published heating/cooling ventilation coefficients as inputs                                                                      |
| §В.6, §В.8.2, §В.9      | Internal gain density, occupied hours, heat capacity and setpoints                                                                |
| Tables В.5–В.7          | Outdoor conditions and mode-specific net solar gains; the separately published intermediate and demand rows are comparison values |

The example uses the optional §14.1 cutoff at 0.1 kWh/m². The caller chooses
whether to apply it; raw non-negative demand remains available. No intermediate
quantity is rounded to match the example. Comparisons allow for the precision of
the published inputs: for this case the observed demand difference is under
0.15 kWh in every month and under 0.5 kWh across either annual total. For example,
the independently calculated annual values are about 103,379.93 kWh for heating
and 4,624.66 kWh for cooling; the printed totals are 103,379.5 and 4,624.7.

The published formula (73) lists a positive gain-to-transfer ratio no greater
than one and (75) separately defines equality. The Appendix В example does not
exercise cooling above one; the July printed ratio of 1.00 is rounded. This
implementation rejects cooling above one by default in the reference case. An
explicit caller choice may continue the mathematical expression in (73) beyond
one; the output flags every month using that choice. This is an engineering
interpretation, not a claim of an official corrigendum. Confirm the applicable
rule before using it for a certificate. Zero-transfer/zero-gains boundaries are
handled without dividing by zero, with signed heat transfer preserved.

## Ground cross-check

`steadyCrawlSpaceTransmission` verifies the last two steady-state steps of
Appendix Г.3 from the example's published suspended-floor, ground-side and
outdoor-side U-values: (Б.19) and (Б.5). Using the printed intermediate U-values
gives about 154.21 W/K, versus 154.24 W/K reported in Г.3.8. The fixture records
this small difference rather than rounding the implementation to the printed
result. The Appendix В regression uses its own stated 154.24 W/K as an input.
Full derivation of the ground coefficients, monthly transient ground transfer,
solar geometry and other systems are not implemented in this slice.
