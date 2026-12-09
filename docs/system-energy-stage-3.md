# Stage 3: system energy from demand

The reference scope is the five systems in the DSTU 9190:2022 Appendix В building.
The module takes resolved inputs with units in the field names, does not infer equipment
or table selections, and keeps useful demand, primary system input and auxiliary
electricity separate. It is not a certification calculation by itself.

| System           | Covered path                                                                                                                                         | Source                                                                        |
| ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| Heating          | Monthly served demand → emission loss and recovery → pipe loss/recovery → generation input; distribution pump electricity separately                 | §§15.4–15.8, (103), (104), (111), (112), (115)–(122), (124); Appendix В.8–В.9 |
| Direct cooling   | Zone demand → controlled generator output → generation input; emission auxiliary energy separately. No distribution network in this path             | §§15.10–15.12, (127), (134)–(137); Appendix В.17–В.18                         |
| Ventilation fans | Airflow in m³/h × SFP with explicit m³/s conversion, multiplied by operating hours for each fan-period                                               | (142), (145), (146); Appendix В.19                                            |
| DHW              | Area-based demand, pipe heat loss by period, explicitly supplied draw-off and circulation-off losses, generation, and separate auxiliary electricity | §16.1.2, §§16.2.1 and 16.2.3, (154)–(155); Appendix В.20–В.21                 |
| Lighting         | Installed lighting during daylight/night hours, annual emergency charging and control energy                                                         | (156)–(158); Appendix В.22                                                    |

## Reference checks and differences

- **Heating.** The test uses the served-demand window, mean water temperatures,
  equipment hours and heat-gain utilization listed in Tables В.6, В.8 and В.9.
  The core does not assume a fixed calendar or silently copy the whole-zone demand
  from Table В.6 into the equipment schedule. Table В.8 has 94,151.8 kWh served
  demand versus 103,379.5 kWh whole-zone heating demand. April and October are
  shorter operating periods in this example. The published 0.82 emission
  efficiency in §В.12.2 does not follow (104) for the stated factors; the formula
  gives about 0.8403, which reproduces the table's loss rows. The computed annual
  value is 107,130.72 kWh versus the printed 107,130.8, within 0.11 kWh, and pump
  electricity is 336.619 kWh. The additional 2015 §В.13.8 comparison gives
  2,700 kWh using a neutral mode factor, checking only the common scaling.
- **Cooling.** The Appendix В cooling test uses the annual zone demand returned
  by Stage 2. Electrical consumption and emission auxiliary energy match the
  printed example to about 0.1 kWh. A generation factor above one is valid;
  the accounting adjustment relative to generator output is then negative,
  while actual consumption remains non-negative.
- **Ventilation.** Full-precision fan power is 0.0378 kW from the stated inputs.
  Multiplying by 8,760 h gives 331.128 kWh. The printed 332.9 kWh derives from
  rounding power to 0.038 kW first. The engine does not round early.
- **DHW.** The Appendix В.21.5 example prints 29,910.8 kWh, but independently
  applying (154) to its inputs gives (27,450 + 3,725.12) / 0.98 =
  31,811.3469 kWh. Tests verify the stated intermediate results and correct
  arithmetic rather than adopting the inconsistent displayed total.
- **Lighting.** The totals agree with the published 30,358.5 kWh to the
  precision displayed. Standby and useful-lighting components remain separate.

Support for multi-zone allocation, general distribution on the cooling side,
central air pretreatment, humidification/dehumidification, estimating pipe geometry or
circulation-off losses, and regulatory aggregation is outside this reference-system
slice. There are no silent substitutions for these cases. Use system-specific input
data and confirm ambiguities before applying the output to a certificate.
