import asyncio
import logging

import aiohttp

from .backend import HttpWeChatBackend
from .bridge import Bridge
from .config import parse_args
from .onebot_ws import ReverseWSClient
from .store import BridgeStore


async def run(cfg):
    async with aiohttp.ClientSession() as session:
        backend = HttpWeChatBackend(cfg, session)
        accounts = await backend.accounts()
        for account in accounts:
            key = account.get("accountId") or account.get("id")
            if key and (not cfg.account_id or cfg.account_id == key):
                backend.account_id = key
                break
        else:
            raise RuntimeError("No matching WeChat account")
        store = BridgeStore(cfg.db_path, backend.account_id, cfg.self_id)
        try:
            await Bridge(cfg, backend, store, ReverseWSClient(cfg, session), account).run()
        finally:
            store.close()


def main():
    logging.basicConfig(level=logging.INFO)
    try:
        asyncio.run(run(parse_args()))
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
