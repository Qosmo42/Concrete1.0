# Data Dictionary

## Dataset: Individual Household Electric Power Consumption

**Source:** UCI Machine Learning Repository

**Granularity:** One reading per minute.

**Period:** December 2006 – November 2010.

**Total records:** 2,075,259.

### Measurement Columns

| Column | Data Type | Description | Unit |
|---|---|---|---|
| Date | DATE | Date of the meter reading | YYYY-MM-DD |
| Time | TIME | Time of the meter reading | HH:MM:SS |
| Global_active_power | FLOAT | Household global active power | kW |
| Global_reactive_power | FLOAT | Household global reactive power | kW |
| Voltage | FLOAT | Average voltage | Volts |
| Global_intensity | FLOAT | Average current intensity | Amperes |
| Sub_metering_1 | FLOAT | Kitchen energy consumption | Wh |
| Sub_metering_2 | FLOAT | Laundry energy consumption | Wh |
| Sub_metering_3 | FLOAT | Water heating and air-conditioning energy consumption | Wh |

### Derived Fields

| Field | Description |
|---|---|
| reading_timestamp | Combined date and time |
| active_energy_wh | Active power converted to energy for a one-minute interval |
| total_sub_metering_wh | Sum of the three sub-meter readings |
| is_complete | Indicates whether all required measurements are populated |
| is_valid | Indicates whether populated values pass individual validation rules |
| is_consistent | Indicates whether sub-meter consumption is consistent with active energy |
| data_quality_status | Classification of each record |

### Data Quality Status Values

| Status | Meaning |
|---|---|
| CLEAN | Record passes the implemented quality checks |
| INCOMPLETE | One or more required measurements are missing |
| INCONSISTENT | Record fails the energy consistency check |
| INVALID | Record fails an individual value validation rule |

**Note:** Missing values are represented as `?` in the original dataset. The project treats completeness separately from validity.