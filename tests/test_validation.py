
import pandas as pd
import pytest
from pandera.errors import SchemaError, SchemaErrors

from src.validation import create_validation_schema


@pytest.fixture
def valid_readings():
    """Create a small DataFrame containing valid meter readings."""

    return pd.DataFrame({
        "global_active_power": [1.0],
        "global_reactive_power": [0.2],
        "voltage": [230.0],
        "global_intensity": [4.5],
        "sub_metering_1": [3.0],
        "sub_metering_2": [4.0],
        "sub_metering_3": [5.0]
    })


def test_valid_readings_pass(valid_readings):
    """Valid measurements should pass the validation schema."""

    schema = create_validation_schema()

    result = schema.validate(valid_readings)

    assert len(result) == 1


def test_negative_active_power_fails(valid_readings):
    """Negative active power should fail validation."""

    valid_readings.loc[0, "global_active_power"] = -1.0

    schema = create_validation_schema()

    with pytest.raises((SchemaError, SchemaErrors)):
        schema.validate(valid_readings)


def test_voltage_outside_range_fails(valid_readings):
    """Voltage outside 180–260 should fail validation."""

    valid_readings.loc[0, "voltage"] = 270.0

    schema = create_validation_schema()

    with pytest.raises((SchemaError, SchemaErrors)):
        schema.validate(valid_readings)


def test_inconsistent_submeter_energy_fails(valid_readings):
    """Sub-meter energy must not exceed converted active energy."""

    valid_readings.loc[0, "global_active_power"] = 0.1

    valid_readings.loc[0, "sub_metering_1"] = 5.0
    valid_readings.loc[0, "sub_metering_2"] = 5.0
    valid_readings.loc[0, "sub_metering_3"] = 5.0

    schema = create_validation_schema()

    with pytest.raises((SchemaError, SchemaErrors)):
        schema.validate(valid_readings)
