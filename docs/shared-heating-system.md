# One heating system serving two thermal zones

`calculateSharedHeating` connects two independent zone balances to one common
hydronic heating system. The two zones may have different emitters and may
belong to different heating/cooling/ventilation combinations, as long as this
heating system serves both. The calculation runs in this order:

1. Calculate monthly useful demand separately for each zone (§6.4.2).
2. Use the loads served during the equipment operating period. Calculate
   each zone's emission loss and recovered portion independently (§15.4).
3. Sum emitter inputs and walk the common network **once**. Calculate each
   section's loss from its length, heat-transfer coefficient, temperatures
   and operating hours (§15.5.2). Conditioned sections name the receiving
   zone: recover the applicable fraction using that zone's utilization
   factor, not a building-wide average (§15.5.3, equations 115–116).
4. Apply one generator efficiency to the combined load and remaining
   network losses. Apply equation (117) once to the common pump and the
   common schedule, with explicitly supplied pump factors.
5. Pass the returned `delivered` rows to `annualAssessment` **once**:
   generator input is main heating energy under its selected carrier, while
   the pump is auxiliary electricity. Keep the whole-zone useful demand in
   `needs.heatingKwh`; do not substitute energy used or demand served.

## Inputs and limits

Supply 12 ordered operating periods. In `full-month` mode the equipment runs the
calendar duration and uses each zone's calculated load and gain utilization.
For a partial period, supply `resolved` loads and utilization factors by zone ID,
together with the actual hours. The engine does not scale the full-month balance
by the hours ratio. Use `off` for an entirely inactive month; its building
demand remains visible, but it contributes no served load, pipe loss or pump work.

All sections in this slice use the same schedule and monthly mean water
temperature. Split sections at a change of receiving space and use one unique
ID per physical section. System geometry, generator efficiency, energy carrier
and pump factors are supplied, not inferred. Separate branch schedules, multiple
generators/pumps, thermal storage and interzone coupling are not covered here.

The tests use independently worked synthetic arithmetic for full-month and
partial periods. The existing single-zone Appendix В.8 regression continues to
check the shared emitter and pipe-recovery formulas.
