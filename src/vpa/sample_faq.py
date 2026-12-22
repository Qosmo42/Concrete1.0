"""Fictional policy facts used by the sample PDF and benchmark cases."""

from pathlib import Path

SAMPLE_PDF_PATH = Path(__file__).resolve().parents[2] / "tests/fixtures/sample_bank_faq.pdf"

# Each entry contains a question and the exact fictional policy fact.
FAQ_SECTIONS = {
    "Loan terms and charges": {
        "interest_rate": ("What interest rate applies?", "Annual interest rates range from 8.40% to 9.65%."),
        "processing_fee": ("What is the processing fee?", "The processing fee is 0.50% of the sanctioned loan amount, plus applicable taxes."),
        "tenure": ("How long can I repay the loan?", "The repayment tenure ranges from 5 to 30 years."),
        "loan_amount": ("What loan amounts are available?", "Loan amounts range from INR 5 lakh to INR 2 crore."),
        "prepayment": ("Is there a prepayment charge?", "Individual borrowers with floating-rate home loans pay no prepayment charge."),
    },
    "Eligibility and application": {
        "salary": ("What is the minimum salary?", "Salaried applicants must earn at least INR 25,000 per month."),
        "age": ("What are the age requirements?", "Applicants must be at least 21 years old at application and no older than 65 at loan maturity."),
        "credit_score": ("Is there a minimum credit score?", "A minimum credit score of 700 is required."),
        "documents": ("What documents are needed?", "Submit proof of identity, address proof, three months of salary slips, six months of bank statements, and property documents."),
        "approval": ("How long does initial approval take?", "Initial approval normally takes 5 working days after all required documents are received."),
    },
    "Customer support and complaints": {
        "support_hours": ("When is customer care available?", "Customer care is available Monday to Saturday, 9 AM to 6 PM Indian Standard Time."),
        "grievance": ("How do I raise a complaint?", "First contact customer care. If unresolved after 7 working days, request escalation to the grievance officer."),
        "statement": ("How can I get a loan statement?", "Request a loan statement through the customer portal or at a branch."),
        "due_date": ("When is the monthly EMI due?", "The standard EMI due date is the 5th of every month."),
        "fraud": ("What should I do if I suspect fraud?", "Contact a human support agent immediately and do not share your password, PIN or OTP."),
    },
}

FACTS = {key: answer for section in FAQ_SECTIONS.values() for key, (_, answer) in section.items()}
