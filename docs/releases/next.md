## Added

- Initial vulnerability definitions schema, curated OS mappings for 12 network OS families, deterministic bundle compiler, LibreNMS/NVD CPE verifier and CI/security workflows.
- Firmware mappings for 42 more operating systems, including Arista EOS, Cisco ASA, Cisco AsyncOS, Brocade Fabric OS, FortiSwitch, SonicWall SonicOS, Dell iDRAC, HPE iLO, Synology DSM, VMware ESXi, FreeBSD, OpenBSD and OpenWrt.
- Per-model firmware mappings for Cisco Small Business switches and access points, DrayTek Vigor routers, Teltonika routers, and Zyxel GS1900 switches and NXC controllers.
- Product mappings for 113 more operating systems, including pfSense, OPNsense, F5 BIG-IP, Cisco FTD, ISE and Unified Communications Manager, NetScaler, Sophos Firewall, Check Point Gaia, vCenter, IBM i, FortiManager, AXIS OS and Siemens SCALANCE. They need a DashyNMS version that supports product mappings; earlier versions still show these devices as unsupported.
- Mappings say when their results are uncertain, for example because LibreNMS does not report the patch level or NVD has few recent CVEs for the product.
- Other names NVD uses for the same product, so that DashyNMS versions that support them can find CVEs filed under an old or alternative name.

## Fixed

- Junos devices now match their release when LibreNMS includes a build number (`21.4R3-S5.4`) or reports an X release (`15.1X49-D170.4`). Junos OS Evolved is matched only on models that run it, so its advisories no longer mix with those for Junos OS.
