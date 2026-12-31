# Digital-asset wallets

**Ada sends 100 USDC to her wallet. When can she spend it?** Follow one deposit from the network into Ada’s balance, then follow one withdrawal back out. Use this profile when a wallet, exchange or custody partner keeps customer balances and submits withdrawals.

| Customer question | Start with | Evidence to request |
| --- | --- | --- |
| Did the supported asset reach Ada’s deposit address on the right network? | [Deposit finality](../../controls/digital-asset-wallets/DAW-001.md) | Asset registry, destination assignment, transfer event and finality decision |
| Who approved this withdrawal and its network fee? | [Payment approval](../../controls/transfers-payments/TRF-003.md) | Approved network, asset, destination, amount and fee policy |
| What if the provider loses the reply after submission? | [Withdrawal retries](../../controls/digital-asset-wallets/DAW-002.md) | One customer instruction, every submission attempt and the final transfer outcome |
| Do held funds and settled balances agree? | [Wallet holds](../../controls/wallets-ledgers/LED-002.md) and [settlement reconciliation](../../controls/wallets-ledgers/LED-003.md) | Customer journal, custody movements and network fees by asset |

For a first review, use fictional event records. Ask a founder when the deposit becomes available and ask the engineer to show the posting that made it so. If a custody partner owns submission or confirmation, identify who can provide its evidence.
