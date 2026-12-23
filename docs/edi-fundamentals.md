# EDI fundamentals

Short exercises that came with the mapping project: an XML schema, an EDIFACT order in readable form, the content of an invoice, and reading MapForce function chains.

## 1. XSD complexType for a Party segment

A `PartyType` with 10 child elements and one required attribute.

```xml
<?xml version="1.0" encoding="UTF-8"?>
<xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema">

  <xs:complexType name="PartyType">
    <xs:sequence>
      <xs:element name="PartyId"     type="xs:string"/>
      <xs:element name="PartyName"   type="xs:string"/>
      <xs:element name="PartyRole"   type="xs:string"/>
      <xs:element name="ContactName" type="xs:string" minOccurs="0"/>
      <xs:element name="Street"      type="xs:string"/>
      <xs:element name="City"        type="xs:string"/>
      <xs:element name="PostalCode"  type="xs:string"/>
      <xs:element name="CountryCode" type="xs:string"/>
      <xs:element name="Email"       type="xs:string" minOccurs="0"/>
      <xs:element name="Phone"       type="xs:string" minOccurs="0"/>
    </xs:sequence>
    <xs:attribute name="partyCode" type="xs:string" use="required"/>
  </xs:complexType>

  <xs:element name="Party" type="PartyType"/>

</xs:schema>
```

Design decisions:
- ContactName, Email and Phone are optional (`minOccurs="0"`), everything else is mandatory.
- The role element is called `PartyRole`, not `PartyType`, so it does not clash with the type name.
- The root element `Party` makes the type usable as a real XML document, not only as a definition.

## 2. EDIFACT ORDERS (D.96A) in readable form

Source message (sample data):

```
UNH+000000101+ORDERS:D:96A:UN:EAN008'
BGM+220+0123456789123+9'
DTM+137:20250101:102'
DTM+2:20250201:102'
FTX+PUR++++Contact Max Mustermann with any questions'
NAD+SU+1111111111111::9++Party 1 company+Long street 14+Startown++1111+BE'
NAD+DP+2222222222222::9++Warehouse 11+Ship street 2+Shiptown++2222+FR'
NAD+BY+9999999999999::9++Stardust Company+Park street 36+Bigtown++8887+DK'
CTA+PD+:Max Mustermann'
COM+00985642-123:TE'
COM+00985642-999:FX'
COM+Max.Mustermann@stardust.com:EM'
LIN+1++8888555599999:EN'
PIA+1+5588997:SA'
PIA+1+9988772:BP'
IMD+F++:::Dust glitter gold and blue 600 ml'
QTY+21:10:BAG'
MOA+203:6200'
PRI+AAA:620.000:::1:BAG'
UNS+S'
MOA+86:6200.00'
```

**Purchase order 0123456789123**

| | |
|---|---|
| Order date | 01 January 2025 (DTM 137) |
| Requested delivery | 01 February 2025 (DTM 2) |
| Note | Contact Max Mustermann with any questions (FTX, purchasing) |

| Party | GLN | Name and address |
|---|---|---|
| Supplier (SU) | 1111111111111 | Party 1 company, Long street 14, 1111 Startown, Belgium |
| Delivery party (DP) | 2222222222222 | Warehouse 11, Ship street 2, 2222 Shiptown, France |
| Buyer (BY) | 9999999999999 | Stardust Company, Park street 36, 8887 Bigtown, Denmark |

**Buyer contact** (CTA and COM follow NAD+BY, so they belong to the buyer): Max Mustermann, purchasing department. Phone 00985642-123, fax 00985642-999, Max.Mustermann@stardust.com.

| Line | GTIN (EN) | Supplier article (SA) | Buyer part (BP) | Description | Qty | Net price | Line amount |
|---|---|---|---|---|---|---|---|
| 1 | 8888555599999 | 5588997 | 9988772 | Dust glitter gold and blue 600 ml | 10 BAG | 620.000 per 1 BAG | 6,200.00 |

**Total order amount (MOA 86): 6,200.00**

Segment reference:

| Segment | Meaning |
|---|---|
| UNH | Message header, ORDERS D.96A, EAN008 subset |
| BGM+220 | Purchase order, document number, function 9 = original |
| DTM+137 / DTM+2 | Document date / requested delivery date, format 102 = CCYYMMDD |
| FTX+PUR | Free text for purchasing |
| NAD+SU / DP / BY | Supplier, delivery party, buyer, identified by GLN (code list 9) |
| CTA+PD / COM | Purchasing contact and communication (TE phone, FX fax, EM email) |
| LIN | Line item with GTIN (EN) |
| PIA | Additional product IDs (SA supplier article, BP buyer part) |
| IMD+F | Free-form item description |
| QTY+21 | Ordered quantity |
| MOA+203 | Line item amount |
| PRI+AAA | Net calculation price |
| UNS+S | Start of summary section |
| MOA+86 | Total message amount |

## 3. What an invoice should contain

**Header:** invoice number, invoice date, invoice type (invoice, credit note, self-billing), currency, purchase order reference, delivery note reference, payment due date, payment terms.

**Seller:** name and address, VAT ID, tax number, bank details (IBAN, BIC).

**Buyer:** name and address, VAT ID, GLN if used.

**Delivery:** delivery address if different, actual delivery date, carrier or shipping method.

**Per line:** line number, description, seller and buyer article numbers, GTIN, quantity, unit of measure, net unit price, net line amount, VAT rate, VAT amount.

**Totals:** total net, VAT per rate, total gross, allowances and charges.

**E-invoicing (XRechnung, ZUGFeRD, Peppol):** buyer reference (Leitweg-ID, mandatory for XRechnung to public bodies), Peppol IDs of buyer and seller, payment means code, document-level allowances and charges.

## 4. Reading MapForce function chains

Predicting what a small chain of MapForce functions returns, without running it.

**Filter branches.** Input `"009997854479510000"` goes through string, left-trim and right-trim, then into a filter whose condition is `exists()`, so the on-true branch carries the value to `empty()`, which returns false. That false is the condition of a second filter. Its on-false branch passes the original value on (on-false carries the node, it does not drop it), and the final `exists()` returns **true**.

**Building a signed string.** `"-996"` becomes the number -996. `abs()` gives 996, `string()` gives "996". `negative(-996)` is true, so an if-else returns "-". `concat("-", "P", "996", "D")` gives **-P996D**.

**Date format mask.** To turn `2025-11-03T17:15:35` into `Date: 2025/11/03. Time: 17:15:35` with `format-dateTime`:

```
Date: [Y0001]/[M01]/[D01]. Time: [H01]:[m01]:[s01]
```

**Type trap in comparisons.** `"000840.556554"` becomes 840.556554, `round-precision(…, 3)` gives 840.557, and `string-length("840.557")` is 7. `less(7, "12")` compares against a **string** constant (in quotes), not the number 12, so it does not behave like a numeric comparison and returns false. Compared as text, "7" sorts after "12", which fits that result. `greater(7, 12)` is also false, so the if-else falls through to its default value, **55**. Rebuilt and run in MapForce to confirm.
