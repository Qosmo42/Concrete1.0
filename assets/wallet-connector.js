((window) => {
    'use strict';

    function connector(config) {
        const chain = 8453n;
        const chainHex = '0x2105';
        const chainName = 'Base Mainnet';
        const rpcUrl = 'https://mainnet.base.org';
        const explorer = 'https://basescan.org';
        const reads = new Set(['eth_chainId', 'eth_accounts', 'eth_call']);
        const validAddress = value => typeof value === 'string' && /^0x[0-9a-f]{40}$/i.test(value);
        const validProject = typeof config.projectId === 'string' && /^[a-f0-9]{32}$/i.test(config.projectId) && Boolean(config.sdkUrl);
        const discovered = new Map();
        const ids = new Set();
        let updatePicker;
        let pickerOpen = false;
        let sdkPromise;
        const remoteNames = new Set(['MetaMask Mobile','Trust Wallet Mobile','WalletConnect']);
        const mobile = () => navigator.userAgentData?.mobile === true || /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
        function walletBrowserLinks() {
            const page = new URL(location.pathname, location.origin);
            if (page.protocol !== 'https:') return [];
            const query = new URLSearchParams(location.search);
            if (['dashboard','wallets','transactions'].includes(query.get('wte_section'))) page.searchParams.set('wte_section',query.get('wte_section'));
            return [
                ['Apri in MetaMask', 'https://link.metamask.io/dapp/' + page.host + page.pathname + page.search],
                ['Apri in Trust Wallet', 'https://link.trustwallet.com/open_url?coin_id=60&url=' + encodeURIComponent(page.href)],
            ];
        }

        function announce(event) {
            const {info, provider} = event.detail || {};
            if (typeof provider?.request !== 'function' || !info || typeof info.name !== 'string'
                || typeof info.uuid !== 'string' || !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(info.uuid)
                || ids.has(info.uuid.toLowerCase()) || discovered.has(provider)) return;
            const name = info.name.trim().slice(0, 60);
            if (!name) return;
            ids.add(info.uuid.toLowerCase());
            const icon = typeof info.icon === 'string' && info.icon.length < 65536 &&
                /^data:image\/(?:png|jpeg|webp|svg\+xml)(?:;charset=[a-z0-9-]+)?[;,]/i.test(info.icon) ? info.icon : '';
            const key = typeof info.rdns === 'string' && /^[a-z0-9.-]{3,100}$/i.test(info.rdns) ? info.rdns.toLowerCase() : name;
            discovered.set(provider, {provider, name, icon, key});
            updatePicker?.();
        }
        window.addEventListener('eip6963:announceProvider', announce);
        window.dispatchEvent(new Event('eip6963:requestProvider'));

        function fallbackName(p) {
            if (p.isRabby) return 'Rabby Wallet';
            if (p.isCoinbaseWallet) return 'Coinbase Wallet';
            if (p.isTrust || p.isTrustWallet) return 'Trust Wallet';
            if (p.isMetaMask) return 'MetaMask';
            return 'Wallet browser';
        }

        function installed() {
            const injected = window.ethereum;
            const alternatives = Array.isArray(injected?.providers) ? injected.providers : [];
            const found = new Map(discovered);
            const coinbase = window.coinbaseWalletExtension;
            const rabby = window.rabby;
            const trust = window.trustwallet ?? window.trustWallet;
            const legacy = [
                [coinbase?.ethereum ?? coinbase, 'Coinbase Wallet'],
                [rabby?.ethereum ?? rabby, 'Rabby Wallet'],
                [trust?.ethereum ?? trust, 'Trust Wallet'],
                ...alternatives.map(provider => [provider, fallbackName(provider || {})]),
            ];
            // Some extensions expose an aggregate provider alongside the available providers.
            if (!alternatives.length) legacy.push([injected, fallbackName(injected || {})]);
            for (const [provider, name] of legacy) {
                if (typeof provider?.request === 'function' && !found.has(provider)) {
                    found.set(provider, {provider, name, icon: '', key: name});
                }
            }
            return [...found.values()];
        }

        function sdk() {
            if (!validProject || !config.sdkUrl) throw new Error('WalletConnect non è configurato.');
            const url = new URL(config.sdkUrl, window.location.href);
            if (url.origin !== window.location.origin) throw new Error('Origine del modulo WalletConnect non valida.');
            sdkPromise ??= import(url.href).catch(error => {
                sdkPromise = undefined;
                throw error;
            });
            return sdkPromise;
        }

        function describe(error) {
            if (error?.name === 'WalletPickerCancelled') return error.message;
            if ([4001, '4001', 5000, '5000'].includes(error?.code) ||
                /reject|denied|declin/i.test(error?.message || '')) {
                return 'Operazione rifiutata nel wallet. Puoi scegliere di nuovo quando vuoi.';
            }
            return error?.message || 'Impossibile collegare il wallet.';
        }

        function cancelled() {
            const error = new Error('Selezione annullata.');
            error.name = 'WalletPickerCancelled';
            error.code = 4001;
            return error;
        }

        function choose() {
            if (pickerOpen) return Promise.reject(new Error('È già aperta una selezione wallet.'));
            return new Promise((resolve, reject) => {
                pickerOpen = true;
                const dialog = document.createElement('dialog');
                dialog.className = 'webtecnologie-pay-community wtepay-wallet-dialog';
                dialog.setAttribute('aria-label', 'Scegli un wallet');
                const title = document.createElement('h2');
                title.textContent = 'Scegli un wallet';
                const providers = document.createElement('div');
                providers.className = 'wtepay-wallet-list';
                const details = document.createElement('div');
                details.className = 'wtepay-pairing';
                details.hidden = true;
                const message = document.createElement('p');
                message.setAttribute('role', 'status');
                const close = document.createElement('button');
                close.type = 'button';
                close.className = 'wtepay-button wtepay-button-secondary';
                close.textContent = 'Chiudi';
                const actions = document.createElement('div');
                actions.className = 'wtepay-form-actions';
                const rediscover = document.createElement('button');
                rediscover.type = 'button';
                rediscover.className = 'wtepay-button wtepay-button-secondary';
                rediscover.textContent = 'Rileva di nuovo';
                actions.append(rediscover, close);
                dialog.append(title, providers, details, message, actions);
                document.body.append(dialog);

                const controller = new AbortController();
                let closed = false;
                let pairing = false;
                function finish(result, error) {
                    if (closed) return;
                    closed = true;
                    pickerOpen = false;
                    updatePicker = undefined;
                    if (dialog.open) dialog.close();
                    dialog.remove();
                    if (error) { controller.abort(); reject(error); }
                    else resolve(result);
                }
                close.onclick = () => finish(null, cancelled());
                dialog.addEventListener('cancel', event => { event.preventDefault(); finish(null, cancelled()); });

                function option(name, icon, action) {
                    const button = document.createElement('button');
                    button.type = 'button';
                    button.className = 'wtepay-wallet-option';
                    const emblem = document.createElement(icon ? 'img' : 'span');
                    emblem.className = 'wtepay-wallet-icon';
                    if (icon) { emblem.src = icon; emblem.alt = ''; }
                    else { emblem.textContent = name === 'WalletConnect' ? 'WC' : name.charAt(0).toUpperCase(); emblem.setAttribute('aria-hidden', 'true'); }
                    const label = document.createElement('span');
                    label.textContent = name;
                    button.append(emblem, label);
                    button.onclick = action;
                    return button;
                }

                async function pair(name, universalLink) {
                    if (pairing) return;
                    pairing = true;
                    providers.hidden = rediscover.hidden = true;
                    message.textContent = 'Genero il collegamento WalletConnect…';
                    try {
                        const runtime = await sdk();
                        if (closed) return;
                        const provider = await runtime.open(config.projectId, async uri => {
                            if (closed || typeof uri !== 'string' || !/^wc:[a-f0-9]{64}@2\?/i.test(uri)) return;
                            const qr = await runtime.qr(uri);
                            if (closed) return;
                            const img = document.createElement('img');
                            img.alt = 'Codice QR WalletConnect';
                            img.src = qr;
                            const link = document.createElement('a');
                            link.href = universalLink ? universalLink + encodeURIComponent(uri) : uri;
                            link.textContent = universalLink ? 'Apri ' + name : 'Apri nel wallet mobile';
                            const copy = document.createElement('button');
                            copy.type = 'button';
                            copy.className = 'wtepay-button wtepay-button-secondary';
                            copy.textContent = 'Copia collegamento';
                            copy.onclick = async () => {
                                try {
                                    await navigator.clipboard.writeText(uri);
                                    message.textContent = 'Collegamento copiato. Aprilo nel wallet mobile.';
                                } catch {
                                    message.textContent = 'Copia non disponibile. Usa il QR o il collegamento.';
                                }
                            };
                            details.replaceChildren(img, link, copy);
                            details.hidden = false;
                            message.textContent = 'Scansiona il QR dal tuo wallet oppure apri il collegamento sul telefono.';
                        }, controller.signal, true, Number(chain));
                        if (closed) { await provider.disconnect(); return; }
                        finish({provider, name, remote: true});
                    } catch (error) {
                        if (closed) return;
                        pairing = false;
                        details.hidden = true;
                        providers.hidden = rediscover.hidden = false;
                        message.textContent = describe(error);
                    }
                }

                updatePicker = () => {
                    if (closed || pairing) return;
                    const available = installed();
                    const label = (name) => {
                        const heading = document.createElement('h3');
                        heading.textContent = name;
                        return heading;
                    };
                    providers.replaceChildren(label('Wallet installati'), ...available.map(details => option(details.name, details.icon,
                        () => finish({...details, remote: false}))), label('Wallet esterni'));
                    if (validProject) {
                        providers.append(
                            option('MetaMask Mobile', '', () => pair('MetaMask Mobile', 'https://metamask.app.link/wc?uri=')),
                            option('Trust Wallet Mobile', '', () => pair('Trust Wallet Mobile', 'https://link.trustwallet.com/wc?uri=')),
                            option('WalletConnect', '', () => pair('WalletConnect')),
                        );
                    }
                    if (mobile()) {
                        for (const [name,href] of walletBrowserLinks()) {
                            const link = document.createElement('a');
                            link.className = 'wtepay-button wtepay-button-secondary';
                            link.textContent = name;
                            link.href = href;
                            link.rel = 'noreferrer';
                            providers.append(link);
                        }
                    }
                    message.textContent = !validProject
                        ? (available.length ? 'WalletConnect richiede il Project ID e l’adattatore locale.' : 'Nessun wallet browser rilevato. WalletConnect richiede il Project ID e l’adattatore locale.')
                        : '';
                };
                rediscover.onclick = () => {
                    window.dispatchEvent(new Event('eip6963:requestProvider'));
                    updatePicker();
                };
                dialog.showModal();
                rediscover.onclick();

            });
        }

        async function selectChain(provider, remote) {
            if (BigInt(await provider.request({method: 'eth_chainId'})) === chain) return;
            if (remote) throw new Error(`La sessione WalletConnect non autorizza ${chainName} (${chain}).`);
            try {
                await provider.request({method: 'wallet_switchEthereumChain', params: [{chainId: chainHex}]});
            } catch (error) {
                if (Number(error?.code) !== 4902) throw error;
                await provider.request({method: 'wallet_addEthereumChain', params: [{
                    chainId: chainHex, chainName, nativeCurrency: {name: 'Ether', symbol: 'ETH', decimals: 18},
                    rpcUrls: [rpcUrl], blockExplorerUrls: [explorer],
                }]});
                if (BigInt(await provider.request({method: 'eth_chainId'})) !== chain) {
                    await provider.request({method: 'wallet_switchEthereumChain', params: [{chainId: chainHex}]});
                }
            }
            if (BigInt(await provider.request({method: 'eth_chainId'})) !== chain) {
                throw new Error(`Seleziona ${chainName} (${chain}) nel wallet.`);
            }
        }

        async function readProvider(provider) {
            let timer;
            try {
                return await Promise.race([
                    (async () => {
                        const accounts = await provider.request({method:'eth_accounts'});
                        const address = Array.isArray(accounts) && validAddress(accounts[0]) ? accounts[0].toLowerCase() : null;
                        const chainId = address ? BigInt(await provider.request({method:'eth_chainId'})) : null;
                        return {account:address, chainId, correctChain:chainId === chain, expiresAt:provider.expiresAt};
                    })(),
                    new Promise(resolve => { timer = setTimeout(() => resolve(null), 1500); }),
                ]);
            } catch { return null; }
            finally { clearTimeout(timer); }
        }

        function create(onChange) {
            let session;
            let handlers = [];
            let generation = 0;
            function clear() {
                const previous = session;
                session = undefined;
                const remove = previous?.provider.removeListener || previous?.provider.off;
                if (typeof remove === 'function') {
                    for (const [name, handler] of handlers) remove.call(previous.provider, name, handler);
                }
                handlers = [];
                return previous;
            }
            function details(state) {
                return {name:session.name,key:session.key,remote:session.remote,account:null,correctChain:false,...state};
            }
            function bind(choice, state) {
                const previous = clear();
                if (previous?.remote && previous.provider !== choice.provider) {
                    Promise.resolve().then(() => previous.provider.disconnect()).catch(() => {});
                }
                session = {...choice,key:choice.key ?? choice.name};
                const registered = session;
                handlers = ['accountsChanged','chainChanged','disconnect','connect'].map(event => [event, () => {
                    if (session === registered) onChange(event);
                }]);
                for (const [event, handler] of handlers) session.provider.on?.(event,handler);
                return details(state);
            }
            return {
                async restore(_expected, preference) {
                    const attempt = ++generation;
                    if (session) {
                        const current = session;
                        const state = await readProvider(current.provider);
                        return attempt === generation && session === current ? details(state) : null;
                    }
                    if (preference?.type === 'walletconnect' && validProject && remoteNames.has(preference.key)) {
                        try {
                            const provider = await (await sdk()).restore(config.projectId,Number(chain));
                            const state = provider ? await readProvider(provider) : null;
                            if (attempt === generation && state?.account) {
                                return bind({name:preference.key,remote:true,provider},state);
                            }
                        } catch { /* An expired session must be connected again explicitly. */ }
                        return null;
                    }
                    if (preference?.type !== 'browser') return null;
                    window.dispatchEvent(new Event('eip6963:requestProvider'));
                    const authorized = (await Promise.all(installed().filter(choice => choice.key === preference.key).map(async choice => {
                        const state = await readProvider(choice.provider);
                        return state?.account ? {choice,state} : null;
                    }))).filter(Boolean);
                    if (attempt !== generation || authorized.length !== 1) return null;
                    return bind({...authorized[0].choice,remote:false},authorized[0].state);
                },
                async connect() {
                    const attempt = ++generation;
                    const choice = await choose();
                    const provider = choice.provider;
                    try {
                        const [account] = await provider.request({method:choice.remote ? 'eth_accounts' : 'eth_requestAccounts'});
                        if (!validAddress(account)) throw new Error('Il wallet non ha fornito un account.');
                        const state = await readProvider(provider);
                        if (attempt !== generation) throw cancelled();
                        if (state?.account !== account.toLowerCase()) throw new Error('Il wallet è cambiato durante il collegamento.');
                        return bind(choice,state);
                    } catch (error) {
                        if (choice.remote) await Promise.resolve().then(() => provider.disconnect()).catch(() => {});
                        throw error;
                    }
                },
                async switchNetwork() {
                    if (!session) throw new Error('Collega un wallet.');
                    await selectChain(session.provider,session.remote);
                },
                async request(payload) {
                    if (!reads.has(payload?.method)) throw new Error('Metodo wallet non consentito.');
                    const current = session;
                    if (!current) throw new Error('Collega un wallet.');
                    try {
                        return await current.provider.request(payload);
                    } catch (error) {
                        if (session === current && Number(error?.code) === 4900) onChange('disconnect');
                        throw error;
                    }
                },
                forget() {
                    ++generation;
                    clear();
                },
                async disconnect() {
                    ++generation;
                    const previous = clear();
                    if (previous?.remote) await previous.provider.disconnect();
                },
            };
        }
        return Object.freeze({create,describe});
    }

    if (window.WtePayCommunityWalletConfig) window.WtePayCommunityWallet = connector(window.WtePayCommunityWalletConfig);
})(window);
