# Custom GPT setup (2 minutes)
1. ChatGPT -> Explore GPTs -> Create -> Configure -> Actions -> Create new action.
2. Paste `openapi.yaml` into Schema.
3. Authentication: API Key, Auth Type **Bearer**, key = your Apify API token.
4. Privacy policy URL: https://docs.apify.com/legal/privacy-policy
5. Suggested GPT instruction: "When the user gives a URL, call webPageToMarkdown; for a PDF link call pdfToText; to check emails call validateEmails. Summarize results, never invent page content."
