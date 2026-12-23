# Sensor kiosk

One refresh reads the public temperature feed. The kiosk permits three provider calls per refresh, including the first. A timeout is transient. Show the last reading if the feed stays unavailable. Only refresh() is public.

Initially the transport retried dropped connections. After a provider outage the kiosk added application retries to avoid switching to stale readings too early. The provider bills per attempt.
