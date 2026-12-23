import { test, expect } from "vitest";
import { analyseReply, reconcileReply, reanalyseSaved } from "../src/replies";
import { read, questions, safe, tasks, exportBrief } from "../src/engine";
const source =
  "Hi, I run a beauty salon called GlowUp. I want a professional website for my business.\n\nWe need four pages (Home, Services, About and Contact).\n\nWe might need online appointment bookings and online payments.\n\nI will provide the logo and photos. We want a modern and attractive design.\n\nOur budget is around 35000.\n\nWe need the website live by 15 March 2027.\n\nWe are also considering adding a customer login system and a photo gallery, but we haven't decided yet.\n\nCan you tell me what else you need from my side?";
const reply =
  "1. We need online appointment bookings at launch. The Book Now button should open a form where customers can select a service, date and available time slot. We also need online payments through Razorpay.\n\n2. Customers need an account to manage their appointments. They should sign in using their mobile number and OTP.\n\n3. Our fixed budget is INR 35000. This is the maximum amount we can spend.\n\n4. The website is considered finished when appointment bookings, online payments, customer login and contact forms work correctly on both mobile and desktop.\n\n5. I will provide all website text, logos, service descriptions, pricing and photos by 20 February 2027.\n\n6. I will purchase the domain and hosting. You will handle the website deployment.\n\n7. I like the Lakmé Salon and Naturals Salon websites because of their professional layouts and easy navigation. We need a pink and white colour theme with elegant fonts and high-quality images.";
const original = read(source);
function checkScope(result: ReturnType<typeof reconcileReply>) {
  expect(result.pending).toEqual([]);
  const items = result.items,
    open = questions(items);
  expect(items.filter(safe)).toHaveLength(10);
  expect(open.map((q) => q.title)).toEqual(["Photo gallery"]);
  const brief = exportBrief("Salon", items);
  for (const value of [
    "INR 35000",
    "time slot",
    "Razorpay",
    "OTP",
    "mobile and desktop",
    "20 February 2027",
    "15 March 2027",
    "domain and hosting",
    "website deployment",
    "Lakmé",
    "pink and white",
  ])
    expect(brief).toContain(value);
  expect(brief).not.toMatch(
    /Online ordering|what else you need|haven't decided|I run a beauty/,
  );
  expect(items.filter((i) => i.area === "Budget")).toHaveLength(1);
  expect(items.filter((i) => i.area === "Deadline")).toHaveLength(1);
  expect(tasks(items).some((t) => t.text.includes("gallery"))).toBe(false);
  for (const decision of [
    "Yes, we need a photo gallery at launch.",
    "No photo gallery at launch.",
  ]) {
    const resolved = reconcileReply(
      analyseReply(decision, items),
      items,
      [],
      [],
    );
    expect(questions(resolved.items)).toHaveLength(0);
    expect(resolved.pending).toHaveLength(0);
  }
}
test("numbered salon answers preserve distinct facts and leave only the undecided gallery", () => {
  const result = reconcileReply(
    analyseReply(reply, original),
    original,
    [],
    [],
  );
  expect(result.applied).toHaveLength(8);
  for (const i of original)
    if (i.quote)
      expect(source.slice(i.at, i.at + i.quote.length)).toBe(i.quote);
  checkScope(result);
});
test("repair the older partially approved project without losing earlier work", () => {
  const legacy = JSON.parse(
    JSON.stringify([
      {
        area: "Other",
        quote: "I run a beauty salon called GlowUp.",
        at: 4,
        title: "Project detail",
        status: "Unclear",
        id: "Other-4",
        text: "I run a beauty salon called GlowUp.",
        question:
          "Could you clarify what you mean by “I run a beauty salon called GlowUp.”?",
        reply: false,
      },
      {
        area: "Other",
        quote: "I want a professional website for my business.",
        at: 40,
        title: "Project detail",
        status: "Unclear",
        id: "Other-40",
        text: "I want a professional website for my business.",
        question:
          "Could you clarify what you mean by “I want a professional website for my business.”?",
        reply: false,
      },
      {
        area: "Pages",
        quote: "We need four pages (Home, Services, About and Contact).",
        at: 88,
        title: "Website pages",
        status: "Confirmed",
        id: "Pages-88",
        text: "We need four pages (Home, Services, About and Contact).",
        question: "Which pages should be ready for launch?",
        reply: false,
      },
      {
        area: "Features",
        quote: "We also need online payments through Razorpay.",
        at: 154,
        title: "Online ordering",
        status: "Confirmed",
        id: "reply-482572b1-c942-44c6-a9db-6f48334ac27a-2",
        text: "We also need online payments through Razorpay.",
        question:
          "Should we take orders at launch? What should “Order now” open?",
        reply: true,
        match: "Features-145",
      },
      {
        area: "Content",
        quote: "I will provide the logo and photos.",
        at: 209,
        title: "Content & assets",
        status: "Confirmed",
        id: "Content-209",
        text: "I will provide the logo and photos.",
        question: "Who will supply the text, logo and images, and when?",
        reply: false,
      },
      {
        area: "Style",
        quote:
          "We need a pink and white colour theme with elegant fonts and high-quality images.",
        at: 837,
        title: "Visual direction",
        status: "Confirmed",
        id: "reply-482572b1-c942-44c6-a9db-6f48334ac27a-14",
        text: "We need a pink and white colour theme with elegant fonts and high-quality images.",
        question:
          "Could you send one or two websites you like and tell us why?",
        reply: true,
        match: "Style-245",
      },
      {
        area: "Budget",
        quote: "Our budget is around 35000.",
        at: 286,
        title: "Project budget",
        status: "Unclear",
        id: "Budget-286",
        text: "Our budget is around 35000.",
        question: "What currency is the 35000, and is it a fixed limit?",
        reply: false,
      },
      {
        area: "Deadline",
        quote: "We need the website live by 15 March 2027.",
        at: 315,
        title: "Launch date",
        status: "Confirmed",
        id: "Deadline-315",
        text: "We need the website live by 15 March 2027.",
        question: "What date do you need the site live by?",
        reply: false,
      },
      {
        area: "Features",
        quote: "They should sign in using their mobile number and OTP.",
        at: 258,
        title: "Sign-in",
        status: "Confirmed",
        id: "reply-482572b1-c942-44c6-a9db-6f48334ac27a-4",
        text: "They should sign in using their mobile number and OTP.",
        question: "Who needs an account and how should they sign in?",
        reply: true,
        match: "Features-359",
      },
      {
        area: "Content",
        quote:
          "We are also considering adding a customer login system and a photo gallery,",
        at: 359,
        title: "Content & assets",
        status: "Unclear",
        id: "Content-359",
        text: "We are also considering adding a customer login system and a photo gallery,",
        question: "Who will supply the text, logo and images, and when?",
        reply: false,
      },
      {
        area: "Other",
        quote: "we haven't decided yet.",
        at: 439,
        title: "Project detail",
        status: "Unclear",
        id: "Other-439",
        text: "we haven't decided yet.",
        question:
          "Could you clarify what you mean by “we haven't decided yet.”?",
        reply: false,
      },
      {
        area: "Other",
        quote: "Can you tell me what else you need from my side?",
        at: 464,
        title: "Project detail",
        status: "Unclear",
        id: "Other-464",
        text: "Can you tell me what else you need from my side?",
        question:
          "Could you clarify what you mean by “Can you tell me what else you need from my side?”?",
        reply: false,
      },
      {
        area: "Hosting",
        id: "Hosting",
        at: -1,
        status: "Missing",
        title: "Hosting & domain",
        text: "",
        quote: "",
        question: "Who will arrange the domain and hosting?",
      },
      {
        area: "Handover",
        quote:
          "The website is considered finished when appointment bookings, online payments, customer login and contact forms work correctly on both mobile and desktop.",
        at: 387,
        title: "Definition of done",
        status: "Confirmed",
        id: "reply-482572b1-c942-44c6-a9db-6f48334ac27a-7",
        text: "The website is considered finished when appointment bookings, online payments, customer login and contact forms work correctly on both mobile and desktop.",
        question: "What must work before you would call the site finished?",
        reply: true,
        match: "Handover",
      },
      {
        area: "Features",
        quote: "We need online appointment bookings at launch.",
        at: 0,
        title: "Bookings",
        status: "Confirmed",
        id: "reply-482572b1-c942-44c6-a9db-6f48334ac27a-0",
        text: "We need online appointment bookings at launch.",
        question: "How should visitors book an appointment?",
        reply: true,
        match: "",
      },
    ]),
  );
  const checked = tasks(legacy)[0].id;
  const result = reanalyseSaved(source, legacy, reply, [checked], []);
  expect(result.done).toContain(checked);
  checkScope(result);
  expect(legacy.some((item: { area: string }) => item.area === "Other")).toBe(
    true,
  );
});
test("keep uncertain deployment and conflicting amounts for review", () => {
  const text =
    "I will purchase the domain and hosting. You might handle deployment. Our budget is INR 40000. The maximum budget is INR 50000.";
  const result = reconcileReply(analyseReply(text, original), original, [], []);
  expect(result.applied).toHaveLength(0);
  expect(result.pending).toHaveLength(4);
});
test("preserve separate questions for login, booking, payment and gallery", () => {
  const all = questions(original)
    .map((q) => q.question)
    .join(" ");
  expect(all).toMatch(/account/);
  expect(all).toMatch(/appointment/);
  expect(all).toMatch(/payment/);
  expect(all).toMatch(/gallery/);
  expect(all).not.toContain("Order now");
});
