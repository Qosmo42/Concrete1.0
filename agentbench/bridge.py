"""Inside a network-isolated workspace, connect only to the benchmark relay."""

import asyncio


async def handle(a, b):
    c, d = await asyncio.open_unix_connection("/route/agent.sock")

    async def copy(source, dest):
        try:
            while data := await source.read(65536):
                dest.write(data)
                await dest.drain()
        finally:
            dest.close()

    await asyncio.gather(copy(a, d), copy(c, b), return_exceptions=True)


async def main():
    server = await asyncio.start_server(handle, "127.0.0.1", 18000)
    await server.serve_forever()


asyncio.run(main())
