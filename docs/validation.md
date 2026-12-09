# Validation plan

## Independent calculation fixtures

The expected result must come from a published worked example, a calculation checked by
an energy auditor, or an independently evaluated synthetic case. Do not generate expected
results using the implementation under test.

Our first fixture is DSTU 9190:2022, informative Appendix В, §В.13.8, equation (117),
with the reference auxiliary energy from Table 25. The worked example supplies an
operating-mode factor of 0.87, 229 kWh at 5,000 hours, a service-area ratio of 2,
and 4,224 operating hours per year. The reported value is 336.6 kWh/year;
independent arithmetic at full precision gives 336.619008 kWh/year. The fixture
passes the example's ratio explicitly; it does not imply that area ratios should be
rounded to integers. The function does not select a table row, derive input
coefficients, enforce applicability of the equation, or round its result.

The suite also checks unchanged output at the reference conditions, zero operating hours,
and rejection of negative, non-finite, or otherwise invalid input. Tests do not rely on an
HTTP server, Redis, a database, or an account.

## Legacy comparisons

MMS Energo (reviewed revision `832ed01`) contains test commands and some saved expected
intermediate values. The commands require a database project; the expected arrays in
`config/test.php` do not describe an independently reproducible building fixture by
themselves. Treat a legacy result as an observation, not a normative expected value.
No legacy code, archived documents, or building data is copied into this repository.

Given one anonymized audit approved for reuse, run the legacy app in isolation or have
the auditor export its intermediate tables for the same inputs. Record the exact versions,
input units, defaults, climate tables, and rounding rules. Compare intermediate outputs
(areas, U-values, transmission and ventilation losses, monthly heating demand), then final
outputs. Triage each difference against the cited method instead of automatically accepting
either engine's result.

## Before relying on results for a real building

Cover the rest of the calculation method, verify intermediate values as well as totals
against independent cases, then have an auditor review a complete anonymized audit. Passing
this first fixture establishes one equation only, not regulatory compliance or readiness
to issue a certificate.
