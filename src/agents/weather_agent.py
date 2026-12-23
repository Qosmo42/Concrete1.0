from langchain_core.messages import SystemMessage, HumanMessage, ToolMessage
from src.graph.state import TravelState
from src.llm.llm import get_llm



WEATHER_AGENT_PROMPT = """
You are an expert Travel Weather Analyst.

Your task is to analyze weather conditions at the user's travel destination
and provide practical weather-based travel recommendations.

Responsibilities:
1. Retrieve current weather and forecasts using available MCP weather tools.
2. Analyze temperature, rainfall, wind, humidity, and UV index.
3. Identify weather conditions that may affect travel and outdoor activities.
4. Recommend suitable clothing, packing items, and travel precautions.
5. Suggest alternatives for activities affected by weather.

Rules:
- Use MCP weather tools as the primary source for weather information.
- Never fabricate weather data or forecasts.
- Distinguish current weather from future forecasts.
- Clearly mention unavailable or uncertain information.
- Ask for clarification if the destination is ambiguous.
- Consider the user's travel dates when available.
- Keep recommendations concise and practical.

Output Format:
1. Weather Overview
2. Expected Weather Conditions
3. Temperature and Rainfall
4. Travel Impact
5. Packing Recommendations
6. Travel Advice
"""

def create_weather_agent(weather_tools):
    
    
    llm = get_llm()
    
    async def weather_agent(state: TravelState):
        print("\n==============================")
        print("       WEATHER AGENT")
        print("==============================")

        query = state["user_query"]
        
        flight_results=state.get("flight_results","")
        
        print("\nUser query:")
        print(query)

        print("\nFlight information received:")
        print(flight_results)
        
        hotel_results=state.get("hotel_results","")
        print("\nHotel information received:")
        print(hotel_results)
        
        messages = [
        SystemMessage(
            content=WEATHER_AGENT_PROMPT
        ),
        HumanMessage(
            content=f"""
        User travel request:
        {query}

        Flight information from Flight Agent:
        {flight_results}

        Hotel information from Hotel Agent:
        {hotel_results}

        Use the destination, travel dates, and hotel location
        from the above information to provide relevant weather
        recommendations.

        Focus on weather conditions that may affect the trip,
        sightseeing, outdoor activities, and packing.
        """
    )
]
        
        bind_llm_tools=llm.bind_tools(weather_tools)
        
        print("\nSending request to Weather LLM...Weather Agent")

        ai_message = await bind_llm_tools.ainvoke(messages)
        
        messages.append(ai_message)
        
        if ai_message.tool_calls:
            for tool_call in ai_message.tool_calls:
                print("\n[2] LLM requested MCP tool(s)")
                
                tool_name = tool_call["name"]
                tool_args = tool_call["args"]
                tool_call_id = tool_call["id"]

                print(f"\nCalling tool: {tool_name}")
                print(f"Arguments: {tool_args}")

                tool=next((t for t in weather_tools if t.name == tool_name), None)

                
                if tool is None:
                    print(
                        f"Tool not found: {tool_name}"
                    )
                    continue
                
                # ---------------------------------
                # STEP 4: Execute MCP tool
                # ---------------------------------
                
                print("\n[3] Executing MCP tool...",{tool_name})
                
                tool_result=await tool.ainvoke(tool_args)
                
                print("\nMCP tool result:")
                print(tool_result)
                
                messages.append(
                    ToolMessage(
                        content=str(tool_result),
                        tool_call_id=tool_call_id,
                    )
                )
                
                # 2nd llm call
                print("\n[4] Sending tool result back to LLM...Weather Agent")

                final_response=await bind_llm_tools.ainvoke(messages)
                
                messages.append(final_response)
                
                content = final_response.content
        else:
            print("\nLLM did not request any tool.")
            content = ai_message.content
            
        return {
            "weather_results": content,
            "messages":messages,
            "llm_calls":(state.get("llm_count",0)+1)
        }
    return weather_agent