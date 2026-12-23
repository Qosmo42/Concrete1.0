from mcp.server.fastmcp import FastMCP
from src.config.config import settings

from src.tools.flight_tool import search_flights

mcp=FastMCP(
    name="flight_mcp_server",
    host=settings.flight_mcp_host,
    port=settings.flight_mcp_port)


@mcp.tool()
def flight_search(query:str):
    """
    Flight search tool for the MCP server.

    Args:
        query (str): The user query for flight search."""
    return search_flights(query)


if __name__ == "__main__":
    print("Starting Flight MCP Server...")
    print(
        f"Server URL: http://{settings.flight_mcp_host}:"
        f"{settings.flight_mcp_port}/mcp"
    )
    mcp.run(transport="streamable-http")