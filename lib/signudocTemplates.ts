// Starter text for the SignuDoc content editor. Lines starting with "# " are headings,
// "- " are bullets, blank lines separate paragraphs. Edit freely before generating the PDF.

export const MOU_TEMPLATE = `# MEMORANDUM OF UNDERSTANDING

This Memorandum of Understanding ("MOU") is made on [DATE] between:

# 1. Parties

- WaruWenJo, represented by [AUTHORISED SIGNATORY], having its office at [ADDRESS] ("First Party").
- [PARTNER NAME], represented by [AUTHORISED SIGNATORY], having its office at [ADDRESS] ("Second Party").

# 2. Purpose

The parties wish to cooperate on [DESCRIBE THE COLLABORATION, e.g. referral of international patients and coordination of treatment and travel].

# 3. Scope of Cooperation

- [Responsibility of First Party]
- [Responsibility of Second Party]
- [Service standards and response times]

# 4. Commercial Terms

[Describe fees, commissions, billing and payment terms, or state that no financial obligation arises from this MOU.]

# 5. Confidentiality and Data Protection

Each party shall keep confidential all non-public information received from the other, and shall handle patient information in line with applicable law and with the patient's consent.

# 6. Term and Termination

This MOU is effective from the date above for [DURATION]. Either party may terminate it with [NOTICE PERIOD] written notice.

# 7. Governing Law

This MOU is governed by the laws of [JURISDICTION].

By signing below, the parties confirm their understanding and acceptance of this MOU.
`;

export const DOC_STARTERS: Record<string, { label: string; text: string }> = {
  mou: { label: 'MOU template', text: MOU_TEMPLATE },
  blank: { label: 'Blank', text: '# TITLE\n\nStart writing here.\n' },
};
