import asyncio

from src.graph.graph import create_travel_graph


async def main():

    # Create the graph
    graph = await create_travel_graph()

    # Initial state
    initial_state = {
        "user_query": (
            "Plan a 5-day trip from India to Paris for two adults and one child, including flights, hotel, and sightseeing. "
            "The budget is $5000. Provide a detailed itinerary with estimated costs."
        )
    }

    # Execute the graph
    result = await graph.ainvoke(initial_state)
    # print("result:", result)
    print("\n==============================")
    print("       FINAL STATE")
    print("==============================")

    print("\nFlight:")
    print(result.get("flight_results"))

    print("\nHotel:")
    print(result.get("hotel_results"))
    
    print("\nWeather:")
    print(result.get("weather_results"))
    
    print("\nBudget:")
    print(result.get("budget_analysis"))
    
    print("\nItinerary:")
    print(result.get("itinerary"))

if __name__ == "__main__":
    asyncio.run(main())