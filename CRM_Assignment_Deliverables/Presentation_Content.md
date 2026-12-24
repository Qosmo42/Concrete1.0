# WaruWenJo CRM – Patient Leads Lifecycle Enhancement

## Part 1: Current Patient Lead Flow

### 1. Identify Existing Mechanisms
- **Lead Sources**: Primarily manual entry via CRM Portal, direct inquiries, or email.
- **Current Lead Stages**:
  1. Discovery (1st Call / New Inquiries)
  2. Appraisal (In-House Dr / Contacted)
  3. Financial (2nd Call / Qualified)
  4. Clinical Confirm (Video Call / Qualified)
  5. Conversion (3rd Call / Won)
- **Actions at Each Stage**:
  - *Discovery*: Register lead, get requirements, request docs.
  - *Appraisal*: Document illness history, suggest hospitals/surgeons, check prerequisites.
  - *Financial*: Discuss fees, hospital quotations, patient availabilities.
  - *Clinical Confirm*: Finalize treatment plan, schedule video call.
  - *Conversion*: Confirm dates, generate payment link, convert to Medical Case.

### 2. End-to-End Lifecycle Map
`Lead Creation` → `Manual Triage & Doc Request` → `Doctor/Hospital Suggestion` → `Quotation Sharing` → `Video Consultation` → `Payment Collection` → `Case Conversion`.

### 3. Bottlenecks & Gaps
- **Manual Progression**: Sales agents must manually click to progress stages and check off tasks.
- **SLA Delays**: No automated tracking for time spent in each stage; leads can go cold.
- **Fragmented Follow-ups**: Follow-ups rely on human memory and manual task creation.
- **Manual Assignment**: Doctors and Hospitals are matched manually without smart filters for budget/location.
- **Communication Silos**: WhatsApp/Emails are not automatically logged within the CRM.

---

## Part 2: Design Multi-Stage Patient Lead Lifecycle

A scalable, robust pipeline to ensure zero lead leakage.

1. **New Lead**
   - *Description*: Lead enters the system via API/Form.
   - *Entry Criteria*: Form submitted.
   - *Exit Criteria*: Agent opens the lead and initiates contact.
   - *Responsible Role*: System / Routing Engine.
2. **Contact Attempted**
   - *Description*: First outreach made (Call/WhatsApp).
   - *Entry Criteria*: First message/call initiated.
   - *Exit Criteria*: Patient answers / replies.
   - *Responsible Role*: Sales Agent.
3. **Connected**
   - *Description*: Two-way communication established.
   - *Entry Criteria*: Patient speaks to agent.
   - *Exit Criteria*: Basic details and primary medical interest recorded.
   - *Responsible Role*: Sales Agent.
4. **Requirement Captured**
   - *Description*: Clinical history and documents collected.
   - *Entry Criteria*: Medical reports requested.
   - *Exit Criteria*: All required documents uploaded and verified.
   - *Responsible Role*: Sales Agent & Patient.
5. **Doctor Matched**
   - *Description*: Medical case reviewed and hospitals/doctors suggested.
   - *Entry Criteria*: Complete clinical profile ready for review.
   - *Exit Criteria*: Quotations and suggestions sent to patient.
   - *Responsible Role*: In-House Doctor / Clinical Team.
6. **Financial Proposal / Negotiation**
   - *Description*: Discussing cost, travel, and accommodation.
   - *Entry Criteria*: Quotes sent to the patient.
   - *Exit Criteria*: Patient agrees to a financial package.
   - *Responsible Role*: Sales Agent.
7. **Appointment Scheduled**
   - *Description*: Video call fixed with the selected surgeon.
   - *Entry Criteria*: Financials agreed upon.
   - *Exit Criteria*: Video consultation successfully concluded.
   - *Responsible Role*: Sales Agent & External Doctor.
8. **Follow-up Pending**
   - *Description*: Patient considering the final decision post-consultation.
   - *Entry Criteria*: Video call over, awaiting advance payment.
   - *Exit Criteria*: Decision made (Yes/No).
   - *Responsible Role*: Sales Agent.
9. **Converted (Treatment Started)**
   - *Description*: Advance paid; lead is now a confirmed Medical Case.
   - *Entry Criteria*: Payment successful.
   - *Exit Criteria*: Case handed over to Operations/Concierge.
   - *Responsible Role*: Operations Team.
10. **Lost / Dropped**
    - *Description*: Patient is unresponsive or chose another provider.
    - *Entry Criteria*: 5 failed contact attempts or explicit rejection.
    - *Exit Criteria*: Lead archived and pushed to marketing drip.
    - *Responsible Role*: System.

---

## Part 3: Feature Enhancements for Each Stage

1. **Auto Lead Assignment Engine**
   - *Problem*: Manual distribution causes delays.
   - *How it works*: Round-robin or logic-based routing based on agent language/region.
   - *Impact*: Response time drops from hours to minutes.
2. **Smart Follow-up Reminders**
   - *Problem*: Agents forget to call back.
   - *How it works*: CRM creates an automatic task if a lead is in "Contact Attempted" for 24h.
   - *Impact*: Increased connection rate.
3. **Omnichannel Communication Logs**
   - *Problem*: Conversations are lost in personal WhatsApps.
   - *How it works*: Integrate WhatsApp/Email APIs to log all chats on the Lead Detail page.
   - *Impact*: Full context visibility for any agent handling the lead.
4. **AI Document Summarizer**
   - *Problem*: Clinical team spends too much time reading generic lab reports.
   - *How it works*: LLM extracts key vitals and illness history from uploaded PDFs.
   - *Impact*: Faster turnaround time for Doctor Matching.
5. **Dynamic Lead Scoring (Hot/Warm/Cold)**
   - *Problem*: Agents don't know who to prioritize.
   - *How it works*: Assign points (+10 for uploading docs, +20 for opening quote).
   - *Impact*: Agents focus on the most profitable, highest-intent leads first.
6. **Patient Document Portal Link**
   - *Problem*: Asking for documents via email is messy.
   - *How it works*: System generates a secure Magic Link for the patient to upload reports directly to their CRM record.
   - *Impact*: Better patient experience, secure data handling.
7. **SLA Breach Alerts**
   - *Problem*: Leads go stale without management knowing.
   - *How it works*: Color-coding leads red if no action taken within 2 hours.
   - *Impact*: Enforces accountability and strict turnaround times.
8. **Intelligent Doctor Matcher**
   - *Problem*: Finding the right doctor manually is time-consuming.
   - *How it works*: Auto-filters doctors based on the lead's illness tags and budget range.
   - *Impact*: Accurate, unbiased, and rapid medical recommendations.
9. **Automated Payment Links**
   - *Problem*: Manual invoice creation delays conversion.
   - *How it works*: 1-click generation of Stripe/Razorpay links sent via SMS.
   - *Impact*: Frictionless payment experience.
10. **Drop-off Analysis Dashboard**
    - *Problem*: Unknown why leads are lost.
    - *How it works*: Forces agents to select a "Lost Reason" (e.g., Price, Location) before dropping a lead, visualized on a dashboard.
    - *Impact*: Management can adjust pricing or marketing strategies based on data.

---

## Part 4: Automation & Intelligence

1. **Auto-Assignment by Geography**
   - *Logic*: IF Lead Country = "Oman" OR "UAE"
   - *Action*: Assign to "Middle-East Sales Team".
2. **First Contact SLA Enforcement**
   - *Logic*: IF Lead Stage = "New Lead" AND Time Elapsed > 15 mins
   - *Action*: Send Slack/Email Alert to Sales Manager.
3. **Welcome WhatsApp Automation**
   - *Logic*: IF Lead is Created
   - *Action*: Send WhatsApp Template: "Welcome to WaruWenJo! Please upload your medical reports here: [Link]".
4. **Stale Lead Nudge**
   - *Logic*: IF Lead Stage = "Connected" AND Last Activity > 3 Days
   - *Action*: Create high-priority task for Lead Owner: "Follow up - Risk of Drop-off".
5. **Document Upload Trigger**
   - *Logic*: IF Patient uploads Document via Magic Link
   - *Action*: Update Lead Score (+20) AND Send Notification to In-House Doctor.
6. **Consultation Reminder**
   - *Logic*: IF Appointment Scheduled Time is < 24 Hours
   - *Action*: Send WhatsApp/Email reminder to Patient and External Doctor with Video Link.
7. **Auto-Conversion on Payment**
   - *Logic*: IF Payment Gateway returns status "Success"
   - *Action*: Change Stage to "Converted" AND trigger "Create Medical Case" workflow.
8. **Lost Lead Nurture**
   - *Logic*: IF Stage changes to "Lost"
   - *Action*: Add Patient Email to "Monthly Health Newsletter" Mailchimp audience.

---

## Part 8: Conversion Optimization Ideas

1. **Sub-5 Minute Response Time**: Studies show conversion rates plummet if a lead isn't contacted within 5 minutes. Implement auto-dialers for new leads.
2. **Video Testimonials in Funnel**: During the "Financial Proposal" stage, automatically email a case study / video of a similar patient successfully treated at the proposed hospital.
3. **Multi-Channel Persistence**: If an email is unopened for 24h, automatically trigger a WhatsApp message instead.
4. **Transparent, Tiered Pricing**: Present patients with 3 options (e.g., Standard, Premium, VIP) rather than a single take-it-or-leave-it price.
5. **Concierge Pre-Selling**: Emphasize Visa, Airport Pickup, and Translation services early on to build trust with international patients.
6. **Doctor Introduction Videos**: Send a brief, pre-recorded introduction video of the suggested surgeon to humanize the clinical recommendation.
7. **Easy EMI & Financing**: Partner with healthcare finance companies to offer payment plans, reducing the immediate financial friction.
8. **Trust Badges & Accreditations**: Prominently display JCI or ISO accreditations of partner hospitals in all automated communications.
