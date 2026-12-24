hfrom pptx import Presentation
from pptx.util import Inches, Pt, Emu
from pptx.dml.color import RGBColor
from pptx.enum.text import PP_ALIGN
from pptx.util import Inches, Pt
import copy

prs = Presentation()
prs.slide_width  = Inches(13.33)
prs.slide_height = Inches(7.5)

TEAL   = RGBColor(0x00, 0x96, 0x88)
DARK   = RGBColor(0x1A, 0x1A, 0x2E)
WHITE  = RGBColor(0xFF, 0xFF, 0xFF)
LIGHT  = RGBColor(0xF0, 0xFD, 0xFA)
ACCENT = RGBColor(0x63, 0xB3, 0xED)
ROSE   = RGBColor(0xF5, 0x6E, 0x6E)
AMBER  = RGBColor(0xF5, 0xA6, 0x23)

blank = prs.slide_layouts[6]  # totally blank layout

def add_rect(slide, l, t, w, h, fill=None, line=None):
    shape = slide.shapes.add_shape(1, Inches(l), Inches(t), Inches(w), Inches(h))
    if fill:
        shape.fill.solid()
        shape.fill.fore_color.rgb = fill
    else:
        shape.fill.background()
    if line:
        shape.line.color.rgb = line
        shape.line.width = Pt(1)
    else:
        shape.line.fill.background()
    return shape

def add_text(slide, text, l, t, w, h, size=14, bold=False, color=WHITE, align=PP_ALIGN.LEFT, wrap=True):
    txb = slide.shapes.add_textbox(Inches(l), Inches(t), Inches(w), Inches(h))
    tf  = txb.text_frame
    tf.word_wrap = wrap
    p = tf.paragraphs[0]
    p.alignment = align
    run = p.add_run()
    run.text = text
    run.font.size  = Pt(size)
    run.font.bold  = bold
    run.font.color.rgb = color
    return txb

def bg(slide, color=DARK):
    add_rect(slide, 0, 0, 13.33, 7.5, fill=color)

# ─────────────────────────────────────────────
# SLIDE 1 — Title
# ─────────────────────────────────────────────
sl = prs.slides.add_slide(blank)
bg(sl)
add_rect(sl, 0, 0, 13.33, 0.08, fill=TEAL)
add_rect(sl, 0, 7.42, 13.33, 0.08, fill=TEAL)
add_rect(sl, 3.5, 1.5, 6.33, 4.5, fill=RGBColor(0x0D, 0x47, 0x56))
add_text(sl, "WaruWenJo CRM", 3.5, 1.7, 6.33, 0.8, size=14, color=ACCENT, align=PP_ALIGN.CENTER)
add_text(sl, "Patient Leads Lifecycle", 3.5, 2.3, 6.33, 1.0, size=28, bold=True, color=WHITE, align=PP_ALIGN.CENTER)
add_text(sl, "Enhancement Assignment", 3.5, 3.1, 6.33, 0.7, size=22, bold=True, color=TEAL, align=PP_ALIGN.CENTER)
add_text(sl, "Submitted by: Neha Sai Priya  |  April 2026", 3.5, 4.0, 6.33, 0.5, size=11, color=RGBColor(0xA0,0xAE,0xC0), align=PP_ALIGN.CENTER)
add_text(sl, "Parts 1–8  ·  Live CRM Implementation  ·  Test Cases Included", 3.5, 4.5, 6.33, 0.5, size=9, color=RGBColor(0x80,0x90,0xA0), align=PP_ALIGN.CENTER)

# ─────────────────────────────────────────────
# SLIDE 2 — Current Lead Flow (Part 1)
# ─────────────────────────────────────────────
sl = prs.slides.add_slide(blank)
bg(sl)
add_rect(sl, 0, 0, 13.33, 1.0, fill=RGBColor(0x0D, 0x47, 0x56))
add_text(sl, "Part 1: Current Patient Lead Flow", 0.3, 0.1, 9, 0.5, size=20, bold=True, color=WHITE)
add_text(sl, "Identifying bottlenecks in the existing 5-stage manual workflow", 0.3, 0.55, 9, 0.4, size=11, color=ACCENT)

sources = ["Website Form", "WhatsApp", "Email", "Referral", "Partner Agents"]
for i, s in enumerate(sources):
    x = 0.4 + i * 2.5
    add_rect(sl, x, 1.2, 2.1, 0.55, fill=RGBColor(0x0A, 0x3A, 0x4A))
    add_text(sl, s, x, 1.25, 2.1, 0.45, size=10, bold=True, color=TEAL, align=PP_ALIGN.CENTER)

add_text(sl, "LEAD SOURCES", 0.3, 1.1, 4, 0.3, size=8, color=RGBColor(0x60,0x80,0x80))

stages = [
    ("1 Discovery","1st Call","New"),
    ("2 Appraisal","In-House Dr","Contacted"),
    ("3 Financial","2nd Call","Qualified"),
    ("4 Clinical","Video Call","Qualified"),
    ("5 Conversion","3rd Call","Won"),
]
for i, (name, label, st) in enumerate(stages):
    x = 0.4 + i * 2.5
    add_rect(sl, x, 2.1, 2.2, 0.9, fill=TEAL if i==0 else RGBColor(0x0D,0x47,0x56))
    add_text(sl, name, x, 2.15, 2.2, 0.45, size=11, bold=True, color=WHITE, align=PP_ALIGN.CENTER)
    add_text(sl, label, x, 2.55, 2.2, 0.3, size=8, color=ACCENT, align=PP_ALIGN.CENTER)
    if i < 4:
        add_text(sl, "→", 2.5+i*2.5, 2.3, 0.4, 0.5, size=18, bold=True, color=TEAL, align=PP_ALIGN.CENTER)

add_text(sl, "CURRENT 5-STAGE PIPELINE", 0.3, 2.0, 4, 0.3, size=8, color=RGBColor(0x60,0x80,0x80))

bottlenecks = [
    ("⏱  SLA Delays", "No automated tracking. Leads sit in stages for days without alerts."),
    ("📋  Manual Everything", "Stage progression, follow-ups, doc requests all done by hand."),
    ("📵  Missed Follow-ups", "No reminder system. Relies on agent memory. High drop-off."),
    ("🔀  Communication Silos", "WhatsApp/emails not logged in CRM. Context is lost."),
    ("🏥  Manual Matching", "Doctors matched manually. No filters for budget/specialty/location."),
]
add_text(sl, "KEY BOTTLENECKS IDENTIFIED", 0.3, 3.2, 5, 0.3, size=8, bold=True, color=AMBER)
for i, (title, desc) in enumerate(bottlenecks):
    y = 3.55 + i * 0.65
    add_rect(sl, 0.3, y, 12.7, 0.55, fill=RGBColor(0x2D, 0x1A, 0x0A))
    add_text(sl, title, 0.4, y+0.04, 3, 0.45, size=10, bold=True, color=AMBER)
    add_text(sl, desc, 3.3, y+0.04, 9.5, 0.45, size=9, color=RGBColor(0xCC,0xCC,0xCC))

# ─────────────────────────────────────────────
# SLIDE 3 — 9-Stage Lifecycle (Part 2)
# ─────────────────────────────────────────────
sl = prs.slides.add_slide(blank)
bg(sl)
add_rect(sl, 0, 0, 13.33, 1.0, fill=RGBColor(0x0D, 0x47, 0x56))
add_text(sl, "Part 2: Multi-Stage Patient Lead Lifecycle", 0.3, 0.1, 10, 0.5, size=20, bold=True, color=WHITE)
add_text(sl, "Scalable 9-stage pipeline — implemented live in WaruWenJo CRM", 0.3, 0.55, 10, 0.4, size=11, color=ACCENT)

stages9 = [
    ("1","New Lead","Verify source & review requirements","System / Routing"),
    ("2","Contact Attempted","Log first call, send WhatsApp intro","Sales Agent"),
    ("3","Connected","Record medical interest, explain process","Sales Agent"),
    ("4","Requirement Captured","Request & verify medical records","Sales + Patient"),
    ("5","Doctor Matched","Review docs, suggest hospital & surgeon","In-House Doctor"),
    ("6","Appointment Scheduled","Schedule & confirm video consultation","Sales + Doctor"),
    ("7","Follow-up Pending","Send proposal, discuss travel & fees","Sales Agent"),
    ("8","Converted","Payment link, advance, convert to case","Operations Team"),
    ("9","Lost / Dropped","Log drop-off reason, archive lead","System"),
]
colors = [TEAL,TEAL,TEAL,TEAL,TEAL,TEAL,TEAL,RGBColor(0x2E,0x7D,0x32),ROSE]
for i, (num, name, tasks, role) in enumerate(stages9):
    col = i % 5
    row = i // 5
    x = 0.3 + col * 2.6
    y = 1.15 + row * 2.8
    add_rect(sl, x, y, 2.4, 2.5, fill=RGBColor(0x0D,0x2A,0x35))
    add_rect(sl, x, y, 2.4, 0.45, fill=colors[i])
    add_text(sl, f"{num}  {name}", x+0.05, y+0.04, 2.3, 0.38, size=9, bold=True, color=WHITE)
    add_text(sl, tasks, x+0.08, y+0.5, 2.2, 1.1, size=7.5, color=RGBColor(0xB0,0xD0,0xD0))
    add_text(sl, f"👤 {role}", x+0.08, y+1.65, 2.2, 0.5, size=7, color=ACCENT)

# ─────────────────────────────────────────────
# SLIDE 4 — Feature Enhancements (Part 3)
# ─────────────────────────────────────────────
sl = prs.slides.add_slide(blank)
bg(sl)
add_rect(sl, 0, 0, 13.33, 1.0, fill=RGBColor(0x0D, 0x47, 0x56))
add_text(sl, "Part 3: Feature Enhancements", 0.3, 0.1, 10, 0.5, size=20, bold=True, color=WHITE)
add_text(sl, "10 Features to increase efficiency and conversion rates", 0.3, 0.55, 10, 0.4, size=11, color=ACCENT)

features = [
    ("🤖","Auto Lead Assignment","Round-robin routing based on agent region & language — drops response from hours to minutes"),
    ("⏰","Smart Follow-up Reminders","Auto-creates task if lead idle for 24h — increases connection rate"),
    ("💬","Omnichannel Communication Log","WhatsApp/Email APIs log all chats on Lead Detail — full context for any agent"),
    ("🧠","AI Document Summarizer","LLM extracts vitals from uploaded PDFs — faster Doctor Matching"),
    ("🔥","Dynamic Lead Scoring","Hot/Warm/Cold scoring (+points for actions) — agents prioritize high-intent leads"),
    ("🔗","Patient Document Portal","Magic Link for patients to upload reports directly to CRM — secure & seamless"),
    ("🚨","SLA Breach Alerts","Color-codes leads red after 2h of inactivity — enforces accountability"),
    ("🏥","Intelligent Doctor Matcher","Auto-filters by illness tags & budget — rapid unbiased medical recommendations"),
    ("💳","Automated Payment Links","1-click Razorpay/Stripe link via SMS — frictionless payment experience"),
    ("📉","Drop-off Analysis Dashboard","Forced loss-reason selection feeds a live chart — drives strategic pricing decisions"),
]
for i, (icon, name, desc) in enumerate(features):
    col = i % 2
    row = i // 2
    x = 0.3 + col * 6.5
    y = 1.15 + row * 1.2
    add_rect(sl, x, y, 6.2, 1.05, fill=RGBColor(0x0D,0x2A,0x35))
    add_text(sl, f"{icon}  {name}", x+0.12, y+0.08, 5.8, 0.4, size=11, bold=True, color=TEAL)
    add_text(sl, desc, x+0.12, y+0.45, 5.8, 0.5, size=8.5, color=RGBColor(0xCC,0xCC,0xCC))

# ─────────────────────────────────────────────
# SLIDE 5 — Automation & Intelligence (Part 4)
# ─────────────────────────────────────────────
sl = prs.slides.add_slide(blank)
bg(sl)
add_rect(sl, 0, 0, 13.33, 1.0, fill=RGBColor(0x0D, 0x47, 0x56))
add_text(sl, "Part 4: Automation & Intelligence", 0.3, 0.1, 10, 0.5, size=20, bold=True, color=WHITE)
add_text(sl, "8 automation rules with trigger → condition → action logic", 0.3, 0.55, 10, 0.4, size=11, color=ACCENT)

rules = [
    ("Auto-Assignment by Geography", "Lead Created", "Country = Oman / UAE", "Assign → Middle-East Sales Team"),
    ("First Contact SLA Enforcement", "Stage = New Lead", "Time Elapsed > 15 min", "Alert → Sales Manager (Slack/Email)"),
    ("Welcome WhatsApp Automation", "Lead Created", "Always", "Send WhatsApp Template + Upload Link"),
    ("Stale Lead Nudge", "Stage = Connected", "Last Activity > 3 Days", "Create High-Priority Task for Owner"),
    ("Document Upload Trigger", "Patient Uploads File", "Via Magic Link", "Score +20, Notify In-House Doctor"),
    ("Consultation Reminder", "Appointment Scheduled", "< 24 Hours to Meeting", "WhatsApp/Email Reminder to Both Parties"),
    ("Auto-Conversion on Payment", "Payment Gateway", "Status = 'Success'", "Stage → Converted + Create Medical Case"),
    ("Lost Lead Nurture", "Stage Changes", "Stage = Lost / Dropped", "Add Email to Monthly Newsletter Audience"),
]
add_text(sl, "TRIGGER", 0.3, 1.05, 2.5, 0.3, size=8, bold=True, color=AMBER)
add_text(sl, "CONDITION", 2.85, 1.05, 2.5, 0.3, size=8, bold=True, color=AMBER)
add_text(sl, "ACTION", 5.4, 1.05, 7.5, 0.3, size=8, bold=True, color=AMBER)
for i, (name, trig, cond, action) in enumerate(rules):
    y = 1.35 + i * 0.74
    add_rect(sl, 0.3, y, 12.7, 0.65, fill=RGBColor(0x0D,0x2A,0x35))
    add_text(sl, name, 0.4, y+0.04, 2.3, 0.55, size=8, bold=True, color=WHITE)
    add_text(sl, trig, 2.75, y+0.04, 2.5, 0.55, size=8, color=TEAL)
    add_text(sl, cond, 5.3, y+0.04, 2.8, 0.55, size=8, color=ACCENT)
    add_text(sl, action, 8.15, y+0.04, 4.7, 0.55, size=8, color=RGBColor(0xB0,0xD4,0xB0))

# ─────────────────────────────────────────────
# SLIDE 6 — Dashboard KPIs (Part 5)
# ─────────────────────────────────────────────
sl = prs.slides.add_slide(blank)
bg(sl)
add_rect(sl, 0, 0, 13.33, 1.0, fill=RGBColor(0x0D, 0x47, 0x56))
add_text(sl, "Part 5: Dashboard & Reporting", 0.3, 0.1, 10, 0.5, size=20, bold=True, color=WHITE)
add_text(sl, "Live KPI dashboard integrated into WaruWenJo CRM Patient Leads page", 0.3, 0.55, 10, 0.4, size=11, color=ACCENT)

kpis = [("📋 Total Leads","44","All time"), ("📈 Conversion Rate","18.2%","Won/Total"), ("⏱ Avg Response","4.2 min","1st contact"), ("❌ Drop-offs","12","Lost/Archived")]
kpi_colors = [TEAL, RGBColor(0x2E,0x7D,0x32), RGBColor(0x15,0x65,0xC0), ROSE]
for i, (label, val, sub) in enumerate(kpis):
    x = 0.3 + i * 3.2
    add_rect(sl, x, 1.15, 2.9, 1.3, fill=RGBColor(0x0D,0x2A,0x35))
    add_rect(sl, x, 1.15, 2.9, 0.12, fill=kpi_colors[i])
    add_text(sl, label, x+0.1, 1.3, 2.7, 0.4, size=9, color=RGBColor(0xA0,0xC0,0xC0))
    add_text(sl, val, x+0.1, 1.65, 2.7, 0.55, size=26, bold=True, color=WHITE)
    add_text(sl, sub, x+0.1, 2.2, 2.7, 0.2, size=8, color=ACCENT)

funnel = [("New Lead",44),("Contact Attempted",38),("Connected",30),("Req. Captured",25),("Doctor Matched",20),("Appt. Scheduled",15),("Follow-up",12),("Converted",8),("Lost",12)]
add_text(sl, "CONVERSION FUNNEL BY STAGE", 0.3, 2.65, 6, 0.3, size=8, bold=True, color=AMBER)
for i, (name, val) in enumerate(funnel):
    y = 2.95 + i * 0.47
    bar_w = (val / 44) * 6.5
    add_rect(sl, 0.3, y, 6.5, 0.38, fill=RGBColor(0x0D,0x2A,0x35))
    add_rect(sl, 0.3, y, bar_w, 0.38, fill=TEAL if i < 8 else ROSE)
    add_text(sl, name, 0.35, y+0.04, 2.5, 0.3, size=7.5, color=WHITE)
    add_text(sl, str(val), 0.3+bar_w-0.3 if bar_w > 1 else 1.5, y+0.04, 0.5, 0.3, size=8, bold=True, color=WHITE)

drop_reasons = [("Price Too High","35%",ROSE),("Chose Competitor","25%",AMBER),("Unresponsive","25%",ACCENT),("Visa/Other","15%",TEAL)]
add_text(sl, "DROP-OFF ANALYSIS", 7.3, 2.65, 5, 0.3, size=8, bold=True, color=AMBER)
for i, (reason, pct, col) in enumerate(drop_reasons):
    y = 2.95 + i * 1.05
    add_rect(sl, 7.3, y, 5.7, 0.9, fill=RGBColor(0x0D,0x2A,0x35))
    add_rect(sl, 7.3, y, 0.2, 0.9, fill=col)
    add_text(sl, reason, 7.6, y+0.08, 3.5, 0.35, size=10, bold=True, color=WHITE)
    add_text(sl, pct, 11.5, y+0.1, 1.2, 0.5, size=18, bold=True, color=col, align=PP_ALIGN.RIGHT)

# ─────────────────────────────────────────────
# SLIDE 7 — Lead Detail Page (Part 6)
# ─────────────────────────────────────────────
sl = prs.slides.add_slide(blank)
bg(sl)
add_rect(sl, 0, 0, 13.33, 1.0, fill=RGBColor(0x0D, 0x47, 0x56))
add_text(sl, "Part 6: Redesigned Lead Detail Page", 0.3, 0.1, 10, 0.5, size=20, bold=True, color=WHITE)
add_text(sl, "Fully implemented in WaruWenJo CRM — 9-stage stepper + workspace + timeline", 0.3, 0.55, 10, 0.4, size=11, color=ACCENT)

sections = [
    ("👤  Patient Header","Name, Enquiry #, Received Date, Urgency Badge, Avatar"),
    ("📊  9-Stage Stepper","Scrollable horizontal progress timeline. Teal = complete, Active = highlighted"),
    ("✅  Primary Checklist","Stage-locked task items. Must complete ALL before advancing"),
    ("🖥  Stage Workspace","Dynamic form per stage: clinical notes, hospital picker, payment tools"),
    ("📎  Document Management","Patient reports grid + 'Request Upload' magic link button"),
    ("👷  Assigned Agent","Auto-assigned Lead Owner card with name and avatar"),
    ("📝  Activity Timeline","Chronological log: stage changes, WhatsApp events, uploads, calls"),
]
for i, (title, desc) in enumerate(sections):
    y = 1.15 + i * 0.84
    add_rect(sl, 0.3, y, 12.7, 0.75, fill=RGBColor(0x0D,0x2A,0x35))
    add_text(sl, title, 0.4, y+0.07, 4.5, 0.55, size=11, bold=True, color=TEAL)
    add_text(sl, desc, 4.8, y+0.07, 8.1, 0.55, size=9.5, color=RGBColor(0xCC,0xCC,0xCC))

# ─────────────────────────────────────────────
# SLIDE 8 — Conversion Optimization (Part 8)
# ─────────────────────────────────────────────
sl = prs.slides.add_slide(blank)
bg(sl)
add_rect(sl, 0, 0, 13.33, 1.0, fill=RGBColor(0x0D, 0x47, 0x56))
add_text(sl, "Part 8: Conversion Optimization Ideas", 0.3, 0.1, 10, 0.5, size=20, bold=True, color=WHITE)
add_text(sl, "8 high-impact strategies to increase lead-to-conversion rate", 0.3, 0.55, 10, 0.4, size=11, color=ACCENT)

ideas = [
    ("⚡ Sub-5 Min Response","Auto-dialer on new leads. Studies show 10x drop in conversion if first contact > 5 min."),
    ("🎥 Video Testimonials","Auto-email similar patient success stories during Financial stage to build trust."),
    ("📱 Multi-Channel Persistence","Email unopened for 24h? Auto-trigger WhatsApp instead. No lead goes silent."),
    ("💰 Tiered Pricing","Present Standard / Premium / VIP packages. Increases perceived value."),
    ("🛎 Concierge Pre-Selling","Emphasize Visa, Airport Pickup, Translation early. Differentiates from competitors."),
    ("👨‍⚕️ Doctor Video Intro","Pre-recorded surgeon introduction video builds patient confidence in choice."),
    ("💳 Easy EMI / Financing","Partner with healthcare finance companies. Removes immediate cost barrier."),
    ("🏅 Trust Badges","Display JCI / ISO accreditations in all automated communications."),
]
for i, (title, desc) in enumerate(ideas):
    col = i % 2
    row = i // 2
    x = 0.3 + col * 6.5
    y = 1.15 + row * 1.55
    add_rect(sl, x, y, 6.2, 1.4, fill=RGBColor(0x0D,0x2A,0x35))
    add_rect(sl, x, y, 6.2, 0.12, fill=TEAL)
    add_text(sl, title, x+0.12, y+0.18, 5.8, 0.45, size=12, bold=True, color=WHITE)
    add_text(sl, desc, x+0.12, y+0.6, 5.8, 0.65, size=8.5, color=RGBColor(0xBB,0xCC,0xCC))

# ─────────────────────────────────────────────
# SLIDE 9 — Thank You
# ─────────────────────────────────────────────
sl = prs.slides.add_slide(blank)
bg(sl)
add_rect(sl, 0, 0, 13.33, 0.08, fill=TEAL)
add_rect(sl, 0, 7.42, 13.33, 0.08, fill=TEAL)
add_rect(sl, 3.5, 1.8, 6.33, 3.8, fill=RGBColor(0x0D, 0x47, 0x56))
add_text(sl, "Thank You", 3.5, 2.1, 6.33, 1.0, size=36, bold=True, color=WHITE, align=PP_ALIGN.CENTER)
add_text(sl, "WaruWenJo CRM  —  Patient Leads Lifecycle Enhancement", 3.5, 3.0, 6.33, 0.6, size=11, color=ACCENT, align=PP_ALIGN.CENTER)
deliverables = "Parts 1–8 Complete  ·  9-Stage Live Implementation  ·  Test Cases (Excel)  ·  Flow Diagrams"
add_text(sl, deliverables, 3.5, 3.6, 6.33, 0.5, size=9, color=RGBColor(0x80,0x90,0xA0), align=PP_ALIGN.CENTER)
add_text(sl, "Neha Sai Priya  |  nehasp0804@gmail.com", 3.5, 4.4, 6.33, 0.4, size=10, color=TEAL, align=PP_ALIGN.CENTER)

out = r"CRM_Assignment_Deliverables\WaruWenJo_Patient_Leads_Presentation.pptx"
prs.save(out)
print(f"PPT saved: {out}")
