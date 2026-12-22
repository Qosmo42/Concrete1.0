# Security overview

## Encryption
All customer data is encrypted at rest with AES-256. Data in transit is encrypted with TLS 1.2 or later, including traffic between Nimbus services inside a region.

## Customer-managed keys
Customers can bring their own encryption keys through the Nimbus key management service, which is backed by FIPS 140-2 Level 3 hardware security modules. Revoking a customer-managed key makes the encrypted data and model weights unreadable by Nimbus.

## Vulnerability management
Critical vulnerabilities in Nimbus production systems are patched within 7 days and high-severity vulnerabilities within 30 days. An independent penetration test of the platform is carried out at least annually by an accredited third party, and a summary of the results is shared with customers under NDA.
