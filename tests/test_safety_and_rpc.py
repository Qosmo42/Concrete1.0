import httpx
import pytest
from solders.pubkey import Pubkey

from grokdesk import pumpfun, safety
from grokdesk.rpc import ForbiddenMethod, ReadOnlyRpc, RpcError, redact_url

SIZE = 20_000_000  # 0.02 SOL


def statuses(audit):
    return {c.name: c.status for c in audit.checks}


def test_clean_coin_is_clear(chain, settings):
    result = safety.audit(chain, chain.mint, SIZE, settings)
    assert result.verdict == "CLEAR", statuses(result)
    assert result.all_checks_completed


def test_mint_authority_kills(chain, settings):
    chain.mint_authority = str(Pubkey.new_unique())
    result = safety.audit(chain, chain.mint, SIZE, settings)
    assert result.verdict == "KILL"
    assert statuses(result)["mint_authority"] == "FAIL"


def test_freeze_authority_kills(chain, settings):
    chain.freeze_authority = str(Pubkey.new_unique())
    assert safety.audit(chain, chain.mint, SIZE, settings).verdict == "KILL"


def test_dangerous_token_2022_extension_kills(chain, settings):
    chain.token_program = pumpfun.TOKEN_2022_PROGRAM_ID
    chain.extensions = [{"extension": "metadataPointer"}, {"extension": "transferHook"}]
    assert statuses(safety.audit(chain, chain.mint, SIZE, settings))["token_extensions"] == "FAIL"


def test_harmless_token_2022_passes(chain, settings):
    chain.token_program = pumpfun.TOKEN_2022_PROGRAM_ID
    chain.extensions = [{"extension": "metadataPointer"}, {"extension": "tokenMetadata"}]
    assert safety.audit(chain, chain.mint, SIZE, settings).verdict == "CLEAR"


def test_concentration_warn_and_fail(chain, settings):
    chain.holders = [(str(Pubkey.new_unique()), int(chain.supply * 0.22))]
    assert safety.audit(chain, chain.mint, SIZE, settings).verdict == "CONDITIONAL"
    chain.holders = [(str(Pubkey.new_unique()), int(chain.supply * 0.30))]
    assert safety.audit(chain, chain.mint, SIZE, settings).verdict == "KILL"


def test_curve_account_is_excluded_from_concentration(chain, settings):
    # The curve itself holds most of the supply; that must not count as a whale.
    assert chain.curve.real_token_reserves / chain.supply > 0.5
    assert statuses(safety.audit(chain, chain.mint, SIZE, settings))["top10_concentration"] == "PASS"


def test_creator_holdings_warn(chain, settings):
    chain.holders = [(chain.holder_ata(chain.creator), int(chain.supply * 0.08))]
    assert statuses(safety.audit(chain, chain.mint, SIZE, settings))["creator_holdings"] == "WARN"


def test_graduated_and_thin_liquidity_kill(chain, settings):
    assert safety.audit(chain, chain.mint, 10 * pumpfun.LAMPORTS_PER_SOL, settings).verdict == "KILL"
    chain.curve = chain.curve.__class__(**{**chain.curve.__dict__, "complete": True})
    assert statuses(safety.audit(chain, chain.mint, SIZE, settings))["curve_state"] == "FAIL"


def test_missing_data_is_blind_and_kills(chain, settings):
    chain.fail.add("getTokenLargestAccounts")
    result = safety.audit(chain, chain.mint, SIZE, settings)
    assert result.verdict == "KILL"
    assert not result.all_checks_completed


def test_rpc_refuses_write_methods_before_network():
    def boom(request):
        raise AssertionError("network must not be touched")

    rpc = ReadOnlyRpc("https://rpc.invalid", transport=httpx.MockTransport(boom))
    for method in ("sendTransaction", "simulateTransaction", "requestAirdrop", "signTransaction", ""):
        with pytest.raises(ForbiddenMethod):
            rpc.call(method, [])


def test_rpc_reads_and_errors():
    def handler(request):
        body = request.read().decode()
        if "getSlot" in body:
            return httpx.Response(200, json={"jsonrpc": "2.0", "id": 1, "result": 42})
        return httpx.Response(200, json={"jsonrpc": "2.0", "id": 1, "error": {"message": "nope"}})

    rpc = ReadOnlyRpc("https://rpc.invalid/?api-key=SECRET", transport=httpx.MockTransport(handler))
    assert rpc.call("getSlot", []) == 42
    with pytest.raises(RpcError) as exc:
        rpc.call("getBalance", ["x"])
    assert "SECRET" not in str(exc.value)


def test_redact_url():
    assert "SECRET" not in redact_url("https://user:SECRET@host/x")
    assert "SECRET" not in redact_url("https://host/?api-key=SECRET&x=1")
