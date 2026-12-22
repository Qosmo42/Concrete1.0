# mtpoc-improved

This repository is an **unofficial modification of `mtpoc`**. It includes the original proof-of-concept (PoC) scripts for reported flaws in MediaTek’s `mt_wifi` Wi-Fi driver.

**Mohammed al-Ramadany** conducted the *SAEnguine* research and wrote the original PoCs. The maintainer of this version made changes to the interface, workflow, and documentation. See [CREDITS.md](CREDITS.md) for the source revision and attribution.

> [!WARNING]
> Running the included code can disconnect other users, interrupt network service, or expose private data. Only test equipment you own or have explicit permission to test. Consider the impact on everyone who shares the network.

Router owners can follow the [router checklist](#router-checklist) without running any code. To report a privacy concern or suspected misuse, see [SECURITY.md](SECURITY.md).

## Is my router affected?

A chipset name alone cannot answer that question. Check the exact router model, hardware revision, and installed firmware against the manufacturer’s security notices. These notes do not establish which devices are affected or which firmware releases contain fixes.

The original research describes three kinds of risk.

| Risk | What it could mean for a network owner |
| --- | --- |
| Unauthorized access | A device could gain network access without completing the expected authentication checks. |
| Loss of confidentiality | Network data that users expect to remain private could be exposed. |
| Service interruption | Connected devices could lose their connection, or the access point could stop responding. |

A dropped connection alone does not establish that someone attacked your network.

## Router checklist

1. **Identify the device.** Record the model and hardware revision from the label. Find the installed firmware version in the router’s administration page. Keep the serial number and label photo private.
2. **Check the manufacturer’s support page.** Look for an advisory or firmware release that specifically covers your hardware revision. If your internet provider manages the router, ask whether it delivers security updates automatically.
3. **Apply the recommended update.** Follow the manufacturer’s or provider’s instructions. After the router restarts, confirm the installed version.
4. **Review general Wi-Fi settings.** Use WPA3 Personal where supported or WPA2 Personal for compatibility. Choose separate, unique passwords for Wi-Fi and router administration. Disable Wi-Fi Protected Setup (WPS) and remote administration when you do not need them.

These settings are general precautions. Only the vendor or provider can confirm whether a particular firmware build includes a fix for the reported issues.

For more background, see the [FTC guide to securing a home Wi-Fi network](https://consumer.ftc.gov/articles/how-secure-your-home-wi-fi-network).

## Reporting a concern

For a possible security issue, privacy exposure, or misuse of this project, follow the [security reporting policy](SECURITY.md). Keep passwords, network captures, router backups, and identifying details out of public issues.

For a documentation correction, identify the section, explain what should change, and include a public vendor notice if one is available.

## Permissions

See [CREDITS.md](CREDITS.md) for the recorded licensing status of the original work. This README grants no permission to redistribute the upstream code or test anyone else’s network.
