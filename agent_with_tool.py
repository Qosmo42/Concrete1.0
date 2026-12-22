

import requests
from dotenv import load_dotenv
import os
import json 
from groq import Groq

load_dotenv()

groq_client = Groq(api_key = os.getenv("GROQ_API"))

def get_weather(lat, lng):
    try:
       url = (
            f"https://api.open-meteo.com/v1/forecast"
            f"?latitude={lat}&longitude={lng}"
            f"&current_weather=true"
            f"&hourly=temperature_2m,apparent_temperature,relative_humidity_2m,windspeed_10m,rain"
        )
       response = requests.get(url)
       data = response.json()

       current_weather = data.get("current_weather", {})
       hourly_data = data.get("hourly", {})

       if not current_weather:
           return json.dumps({"error" : "weather data is not available"})
       result = {
           "current_weather":current_weather,
           "next_5_hours" : [
               {
                   "time": hourly_data["time"][i],
                   "temperature_2m" : hourly_data["temperature_2m"][i],
                   "apparent_temperature" : hourly_data["apparent_temperature"][i],
                   "relative_humidity_2m" : hourly_data["relative_humidity_2m"][i],
                   "windspeed_10m" : hourly_data["windspeed_10m"][i],
                   "rain" : hourly_data["rain"][i]
               }
            for i in range(5)
           ]
       }
       return json.dumps(result)
    except Exception as e:
        return json.dumps({"error": f"something went wrong while fetching weather data : {str(e)}"})

def get_weather_tool_properties():
    tool_context_for_llm = {
        "type": "function",
        "function": {
            "name": "get_weather",
            "description": "Get current weather and the next 5 hours of weather information using latitude and longitude.",
            "parameters": {
                "type": "object",
                "properties": {
                    "lat": {
                        "type": "number",
                        "description": "the latitude of the city"
                    },
                    "lng": {
                        "type": "number",
                        "description": "the longitude of the city"
                    }
                },
                "required": ["lat", "lng"]
            }
        }
    }

    return tool_context_for_llm

def run_agent_with_tool(user_query):
    system_prompt={
        "role":"system",
        "content": """ you ar a helpful assistent that can answer questions about the weather in the different cities. if the user ask about the weather in a specific city, you should use relevent tools to get the information. anything not related to weather should not be answered based on your own knowledge  """

    }
    user_prompt ={
        "role": "user",
        "content" : user_query
    }
    tools=[get_weather_tool_properties()]
    function_to_call ={
        "get_weather":get_weather
    }
    messages=[system_prompt, user_prompt]
    llm_response=groq_client.chat.completions.create(
        model="openai/gpt-oss-20b",
        messages=messages,
        tools=tools,
        tool_choice="auto"
    )
    llm_answer=llm_response.choices[0].message
    tool_call_decisions= llm_answer.tool_calls
    if tool_call_decisions:
        for tool_call in tool_call_decisions:
            tool_call_id = tool_call.id
            function_name = tool_call.function.name
            function_arguments= json.loads(tool_call.function.arguments)
            print(f"calling function {function_name} with argument {function_arguments}")
            function_response= function_to_call[function_name](**function_arguments)
            tool_call_response_prompt = {
                "role":"tool",
                "tool_call_id": tool_call_id, 
                "name": function_name,
                "content": function_response
            }
            messages.append(tool_call_response_prompt)
            llm_response = groq_client.chat.completions.create(
                model="openai/gpt-oss-20b",
                messages=messages
            )
            result=llm_response.choices[0].message.content
            

    else:
        result=llm_answer.content
    return result

final_answer = run_agent_with_tool("what is weather today in ktm")
print(final_answer)
