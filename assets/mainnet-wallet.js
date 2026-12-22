(() => {
    'use strict';
    const api = window.WtePayCommunityWallet;
    if (!api) return;

    function formatWte(hex) {
        const value = BigInt(hex).toString().padStart(19, '0');
        const fraction = value.slice(-18).replace(/0+$/, '');
        return value.slice(0, -18) + (fraction ? ',' + fraction : '') + ' WTE';
    }

    function createHistory(panel) {
        const get = name => panel.querySelector('[data-wte-history-' + name + ']');
        const status = get('status');
        const items = get('items');
        const more = get('more');
        const retry = get('retry');
        const endpoint = new URL(panel.dataset.endpoint, window.location.href);
        if (endpoint.origin !== window.location.origin) {
            status.textContent = 'Storico non disponibile su questo sito.';
            return null;
        }
        let controller;
        let wallet;
        let lastRequest = null;
        let nextBlock = null;

        function reset() {
            controller?.abort();
            controller = null;
            wallet = nextBlock = lastRequest = null;
            items.replaceChildren();
            items.hidden = more.hidden = retry.hidden = true;
            status.textContent = 'Collega il wallet per vedere i movimenti WTE finalizzati.';
        }

        function entry(transfer, address) {
            const row = document.createElement('li');
            if (!/^0x[0-9a-f]{64}$/.test(transfer.hash) || !/^\d+$/.test(transfer.amount)
                || !Number.isSafeInteger(transfer.block)) throw new Error('Dati storico non validi.');
            const direction = transfer.from === address ? (transfer.to === address ? 'Al proprio wallet' : 'Inviato') : 'Ricevuto';
            const details = document.createElement('span');
            details.textContent = direction + ' · ' + formatWte(transfer.amount) + ' · Blocco ' + transfer.block;
            const link = document.createElement('a');
            link.href = 'https://basescan.org/tx/' + transfer.hash;
            link.target = '_blank';
            link.rel = 'noopener noreferrer';
            link.textContent = transfer.hash.slice(0, 10) + '…' + transfer.hash.slice(-6);
            link.setAttribute('aria-label','Transazione ' + transfer.hash + ' su BaseScan');
            row.append(details,link);
            return row;
        }

        async function load(endBlock = null) {
            if (!wallet || controller) return;
            const address = wallet;
            const active = new AbortController();
            controller = active;
            lastRequest = endBlock;
            more.hidden = retry.hidden = true;
            status.textContent = 'Lettura dei movimenti finalizzati…';
            const timer = setTimeout(() => active.abort(),20000);
            let failure = 'Storico temporaneamente indisponibile. Puoi consultare BaseScan.';
            try {
                const response = await fetch(endpoint.href,{
                    method:'POST', credentials:'same-origin', cache:'no-store', signal:active.signal,
                    headers:{'Content-Type':'application/json','X-WP-Nonce':panel.dataset.nonce},
                    body:JSON.stringify({wallet:address,endBlock}),
                });
                if ([401,403].includes(response.status)) failure = 'Accedi di nuovo per consultare lo storico.';
                if (response.status===429) failure = 'Attendi un minuto prima di riprovare.';
                if (!response.ok) throw new Error('Errore di lettura.');
                const page = await response.json();
                if (controller !== active) return;
                if (page.chainId!==8453 || !Number.isSafeInteger(page.fromBlock) || !Number.isSafeInteger(page.toBlock)
                    || !Array.isArray(page.transfers) || (page.nextBlock!==null && page.nextBlock!==page.fromBlock-1)) {
                    throw new Error('Risposta non valida.');
                }
                items.append(...page.transfers.map(transfer => entry(transfer,address)));
                items.hidden = items.children.length===0;
                status.textContent = (page.transfers.length===0 ? 'Nessun movimento WTE ' : 'Movimenti WTE finalizzati ')
                    + 'nei blocchi da ' + page.fromBlock + ' a ' + page.toBlock + '.';
                nextBlock = page.nextBlock;
                more.hidden = nextBlock===null;
            } catch (error) {
                if (controller !== active) return;
                status.textContent = error.name==='AbortError' ? 'Lettura scaduta. Riprova o consulta BaseScan.' : failure;
                retry.hidden = false;
            } finally {
                clearTimeout(timer);
                if (controller===active) controller = null;
            }
        }

        more.addEventListener('click',() => { if (nextBlock!==null) void load(nextBlock); });
        retry.addEventListener('click',() => { void load(lastRequest); });
        return {reset, show(address) { wallet = address; void load(); }};
    }

    for (const root of document.querySelectorAll('[data-wte-community-wallet]')) {
        const get = name => root.querySelector('[data-wte-' + name + ']');
        const token = root.dataset.token.toLowerCase();
        if (!/^0x[0-9a-f]{40}$/.test(token)) continue;
        const inAccount = Boolean(root.closest('[data-wte-community-account]'));
        const scope = root.dataset.wteWalletScope;
        const storageKey = inAccount ? 'wtepay-community:8453:account-wallet' : 'wtepay-community:8453:public-wallet';
        const persistent = !inAccount || /^[0-9a-f]{64}$/.test(scope);
        const panel = get('history-panel');
        const movements = panel ? createHistory(panel) : null;
        const connector = api.create(providerChanged, true);
        let preference = readPreference();
        let displayed;
        let revision = 0;
        let checking = 0;
        let busy = false;
        let expiration;

        function readPreference() {
            if (!persistent) return null;
            try {
                const saved = JSON.parse(localStorage.getItem(storageKey));
                if (!saved || saved.scope !== scope || !['browser','walletconnect'].includes(saved.type)
                    || typeof saved.key !== 'string' || saved.key.length > 100) return null;
                return {type:saved.type,key:saved.key};
            } catch { return null; }
        }

        function remember(choice) {
            preference = choice;
            if (persistent) {
                try { localStorage.setItem(storageKey,JSON.stringify({scope,...choice})); }
                catch { /* The provider remains usable without local storage. */ }
            }
        }

        function reset(message = 'Wallet scollegato') {
            ++revision;
            clearTimeout(expiration);
            displayed = null;
            movements?.reset();
            get('balance').textContent = '— WTE';
            get('address').textContent = '—';
            get('address').removeAttribute('title');
            get('address').removeAttribute('aria-label');
            get('network').textContent = '—';
            get('status').textContent = message;
            get('connect').hidden = false;
            get('history').hidden = get('switch').hidden = get('disconnect').hidden = true;
            get('history').removeAttribute('href');
        }

        function providerChanged(event) {
            if (event === 'disconnect') {
                connector.forget();
                reset('Wallet scollegato o sessione scaduta.');
                return;
            }
            reset('Verifica del wallet in corso…');
            if (!busy) void refresh();
        }

        async function refresh(selected) {
            if (!selected && !preference) return;
            const current = ++revision;
            checking = current;
            try {
                const state = selected ?? await connector.restore(null, preference);
                if (current !== revision) return;
                if (!state?.account) {
                    reset('Wallet scollegato o sessione non disponibile.');
                    return;
                }

                clearTimeout(expiration);
                if (Number.isFinite(state.expiresAt)) {
                    const delay = Math.min(2147483647, Math.max(0, state.expiresAt * 1000 - Date.now()));
                    expiration = setTimeout(() => { if (!busy) void refresh(); }, delay);
                }
                const sameWallet = displayed?.account === state.account && displayed.chainId === state.chainId;
                if (sameWallet && (!state.correctChain || get('balance').textContent !== '— WTE')) return;
                if (!sameWallet) {
                    displayed = state;
                    movements?.reset();
                    const address = get('address');
                    address.textContent = state.account.slice(0,8) + '…' + state.account.slice(-4);
                    address.title = state.account;
                    address.setAttribute('aria-label',state.account);
                    get('network').textContent = state.correctChain ? 'Base Mainnet (8453)' : 'Chain ID ' + state.chainId;
                    get('connect').hidden = true;
                    get('disconnect').hidden = false;
                    get('switch').hidden = state.correctChain || state.remote;
                    get('balance').textContent = '— WTE';
                    if (!state.correctChain) {
                        get('history').hidden = true;
                        get('history').removeAttribute('href');
                        get('status').textContent = 'Rete non corretta. Seleziona Base Mainnet (8453) nel wallet.';
                        return;
                    }

                    get('history').href = 'https://basescan.org/token/' + token + '?a=' + state.account;
                    get('history').hidden = false;
                    movements?.show(state.account);
                }

                get('status').textContent = 'Wallet collegato. Lettura del saldo in corso…';
                const result = await connector.request({method:'eth_call', params:[
                    {to:token, data:'0x70a08231' + state.account.slice(2).padStart(64, '0')}, 'latest',
                ]});
                const id = await connector.request({method:'eth_chainId'});
                const accounts = await connector.request({method:'eth_accounts'});
                if (current !== revision) return;
                if (BigInt(id) !== 8453n || accounts?.[0]?.toLowerCase() !== state.account) {
                    reset('La rete o l’account sono cambiati durante la lettura.');
                    return;
                }
                if (typeof result !== 'string' || !/^0x[0-9a-f]{64}$/i.test(result)) throw new Error('Saldo non valido.');
                get('balance').textContent = formatWte(result);
                get('status').textContent = 'Wallet collegato a Base Mainnet';
            } catch {
                if (current === revision) get('status').textContent = 'Wallet collegato. Saldo temporaneamente indisponibile.';
            } finally {
                if (checking === current) checking = 0;
            }
        }

        function run(button, action) {
            const control = get(button);
            control.addEventListener('click', async () => {
                if (busy) return;
                busy = true;
                control.disabled = true;
                try { await action(); }
                catch (error) { get('status').textContent = api.describe(error); }
                finally { control.disabled = false; busy = false; }
            });
        }

        run('connect', async () => {
            const state = await connector.connect();
            remember({type:state.remote ? 'walletconnect' : 'browser',key:state.key});
            await refresh(state);
        });
        run('switch', async () => { await connector.switchNetwork(); await refresh(); });
        run('disconnect', async () => {
            remember(null);
            reset();
            try { await connector.disconnect(); }
            finally { get('connect').focus(); }
        });

        function resume() {
            if (!checking && !busy && preference) void refresh();
        }
        window.addEventListener('focus',resume);
        window.addEventListener('pageshow', event => {
            if (event.persisted && inAccount) window.location.reload();
            else resume();
        });
        window.addEventListener('storage', event => {
            if (event.key !== storageKey && event.key !== null) return;
            const next = readPreference();
            if (next?.type === preference?.type && next?.key === preference?.key) return;
            preference = next;
            connector.forget();
            reset();
            resume();
        });
        window.addEventListener('eip6963:announceProvider', () => {
            if (!displayed && preference?.type === 'browser') queueMicrotask(resume);
        });
        window.addEventListener('ethereum#initialized',resume);
        resume();
    }
})();
