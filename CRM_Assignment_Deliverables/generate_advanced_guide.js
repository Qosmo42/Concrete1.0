
import { jsPDF } from 'jspdf';
import fs from 'fs';

const doc = new jsPDF();

// Branded Header
doc.setFillColor(13, 122, 110);
doc.rect(0, 0, 210, 45, 'F');
doc.setTextColor(255, 255, 255);
doc.setFontSize(24);
doc.setFont("helvetica", "bold");
doc.text("WaruWenJo CRM: Advanced Feature Guide", 20, 25);

doc.setFontSize(10);
doc.setFont("helvetica", "normal");
doc.text("Full Technical Breakdown & Automation Specifications", 20, 32);
doc.text("Version 2.0 - Finalized Quotation & Lead Modules", 20, 37);

const featureDetails = [
  { 
    stage: "Stage 1: Discovery", 
    features: [
      "• Discovery Requirements: Deep-text intake for patient medical goals.",
      "• Protocol Verification: Manual checklist enforcement for stage jumps."
    ]
  },
  { 
    stage: "Stage 2: Outreach", 
    features: [
      "• Welcome Email Engine: Branded HTML dispatch via Nodemailer.",
      "• PDF Attachment: Auto-generated Welcome Package with Ref ID.",
      "• Enquiry Tracking: Timestamped log of the first contact attempt."
    ]
  },
  { 
    stage: "Stage 3: Connected", 
    features: [
      "• 8-Step Journey Email: Complex HTML roadmap sent to patient inbox.",
      "• Interest Logic: Captures primary clinical interest for matching."
    ]
  },
  { 
    stage: "Stage 4: Requirement Captured", 
    features: [
      "• Medical Vault: Secure PDF upload for MRI/Scan reports.",
      "• Clinician Assignment: Dropdown mapping to In-House Doctors.",
      "• Doctor Notification: Automated clinical review request with reports."
    ]
  },
  { 
    stage: "Stage 5: Doctor Matched", 
    features: [
      "• Provider Selection: Dynamic Hospital/Surgeon selection from DB.",
      "• Clinical Review Report: Professional assessment PDF generation."
    ]
  },
  { 
    stage: "Stage 6: Negotiation (Finalized)", 
    features: [
      "• Quotation Builder: Itemized billing with Qty x Rate logic.",
      "• Grand Total Engine: Automated real-time financial calculations.",
      "• Financial Proposal PDF: Multi-column professional contract PDF.",
      "• Standalone Mailing: Dedicated 'Email Proposal' action button."
    ]
  },
  { 
    stage: "Stage 7: Appointment Scheduled", 
    features: [
      "• Slot Coordination: Sends options to both Surgeon and Patient.",
      "• Link Integration: Manual timing and Google Meet link management.",
      "• Official Confirmation: Final calendar/invite automation."
    ]
  },
  { 
    stage: "Stage 8: Converted", 
    features: [
      "• Surgery Scheduler: Logs admission and surgery dates.",
      "• Payment Link: Auto-generator for secure lead-specific payments."
    ]
  },
  { 
    stage: "Stage 9: Archived", 
    features: [
      "• Loss Analysis: Dedicated workspace for drop-off reason tracking.",
      "• Pipeline Cleaning: Automated 'Archived' status transition."
    ]
  }
];

let y = 65;
featureDetails.forEach(f => {
  if (y > 250) { doc.addPage(); y = 30; }
  
  doc.setTextColor(13, 122, 110);
  doc.setFontSize(14);
  doc.setFont("helvetica", "bold");
  doc.text(f.stage, 20, y);
  
  y += 8;
  doc.setTextColor(71, 85, 105);
  doc.setFontSize(10);
  doc.setFont("helvetica", "normal");
  
  f.features.forEach(feat => {
    doc.text(feat, 25, y);
    y += 6;
  });
  
  y += 10;
  doc.setDrawColor(241, 245, 249);
  doc.line(20, y-5, 190, y-5);
});

// Footer
doc.setFontSize(8);
doc.setTextColor(148, 163, 184);
doc.text("Proprietary Document: WaruWenJo CRM Implementation Team", 105, 285, { align: "center" });

const buffer = doc.output('arraybuffer');
fs.writeFileSync('CRM_Assignment_Deliverables/Advanced_Feature_Guide.pdf', Buffer.from(buffer));
console.log('Advanced PDF Generated Successfully!');
