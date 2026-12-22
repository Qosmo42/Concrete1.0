# Testnet notes, December 20, 2026

All times are UTC+5. Testnet coins only.

| What | Amount | Transaction | Block | Result |
|---|---|---|---|---|
| First real payment from another person's wallet, memo "PULSE1 test" | 0.01 TAZ | `2c44e936095a863b331bc43bd3fd2263b83a10c1ebdede725a72e3540278eb50` | 4765661 | Received and memo read 36 s after the block time. Not a check-in, no deadline moved |
| Program wallet to our separate owner wallet | 0.005 TAZ | `626b94607fecb62671830ae5aebc79a466b88b0fecd8a7c6f0f3204bff83feaf` | 4765792 | Mined |
| Real check-in from the owner wallet to vault 293ad6ec36fd45e7 | 0.001 TAZ | `0bddd6f12d5f77a75d97a02fc221da33f73276e29636e435899e3724eb8144d4` | 4765809 | Deadline moved from 19:04:41 to 19:12:12, which is the block time plus 2 hours |
| Second real check-in to the same vault | 0.001 TAZ | `2043be28df3f4e6e9b542207216819e4938d526f193ad25f1eca7ec759031c8e` | 4766078 | Deadline moved from 20:26:41 to 21:14:33, which is the block time plus 2 hours. Seen as mined about 40 seconds after sending |
| Third real check-in to the same vault, recorded for the video | 0.001 TAZ | `04edd36b46c715e27d4577ae7fd986aef5db2ad822456d35f5713570da09e6aa` | 4766107 | Deadline moved from 21:14:33 to 21:25:36. Seen as mined about 50 seconds after sending |
| Real exact cancel of vault 293ad6ec36fd45e7 | 0.001 TAZ | `a1f7543d74bfeba36f2ac8ce2eae4680f0ea07f5461a4ebc27b403733ea672ad` | 4766119 | The encrypted letter and half B were removed from our storage, and the right card is refused (403). Seen as mined about 45 seconds after sending |
| Program wallet to our separate owner wallet | 0.005 TAZ | `ce2f8b3e97f5978854133548276595452f449e224090ade85d757bc097e0af2e` | 4766290 | Mined |
| Real duress cancel of vault 420282c3f32c0d1d, phrase "It looks like rain, please close it." | 0.001 TAZ | `b9d94ff0c9464b1a61f5007f19c9b539a1698095021b57e650e6dfbd2447e512` | 4766297 | Overpay answered DURESS, the letter was released and the card opened it. The owner page said "This vault is cancelled" |
| The same with vault 25cb42d056075463, recorded for the video | 0.001 TAZ | `34edd0e6c73d462ec9d999bc0f6e2365a97ae7ddc5ea01ac2ef39d48e0bd24be` | 4766308 | Same result. Seen as mined about 31 seconds after sending |

After the cancel the owner page kept showing "Processing your cancel" while the AI was down. This is on purpose: a duress cancel would look the same.

About the first check-in:
- Sent at 17:11:38, block time 17:12:12, seen as mined at 17:12:24: about 46 seconds.
- A fresh wallet rebuilt from the seed found the payment once. After a server restart with a full rescan the vault still had one check-in, the same deadline and 0.001 TAZ received.
- We own both wallets. The owner wallet has its own seed (`scripts/owner-wallet.js`) and was funded by the program wallet, because our phone wallet was still syncing. The transaction itself is a normal shielded testnet payment.
