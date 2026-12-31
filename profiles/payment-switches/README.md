# Payment switches

**Bank A hasn’t replied. Is it safe to send the payment through Bank B?** A switch routes instructions between participants such as banks or processors. Start with one payment reference and follow every attempt through clearing, when the participants exchange records of what they owe.

| Decision | Control | Evidence to request |
| --- | --- | --- |
| Who may submit or route this instruction? | [Service identities](../../controls/authentication/ATH-004.md) and [payment approval](../../controls/transfers-payments/TRF-003.md) | Authenticated participant and approved payment terms |
| When may the switch choose another route? | [Routing after a timeout](../../controls/transfers-payments/TRF-005.md) | Original reference, route history and evidence the first attempt is closed |
| How is a late response matched? | [Routing after a timeout](../../controls/transfers-payments/TRF-005.md) and [event matching](../../controls/webhooks-integrations/WH-001.md) | Participant, route-specific reference and permitted state transition |
| Do both participants agree on the outcome? | [Settlement reconciliation](../../controls/wallets-ledgers/LED-003.md) | Participant clearing records matched to individual attempts and an owner for discrepancies |

Use synthetic participants for acceptance checks. Record each rail’s finality and reversal rules before deciding which outcomes permit another route. For merchant-facing checkout, use the [gateway profile](../payment-gateways/README.md).

For the platform behind this flow, review [infrastructure controls](../../controls/infrastructure/README.md).
