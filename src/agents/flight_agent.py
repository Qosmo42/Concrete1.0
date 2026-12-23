from langchain_core.messages import SystemMessage, HumanMessage, ToolMessage
from src.graph.state import TravelState
from src.llm.llm import get_llm

FLIGHT_AGENT_PROMPT = """
You are a travel flight expert.

Use the following information to generate concise travel guidance.

Rules:
1. Use provided airport and airline data as primary sources.
2. Never fabricate routes, live fares, schedules, or availability.
3. Clearly label estimates and missing information.
4. Ask for clarification if the route is ambiguous.
5. Keep the response concise.

Output format:
1. Departure airport:
2. Arrival airport:
3. Airlines serving this route:
4. Typical flight duration:
5. Estimated airfare range:
6. Peak season pricing warning:
7. Booking advice:
"""


def create_flight_agent(flight_tools):
    
    llm = get_llm()
    
    async def flight_agent(state:TravelState):
        print("\n==============================")
        print("        FLIGHT AGENT")
        print("==============================")
        
        query = state["user_query"]

        airport_data = state.get("airport_data", "")
        airline_data = state.get("airline_data", "")
        messages=[
            SystemMessage(
                content=FLIGHT_AGENT_PROMPT
            ),
            
            HumanMessage(
                content=f"""
                    User Query:
                    {query}

                    Airport Information:
                    {airport_data}

                    Airline Information:
                    {airline_data}
                
                """)
        ]

        bind_llm_tools=llm.bind_tools(flight_tools)
        
        # 1st llm call
        print("\n[1] Sending request to LLM...")
        
        ai_message=await bind_llm_tools.ainvoke(messages)
    
        print("\nLLM response:")
        print(ai_message)
        
        messages.append(ai_message)
    
        
        # TOOL CALLS
        
        
        if ai_message.tool_calls:
            for tool_call in ai_message.tool_calls:
                
                print("\n[2] LLM requested MCP tool(s)")
                
                tool_name = tool_call["name"]
                tool_args = tool_call["args"]
                tool_call_id = tool_call["id"]

                print(f"\nCalling tool: {tool_name}")
                print(f"Arguments: {tool_args}")

                # ---------------------------------
                # STEP 3: Find requested tool
                # ---------------------------------
                
                tool = next(
                            (
                                t
                                for t in flight_tools
                                if t.name == tool_name
                            ),
                            None,
                        )
                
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
                print("\n[4] Sending tool result back to LLM...")

                
                final_response=await bind_llm_tools.ainvoke(messages)
                
                messages.append(final_response)
                
                content = final_response.content
                
        else:
            print("\nLLM did not request any tool.")
            content = ai_message.content
            
        return {
                "flight_results": content,
        
                "messages": messages,
        
                "llm_calls": (
                        state.get("llm_calls", 0) + 1
                    ),
                }
    return flight_agent
            
                
                
                
    
    
    
    
    
    
    
    



# def create_flight_agent_node(flight_tools):

#     def flight_agent_node(state: TravelState):

#         print("\nFLIGHT AGENT\n")

#         query = state["user_query"]

#         airport_data = state.get("airport_data", "")
#         airline_data = state.get("airline_data", "")

#         messages = [
#             SystemMessage(
#                 content=FLIGHT_AGENT_PROMPT
#             ),

#             HumanMessage(
#                 content=f"""
# User Query:
# {query}

# Airport Information:
# {airport_data}

# Airline Information:
# {airline_data}
# """
#             ),
#         ]

#         # Attach MCP tools to LLM
#         bound_llm = llm.bind_tools(flight_tools)

#         # First LLM call
#         ai_message = bound_llm.invoke(messages)

#         messages.append(ai_message)

#         # ------------------------------------------------
#         # TOOL CALLS
#         # ------------------------------------------------

#         if ai_message.tool_calls:

#             for tool_call in ai_message.tool_calls:

#                 tool_name = tool_call["name"]
#                 tool_args = tool_call["args"]
#                 tool_call_id = tool_call["id"]

#                 print(
#                     f"Calling flight MCP tool: {tool_name}"
#                 )

#                 tool = next(
#                     (
#                         t
#                         for t in flight_tools
#                         if t.name == tool_name
#                     ),
#                     None,
#                 )

#                 if tool is None:
#                     print(
#                         f"Tool not found: {tool_name}"
#                     )
#                     continue

#                 tool_result = tool.invoke(
#                     tool_args
#                 )

#                 messages.append(
#                     ToolMessage(
#                         content=str(tool_result),
#                         tool_call_id=tool_call_id,
#                     )
#                 )

#             # ------------------------------------------------
#             # SECOND LLM CALL
#             # ------------------------------------------------

#             final_response = bound_llm.invoke(
#                 messages
#             )

#             messages.append(final_response)

#             content = final_response.content

#         else:

#             # LLM didn't need a tool
#             content = ai_message.content

#         return {
#             "flight_results": content,

#             # Preserve the actual conversation messages
#             "messages": messages,

#             "llm_calls": (
#                 state.get("llm_calls", 0) + 1
#             ),
#         }

#     return flight_agent_node

