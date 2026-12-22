# `pyinfinitime`

> Python library for communicating with PineTime watches running Infinitime firmware

## Installation

```bash
uv add pyinfinitime
```

## Usage examples

```python
import asyncio
from datetime import datetime

from pyinfinitime import AlertCategory, InfiniTime


async def main() -> None:
    async with InfiniTime("CC:F4:46:51:D1:15") as watch:
        await watch.async_set_time(datetime.now().astimezone())
        print("Heart rate:", await watch.async_read_heart_rate())
        print("Steps:", await watch.async_read_steps())

        await watch.async_send_notification(
            "Important alert!",
            "woof woof woof woof woof ruff",
            AlertCategory.SIMPLE_ALERT,
        )

        def on_heart_rate(bpm: int) -> None:
            print("Heart rate:", bpm)

        await watch.async_start_heart_rate(on_heart_rate)
        await asyncio.sleep(10)
        await watch.async_stop_heart_rate()


asyncio.run(main())
```

### Using with Home Assistant

```py
from homeassistant.components.bluetooth import async_ble_device_from_address

from pyinfinitime import InfiniTime, InfiniTimeConnectionError

ble_device = async_ble_device_from_address(hass, address, connectable=True)
watch = InfiniTime(ble_device, disconnected_callback=on_disconnect)
await watch.async_connect()
```

### Exceptions

- `InfiniTimeNotConnectedError` - operation is called before we're connected to Pinetime
- `InfiniTimeConnectionError` - BLE connection errors

## Development

### Tests

```bash
uv run pytest
```

## Credits

Made by Mish.

AI usage: Almost entirely coded DeepSeek v4.1 using fx. Documentation written by me.

Available under the [MIT-0 license](LICENSE).
