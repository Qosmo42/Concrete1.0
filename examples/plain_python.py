from microlab_tools import pdf_to_text, validate_emails, web_page_to_markdown

print(validate_emails(["bob@gmial.com", "info@apify.com"]))
print(web_page_to_markdown("https://example.com")[0].get("title"))
