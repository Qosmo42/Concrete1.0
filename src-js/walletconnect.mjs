import UniversalProvider from '@walletconnect/universal-provider';
import QRCode from 'qrcode';

function profile(chainId) {
    if (chainId !== 8453) throw new Error('Rete WalletConnect non supportata.');
    return {caip:'eip155:8453',hex:'0x2105',rpc:'https://mainnet.base.org',
        network:'Base Mainnet',name:'WebTecnologie PAY Community',key:'wte-community-base',version:'067'};
}

const events = ['accountsChanged','chainChanged'];
const abortError = () => Object.assign(new Error('Pairing annullato.'), {code: 4001});

function accountsFor(session, chain) {
    if (!session || (typeof session.expiry === 'number' && session.expiry <= Date.now() / 1000)) {
        throw Object.assign(new Error('Sessione WalletConnect scaduta. Ricollega il wallet.'), {code: 4900});
    }
    const namespaces = Object.entries(session.namespaces ?? {});
    const accounts = namespaces.flatMap(([, value]) => value.accounts ?? []);
    if (!accounts.length || namespaces.some(([name, value]) => !['eip155', chain.caip].includes(name)
        || (value.chains || []).some(id => id !== chain.caip))
        || accounts.some(value => !value.startsWith(chain.caip + ':') || !/^0x[0-9a-f]{40}$/i.test(value.split(':').at(2)) || value.split(':').length !== 3)) {
        throw new Error(`Il wallet mobile deve autorizzare soltanto ${chain.network}.`);
    }
    return accounts.map(value => value.split(':')[2]);
}

const runtimes = new Map();

async function runtime(projectId, chain) {
    if (!/^[a-f0-9]{32}$/i.test(projectId)) throw new Error('Project ID WalletConnect non valido.');
    const key = chain.caip + ':' + projectId;
    if (!runtimes.has(key)) {
        const initialized = UniversalProvider.init({
            projectId, name: chain.key,
            customStoragePrefix: chain.key + '-' + chain.version + '-' + projectId,
            metadata: {name: chain.name, description: 'Wallet su ' + chain.network,
                url: location.origin, icons: []},
            disableProviderPing: true,
        }).catch(error => {
            runtimes.delete(key);
            throw error;
        });
        runtimes.set(key, initialized);
    }
    return runtimes.get(key);
}

export async function restore(projectId, chainId = 8453) {
    const chain = profile(chainId);
    const provider = await runtime(projectId, chain);
    if (!provider.session) return null;
    accountsFor(provider.session, chain);
    provider.setDefaultChain(chain.caip, chain.rpc);
    return mainnetBridge(provider, chain);
}

export async function open(projectId, displayUri, signal, replace = false, chainId = 8453) {
    const chain = profile(chainId);
    const provider = await runtime(projectId, chain);
    if (provider.session && replace) await provider.disconnect();
    if (provider.session && !signal?.aborted) {
        accountsFor(provider.session, chain);
        return mainnetBridge(provider, chain);
    }
    if (signal?.aborted) throw abortError();
    const show = uri => Promise.resolve(displayUri(uri)).catch(() => {});
    const cancel = () => provider.abortPairingAttempt();
    signal?.addEventListener('abort', cancel, {once: true});
    provider.on('display_uri', show);
    try {
        const session = await provider.connect({
            namespaces: {eip155: {chains: [chain.caip], methods: [], events,
                rpcMap: {[chainId]: chain.rpc}, defaultChain: String(chainId)}},
        });
        if (signal?.aborted) throw abortError();
        accountsFor(session, chain);
        provider.setDefaultChain(chain.caip, chain.rpc);
    } catch (error) {
        if (provider.session) await provider.disconnect().catch(() => {});
        throw error;
    } finally {
        provider.removeListener('display_uri', show);
        signal?.removeEventListener('abort', cancel);
    }
    return mainnetBridge(provider, chain);
}

const mainnetBridges = new WeakMap();

function mainnetBridge(provider, chain) {
    const topic = provider.session.topic;
    const previous = mainnetBridges.get(provider);
    if (previous?.topic === topic) return previous.bridge;
    previous?.dispose();
    const updates = new EventTarget();
    let selectedAccounts;
    let activeChain = chain.hex;

    function sessionEvent({topic:eventTopic,event:sessionEvent}) {
        if (eventTopic !== topic) return;
        const {name,data} = sessionEvent ?? {};
        if (name === 'accountsChanged' && Array.isArray(data)) {
            selectedAccounts = data.filter(account => typeof account === 'string').map(account => {
                if (!account.includes(':')) return account;
                return account.startsWith(chain.caip + ':') ? account.split(':')[2] : '';
            });
        } else if (name === 'chainChanged' && (typeof data === 'string' || typeof data === 'number')) {
            try {
                const value = BigInt(String(data).replace(/^eip155:/,''));
                activeChain = value > 0n ? '0x' + value.toString(16) : null;
            } catch { activeChain = null; }
        } else {
            return;
        }
        updates.dispatchEvent(new Event(name));
    }
    function sessionUpdate({topic:eventTopic}) {
        if (eventTopic !== topic) return;
        selectedAccounts = undefined;
        updates.dispatchEvent(new Event('accountsChanged'));
    }

    provider.on('session_event',sessionEvent);
    provider.on('session_update',sessionUpdate);
    const bridge = {
        on(event, handler) {
            if (events.includes(event)) updates.addEventListener(event,handler);
            else provider.on(event,handler);
        },
        off(event, handler) {
            if (events.includes(event)) updates.removeEventListener(event,handler);
            else provider.off(event,handler);
        },
        get expiresAt() { return provider.session?.topic === topic ? provider.session.expiry : undefined; },
        disconnect: provider.disconnect.bind(provider),
        async request(args) {
            if (provider.session?.topic !== topic) throw Object.assign(new Error('Sessione WalletConnect non disponibile.'), {code:4900});
            const approved = accountsFor(provider.session,chain);
            if (args.method === 'eth_accounts') {
                const authorized = new Map(approved.map(account => [account.toLowerCase(),account]));
                return selectedAccounts === undefined ? approved
                    : selectedAccounts.map(account => authorized.get(account.toLowerCase())).filter(Boolean);
            }
            if (args.method === 'eth_chainId' && activeChain) return activeChain;
            if (args.method === 'eth_call' && activeChain === chain.hex) return provider.request(args,chain.caip);
            throw new Error('Metodo wallet o rete non consentiti.');
        },
    };
    mainnetBridges.set(provider,{topic,bridge,dispose() {
        provider.off('session_event',sessionEvent);
        provider.off('session_update',sessionUpdate);
    }});
    return bridge;
}

export function qr(uri) {
    return QRCode.toDataURL(uri, {width: 224, margin: 2});
}
