from mcp.server.fastmcp import FastMCP
from langchain_ollama import ChatOllama
from langchain_core.messages import SystemMessage, HumanMessage
from src.config.config import settings

mcp=FastMCP(
    name="itinerary_mcp_server",
    host=settings.itinerary_mcp_host,
    port=settings.itinerary_mcp_port)


ITINERARY_MCP_PROMPT = """
You are an expert travel itinerary planner.

Create a practical day-wise itinerary using the
flight, hotel, weather and budget information provided.

Rules:
1. Create a separate plan for each travel day.
2. Consider flight timings, hotel location and trip duration.
3. Recommend suitable attractions and activities.
4. Group nearby attractions to reduce travel time.
5. Consider weather and available budget.
6. Include transportation, meals and breaks.
7. Never invent bookings, prices or schedules.
8. Clearly mention missing or unverified information.
9. Keep the itinerary concise and realistic.

Output:

Destination:
Duration:
Travel Dates:

DAY 1:
- Morning:
- Afternoon:
- Evening:
- Transportation:

Continue for all travel days.

Additional Tips:
- Transportation
- Weather
- Budget
- Travel Recommendations
"""



@mcp.tool()
async def generate_itinerary(
    user_query: str,
    flight_results: str,
    hotel_results: str,
    weather_results: str,
    budget_analysis: str
) -> str:
    """
    Generate a day-wise travel itinerary using Llama 3.

    Args:
        user_query (str): The user's travel query.
        flight_results (str): Flight details and recommendations.
        hotel_results (str): Hotel details and recommendations.
        weather_results (str): Weather forecast and considerations.
        budget_analysis (str): Budget analysis and recommendations.

    Returns:
        str: A practical, day-wise travel itinerary.
    """
    print("Generating itinerary  using MCP Llama 3...")
    # Create a ChatOllama instance with the specified model
    try:
        llm = ChatOllama(
                model=settings.ollama_model,
                base_url=settings.ollama_base_url,
                temperature=0.2,
            )
            
        messages=[SystemMessage(content=ITINERARY_MCP_PROMPT),
                      HumanMessage(content=f"""
                                USER TRAVEL REQUEST:
                                {user_query}

                                FLIGHT AGENT RESULTS:
                                {flight_results}

                                HOTEL AGENT RESULTS:
                                {hotel_results}

                                WEATHER AGENT RESULTS:
                                {weather_results}

                                BUDGET AGENT RESULTS:
                                {budget_analysis}

                                Generate a practical day-wise travel itinerary
                                using the information provided.
                                """)]
            
        ai_message = await llm.ainvoke(messages)

           
        return str(ai_message.content)
    except Exception as e:
        import traceback
        traceback.print_exc()
        print(f"Error generating itinerary: {str(e)}")
        raise RuntimeError(f"Error generating itinerary: {str(e)}")
        # return f"Error generating itinerary: {str(e)}"  

if __name__=="__main__":
    print("Starting Itinerary MCP Server...")
    print(
        f"Server URL: http://{settings.itinerary_mcp_host}:"
        f"{settings.itinerary_mcp_port}/mcp"
    )
    mcp.run(transport="streamable-http")