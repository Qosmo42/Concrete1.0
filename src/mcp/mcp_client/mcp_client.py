import asyncio
import logging

from src.config.config import settings
from langchain_mcp_adapters.client import MultiServerMCPClient

logger = logging.getLogger(__name__)


def MCP_client():
    return MultiServerMCPClient(
        {
            "flight": {
                "transport": "streamable-http",
                "url": settings.flight_mcp_url,
            },
            "hotel": {
                "transport": "streamable-http",
                "url": settings.hotel_mcp_url,
            },
            "weather": {
                "transport": "streamable-http",
                "url": settings.weather_mcp_url,
            },
            "budget": {
                "transport": "streamable_http",
                "url": settings.budget_mcp_url,
            },
            "itinerary": {
                "transport": "streamable_http",
                "url": settings.itinerary_mcp_url,
            }
        },
        tool_name_prefix=True,
        handle_tool_errors=True,
    )


async def load_mcp_tools(server_name: str | None = None):
    client = MCP_client()
    try:
        tools = await client.get_tools(server_name=server_name) if server_name else await client.get_tools()
        
        print(f"Tools discovered from MCP servers: tools: {[tool.name for tool in tools]}")
        if not tools:
            raise RuntimeError("No tools discovered from MCP servers")

        logger.info("Discovered MCP tools: %s", [tool.name for tool in tools])
        for tool in tools:
            logger.info("MCP Tool: %s | Description: %s", tool.name, tool.description)

        # if server_name:
        #     return tools

        flight_tools = [tool for tool in tools if tool.name.startswith("flight_")]
        hotel_tools= [tool for tool in tools if tool.name.startswith("hotel_")]
        weather_tools=[tool for tool in tools if tool.name.startswith("weather_")]
        budget_tools = [tool for tool in tools if tool.name.startswith("budget_")]
        itinerary_tools = [tool for tool in tools if tool.name.startswith("itinerary_")]
        
        
        return {
            "tools": {
                "flight": flight_tools,
                "hotel": hotel_tools,
                "weather": weather_tools,
                "budget": budget_tools,
                "itinerary": itinerary_tools
            }
        }
    except Exception as exc:
        logger.error("Error loading MCP tools: %s", exc)
        return [] if server_name else {"tools": {"flight": [], "hotel": [], "weather": [], "budget": [], "itinerary": []}}


async def get_server_tools(server_name: str):
    return await load_mcp_tools(server_name=server_name)