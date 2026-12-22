# Harbourline Bank plc: Request for Proposal for a Private LLM Hosting Platform

Reference: HB-RFP-2026-014. Harbourline Bank plc is a fictional UK retail bank created for this demonstration.

## 1. Introduction and instructions

Harbourline Bank plc ("the Bank") invites suppliers to propose a platform for hosting large language models for internal use cases such as customer-service assistance and document summarisation. Responses must address every numbered requirement below and state compliance for each.

## 2. Hosting and deployment

- **HB-DEP-01 (MUST)** The supplier must provide dedicated, single-tenant GPU capacity that is not shared with other customers.
- **HB-DEP-02 (MUST)** All Bank data must be stored and processed in the UK or the EU.
- **HB-DEP-03 (SHOULD)** The platform should support private connectivity so that traffic does not traverse the public internet.
- **HB-DEP-04 (SHOULD)** The supplier should offer an option to deploy the platform on-premises in the Bank's own data centres.

## 3. Models and inference

- **HB-INF-01 (MUST)** The platform must serve open-weight models selected by the Bank and models fine-tuned by the Bank.
- **HB-INF-02 (MUST)** The platform must expose an API compatible with widely used chat completions client libraries.
- **HB-INF-03 (SHOULD)** The platform should autoscale inference endpoints and report p95 latency metrics.
- **HB-INF-04 (SHOULD)** The platform should support batch inference for large offline jobs.

## 4. Security and data protection

- **HB-SEC-01 (MUST)** Bank data must be encrypted at rest and in transit.
- **HB-SEC-02 (MUST)** The Bank must be able to manage its own encryption keys.
- **HB-SEC-03 (MUST)** The supplier must not use Bank prompts, outputs or data to train models.
- **HB-SEC-04 (MUST)** The platform must offer zero retention of prompts and outputs.
- **HB-SEC-05 (MUST)** The platform must support single sign-on and role-based access control.
- **HB-SEC-06 (SHOULD)** Audit logs should be exportable to the Bank's SIEM.

## 5. Compliance and resilience

- **HB-CMP-01 (MUST)** The supplier must hold a current SOC 2 Type II report and ISO/IEC 27001 certification.
- **HB-CMP-02 (MUST)** Production inference endpoints must carry a monthly availability SLA of at least 99.9%.
- **HB-CMP-03 (MUST)** The supplier must document recovery point and recovery time objectives (RPO and RTO).
- **HB-CMP-04 (MUST)** The supplier must notify the Bank of security incidents affecting Bank data within 24 hours.
- **HB-CMP-05 (SHOULD)** The supplier should commission an independent penetration test at least annually and share a summary of the results.
- **HB-CMP-06 (SHOULD)** The supplier should hold ISO/IEC 42001 certification for its AI management system.

## 6. Commercials and support

- **HB-COM-01 (SHOULD)** The supplier should provide 24x7 support with a response time of 30 minutes or less for priority 1 incidents.
- **HB-COM-02 (SHOULD)** The supplier should offer discounts for committed annual GPU capacity.
- **HB-COM-03 (MUST)** On exit, the supplier must return all Bank data and certify its deletion.
