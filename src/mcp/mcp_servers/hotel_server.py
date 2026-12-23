from mcp.server.fastmcp import FastMCP
from src.tools.search_tool import tavily_search
from src.config.config import settings

mcp=FastMCP(
    name="hotel_mcp_server",
    host=settings.hotel_mcp_host,
    port=settings.hotel_mcp_port)

@mcp.tool()
def search(query:str):
    """
    Hotel search tool for the MCP server.

    Args:
        query (str): The user query for hotel search."""
    return tavily_search(query)

if __name__ == "__main__":
    print("Starting Hotel MCP Server...")
    print(
        f"Server URL: http://{settings.hotel_mcp_host}:"
        f"{settings.hotel_mcp_port}/mcp"
    )
    mcp.run(transport="streamable-http")