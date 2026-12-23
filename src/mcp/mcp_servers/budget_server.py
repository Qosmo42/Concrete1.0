
import json
from langchain_core.messages import SystemMessage, HumanMessage, ToolMessage
from langchain_ollama import ChatOllama
from langchain_core.tools import Tool
from mcp.server.fastmcp import FastMCP
from src.config.config import settings

mcp=FastMCP(
    name="budget_mcp_server",
    host=settings.budget_mcp_host,
    port=settings.budget_mcp_port)

@mcp.tool()
def calculate_trip_budget(
    flight_cost: float,
    hotel_cost: float,
    food_cost: float,
    transport_cost: float,
    activity_cost: float,
    miscellaneous_cost: float,):
    
    """
    Calculate the total estimated travel expenses.

    All costs must use the same currency.
    """

    costs = {
        "flight": flight_cost,
        "hotel": hotel_cost,
        "food": food_cost,
        "transport": transport_cost,
        "activities": activity_cost,
        "miscellaneous": miscellaneous_cost,
    }

    if any(value < 0 for value in costs.values()):
        return {"error": "Costs cannot be negative."}

    total = sum(costs.values())

    return {
        "cost_breakdown": costs,
        "total_budget": round(total, 2),
    }
    
@mcp.tool()
def calculate_daily_budget(total_budget: float, number_of_days: int):
    """
    Calculate the average daily travel expenses.
    """
    if total_budget < 0:
        return {"error": "Budget cannot be negative."}

    if number_of_days <= 0:
        return {"error": "Number of days must be greater than zero."}

    daily_budget = total_budget / number_of_days

    
    return {
        "total_budget": total_budget,
        "number_of_days": number_of_days,
        "daily_budget": round(daily_budget, 2),
    }


@mcp.tool()
def compare_budgets(estimated_cost: float, available_budget: float):
    """
    Compare two budgets and return the difference.
    """
    if estimated_cost < 0 or available_budget < 0:
        return {"error": "Budgets cannot be negative."}

    remaining = available_budget - estimated_cost

    return {
        "estimated_cost": estimated_cost,
        "available_budget": available_budget,
        "remaining_budget": round(remaining, 2),
        "status": (
            "Within budget"
            if remaining >= 0
            else "Over budget"
        ),
    }
    
    
# --------------------------------------------------
# Bind Internal Tools to Llama 3
# --------------------------------------------------
BUDGET_PROMPT = """
You are an expert travel budget analyst.

Your responsibility is to analyze travel expenses using the
information supplied by the Flight, Hotel and Weather agents.

Rules:

1. Use the supplied travel information as your primary source.
2. Never invent flight prices, hotel prices or other expenses.
3. Use calculation tools for mathematical calculations.
4. Never treat missing expense information as zero.
5. Clearly distinguish known expenses from missing expenses.
6. Calculate a daily budget only when trip duration and
   an appropriate total budget are available.
7. Compare budgets only when the user's available budget
   and a complete estimated trip cost are available.
8. Keep all costs in the same currency.
9. If the currency is unclear, ask for clarification or
   explicitly state that the currency is unknown.
10. Give practical cost-saving recommendations.

Output format:

1. Currency
2. Known Expense Breakdown
3. Known Expense Subtotal
4. Missing Expense Categories
5. Daily Budget (if available)
6. Budget Comparison (if possible)
7. Cost-Saving Recommendations

Do not present a partial subtotal as the final trip cost.
"""



budget_calculation_tools = [
    calculate_trip_budget,
    calculate_daily_budget,
    compare_budgets,
]

llm=ChatOllama(
    model=settings.ollama_model,
    base_url=settings.ollama_base_url,
    model_kwargs={"temperature": 0.2},
    )

llm_with_tools=llm.bind_tools(budget_calculation_tools)

async def run_budget_analysis(messages):
    """
    Run the budget analysis using the provided travel information.
    """

    max_iterations = 5
    
    for _ in range(max_iterations):
        
        ai_message = await llm.ainvoke(messages)
        
        messages.append(ai_message)
        
        if not ai_message.tool_calls:
            return ai_message.content

        for tool_call in ai_message.tool_calls:

            tool_name = tool_call["name"]
            tool_args = tool_call["args"]
            tool_call_id = tool_call["id"]

            selected_tool = next(
                (
                    tool
                    for tool in budget_calculation_tools
                    if tool.name == tool_name
                ),
                None,
            )

            if selected_tool is None:
                tool_result = {
                    "error": f"Unknown calculation tool: {tool_name}"
                }
            else:
                tool_result = await selected_tool.ainvoke(tool_args)

            messages.append(
                ToolMessage(
                    content=json.dumps(tool_result),
                    tool_call_id=tool_call_id,
                )
            )

    raise RuntimeError(
        "Llama 3 exceeded the maximum budget tool-calling iterations."
    )



@mcp.tool()
async def analyze_travel_budget(
    user_query: str,
    flight_results: str,
    hotel_results: str,
    weather_results: str,
) -> str:
    """
    Analyze the user's travel budget using Llama 3.

    Uses flight, hotel and weather agent results to generate
    a budget breakdown and recommendations.
    """

    messages = [
        SystemMessage(content=BUDGET_PROMPT),

        HumanMessage(
            content=f"""
        Original travel request:
        {user_query}

        Flight agent results:
        {flight_results}

        Hotel agent results:
        {hotel_results}

        Weather agent results:
        {weather_results}

        Analyze the available travel expenses.
        Use calculation tools when sufficient information is available.
        Clearly identify missing costs.
        """
                ),
            ]

    result = await run_budget_analysis(messages)

    return str(result)
        
   
if __name__ == "__main__":
    print("Starting Budget MCP Server...")
    print(
        f"Server URL: http://{settings.budget_mcp_host}:"
        f"{settings.budget_mcp_port}/mcp"
    )
    mcp.run(transport="streamable-http")
    
    