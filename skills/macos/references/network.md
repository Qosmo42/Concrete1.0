# Configure one network service

Check `sw_vers -productVersion`. Identify the service in System Settings → Network. Match its name to a device with `networksetup -listnetworkserviceorder`. A renamed Wi-Fi service need not be called Wi-Fi or use en0. Do not share hardware addresses, nearby networks or credentials. A managed setting belongs to its administrator.

Before changing connectivity, determine whether this session depends on that connection. If it does, arrange local recovery with the user before switching networks or altering routes, addresses, proxies or DNS. Give the exact undo steps first. Keep an alternate connection available where possible.

## Join Wi-Fi

In System Settings → Wi-Fi, check power and connection status. Select the requested network by exact name, or Other for a hidden network. Have the user enter secrets in the system prompt. For enterprise networks verify the expected identity with the administrator. Leave Auto-Join, private address and remembered networks alone unless requested. Verify connected status and access to an intended destination. To undo, rejoin the prior network and restore the original power state. Forgetting a network may affect synced devices.

## DNS for a service

1. Set the shell variable `service` to the verified service name, quoted. Record `networksetup -getdnsservers "$service"` in order. Only an explicit no-servers response for a valid service means no manual override. On error or ambiguous output stop. Inspect `scutil --dns` locally for VPN or scoped resolvers. Never turn its effective list into a manual override.
2. A manual list can displace DHCP resolvers. If asked to add a server to automatic DNS, resolve that tradeoff first. Keep private names on approved resolvers. For temporary changes establish expiry and a real restore mechanism or provide manual undo. Recheck for intervening edits before restoring. Distinguish adding servers from replacing the list. In Network → service → Details → DNS, edit only DNS Servers and apply. Alternatively, `networksetup -setdnsservers "$service" "$first" "$second"` **replaces** the list. Supply exactly the intended validated addresses as separate arguments, including any retained entries. Use `networksetup -setdnsservers "$service" Empty` to clear manual servers for automatic DNS. Leave search domains intact. Use authorized elevation only if required.
3. Re-read the service list and check effective resolvers. Test a user-relevant hostname with `dscacheutil -q host -a name "$host"`. A cached answer cannot identify which server answered. Check internal names on VPN where applicable.
4. To revert, restore the original ordered list or clear the override if previously automatic. Verify again. If access fails, recover the original service configuration before changing anything else.

## Addresses and proxies

Record the service's Details → TCP/IP values and mode, including any DHCP client ID. For lease renewal use Renew DHCP Lease on a DHCP service. Renewal can assign a different address. For manual IPv4 require the assigned address, subnet mask and router from the user or network administrator. Apply them together. Preserve IPv6. In Proxies record enabled protocols, endpoints, exclusions and automatic configuration before editing only the requested fields. Leave authentication to macOS.

Verify the expected mode and address with `networksetup -getinfo "$service"` and check connectivity in the affected app. For proxies also check the selected protocol in Details. Restore the original mode and fields to undo. Do not promise recovery of a former DHCP lease.
