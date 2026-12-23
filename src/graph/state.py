from typing_extensions import TypedDict
from langchain_core.messages import BaseMessage
from langgraph.graph.message import add_messages
from typing import Annotated

class TravelState(TypedDict):
    messages: Annotated[list[BaseMessage], add_messages]
    
    # user input
    user_query:str
    
    # Agent outputs
    flight_results: str
    hotel_results: str
    weather_results: str
    budget_analysis:str
    itinerary_plan: str
    
    # tracking information
    llm_calls: int
    tool_calls: int
    
    # Workflow information
    trip_constraints: dict
    selected_agents: list
    
    #  # Other existing fields
    # itinerary_plan: str
    # final_response: str
    # approval_status: str
