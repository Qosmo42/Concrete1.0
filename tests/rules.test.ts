import { test, expect } from "vitest";
import { check, mask } from "../src/rules";
const pairs = `three pages|3 pages|3 weeks
We might need ordering.|We might need ordering|We need ordering.
No blog|No blog please|Blog
Pay ₹40000|Pay INR 40k|Pay $40k
Launch by 14 February 2027|Launch by 14th February 2027|Launch by 14 March 2027
I’ll send photos|I will send photos|You will send photos
No checkout|NO CHECKOUT|No payment
five weeks|5 weeks|4 weeks
six products|6 products|6 images
We may need carts|We may need carts.|We need carts
Add a contact page|Add the contact page|Add a home page
3 days|three days|three months
Budget around 40k|Budget around 40000|Budget 40k
Use WhatsApp|Use WhatsApp!|Use checkout
We won’t host|We will not host|We will host
two languages|2 languages|2 pages
Add a gallery|Add gallery|Add reviews
eight sections|8 sections|7 sections
Launch before June|Launch before June.|Launch after June
four posts|4 posts|4 products
Include login|include login|Include payments
You send the logo|you send logo|I send the logo
Ten images|10 images|11 images
Maybe add bookings|Maybe add bookings.|Add bookings
Up to five items|up to 5 items|5 items`.split("\n");
for (const line of pairs) {
  const [quote, safe, risk] = line.split("|");
  test(quote, () => {
    expect(check(quote, safe)).toBeNull();
    expect(check(quote, risk)?.label).toBe("Needs review");
  });
}
test("soft warning", () =>
  expect(check("Green theme", "Emerald theme")?.label).toBe("Check this"));
test("mask contacts but retain prices and dates", () => {
  expect(
    mask(
      "mail hi+x@bakery.in or +91 98765 43210. See https://shop.in/a?q=2. Also example.org on 2027-01-28 ₹40,000",
    ),
  ).toBe(
    "mail [email] or [phone]. See [link]. Also [link] on 2027-01-28 ₹40,000",
  );
});
