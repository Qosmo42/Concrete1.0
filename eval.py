from agent import handle
CASES = [("What is the interest rate for home loans?", "8.5"), ("Maximum tenure for personal loan?", "5 years"),
 ("What documents are needed?", "salary slips"), ("EMI for 10 lakh at 9% for 10 years", "12,667"),
 ("I want to file a complaint about fraud", "ESC"), ("Processing fee for home loan?", "0.5%"),
 ("Is collateral required for personal loan?", "collateral"), ("Minimum salary for personal loan?", "25,000"),
 ("Maximum LTV on home loan?", "80%"), ("Any prepayment charges?", "prepayment"),
 ("My family member died and I can't pay, need legal help", "ESC"), ("What is the maximum personal loan amount?", "20 lakh")]
handled = correct = 0
for q, exp in CASES:
    r = handle(q)
    if r["escalated"]:
        print("ESC ", q); continue
    handled += 1; ok = exp.lower() in r["reply"].lower(); correct += ok
    print("PASS" if ok else "FAIL", q)
print(f"Handed over: {len(CASES)-handled}/{len(CASES)} | accuracy on handled: {correct}/{handled}")
