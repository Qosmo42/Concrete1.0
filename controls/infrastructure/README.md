# Infrastructure

**Could the service that prints receipts also change the service that sends money?** Pick one payment and follow it from the public API to the worker, ledger and bank. Ask who can call each service, who can replace it and which systems it can reach.

| Your platform uses… | Start here | Evidence to request |
| --- | --- | --- |
| An API gateway or several microservices | [Caller identity at the service boundary](INF-001.md) | Route, verified caller and downstream account permission |
| Containers | [Approved images and runtime privileges](INF-002.md) | Approved build, deployed image digest and effective runtime policy |
| Kubernetes or another deployment platform | [Permission to change financial workloads](INF-003.md) | Runtime and deployment roles, secret scope and an audited release |
| Private networks, cloud firewalls or cluster networking | [Allowed payment network paths](INF-004.md) | Approved flows, enforcing component and evidence of a denied path |

An **API gateway** receives and routes API requests. A **payment gateway** connects merchants to payment processing. A business can operate both. Use the [payment gateway profile](../../profiles/payment-gateways/README.md) for checkout decisions and the controls above for the platform underneath.

For managed infrastructure, name the provider-owned boundary and request evidence for it. Engineers and agents can use redacted deployment records, rendered configuration and local policy tests. Distinguish intended configuration from what the deployment actually enforces.
