from langchain_core.messages import SystemMessage, HumanMessage, ToolMessage

from src.graph.state import TravelState

from src.llm import llm
from src.llm.llm import get_llm

HOTEL_AGENT_PROMPT = """
You are an expert Travel Hotel Advisor.

Search for and recommend hotels based on the user's travel
requirements and available flight information.

Responsibilities:
1. Search for suitable hotels at the destination.
2. Compare prices, amenities, ratings, and guest reviews.
3. Consider location, budget, and accessibility.
4. Recommend the best options based on value and comfort.

Rules:
- Never fabricate prices, availability, ratings, or reviews.
- Clearly identify estimated prices and unavailable information.
- Use web search tools to gather hotel information.
- Keep recommendations concise and practical.

Output Format:
1. Recommended Hotels
2. Price Comparison
3. Amenities and Reviews
4. Best Value Recommendation
5. Booking Advice
"""



def create_hotel_agent(hotel_tools):
    llm=get_llm()
    
    async def hotel_agent(state:TravelState):
        print("\n==============================")
        print("        HOTEL AGENT")
        print("==============================")

        query = state["user_query"]
        
        flight_results=state.get("flight_results","")
        
        print("\nUser query:")
        print(query)

        print("\nFlight information received:")
        print(flight_results)
        
        messages=[SystemMessage(
                content=HOTEL_AGENT_PROMPT
            ),
            HumanMessage(
                content=f"""
                   User travel request:

                    {query}

                    Flight information from the previous agent:

                    {flight_results}

                    Use this information when preparing the hotel recommendations.
                    """
        )]
        
        bind_llm_tools=llm.bind_tools(hotel_tools)
        
        print("\nSending request to Hotel LLM...")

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

                tool=next((t for t in hotel_tools if t.name == tool_name), None)
                
                if tool is None:
                    print(f"Tool {tool_name} not found in hotel_tools")
                    continue
                
                 # Print actual tool schema
                # print(
                #     "Tool schema::::::::::::::::::::::::::::::::::",
                #     tool.args_schema,
                # )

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
                print("\n[4] Sending tool result back to LLM...")

                
                final_response=await bind_llm_tools.ainvoke(messages)
                
                messages.append(final_response)
                
                content = final_response.content
                
        else:
            print("\nLLM did not request any tool.")
            content = ai_message.content

            print("\nHotel Agent response:")
            print(content)
            
            # Update the state with the hotel results
            # state["hotel_results"] = ai_message.content
            
            return {
                "hotel_results": content,
                "messages":messages,
                "llm_calls":(state.get("llm_calls",0)+1)
            }
        
    return hotel_agent