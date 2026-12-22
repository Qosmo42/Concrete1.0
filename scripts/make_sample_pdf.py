"""Generate the fictional Sunrise Bank FAQ fixture."""

from fpdf import FPDF

from vpa.sample_faq import FAQ_SECTIONS, SAMPLE_PDF_PATH


class FAQPDF(FPDF):
    def footer(self):
        self.set_y(-15)
        self.set_font("Helvetica", "", 9)
        self.set_text_color(100, 110, 115)
        self.cell(0, 6, f"Sample policy document (fictional)   |   {self.page_no()} / {len(FAQ_SECTIONS)}", align="C")


def main():
    pdf = FAQPDF()
    pdf.set_title("Sunrise Bank | Home loan FAQ")
    pdf.set_author("Voice PDF Agent (fictional demo)")
    pdf.set_margins(20, 20, 20)
    pdf.set_auto_page_break(auto=True, margin=20)

    for section, entries in FAQ_SECTIONS.items():
        pdf.add_page()
        pdf.set_text_color(23, 68, 82)
        pdf.set_font("Helvetica", "B", 22)
        pdf.cell(0, 12, "Sunrise Bank", new_x="LMARGIN", new_y="NEXT")
        pdf.set_font("Helvetica", "", 10)
        pdf.cell(0, 7, "HOME LOAN FAQ  |  FICTIONAL DEMO - NOT A REAL BANK", new_x="LMARGIN", new_y="NEXT")
        pdf.ln(10)
        pdf.set_font("Helvetica", "B", 16)
        pdf.multi_cell(0, 9, section, new_x="LMARGIN", new_y="NEXT")
        pdf.ln(5)

        for question, answer in entries.values():
            pdf.set_text_color(25, 39, 44)
            pdf.set_font("Helvetica", "B", 12)
            pdf.multi_cell(0, 7, question, new_x="LMARGIN", new_y="NEXT")
            pdf.set_font("Helvetica", "", 11)
            pdf.multi_cell(0, 6, answer, new_x="LMARGIN", new_y="NEXT")
            pdf.ln(5)

    SAMPLE_PDF_PATH.parent.mkdir(parents=True, exist_ok=True)
    pdf.output(str(SAMPLE_PDF_PATH))
    print(f"Generated {SAMPLE_PDF_PATH.name}: {pdf.page_no()} pages")


if __name__ == "__main__":
    main()
