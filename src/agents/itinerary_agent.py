from langchain_core.messages import SystemMessage, HumanMessage,ToolMessage

from src.graph.state import TravelState
from src.llm.llm import get_llm



ITINERARY_AGENT_PROMPT = """
You are an Itinerary Planning Agent in a multi-agent
travel planning system.

Your responsibility is to coordinate the creation
of a day-wise travel itinerary.

You receive information from:

- Flight Agent
- Hotel Agent
- Weather Agent
- Budget Agent

Rules:

1. Understand the user's travel requirements.
2. Review all information provided by other agents.
3. You MUST call the available Itinerary MCP tool.
4. Pass all available travel information to the MCP tool.
5. Do not independently invent attractions, schedules
   or confirmed bookings.
6. After receiving the MCP result, generate a concise
   final itinerary response.
7. Preserve missing-information warnings from the MCP
   result.
"""


def create_itinerary_agent(itinerary_tools):
    llm=get_llm()
    async def itinerary_agent(state:TravelState):
        print("\n================================")
        print("       ITINERARY AGENT")
        print("================================")

        # --------------------------------
        # Get information from state
        # --------------------------------

        query = state["user_query"]

        flight_results = state.get("flight_results", "")
        hotel_results = state.get("hotel_results", "")
        weather_results = state.get("weather_results", "")
        budget_analysis = state.get("budget_analysis", "")
        
        
        messages=[SystemMessage(content=ITINERARY_AGENT_PROMPT),
                  HumanMessage(content=f"""
                            USER TRAVEL REQUEST:
                            {query}

                            FLIGHT AGENT RESULTS:
                            {flight_results}

                            HOTEL AGENT RESULTS:
                            {hotel_results}

                            WEATHER AGENT RESULTS:
                            {weather_results}

                            BUDGET AGENT RESULTS:
                            {budget_analysis}

                           Create a day-wise itinerary by calling
                           the Itinerary MCP tool.
                            """)]
        
        # --------------------------------
        print("\nSending request to Groq...Itinerary Agent")
        bind_llm_tools=llm.bind_tools(itinerary_tools)
        
        ai_message=await bind_llm_tools.ainvoke(messages)
        
        messages.append(ai_message)
        
        if ai_message.tool_calls:
            
            for tool_call in ai_message.tool_calls:
                print("\n[2] LLM requested MCP tool(s)")
                                
                tool_name = tool_call["name"]
                tool_args = tool_call["args"]
                tool_call_id = tool_call["id"]

                
                tool=next((t for t in itinerary_tools if t.name==tool_name), None)
                
                if not tool:
                    print(f"Tool {tool_name} not found in budget_tools")
                    continue 
                
                print("\n[3] Executing MCP tool...",{tool_name})
                
                tool_result=await tool.ainvoke(tool_args)
                
                print("\nMCP tool result:")
                print(tool_result)
                
                
                messages.append(ToolMessage(
                    content=tool_result,
                    tool_call_id=tool_call_id
                ))
                
                 # 2nd llm call
                print("\n[4] Sending tool result back to LLM...Itinerary Agent")
                
                final_response=await bind_llm_tools.ainvoke(messages)
                
                messages.append(final_response)
                
                content=final_response.content
        else:
            print("\nLLM did not request any tool.")
            content = ai_message.content

        return {
            "itinerary_plan": content,
            "messages": messages,
            "llm_calls": (state.get("llm_calls", 0) +1),
        }
    
    return itinerary_agent