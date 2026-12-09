# Stage 1: one zone, exterior walls and windows

`calculateSingleZoneEnvelope` accepts a single conditioned zone and already identified
exterior walls and their window openings. It is a pure TypeScript function. It does not
infer geometry or look up thermal values in a database.

| Input                                              | Unit                               | Expected source                                                                    |
| -------------------------------------------------- | ---------------------------------- | ---------------------------------------------------------------------------------- |
| Conditioned floor area / volume                    | m² / m³                            | Survey or drawings                                                                 |
| Gross wall geometry, including its modeled windows | m² or two interior dimensions in m | Survey / drawings using the same measurement convention for both wall and openings |
| Window opening geometry                            | m² or two dimensions in m          | Survey / drawings                                                                  |
| Effective opaque wall R                            | m²·K/W                             | Documented calculation or reference that applies to that assembly                  |
| Homogeneous layer thickness, design conductivity   | m, W/(m·K)                         | Thickness from survey / drawings; design conductivity from documented reference    |
| Internal / external surface R for a layered wall   | m²·K/W                             | Applicable documented reference; no implicit defaults                              |
| Whole-window U or its reciprocal R                 | W/(m²·K) or m²·K/W                 | Documented calculation, product data for the entire window                         |

Every input number carries a source kind and a non-empty reference. An assumption is
explicit, never a hidden default; the calling application should retain the input
alongside the result. The caller provides geometry measured consistently under DSTU
9190:2022 §8.2.1.2. The module checks that window area does not exceed the host wall area;
it cannot check physical placement, overlaps or measurement accuracy.

The opaque wall area is its gross area less its window openings. The homogeneous-layer
path computes plane resistance from the layers and explicit surface resistances; it is
not a substitute for an effective R accounting for junctions and other inhomogeneities
under DSTU 9191. Use a documented effective R where required. The window U is for the
entire assembly, not for the glazing alone. Direct exterior transmission is the sum of
unrounded area × U for included elements, with exterior adjustment factor 1
(DSTU 9190:2022 §8.2.1.2 and §8.2.2.5).

**The result is a subtotal, not whole-building Htr or heating demand.** It excludes roof,
ground, floors, doors, separately modeled thermal bridges, adjacent zones and window
night insulation. Do not pass a door opening as opaque wall area or as a window. This
slice does not select source tables, compute monthly loads, validate a certificate,
or accept net wall area that has already been reduced by its supplied windows.

Tests compare the published wall and window rows in Appendix В, Tables В.1–В.2:
net areas of 880.17 and 175.50 m², respectively; their reported contributions round to
220.04 and 234.00 W/K. The gross host geometry in the fixture is a reconstructed total
for those two rows only. Additional synthetic tests exercise layered resistance, opening
subtraction, aggregation and rejection of invalid data. Neither the fixture nor the
implementation uses private MMS Energo source or a real audited building.
