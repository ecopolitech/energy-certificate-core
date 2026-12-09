# Central sensible conditioning of ventilation supply air

`calculateZoneWithCentralSupplyAir` calculates the useful load on the central
heating and cooling coils, the remaining sensible load on the zone, and the
coil consumption to add to the annual delivered-energy ledger.

- **Coil load (§9.4, equations 52–55).** Supply one representative 24-hour
  outdoor-temperature profile and operating fractions per month. Use the
  design ventilation airflow while running, not a time-averaged airflow or
  infiltration. The coefficient is 0.336 × airflow × the temperature
  correction in W/K. For each hour, clip negative degree-hours to zero
  before summing and multiply by the corresponding operating fraction.
  Scale by the number of calendar days and convert Wh to kWh.
- **Remaining zone load (equations 3 and 5).** Keep the baseline ventilation
  transfer and utilization factor unchanged. Subtract the heating coil's
  useful load in full; subtract the cooling coil's useful load multiplied
  by the zone cooling utilization factor. Apply the nonnegative floor and
  optional small-load cutoff to the remaining local load. Do not also
  reduce the base ventilation coefficient for these coils.
- **Delivered energy (§§15.9 and 15.13, equations 125–126 and 138–139).**
  Divide each coil's annual useful load by the supplied distribution/emission
  efficiency, then by its generator efficiency. Add the returned
  `delivered` rows once, separately from local heating/cooling and fan power.

The function returns `zoneInput` with the central loads attached. Downstream
zone or common-system calculations may reuse these adjusted inputs, but the
central coil calculation must not be run again on them. Use the residual
zone load when calculating local-system consumption, not the coil's
delivered energy. The main heating and cooling class calculation is unchanged.

This slice covers one independently calculated thermal zone, with at most
one coil per mode, a fixed supply target and sourced rates/factors. It does
not size equipment, derive representative weather, pick table rows or
cover latent heat, humidity control, detailed long distribution networks,
or auxiliary energy for these coils. Fan consumption remains separate.
Appendix В has no central pretreatment; it remains the regression case
with zero coil load. Synthetic tests check the new equations independently.
