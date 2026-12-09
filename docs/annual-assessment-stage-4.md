# Stage 4: annual calculation summary

`annualAssessment` prepares structured JSON-ready data for a draft calculation report.
Its input is the already resolved energy ledger, not certificates, documents, or energy
meter readings. The service rows are compatible with the breakdown in DSTU 9190:2022
§18/Table 36. They separate main and auxiliary use, group by carrier, retain annual
useful demand for heating, cooling and DHW, and keep exports separate. The Appendix В
regression runs the preceding calculation stages and feeds that same case into the report.

## Regulatory arithmetic and scope

This implementation targets the 12 September 2023 revision of
[Methodology No. 169](https://zakon.rada.gov.ua/laws/show/z0822-18#Text).

- Sections IV–IX: divide thermal demand and the heating, cooling, DHW and ventilation
  indicators by area for residential buildings or by volume for public buildings. Use
  area for lighting. Heating, cooling and DHW specific use refer to main system energy;
  their separately modeled auxiliary electricity is still in the delivered ledger.
  If ventilation or lighting is split into components, their indicator uses the service
  total (do not add standby or controls twice).
- Section XI and Annex 10: apply each carrier's non-renewable and renewable primary
  factors and CO₂ intensity, subtract exports, convert the tabulated CO₂ rate from
  grams to kilograms once, then divide net primary energy and net CO₂ by area for
  both building uses. The unit label for export CO₂ in the text of XI.3 is inconsistent
  with the Annex 10 table and equation (49); the code uses the same tabular g/kWh
  convention for rows 14–16 and the displayed conversion. Net quantities can be
  negative; gross delivered and exported amounts cannot.
- Section XII, (51)–(52) and Table 1: class uses the sum of **main heating and cooling**
  indicators, not total delivered/primary energy or CO₂. No display rounding is used
  before class determination. The caller must supply the applicable sourced EPp limit
  with matching area/volume basis. With no limit, the class is left unassigned. The
  application does not choose a category, climate zone, height band, or the applicable
  [minimum requirement](https://zakon.rada.gov.ua/laws/show/z1257-20#Text).

The caller must explicitly supply the five main service flows in this reference slice
(including a zero flow for confirmed non-use), together with applicable auxiliary and
central-conditioning flows. The core aggregates resolved rows; it does not infer that a
missing system was zero. Scope is limited to a resolved residential or public building
category. There is no mixed-use classification policy, automatic selection of site/fuel
characteristics, official certificate issuance, or export to ЄДЕССБ.

## Verification

For the Appendix В end-to-end case, the test uses district heating and electricity as
in Table В.10 and preserves the Stage 3 ventilation and DHW arithmetic differences.
Accordingly, its resolved ledger is a reproducible draft, not a match to an inconsistent
printed overall total. It does not assign a class to the example with an assumed limit.
Separate synthetic tests cover all six class boundaries on both sides as applicable,
area/volume units, explicit zero vs missing data, auxiliary electricity and exports.
