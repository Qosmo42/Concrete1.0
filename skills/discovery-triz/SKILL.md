---
name: discovery-triz
description: Resolve a concrete trade-off using inventive problem solving when improving one property hurts another.
---
Name the shared resource and conditions under which A and B collide. State the ideal outcome and inventory unused resources including slack, locality and information already computed.
Try separating requirements by time, location, condition or scale. Then try removing the conflicting operation entirely. For each promising approach name the new cost and check both metrics together.
Example: reads need freshness while refreshes cost bandwidth. Send invalidations only on change. Test missed events and recovery cost. If the conflict is a proven bound, show it and present feasible trade-offs.
