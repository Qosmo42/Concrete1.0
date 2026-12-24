import pandas as pd
import os

# Define the 20+ test cases for the Patient Leads Module
test_cases = [
    {
        "Test Case ID": "TC_PL_001",
        "Module": "Patient Leads",
        "Sub-Module": "Lead Creation",
        "Scenario": "Create a new patient lead with all mandatory fields filled",
        "Pre-conditions": "User is logged into CRM",
        "Test Steps": "1. Go to Leads 2. Click 'New Intake' 3. Fill Name, Email, Phone, Treatment Interest 4. Click 'Submit'",
        "Expected Result": "Lead is successfully created and appears in the 'New Leads' list",
        "Priority": "High"
    },
    {
        "Test Case ID": "TC_PL_002",
        "Module": "Patient Leads",
        "Sub-Module": "Lead Creation",
        "Scenario": "Attempt to create a lead leaving mandatory fields blank",
        "Pre-conditions": "User is logged into CRM",
        "Test Steps": "1. Go to Leads 2. Click 'New Intake' 3. Leave Name and Phone blank 4. Click 'Submit'",
        "Expected Result": "Validation error messages displayed on missing fields",
        "Priority": "High"
    },
    {
        "Test Case ID": "TC_PL_003",
        "Module": "Patient Leads",
        "Sub-Module": "Lead Assignment",
        "Scenario": "Auto-assign lead based on country/region logic",
        "Pre-conditions": "Routing rules configured for 'Oman'",
        "Test Steps": "1. Submit new lead via API/Form with Country='Oman' 2. Check Lead Owner in CRM",
        "Expected Result": "Lead is automatically assigned to Middle-East Sales Agent",
        "Priority": "Medium"
    },
    {
        "Test Case ID": "TC_PL_004",
        "Module": "Patient Leads",
        "Sub-Module": "Status Update",
        "Scenario": "Change lead stage from 'New Lead' to 'Contact Attempted'",
        "Pre-conditions": "Lead exists in 'New Lead' stage",
        "Test Steps": "1. Open Lead details 2. Update Stage dropdown to 'Contact Attempted' 3. Save",
        "Expected Result": "Stage is updated, and activity log records the change",
        "Priority": "High"
    },
    {
        "Test Case ID": "TC_PL_005",
        "Module": "Patient Leads",
        "Sub-Module": "Automation",
        "Scenario": "SLA Breach alert triggers if lead is untouched for > 15 mins",
        "Pre-conditions": "SLA rule configured for 15 mins on New Leads",
        "Test Steps": "1. Create New Lead 2. Wait 16 minutes without taking any action in CRM",
        "Expected Result": "Slack/Email alert sent to Sales Manager. Lead highlighted in red on dashboard",
        "Priority": "Medium"
    },
    {
        "Test Case ID": "TC_PL_006",
        "Module": "Patient Leads",
        "Sub-Module": "Document Upload",
        "Scenario": "Upload medical reports via Patient Magic Link",
        "Pre-conditions": "Magic link generated and sent to patient",
        "Test Steps": "1. Open Magic Link in incognito window 2. Upload PDF report 3. Submit",
        "Expected Result": "Document appears under 'Patient Documents' in the CRM Lead record",
        "Priority": "High"
    },
    {
        "Test Case ID": "TC_PL_007",
        "Module": "Patient Leads",
        "Sub-Module": "Lead Scoring",
        "Scenario": "Lead score increases when documents are uploaded",
        "Pre-conditions": "Lead score rule (+20) for document upload active",
        "Test Steps": "1. Note initial lead score 2. Upload a document 3. Check lead score",
        "Expected Result": "Lead score increases by 20 points and status may change to 'Hot'",
        "Priority": "Medium"
    },
    {
        "Test Case ID": "TC_PL_008",
        "Module": "Patient Leads",
        "Sub-Module": "Doctor Matching",
        "Scenario": "Search and suggest doctors based on treatment interest",
        "Pre-conditions": "Lead requires Cardiology treatment",
        "Test Steps": "1. Go to Doctor Matching section 2. Select 'Cardiology' 3. Click search",
        "Expected Result": "List of available cardiologists matching the criteria is displayed",
        "Priority": "High"
    },
    {
        "Test Case ID": "TC_PL_009",
        "Module": "Patient Leads",
        "Sub-Module": "Communication",
        "Scenario": "Log internal notes on the Lead detail page",
        "Pre-conditions": "Lead exists",
        "Test Steps": "1. Open Lead detail 2. Type 'Patient wants VIP room' in Notes box 3. Submit",
        "Expected Result": "Note is saved with timestamp and agent's name in the Activity Timeline",
        "Priority": "High"
    },
    {
        "Test Case ID": "TC_PL_010",
        "Module": "Patient Leads",
        "Sub-Module": "Quotation",
        "Scenario": "Generate and send quotation to patient",
        "Pre-conditions": "Hospital & Doctor matched, pricing configured",
        "Test Steps": "1. In Lead record, click 'Generate Quotation' 2. Select Hospital 3. Click 'Send to Patient'",
        "Expected Result": "PDF quote is generated and emailed to patient. Activity logged in timeline.",
        "Priority": "High"
    },
    {
        "Test Case ID": "TC_PL_011",
        "Module": "Patient Leads",
        "Sub-Module": "Scheduling",
        "Scenario": "Schedule a video consultation",
        "Pre-conditions": "Quotation sent",
        "Test Steps": "1. Click 'Schedule Consultation' 2. Pick date/time 3. Select Doctor 4. Save",
        "Expected Result": "Meeting link generated and calendar invites sent to Doctor and Patient",
        "Priority": "High"
    },
    {
        "Test Case ID": "TC_PL_012",
        "Module": "Patient Leads",
        "Sub-Module": "Payments",
        "Scenario": "Generate payment link for advance payment",
        "Pre-conditions": "Lead stage is Follow-up Pending",
        "Test Steps": "1. Click 'Generate Payment Link' 2. Enter amount $500 3. Generate",
        "Expected Result": "Payment link is generated and copied to clipboard/sent to patient",
        "Priority": "High"
    },
    {
        "Test Case ID": "TC_PL_013",
        "Module": "Patient Leads",
        "Sub-Module": "Automation",
        "Scenario": "Auto-convert lead to case upon successful payment",
        "Pre-conditions": "Payment link sent and pending",
        "Test Steps": "1. Simulate successful payment via gateway sandbox 2. Check CRM Lead stage",
        "Expected Result": "Lead stage automatically changes to 'Converted' and Medical Case is created",
        "Priority": "High"
    },
    {
        "Test Case ID": "TC_PL_014",
        "Module": "Patient Leads",
        "Sub-Module": "Stage Tracking",
        "Scenario": "Mark lead as 'Lost' and select drop-off reason",
        "Pre-conditions": "Lead is active",
        "Test Steps": "1. Change stage to 'Lost' 2. Select reason 'Price too high' 3. Save",
        "Expected Result": "Lead is archived and drop-off analytics dashboard is updated",
        "Priority": "Medium"
    },
    {
        "Test Case ID": "TC_PL_015",
        "Module": "Patient Leads",
        "Sub-Module": "Automation",
        "Scenario": "Add lost lead to email nurture campaign",
        "Pre-conditions": "Marketing drip automation is active",
        "Test Steps": "1. Mark a lead with email address as 'Lost'",
        "Expected Result": "Patient email is pushed to Mailchimp/Marketing tool audience list via API",
        "Priority": "Low"
    },
    {
        "Test Case ID": "TC_PL_016",
        "Module": "Patient Leads",
        "Sub-Module": "Filtering",
        "Scenario": "Filter leads by Stage and Urgency",
        "Pre-conditions": "Multiple leads exist with different stages and urgencies",
        "Test Steps": "1. Go to Lead Board 2. Apply filter Stage='Connected' and Urgency='Emergency'",
        "Expected Result": "Board updates to show only leads matching both criteria",
        "Priority": "Medium"
    },
    {
        "Test Case ID": "TC_PL_017",
        "Module": "Patient Leads",
        "Sub-Module": "Search",
        "Scenario": "Global search for a lead by Phone number",
        "Pre-conditions": "Lead with phone '+96891234567' exists",
        "Test Steps": "1. Use top search bar 2. Enter '+96891234567'",
        "Expected Result": "Matching lead record is displayed in search results dropdown",
        "Priority": "High"
    },
    {
        "Test Case ID": "TC_PL_018",
        "Module": "Patient Leads",
        "Sub-Module": "Role Access",
        "Scenario": "Sales Agent cannot delete leads",
        "Pre-conditions": "Logged in as user with 'Sales Agent' role",
        "Test Steps": "1. Open a lead 2. Look for 'Delete' button",
        "Expected Result": "Delete button is hidden or disabled. If API is hit directly, returns 403 Forbidden",
        "Priority": "High"
    },
    {
        "Test Case ID": "TC_PL_019",
        "Module": "Patient Leads",
        "Sub-Module": "Dashboard",
        "Scenario": "Verify Conversion Rate KPI updates accurately",
        "Pre-conditions": "Current conversion rate is X%",
        "Test Steps": "1. Convert 1 existing lead successfully 2. Refresh Dashboard",
        "Expected Result": "Conversion Rate KPI increases proportionally based on total leads",
        "Priority": "High"
    },
    {
        "Test Case ID": "TC_PL_020",
        "Module": "Patient Leads",
        "Sub-Module": "Communication",
        "Scenario": "Log incoming WhatsApp message from patient",
        "Pre-conditions": "WhatsApp integration active",
        "Test Steps": "1. Send message from patient's test WhatsApp number to Business Number",
        "Expected Result": "Message appears automatically in the CRM Lead Activity Timeline",
        "Priority": "High"
    }
]

df = pd.DataFrame(test_cases)
file_path = "Patient_Leads_Test_Cases.xlsx"

try:
    df.to_excel(file_path, index=False)
    print(f"Successfully generated {file_path}")
except Exception as e:
    print(f"Error generating excel: {e}")
