
from agents.sales_agent import sales_agent


def test_sales_agent():
    user_message = "سلام، می‌خواهم یک شامپوی مناسب برای موهای خشک انتخاب کنم. راهنمایی‌ام می‌کنی؟"

    response = sales_agent(user_message)

    print("\nSales Agent Response:")
    print(response)

    assert isinstance(response, str)
    assert len(response.strip()) > 0


if __name__ == "__main__":
    test_sales_agent()
    print("\nSales Agent Test Passed!")
