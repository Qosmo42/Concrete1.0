"""pip install "microlab-tools[crewai]" """
from crewai import Agent, Crew, Task
from microlab_tools.crewai import ValidateEmailsTool, WebPageToMarkdownTool

qa = Agent(role="Lead QA", goal="Keep only deliverable leads", backstory="Data hygiene expert",
           tools=[ValidateEmailsTool(), WebPageToMarkdownTool()])
task = Task(description="Validate: bob@gmial.com, info@apify.com, test@mailinator.com. Report verdicts.",
            expected_output="Table of email, verdict, suggestion", agent=qa)
print(Crew(agents=[qa], tasks=[task]).kickoff())
