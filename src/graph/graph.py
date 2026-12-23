from langgraph.graph import START,END,StateGraph

from src.agents.budget_agent import create_budget_agent
from src.agents.itinerary_agent import create_itinerary_agent
from src.agents.weather_agent import create_weather_agent
from src.graph.state import TravelState

from src.agents.flight_agent import create_flight_agent
from src.mcp.mcp_client.mcp_client import load_mcp_tools
from src.agents.hotel_agent import create_hotel_agent

async def create_travel_graph():
    #1. load MCP tools
    mcp_tools = await load_mcp_tools()
    
    # print("MCP tools loaded:", mcp_tools)
    
    # 2. select flight tools
    flight_tools = mcp_tools["tools"]["flight"]
    if not flight_tools:
        raise RuntimeError("No flight MCP tools found")
    
    print("Flight tools:", [tool.name for tool in flight_tools])
    
    #3. create flight agent node with flight tools
    flight_agent_node=create_flight_agent(flight_tools)
    
    # Hotel agent and Hotel Tools
    hotel_tools = mcp_tools["tools"]["hotel"]
    
    if not hotel_tools:
        raise RuntimeError("No hotel MCP tools found")

    print("Hotel tools:", [tool.name for tool in hotel_tools])
    
    hotel_agent_node=create_hotel_agent(hotel_tools)
    
    
    # weather agent and weather tools
    weather_tools = mcp_tools["tools"]["weather"]
    
    if not weather_tools:
        raise RuntimeError("No weather MCP tools found")
    print("Weather tools:", [tool.name for tool in weather_tools])
    
    weather_agent_node=create_weather_agent(weather_tools)
    
    # Budget agent and budget tools
    budget_tools = mcp_tools["tools"]["budget"]
    
    if not budget_tools:
        raise RuntimeError("No budget MCP tools found")
    print("Budget tools:", [tool.name for tool in budget_tools])
    
    budget_agent_node=create_budget_agent(budget_tools)
    
    # itinerary agent and itinerary tools
    itinerary_tools = mcp_tools["tools"]["itinerary"]
    if not itinerary_tools:
        raise RuntimeError("No itinerary MCP tools found")
    print("Itinerary tools:", [tool.name for tool in itinerary_tools])
    
    
    itinerary_agent_node=create_itinerary_agent(itinerary_tools)

    # 4. create state graph
    builder=StateGraph(TravelState)
    
    # 5. register nodes
    builder.add_node("flight_agent_node", flight_agent_node)
    builder.add_node("hotel_agent_node", hotel_agent_node)
    builder.add_node("weather_agent_node", weather_agent_node)
    builder.add_node("budget_agent_node", budget_agent_node)
    builder.add_node("itinerary_agent_node", itinerary_agent_node)
    
    # 6. Define the execution flow
    
    builder.add_edge(START,"flight_agent_node")
    builder.add_edge("flight_agent_node", "hotel_agent_node")
    builder.add_edge("hotel_agent_node", "weather_agent_node")
    builder.add_edge("weather_agent_node", "budget_agent_node")
    builder.add_edge("budget_agent_node", "itinerary_agent_node")
    builder.add_edge("itinerary_agent_node", END)
    
    graph=builder.compile()
    
    from IPython.display import Image, display
    
    display(Image(graph.get_graph().draw_mermaid_png()))

    
    return graph
