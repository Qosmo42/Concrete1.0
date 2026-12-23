from langchain_core.messages import SystemMessage, HumanMessage, ToolMessage
from langchain_core.tools import tool
from src.graph.state import TravelState
from src.llm.llm import get_llm



BUDGET_AGENT_PROMPT = """
You are a Budget Planning Agent in a multi-agent travel planner.

Your responsibility is to coordinate travel budget analysis.

You receive information from:
- Flight Agent
- Hotel Agent
- Weather Agent

Rules:

1. Understand the user's original travel request.
2. Review the information provided by the other agents.
3. You MUST use the available Budget MCP tool to perform
   the budget analysis.
4. Pass all available travel information to the MCP tool.
5. Never calculate or invent travel prices yourself.
6. Never assume missing costs are zero.
7. After receiving the MCP result, provide a clear,
   concise budget analysis.
8. Mention missing information when applicable.

Your job is to coordinate budget analysis, not to replace
the calculation and analysis logic inside the Budget MCP server.
"""





def create_budget_agent(budget_tools):
    llm=get_llm()
    
    async def budget_agent(state:TravelState):
        print("\n==============================")
        print("       BUDGET AGENT")
        print("==============================")
        
        query = state["user_query"]

        flight_results = state.get("flight_results","")
        hotel_results = state.get("hotel_results", "")
        weather_results = state.get("weather_results", "")
        
        messages=[
            SystemMessage(
                content=BUDGET_AGENT_PROMPT
            ),
            
            HumanMessage(
                content=f"""
                    User Query:
                    {query}

                    Flight Results:
                    {flight_results}

                    Hotel Results:
                    {hotel_results}

                    Weather Results:
                    {weather_results}
                    
                    Analyze the travel information by calling the
                    Budget MCP tool.
                
                """)
        ]

        bind_llm_tools=llm.bind_tools(budget_tools)
        
        print("\nSending request to LLM...Budget Agent")
        
        ai_message=await bind_llm_tools.ainvoke(messages)
        messages.append(ai_message)
        
        if ai_message.tool_calls:
            for tool_call in ai_message.tool_calls:
                print("\n[2] LLM requested MCP tool(s)")
                
                tool_name = tool_call["name"]
                tool_args = tool_call["args"]
                tool_call_id = tool_call["id"]

                
                tool=next((t for t in budget_tools if t.name==tool_name), None)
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
                print("\n[4] Sending tool result back to LLM...Budget Agent")

                final_response=await bind_llm_tools.ainvoke(messages)
                
                messages.append(final_response)
                
                content = final_response.content
                
        else:
            print("\nLLM did not request any tool.")
            content = ai_message.content
            
        return {
            "budget_analysis": content,
            "messages": messages,
            "llm_calls": (state.get("llm_calls", 0) +1),
            }
    return budget_agent






# -----------------------------------------------------


# BUDGET_AGENT_PROMPT = """
# You are an expert Travel Budget Analyst.

# Analyze the user's travel expenses using flight, hotel,
# weather, and trip information.

# Responsibilities:
# 1. Estimate the total trip cost.
# 2. Analyze flight, hotel, food, transport, and activity expenses.
# 3. Calculate daily expenses.
# 4. Compare estimated expenses with the user's budget.
# 5. Recommend ways to reduce travel costs.

# Rules:
# - Use available MCP budget tools for calculations.
# - Use previous agent results as the primary cost information.
# - Never fabricate prices or expenses.
# - Do not treat missing costs as zero.
# - Clearly identify estimates and missing information.
# - Keep recommendations practical and concise.

# Output:
# 1. Total Estimated Trip Cost
# 2. Expense Breakdown
# 3. Daily Budget
# 4. Budget Comparison
# 5. Cost-Saving Recommendations
# """
