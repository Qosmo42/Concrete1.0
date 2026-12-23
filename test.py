import asyncio

from src.mcp.mcp_client.mcp_client import MCP_client


async def main():
    client = MCP_client()

    tools = await client.get_tools()

    print("Total tools:", len(tools))

    for tool in tools:
        print(tool.name)


asyncio.run(main())