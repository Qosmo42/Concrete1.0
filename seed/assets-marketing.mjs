// Acceptance-scenario materials, marketing side: one campaign and its coordinated asset family, plus the industrial presentation.
const D = '2026-12-17T23:30:00Z';
const sec = (key, value) => ({ key, value: value.trim().replace(/\n[ \t]+/g, '\n') });
const base = { origin: 'authored', owner: 'Studio build', createdAt: D, updatedAt: D, version: 1, reviewRequested: true };
const CMP = 'CMP-0001';
const famRefs = ['KB-ID-05', 'KB-ID-02', 'KB-ID-04', 'KB-PER-02', 'KB-IND-06', 'KB-PSY-02', 'KB-PSY-08', 'KB-BND-02', 'KB-BND-06', 'KB-RULE-01', 'KB-PROC-03'];
const famClaims = [['Free inspection with a detailed report and recommended next steps', 'KB-ID-05', 'PUBLIC'], ['Based in Palatine, Illinois; serves Illinois', 'KB-ID-02', 'PUBLIC'], ['Roof lifecycle and deferral mechanisms', 'KB-IND-06', 'GENERAL: industry knowledge, not a Supreme statistic']];

export const CAMPAIGNS = [
  { id: CMP, name: 'Pick the Date', objective: 'Inspection requests from commercial owners nearing a replacement decision', audience: 'commercial_owner', service: 'replacement', status: 'draft', createdAt: D, updatedAt: D, owner: 'Studio build',
    strategyAssetId: 'AST-0003', note: 'Not launched. No audience list exists in the Studio. Distribution needs approval, a suppression-checked audience from the CRM and an authorised sending integration.' },
];

export const MARKETING_ASSETS = [
  { ...base, id: 'AST-0003', type: 'campaign', variant: 'Roof replacement', title: 'Campaign strategy: Pick the Date (owners nearing a replacement decision)',
    audience: 'commercial_owner', service: 'replacement', channel: 'multi', campaignId: CMP, tags: ['scenario-2', 'scenario-5', 'campaign', 'replacement'],
    memorable: 'Every roof gets replaced on a date. The only open question is who picks it.',
    kbRefs: [...famRefs, 'KB-PER-01', 'KB-PER-07', 'KB-BND-04', 'KB-VOICE-01', 'KB-VOICE-07', 'KB-DEC-01', 'KB-DEC-03', 'KB-DEC-06'], claimsUsed: famClaims,
    sections: [
      sec('objective', `Inspection requests from owners of commercial buildings in Illinois whose roofs are old enough that replacement is a live question. The measurable action is one thing: a request for a free inspection of a named building. Not brand awareness, not quote requests.`),
      sec('audience', `Primary: the commercial owner or landlord who pays for the roof (KB-PER-02). Secondary: the property manager or asset manager who prepares the recommendation. Roofs with a property-record age of roughly ten years or more. Proposed segment; the actual customer book has not been reviewed.`),
      sec('problem', `They know the roof is ageing and do not know where it stands. The only people offering to tell them are contractors who profit from replacing it, so every opinion arrives with a proposal attached. Without a neutral record they either defer blind or replace early.`),
      sec('insight', `Interpretation, not research: for this buyer the fear is not the cost of a roof. It is being told they need one by someone they cannot check. General industry knowledge (KB-IND-06): deferral costs come from wet insulation, interior damage, tenant disruption and losing control of timing, not from the membrane itself. No market sizing or competitor data has been gathered for this campaign; Research Intelligence holds none yet.`),
      sec('positioning', `Supreme Roofing is the contractor that hands you the evidence first. The inspection report is useful even if you never hire us, and it can be read against anyone's proposal, including ours.`),
      sec('core_message', `Know where your roof stands, in writing, so the replacement date is one you choose.`),
      sec('concept', `
        A. PICK THE DATE (lead concept). Angle: control and capital timing. Every roof is replaced on a date; the owner or the roof picks it. Why it may resonate: reframes an expense as a scheduling decision, which is how owners already think about capital. Risk: can slide into threat if the "roof picks it" half is overplayed; keep it to one line.

        B. READ IT AGAINST OURS. Angle: trust through checkable evidence. A condition report with photographs that you can hold next to any proposal, ours included. Why it may resonate: speaks directly to distrust of the contractor's opinion. Risk: invites comparison shopping; acceptable, because the report is the differentiator.

        C. WHAT "NOT YET" LOOKS LIKE. Angle: education. Show what a roof with service left looks like beside one at the decision point, and name the three paths: maintain, restore, replace. Why it may resonate: owners rarely see their own roof. Risk: needs real photographs with permission; none are in the image library yet, so this concept waits.

        Selected: A for headlines, B as the reason to believe. C is held until approved photography exists.`),
      sec('headlines', `
        - Every roof gets replaced on a date. Who picks yours?
        - Your roof has a replacement date. You could be the one who sets it.
        - Before the next proposal, read your own roof.
        - Replace it on your schedule. Start by knowing where it stands.
        - A roof report you can hold against anyone's proposal. Including ours.`),
      sec('copy', `There are two ways a commercial roof gets replaced: on a date the owner planned for, or on the date it stopped keeping water out. The difference is usually one document, written a few years earlier, that said where the roof stood. We write that document. An inspector measures and photographs your roof, the findings are reviewed, and you receive a report with recommended next steps. It is free. If it says the roof needs nothing, you have that in writing.`),
      sec('visual', `Proposed direction (KB-BRAND-04). A wall calendar page, drawn in line, with one date circled in brand red. No roof photographs until approved images exist. White ground, ink type, one red band. Headline large and regular weight; label "COMMERCIAL ROOF INSPECTION" in letter-spaced capitals.`),
      sec('cta', `Request a free inspection for one building. One form, one address, no meeting required.`),
      sec('channels', `
        - Direct mail postcard to owners of record: the physical piece carries the calendar idea best. Requires a suppression-checked list from the CRM.
        - Email, three-part sequence, to contacts with a lawful basis to be emailed. Not to cold lists.
        - Instagram, TikTok and YouTube organic posts: reaches property managers and owners where Supreme actually publishes.
        - Phone follow-up by setters to the mailed segment, using the campaign script.
        - Landing page as the single destination for all of the above.
        - Meeting presentation for owners who request a conversation instead of an inspection.`),
      sec('assets', `
        - AST-0004 Landing page
        - AST-0005 Email sequence, three emails
        - AST-0006 Instagram, TikTok and YouTube posts, three
        - AST-0007 Postcard, 6 x 9 in
        - AST-0008 Phone script, owner outreach
        - AST-0009 Owner meeting presentation, seven slides`),
      sec('followup', `
        - Inspection requested: the setter-queue process takes over (one request, access details, window).
        - Report delivered: the post-inspection route is a management decision; this campaign does not script it.
        - No response to mail and email: one phone attempt per contact from the setter queue, then the contact returns to its normal lifecycle. No further campaign touches until the cooldown policy is approved (KB-DEC-06).
        - Any opt-out or do-not-contact: removed from every remaining touch at once.`),
      sec('metrics', `
        - Pieces approved, pieces distributed, by channel (from Studio records).
        - Inspection requests attributed to the campaign reference on the lead source (from the CRM; not connected yet).
        - Inspections completed; reports delivered; retail quote requests. Counted separately, never merged.
        - Cost per inspection request, once spend is recorded.
        - No targets are set: there is no baseline. The first run establishes one.`),
      sec('compliance', `
        - No warranty, price, timing, certification or track-record claims anywhere in the family.
        - Geography limited to Illinois, as published. No location pages.
        - No storm language in this campaign. Roof age only.
        - Insurance is not mentioned. If a recipient raises it, staff use the approved Roofing and Adjusting language.
        - Mail and email audiences must come from the CRM with suppression applied at list build and again at send.
        - Brand sign-off (D04) is pending; print proofs need the brand owner.
        - Nothing in this campaign is live. Approval of the creative is not approval to distribute.`),
    ] },

  { ...base, id: 'AST-0004', type: 'landing', variant: 'Landing page', title: 'Landing page: Pick the Date',
    audience: 'commercial_owner', service: 'replacement', channel: 'web', campaignId: CMP, tags: ['scenario-5', 'landing'],
    memorable: 'The form asks for one address and how to get on the roof, and says in a sentence what happens after you press the button.',
    kbRefs: [...famRefs, 'KB-PROC-02', 'KB-VOICE-01'], claimsUsed: [...famClaims, ['Fully Licensed & Insured, License# 104.018326', 'KB-ID-04', 'PUBLIC']],
    sections: [
      sec('purpose', `Single destination for the campaign. Reader: an owner who has just seen the postcard, an email or a post and wants to know what they would be agreeing to. Intent: "commercial roof inspection" and "should I replace my commercial roof". One action: request an inspection for one building.`),
      sec('hero', `
        Headline: Every roof gets replaced on a date. Who picks yours?
        Subhead: A free inspection and a written report on where your roof stands today. Read it, file it, and decide on your own schedule.
        Button: Request an inspection`),
      sec('sections', `
        WHAT YOU GET
        A report on one roof: its size and type, the condition of the surface, flashings, drains and gutters, and photographs of what the inspector saw. Signs of weather are recorded separately from ordinary ageing. It ends with recommended next steps, which can be "nothing yet".

        WHAT IT IS NOT
        Not a quote. Not a sales appointment. Not an insurance assessment. If you want a price for any work the report recommends, you ask for one afterwards.

        HOW IT WORKS
        1. Tell us the address and how to reach the roof.
        2. The inspector visits. No one needs to meet him unless you would like to set a time.
        3. The findings are reviewed and the report is sent to you.

        WHY OWNERS ASK FOR ONE
        A roof that is replaced on a planned date costs what a roof costs. One that is replaced after it fails also costs whatever was underneath it, and happens on a week nobody chose. The report is how you tell which roof you have.

        WHO WE ARE
        Supreme Roofing is a commercial and industrial roofing contractor based in Palatine, Illinois. Fully Licensed & Insured. License# 104.018326.`),
      sec('form', `
        - Building address (required): the inspection is for one roof.
        - Your name and role (required): so the report goes to the right person.
        - Email or phone, your choice (one required): how you want to hear back.
        - How do we reach the roof? (optional): hatch, ladder, key, contact on site.
        - Would you like to set a time, or is any weekday fine? (choice)
        Under the button: "We will contact you to confirm access. We do not share your details, and you can ask us to stop contacting you at any time."`),
      sec('cta', `
        - Primary: Request an inspection
        - Secondary, bottom of page: Prefer to talk first? Ask for a call.`),
      sec('seo_meta', `Title: Free Commercial Roof Inspection and Report | Supreme Roofing, Palatine IL\nDescription: A free inspection and written condition report for your commercial roof in Illinois. Know where it stands before you decide to repair or replace.`),
    ] },

  { ...base, id: 'AST-0005', type: 'email', variant: 'Sequence (3 emails)', title: 'Email sequence: Pick the Date (three emails)',
    audience: 'commercial_owner', service: 'replacement', channel: 'email', campaignId: CMP, tags: ['scenario-5', 'email', 'sequence'],
    memorable: 'Email two is four sentences and one of them is "If the answer is nothing, the report says nothing."',
    kbRefs: [...famRefs, 'KB-BND-04', 'KB-VOICE-01'], claimsUsed: famClaims,
    sections: [
      sec('purpose', `Owners and asset managers who can lawfully be emailed and who pass the CRM suppression check at send time. Three short emails over about two weeks; each stands alone. One action: reply or use the link to request an inspection.`),
      sec('subject_options', `
        - Email 1: The date your roof gets replaced
        - Email 1, alternate: A question about [street address]
        - Email 2: What the report says when the answer is "nothing"
        - Email 3: Last note about the roof at [street address]`),
      sec('preview', `Email 1: It will be a date you picked, or one you didn't.`),
      sec('body', `
        EMAIL 1

        [First name],

        The roof at [street address] will be replaced on some date. Either you will have chosen it, or the roof will.

        The difference is usually knowing, a few years ahead, where the roof stands. We do that as a free inspection: an inspector measures and photographs the roof, and you get a written report with recommended next steps.

        No meeting is needed. If you would like one for [street address], reply with how we can get onto the roof.

        [Rep name]
        Supreme Roofing, Palatine, Illinois

        To stop receiving these emails, reply "stop".

        ---
        EMAIL 2 (about five days later, only if no reply)

        [First name],

        One thing people ask about the inspection: what if the roof is fine?

        Then the report says so, with photographs, and you file it. If the answer is nothing, the report says nothing. It is yours either way, and it is useful to have the next time someone hands you a proposal.

        Would it be worth doing for [street address]?

        [Rep name]

        To stop receiving these emails, reply "stop".

        ---
        EMAIL 3 (about a week after email 2, only if no reply)

        [First name],

        This is my last note about the roof at [street address]. If the timing is wrong, no reply is needed and I will leave it there.

        If it would be useful later, the inspection stays free: supremeroofingus.com/contact

        [Rep name]

        To stop receiving these emails, reply "stop".`),
      sec('cta', `Reply with roof access details, or use the landing page link. One action per email.`),
      sec('followup_note', `Stop the sequence on any reply, any opt-out and any do-not-contact mark. After email 3 there are no further campaign emails. Intervals are suggestions; the approved cadence is an open decision (KB-DEC-06). The Studio does not send: these go out only through an approved, consent-aware sending tool.`),
    ] },

  { ...base, id: 'AST-0006', type: 'social', variant: 'Instagram carousel', title: 'Instagram · TikTok · YouTube: Pick the Date (three posts)',
    audience: 'commercial_owner', service: 'replacement', channel: 'social', campaignId: CMP, tags: ['scenario-5', 'instagram', 'tiktok', 'youtube', 'social'],
    memorable: 'Post two teaches something usable with no offer in it: where to stand on your own roof and what to look at.',
    kbRefs: [...famRefs, 'KB-IND-01', 'KB-IND-07', 'KB-VOICE-06'], claimsUsed: famClaims,
    sections: [
      sec('purpose', `Instagram, TikTok and YouTube organic. Readers: owners, asset managers and property managers of commercial buildings. Each post makes one point a reader could repeat in a meeting. Only the third carries the offer.`),
      sec('posts', `
        POST 1

        Commercial roofs get replaced in one of two ways.

        On a date the owner put in a capital plan.
        Or on the date the roof stopped doing its job.

        Same roof. Same square footage. Very different month.

        What separates the two is rarely money. It is whether anyone wrote down, a few years earlier, what condition the roof was in.

        ---
        POST 2

        If you own or manage a low-slope roof and have ten minutes up there, skip the big open areas. Look at the edges of things:

        Where the membrane turns up a wall.
        Around every pipe, curb and unit.
        At the drains.
        Anywhere another trade has worked since the roof went on.

        That is where most leaks begin. The field of a roof is usually the last part to go.

        (General roofing knowledge, not a diagnosis of your building.)

        ---
        POST 3

        We inspect commercial roofs in Illinois for free and write up what we find: measurements, photographs, what looks like age, what looks like weather, and what we would do next. Sometimes that is nothing.

        The report is yours whether or not you ever call us again. Keep it next to whatever proposal arrives later.

        One building, one address: supremeroofingus.com/contact`),
      sec('visual_direction', `Post 1: the line-drawn calendar page with one date circled in brand red. Post 2: a simple line diagram of a roof edge and a pipe penetration, labelled; mark it "illustration". Post 3: text only, or the calendar again. No photographs until the image library holds approved ones.`),
      sec('cta', `Post 3 only: request an inspection for one building.`),
    ] },

  { ...base, id: 'AST-0007', type: 'directmail', variant: 'Postcard', title: 'Postcard: Pick the Date (6 x 9 in)',
    audience: 'commercial_owner', service: 'replacement', channel: 'print', campaignId: CMP, tags: ['scenario-5', 'postcard', 'print', 'visual'],
    memorable: 'The front is a calendar with one red circle and seven words.',
    kbRefs: [...famRefs, 'KB-BRAND-01', 'KB-BRAND-04', 'KB-VOICE-07'], claimsUsed: [...famClaims, ['Fully Licensed & Insured, License# 104.018326', 'KB-ID-04', 'PUBLIC']],
    sections: [
      sec('purpose', `Owners of record of commercial buildings with older roofs. Arrives cold, competes with the rest of the mail for three seconds. Job: be kept long enough to reach the desk, then send one building to the landing page.`),
      sec('format_spec', `6 x 9 in, two sides, uncoated heavy stock, full bleed. Front: one image, one line. Back: left two thirds copy, right third address panel to postal specification. Print proof needs brand owner sign-off (D04).`),
      sec('front', `
        Headline: Every roof gets replaced on a date.
        Second line: Who picks yours?`),
      sec('back', `
        Label: COMMERCIAL ROOF INSPECTION
        Body: A free inspection and a written report on where the roof at your building stands today. Measurements, photographs and recommended next steps, which may be none. Keep it in the file and replace the roof on your own schedule.
        Evidence line: Supreme Roofing · Palatine, Illinois · Fully Licensed & Insured · License# 104.018326`),
      sec('cta_tracking', `Call to action: Request an inspection for one building at supremeroofingus.com/[campaign path]. Measured by visits and form submissions on the campaign path and by the campaign reference on the lead source. A unique path per mailing wave allows waves to be compared. The path and any QR code are created only when the campaign is approved for distribution.`),
    ] },

  { ...base, id: 'AST-0008', type: 'script', variant: 'Commercial property outreach', title: 'Phone script: Pick the Date follow-up to owners',
    audience: 'commercial_owner', service: 'replacement', channel: 'phone', campaignId: CMP, tags: ['scenario-5', 'script', 'owner'],
    memorable: 'The rep asks whether the owner has a number written down for the roof, and waits.',
    kbRefs: [...famRefs, 'KB-PROC-01', 'KB-PROC-02', 'KB-PROC-06', 'KB-PSY-05', 'KB-VOICE-05', 'KB-OBJ-05', 'KB-OBJ-09'], claimsUsed: famClaims,
    sections: [
      sec('objective', `Permission for one free inspection at one building, from an owner who was mailed the postcard.`),
      sec('target', `The owner or the person who signs for capital work. Thinks in budgets and timing. Short on patience for contractors; long on interest in anything that helps plan.`),
      sec('situation', `They were sent the postcard. Assume they did not read it. The call must stand on its own.`),
      sec('opening', `
        REP: [Name]? [Rep] at Supreme Roofing in Palatine. I'm calling about the building at [street address]. You're the owner there, is that right?
        CUSTOMER: I am. What do you need?`),
      sec('reason', `
        REP: One question, then I'll explain why I'm asking. Is the roof on that building in your capital plan with a year next to it?
        NOTE: Wait. Most answers are "no", "sort of", or "why?". All three work.`),
      sec('value', `
        CUSTOMER: Not really. It's not leaking.
        REP: That's most roofs its age. The reason I ask: we do a free inspection and write up where the roof stands, with photos. It's there to help you decide when, so the date ends up being one you picked.`),
      sec('development', `
        CUSTOMER: And then you tell me I need a new roof.
        REP: If that's what's up there, the report will show you why and you can check it. If it isn't, the report says that instead. Either way you hold the pictures.`),
      sec('discovery', `
        - "Do you know roughly when it was last replaced?" Why: corrects our record.
        - "Is there a manager on site, or do you handle the building yourself?" Why: access and who receives the report.`),
      sec('experience', `
        REP: The inspector measures the roof and photographs the surface, the edges, the drains and the equipment. It's written up, reviewed, and sent to you with what we'd recommend. Nobody has to meet him.`),
      sec('objections', `
        CUSTOMER: What does it cost?
        REP: The inspection and report are free. I can't price roof work from a phone call and wouldn't try; that comes later and only if you ask.
        CUSTOMER: We're fine for now.
        REP: You may well be. Would it be worth having that in writing?`),
      sec('next_step', `
        REP: Shall I put [street address] down? He can come when he's nearby, or we can set a time if you'd like someone there.`),
      sec('branches', `
        NOTE: If they mention the postcard, do not recite it. Say: "That's the one. This is the inspection it mentions."
        NOTE: If a manager handles the building, ask for the manager by role, record the owner's permission in the note, and call the manager with the property-management script.`),
      sec('exit', `
        REP: Understood. I'll note it. Thanks for your time, [Name].`),
      sec('do_not_say', `
        - NEVER: prices or ranges; "before it fails"; storm or insurance; report turnaround; warranty; "years left" as a number.`),
      sec('crm', `
        - One outcome: yes_inspection (window, access, site contact), callback with time, not_interested with their reason, do_not_contact, wrong_number, voicemail, no_answer.
        - Correct the roof date in the note if they gave one.`),
    ] },

  { ...base, id: 'AST-0009', type: 'presentation', variant: 'Commercial property owners', title: 'Owner meeting presentation: Pick the Date (seven slides)',
    audience: 'commercial_owner', service: 'replacement', channel: 'meeting', campaignId: CMP, tags: ['scenario-5', 'presentation', 'owner'],
    memorable: 'Slide 4 has three columns and no prices; the owner fills in the last column out loud.',
    kbRefs: [...famRefs, 'KB-IND-05', 'KB-PROC-05', 'KB-VOICE-01'], claimsUsed: famClaims,
    sections: [
      sec('narrative_arc', `Your roof will be replaced on a date. Owners who choose that date have one thing the others do not: a record of where the roof stood. Here is what that record contains and the three paths it points to. The next step is an inspection of one building, and it is free.`),
      sec('slides', `
        ## 1. Who picks the date?
        - [Building name or address]
        - Prepared for [Name], [Role]
        NOTES: Open with the question on the slide and let them answer it. Do not introduce the company yet.

        ## 2. Two ways a roof gets replaced
        - On a date in the capital plan
        - On the date it stopped keeping water out
        - Same roof, different month
        NOTES: Ask which of these the last roof they replaced was. Their story is better than any example we could bring, and we have no verified project example to show.

        ## 3. What separates them
        - A dated record of condition
        - Written a few years before the decision
        - By someone who went up and looked
        NOTES: This is the reframe. The decision is not repair or replace. It is whether they are choosing.

        ## 4. Three paths, and what decides between them
        - Maintain: sound roof, details need attention
        - Restore: dry and sound, surface near the end
        - Replace: wet, failing, or beyond repair
        NOTES: Which path applies is an inspection finding, not a preference. General industry knowledge; say so. No prices on this slide. Ask what each path would mean for their hold period.

        ## 5. What deferral actually costs
        - Wet insulation turns a recover into a tear-off
        - Interior damage and tenant disruption
        - The date stops being yours
        NOTES: Mechanisms only, stated once. No dollar figures, no percentages; we have none that are verified. Do not dwell.

        ## 6. What our inspection gives you
        - Roof size, type and condition, measured
        - Photographs of what the inspector saw
        - Weather indicators kept apart from wear
        - Recommended next steps, including none
        NOTES: It is free and they keep the report. It can be read against any proposal, ours included. Do not promise a delivery day.

        ## 7. Next step
        - One building: [address]
        - Tell us how to reach the roof
        - No meeting needed, or set a time
        NOTES: Ask for the one building. If they want pricing now, explain that estimating follows the report and only if they ask.`),
      sec('speaker_prep', `
        - Confirm who signs for capital work and whether a manager controls access.
        - Check the lead record: roof date and its basis, any prior contact, any do-not-contact mark.
        - Bring nothing that is not in the proof register. There are no approved project photos or customer names yet.
        - Know the approved Roofing and Adjusting language in case insurance comes up.`),
      sec('leave_behind', `The inspection one-pager (AST-0011 is written for property managers; an owner version should be made from it).`),
    ] },

  { ...base, id: 'AST-0010', type: 'presentation', variant: 'Industrial facility operators', title: 'Industrial facility presentation: A roof plan your operations can live with',
    audience: 'facility_director', service: 'industrial', channel: 'meeting', campaignId: null, tags: ['scenario-3', 'presentation', 'industrial', 'facility director'],
    memorable: 'Slide 8 is titled "Hold any roofer to this, including us" and is a list the facility director can use without hiring Supreme.',
    kbRefs: ['KB-PER-04', 'KB-PER-05', 'KB-SVC-02', 'KB-SVC-04', 'KB-IND-06', 'KB-IND-07', 'KB-IND-09', 'KB-PROC-02', 'KB-PROC-03', 'KB-PROC-05', 'KB-ID-01', 'KB-ID-02', 'KB-ID-04', 'KB-ID-05', 'KB-ID-08', 'KB-BND-01', 'KB-BND-02', 'KB-PSY-05', 'KB-PSY-07', 'KB-VOICE-02', 'KB-RULE-01', 'KB-DEC-02'],
    claimsUsed: [['Industrial facilities served as advertised: manufacturing, distribution, cold storage, specialized', 'KB-SVC-02', 'PUBLIC'], ['Free inspection with report', 'KB-ID-05', 'PUBLIC'], ['Inspection record contents', 'KB-PROC-03', 'REQUIREMENT'], ['Site coordination items', 'KB-IND-09', 'GENERAL: questions to settle per site, not claimed capabilities'], ['Maintenance programme', 'KB-SVC-04', 'UNKNOWN: no released offer; presented as a discussion'], ['Accountability practices on slide 8', 'KB-PROC-05', 'PROPOSED: each line needs operations sign-off before this deck is used']],
    sections: [
      sec('narrative_arc', `Under your roof is a process worth far more than the roof. So the plan starts with your operations, not our membrane. First we find out what condition the roof is in and write it down in a form finance will accept. Then, if work is needed, your answers to a short list of site questions become the method. Here is what you should hold us to.`),
      sec('slides', `
        ## 1. A roof plan your operations can live with
        - [Facility name], [city]
        - Prepared for [Name], [Title]
        - [Date]
        NOTES: Thank them for the time and say how long you will take. Then ask how the plant is running this week. Listen to the answer.

        ## 2. What we think we know about your site
        - [Roof area and system, from records: to confirm]
        - [Production schedule and shutdown windows: to ask]
        - [Areas where a leak stops a line: to ask]
        - [Known leaks or past repairs: to ask]
        NOTES: Every line is a question. Say: "Correct anything here that's wrong." Write down what they tell you; it becomes the brief for the inspector.

        ## 3. The expensive part is under the roof
        - What does an hour of unplanned downtime cost here?
        - Which areas cannot get wet at all?
        - Who gets the call at 2 a.m.?
        NOTES: They supply the numbers. We do not bring downtime statistics; we have none that are verified, and theirs are the only ones that matter.

        ## 4. Three conditions a roof can be in
        - Sound: maintain it and document it
        - Ageing but dry: a candidate for restoration
        - Wet or failing: plan the replacement
        NOTES: Which one applies is a finding from the roof, not our preference. A coating over wet insulation seals the problem in. General industry knowledge; say so.

        ## 5. What our inspection records
        - Area in squares, system type, visible condition
        - Flashings, drains, gutters, copings, unit count
        - Photographs, annotated
        - Weather indicators separate from wear
        - Unknown stays "unknown", never zero
        NOTES: The inspection is free. For a plant we set a fixed window and go up with your escort. Do not promise a report date.

        ## 6. From condition to capital request
        - Findings by roof section and priority
        - What can wait, what should not
        - Photographs finance can see for themselves
        - Estimating follows only if you ask
        NOTES: The report is the attachment to a capital request. We do not put budget numbers in an inspection report; pricing comes from measured estimating afterwards. [Insert verified example of a phased plan: none on file.]

        ## 7. Before any work: what we will ask you
        - Site safety orientation and escort rules
        - Access, staging and crane positions
        - Dock schedule and delivery windows
        - What is below each work area
        - Air intakes, odours and dust
        - Shutdown windows and who can stop work
        NOTES: These are questions, not claims about what we have done elsewhere. Your answers are written into the plan before a start date is discussed.

        ## 8. Hold any roofer to this, including us
        - One named person accountable for your job
        - Scope in writing before work starts
        - Changes in writing before they are built
        - A daily note: done today, planned tomorrow
        - Closeout documents you can file
        NOTES: PRESENTER: each line needs operations sign-off as current practice before this deck is used. Until then, present it as what we will commit to in the agreement, and say that.

        ## 9. Maintenance, if you want it
        - Most leaks start at details, not open roof
        - Drains, flashings, penetrations, other trades' work
        - A yearly record makes the next decision easier
        NOTES: We do not have a packaged maintenance programme to hand you today. If they want one, say we will scope it with them. [Offer pending catalogue release.]

        ## 10. What we do not know yet
        - Existing roof drawings and manufacturer paperwork
        - Leak history by location
        - Your contractor safety requirements
        - Next planned shutdown
        NOTES: Ask for these. Saying what we do not know is part of the method.

        ## 11. Who we are
        - Roofing contractor, Palatine, Illinois
        - Commercial and industrial roofing
        - Fully Licensed & Insured
        - [Insert verified industrial project example: none on file]
        NOTES: Keep this to thirty seconds. If asked about insurance claims: Supreme Adjusting is a separate licensed sister company with its own agreement; we are the contractor.

        ## 12. Next step
        - Inspection of [building or roof sections]
        - Fixed window with your escort
        - Report reviewed with you
        NOTES: Ask for a date range that suits production. Confirm who approves contractor access.`),
      sec('speaker_prep', `
        - Read the lead record: roof date and basis, prior contact, do-not-contact status.
        - Find out what the plant makes and what stops production. Do not guess on the slide.
        - Confirm with operations which lines on slide 8 are current practice. Remove any that are not.
        - Bring no project photos or customer names: the proof register holds none.
        - Procurement may join. Have the licence line and be ready to say what paperwork we can supply and what needs confirming.`),
      sec('leave_behind', `A one-page summary of slides 5, 7 and 8, and the list from slide 10 as a request. To be produced as an industrial version of the inspection one-pager once slide 8 is signed off.`),
    ] },
];
