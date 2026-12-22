// Acceptance-scenario materials, sales side. Written by hand during the build from the knowledge base;
// origin "authored" distinguishes them from anything the in-app engine generates. All start as drafts.
const D = '2026-12-17T23:30:00Z';
const sec = (key, value) => ({ key, value: value.trim().replace(/\n[ \t]+/g, '\n') });
const base = { origin: 'authored', owner: 'Studio build', createdAt: D, updatedAt: D, version: 1, reviewRequested: true };

export const SALES_ASSETS = [
  { ...base, id: 'AST-0001', type: 'script', variant: 'Appointment setter', title: 'Appointment setter: commercial roof inspection, property management company',
    audience: 'property_manager', service: 'inspection', channel: 'phone', campaignId: null, tags: ['scenario-1', 'setter', 'property management', 'roof age'],
    memorable: 'The first question is one the rep needs answered ("Do you still manage that one?"), and the offer is a document for the building file that nobody has to show up for.',
    kbRefs: ['KB-PROC-01', 'KB-PROC-02', 'KB-PROC-03', 'KB-PROC-04', 'KB-PROC-06', 'KB-PROC-07', 'KB-PER-01', 'KB-BND-02', 'KB-BND-03', 'KB-BND-04', 'KB-ID-05', 'KB-PSY-01', 'KB-PSY-03', 'KB-PSY-04', 'KB-VOICE-05', 'KB-OBJ-01', 'KB-OBJ-04', 'KB-OBJ-10', 'KB-OBJ-12'],
    claimsUsed: [['Free inspection with a written report and recommended next steps', 'KB-ID-05', 'PUBLIC'], ['Report includes photographs and separates weather indicators from wear', 'KB-PROC-03', 'REQUIREMENT: confirm the current report contains this before use'], ['No one has to meet the inspector; fixed window available', 'KB-PROC-02', 'CURRENT'], ['Roof age from property records, may be wrong', 'KB-PROC-07', 'REQUIREMENT']],
    sections: [
      sec('objective', `Get permission for one free roof inspection at one named building, with access details recorded. Nothing else counts as a win on this call: no quote, no insurance conversation, no meeting with a salesperson.`),
      sec('target', `A property manager at a third-party management company. Manages several buildings for different owners. Cannot usually sign a roof contract but controls access and decides which vendors ownership hears about. Has been cold-called by roofers before and expects a pitch. What they want from any vendor: fewer surprises, and paper they can forward.`),
      sec('situation', `The building is in today's queue because the property record shows a roof of roughly ten years or more. That date may be a permit date or an install date and it may be wrong. Nothing is known about the roof's condition. No storm claim is being made. If the lead record shows a storm flag, use the storm variant of the reason, never this one with a storm line bolted on.`),
      sec('opening', `
        NOTE: Use their name once. No "how are you", no company slogan. The question at the end is real: property records go stale and you need the answer.
        REP: [Name]? It's [Rep] at Supreme Roofing in Palatine. You don't know me. I'm calling about one building, [street address]. Do you still manage that one?
        CUSTOMER: Yeah, that's ours. What's this about?
        NOTE: If they say "who is this?" repeat your name and the address, slower. The address is what makes this their call and not a sales call.`),
      sec('reason', `
        REP: The record we have puts that roof at about [age] years old. That could be off, records often are. Roofs that age are usually fine, and usually nobody has looked at them closely in a while. So I'm calling to offer a free inspection of that one roof.
        NOTE: Say "about" and mean it. If the record shows a permit year, say "a roofing permit from around [year]". If roof age is unknown on the record, do not invent one: say "we don't have a roof date for that building, which is partly why I'm calling."`),
      sec('value', `
        REP: What you get is a written report with photos of what's up there and what we'd recommend, including leaving it alone if that's the answer. It's yours to keep. It tends to be useful in two places: the budget conversation with ownership, and the building file, if a tenant ever calls about a leak.
        NOTE: Then stop talking. The next line belongs to them.`),
      sec('development', `
        NOTE: Three things usually come next. Follow whichever they pick; do not run all three.
        CUSTOMER: What's the catch?
        REP: Fair question. We're a roofing contractor; if the report says the roof needs work, we'd like to be one of the companies you think of. If it says the roof's fine, you have that in writing and it cost nothing. That's the whole arrangement.
        CUSTOMER: We haven't had any leaks.
        REP: Good. Then the report will probably be short. That's still worth having with a date on it.
        CUSTOMER: How long does it take?
        REP: Depends on the size of the roof, and I'd be guessing. What I can tell you is nobody from your office has to be there for it.`),
      sec('discovery', `
        - "Is that building one owner, or part of a group you manage for the same ownership?" Why: tells you whether one report or several is the useful thing, without asking for the owner's name.
        - "When a tenant reports a leak there, who gets the first call?" Why: lets them describe their own process; you learn the site contact.
        - "Does anyone go up on that roof regularly? HVAC, a maintenance contractor?" Why: tells the inspector what to expect and whether a condition record already exists.
        - "Is there anything about that building you'd want looked at specifically?" Why: the inspector can answer a real question instead of producing a generic report.
        NOTE: Two of these is plenty. This is not a survey.`),
      sec('experience', `
        REP: Here's what actually happens. Our inspector goes up, measures the roof and photographs what he finds: the surface, flashings, drains, gutters, the units up there. He keeps what looks like age separate from what looks like weather. Then it gets written up and reviewed before it comes to you.
        CUSTOMER: And then somebody calls me to sell me a roof.
        REP: Somebody will follow up with the report. If it recommends work and you want a price, you ask for one and it goes to the people who measure and estimate. If you don't, it ends there.
        NOTE: Do not name a day the report will arrive. There is no approved turnaround.`),
      sec('objections', `
        CUSTOMER: We already have a roofer.
        REP: Good. Keep them. I'm not asking for the work, I'm offering a report for the file. If it says the roof's fine, that's a useful thing to have in writing from someone who didn't install it.
        NOTE: Full treatment in AST-0002.
        CUSTOMER: Just send me some information.
        REP: Happy to. So I send the right thing and not a brochure: would you rather see what the inspection covers, or what a finished report looks like?
        CUSTOMER: Is this an insurance thing?
        REP: No. We're the roofing contractor. I'm not calling about a claim and I can't tell you anything about a policy. The inspection records what's on the roof, that's all.
        CUSTOMER: I'd have to run it by the owner.
        REP: Of course. Would it be easier to take them a question or a document? The inspection gives you something to forward. I can call you back after you've asked. What day is realistic?
        CUSTOMER: I don't want people on that roof.
        REP: Fair. What would you need to know first: who it is, when, or how he gets up there?`),
      sec('next_step', `
        REP: Want me to put [street address] down for one?
        CUSTOMER: Sure, I guess. How does it work?
        REP: Two ways. Either he comes by when he's working near you and nobody has to meet him, or we set a specific window and your engineer walks it with him. Which suits that building?
        NOTE: Then collect, in this order: how he gets onto the roof (hatch, ladder, key, lockbox); who to ask for on site, if anyone; hours or days to avoid; any tenant who should be told. Read it back once.
        REP: So that's [street address], [flexible, or the window], access by [method], and I'll note [contact] as the person on site. I've got you as the one who said yes. Is that right?`),
      sec('branches', `
        NOTE: WARM. They ask questions about the report. Answer each one in a sentence and go to the ask early. Do not keep selling after a yes.
        NOTE: GUARDED. Short answers, waiting for the pitch. Skip the value lines and say the plain version.
        REP: Short version: free roof inspection, you get a written report, nobody has to meet us. Useful or not?
        NOTE: BUSY.
        CUSTOMER: I'm walking into something. Call me later.
        REP: Will do. Is tomorrow morning or after two better?
        NOTE: A callback needs a time. If they give none, name one yourself ("I'll try you tomorrow at nine") and record that.
        NOTE: WRONG PERSON.
        CUSTOMER: We don't manage that building anymore.
        REP: Then I'm glad I asked. I'll fix that on our side so you don't get called about it again. Thanks.
        NOTE: Do not ask who manages it now unless they offer. Record wrong_number with the note "no longer manages [address]".
        NOTE: HOSTILE.
        CUSTOMER: Take me off your list.
        REP: Done. I've marked you as do-not-contact. Sorry for the interruption.
        NOTE: Record do_not_contact immediately. No rebuttal, no "can I just ask".
        NOTE: GATEKEEPER.
        CUSTOMER: What's this regarding?
        REP: The roof at [street address]. I'm trying to find whoever looks after that building. Is that [Name], or someone else?`),
      sec('exit', `
        REP: No problem. I'll note that you passed on it. Would you rather we not call you again at all? I can mark that.
        CUSTOMER: No, it's fine. Just not now.
        REP: Understood. Thanks for picking up, [Name].
        NOTE: If they say yes to not being called, it is do_not_contact, not not_interested. Do not promise "we'll never call" on a not_interested; that is not what the outcome does.`),
      sec('do_not_say', `
        - NEVER: "How are you today?" or any opener that is not about their building.
        - NEVER: a price, a range, a ballpark, or "it won't cost much".
        - NEVER: "your roof was damaged" or "you were hit by the storm". A storm flag is not a finding.
        - NEVER: anything about their insurance, their policy, a deductible, or what a carrier will do.
        - NEVER: a day or time the report will arrive, or "within 48 hours". There is no approved turnaround.
        - NEVER: "he'll be there Tuesday at ten" unless that fixed window is agreed and recorded.
        - NEVER: criticism of their current roofer, or "they probably missed".
        - NEVER: "we're the best", "number one", "most trusted", any warranty or guarantee.
        - NEVER: "we're only in your area this week".
        - NEVER: asking for the owner's name or number to go around the property manager.`),
      sec('crm', `
        - One outcome per call, exactly one of: no_answer, voicemail, callback, not_interested, wrong_number, do_not_contact, yes_inspection.
        - yes_inspection: window kind (flexible or fixed); start time if fixed; window note with roof access method, site contact, hours to avoid, tenant to notify, and anything they asked to have looked at.
        - callback: requires the time they gave. Put the reason in the note ("asking owner", "in a meeting").
        - not_interested: note the reason in their words ("has a roofer", "replaced 2024").
        - wrong_number: use for "no longer manages this building"; say so in the note.
        - do_not_contact: record at once when asked. It overrides every queue, tag and storm list.
        - If the roof date on the record was wrong, write the corrected year in the note.`),
    ] },

  { ...base, id: 'AST-0002', type: 'objection', variant: 'Phone', title: 'Objection: "We already have a roofing contractor" (property manager)',
    audience: 'property_manager', service: 'inspection', channel: 'phone', campaignId: null, tags: ['scenario-4', 'objection', 'existing contractor'],
    memorable: '"Good. Keep them." Agreeing with the objection in two words is the thing a property manager does not expect from a roofer.',
    kbRefs: ['KB-OBJ-01', 'KB-OBJ-11', 'KB-PER-01', 'KB-PSY-04', 'KB-PSY-03', 'KB-BND-04', 'KB-PROC-06', 'KB-ID-05', 'KB-VOICE-05'],
    claimsUsed: [['Free inspection with a written report', 'KB-ID-05', 'PUBLIC']],
    sections: [
      sec('said', `"We already have a roofing contractor."`),
      sec('underlying', `
        - Loyalty that has been earned. Their roofer answers the phone when a tenant has water coming in. That relationship is worth more to them than anything a stranger offers.
        - Workload. A second roofing vendor is another W-9, another insurance certificate, another person to manage.
        - A category error. They heard "roofer calling" and assumed you want to replace the one they have.
        - A polite way to end the call. True or not, it is the fastest exit they know.
        - Occasionally: the contract with their roofer is exclusive, or ownership chose that roofer and it is not theirs to change.`),
      sec('dont_assume', `
        - That they are unhappy with their contractor, or would admit it to you if they were.
        - That their contractor does not document roof condition. Some do, well.
        - That "has a roofer" means "has a current picture of the roof". Those are different things, but it is their place to notice, not yours to tell them.
        - That the manager can add a vendor even if they wanted to.`),
      sec('response', `
        NOTE: DEFAULT. Use when it is said early and flatly, as a reflex.
        REP: Good. Keep them. I'm not asking for the work. I'm offering a free inspection and a written report for the building file. If it says the roof's fine, that's a useful thing to have in writing from someone who didn't install it.
        NOTE: Why it works: it agrees with them, removes the thing they were defending, and changes what is on offer from a relationship to a document. Then be quiet.`),
      sec('alternative', `
        NOTE: THE QUESTION. Use when they sound relaxed or curious, not rushed. It is a real question; be ready for either answer.
        REP: That's more than a lot of buildings have. Do they give you a written condition report each year, or is it mostly service calls when something leaks?
        CUSTOMER: Mostly when something leaks.
        REP: Then a baseline with photos might sit well next to what they do. Nothing changes with them.
        NOTE: If the answer is "yes, every year", say "Then you're covered, and I won't take more of your time." Mean it.

        NOTE: THE ONE BUILDING. Use when they manage a portfolio and the call is about one address among many.
        REP: Understood. Is there one building in the group where the roof is the one you'd worry about? A second set of eyes on just that one costs nothing, and your roofer keeps everything else.

        NOTE: THE OWNER'S FILE. Use when they have mentioned ownership, budgets or a sale.
        REP: Makes sense. When ownership asks what shape that roof is in, can you answer from a document? If not, that's really all this is: something to forward when they ask.

        NOTE: THE CLEAN EXIT. Use when it is said with irritation, or for the second time.
        REP: Then you're in good hands and I'll leave you to it. If you ever want an outside opinion on one roof, we're in Palatine and the inspection's free. Thanks, [Name].`),
      sec('followup', `
        NOTE: Only after they engage with one of the responses.
        REP: Which building would make the most sense to look at first?
        NOTE: Or, if they hesitate:
        REP: No need to decide now. Would it help if I called back after your next budget meeting? When is that, roughly?`),
      sec('stop', `
        - They say their contractor already provides written condition reports.
        - They repeat the objection after one response. One response, not three in a row.
        - They mention an exclusive contract or that ownership chose the vendor.
        - Any request not to be called: record do_not_contact and end the call.`),
      sec('crm', `
        - not_interested, note: "has roofer; [annual reports yes/no if they said]".
        - callback with the date, if they named a budget meeting or asked for time.
        - yes_inspection with window and access details, if they agreed to one building.
        - do_not_contact if requested. Never "not_interested" as a softer substitute.`),
    ] },

  { ...base, id: 'AST-0011', type: 'onepager', variant: 'Inspection experience', title: 'One-pager: What a Supreme roof inspection leaves you with (property managers)',
    audience: 'property_manager', service: 'inspection', channel: 'print', campaignId: null, tags: ['scenario-6', 'visual', 'inspection', 'leave-behind'],
    memorable: 'The page sells the document, not the company: "One roof. One report. Yours to keep."',
    kbRefs: ['KB-ID-05', 'KB-PROC-02', 'KB-PROC-03', 'KB-PROC-05', 'KB-ID-04', 'KB-ID-02', 'KB-PER-01', 'KB-BRAND-01', 'KB-BRAND-02', 'KB-BRAND-04', 'KB-VOICE-03'],
    claimsUsed: [['Free inspection with a detailed report and recommended next steps', 'KB-ID-05', 'PUBLIC'], ['Report contents: measurements, photographs, weather indicators separated from wear', 'KB-PROC-03', 'REQUIREMENT: confirm against a current report before print'], ['No meeting required; fixed window on request', 'KB-PROC-02', 'CURRENT'], ['Fully Licensed & Insured, License# 104.018326', 'KB-ID-04', 'PUBLIC: verify licence status before print'], ['Palatine, Illinois', 'KB-ID-02', 'PUBLIC']],
    sections: [
      sec('audience_purpose', `Property managers who agreed to, or are considering, a free inspection. Left behind after a visit or attached to the post-call email. Its one job: make the report feel like something worth having in the building file, so the inspection gets scheduled and the report gets read.`),
      sec('eyebrow', `Commercial roof inspection`),
      sec('headline', `One roof. One report. Yours to keep.`),
      sec('subhead', `A free inspection that ends with a document for the building file, not a sales visit.`),
      sec('body', `Most roofs get looked at when something is already dripping. This is the other kind of look: an inspector on the roof, a camera, a tape, and a written record of what is there today. You decide what, if anything, happens next.`),
      sec('process', `
        - Permission, not a meeting | Tell us how to get onto the roof. Nobody from your office has to be there. If you would rather set a time and send your engineer up with him, we set a time.
        - What gets recorded | Roof size and type, surface condition, flashings, drains, gutters and the equipment up there, with photographs. What looks like age is kept separate from what looks like weather.
        - Reviewed before you see it | The report is checked internally before it is sent. It says what we found and what we would recommend, including leaving the roof alone.
        - Then it is your call | Want a price for any work? Ask, and it goes to the people who measure and estimate. If not, the report stays in your file and that is the end of it.`),
      sec('proof', `
        - Free for commercial and residential properties (KB-ID-05, published FAQ)
        - Fully Licensed & Insured (KB-ID-04, published)
        - Based in Palatine, Illinois (KB-ID-02, published FAQ)`),
      sec('cta', `To schedule one building: supremeroofingus.com/contact`),
      sec('footer', `Supreme Roofing · Palatine, Illinois · License# 104.018326 · supremeroofingus.com`),
    ] },

  { ...base, id: 'AST-0012', type: 'script', variant: 'Cold outreach', title: 'Revision example: generic cold-call script, before and after',
    audience: 'commercial_owner', service: 'inspection', channel: 'phone', campaignId: null, tags: ['scenario-8', 'revision', 'synthetic-original'], version: 2,
    memorable: 'Same three facts as the original (free inspection, written report, Palatine). Everything that was a claim about Supreme became a question about their building.',
    kbRefs: ['KB-ID-05', 'KB-ID-02', 'KB-PROC-01', 'KB-PROC-06', 'KB-PSY-01', 'KB-PSY-03', 'KB-VOICE-05', 'KB-RULE-02'],
    claimsUsed: [['Free inspection with a written report', 'KB-ID-05', 'PUBLIC'], ['Based in Palatine, Illinois', 'KB-ID-02', 'PUBLIC']],
    revisionNote: 'Version 1 is a synthetic weak script written for this acceptance test; it is not a real Supreme script. Version 2 is the revision. Factual claims are unchanged between versions: free inspection, written report, Palatine location. The revision removed four unsupported claims present in version 1 and added none.',
    sections: [
      sec('objective', `Permission for one free roof inspection.`),
      sec('target', `Owner of a single commercial building.`),
      sec('situation', `Roof-age record of about ten years or more; condition unknown.`),
      sec('opening', `
        REP: [Name]? It's [Rep] at Supreme Roofing in Palatine. You don't know me. I'm calling about your building on [street]. Is the roof there the original, do you know?
        NOTE: A question they can answer in three words, about their building, that you actually need answered.`),
      sec('reason', `
        REP: The record I have says it's about [age] years old, and I wanted to check that with someone who'd know before assuming anything.`),
      sec('value', `
        REP: We do a free inspection and give you a written report on what's up there. If it's in good shape, the report says so. Would that be useful to have?`),
      sec('development', `
        CUSTOMER: What's this going to cost me?
        REP: Nothing. The inspection and the report are free. If you ever want a price on work, you'd ask for one after you've read it.`),
      sec('discovery', `- "Has anyone been up there in the last couple of years?"`),
      sec('experience', `
        REP: An inspector goes up, measures, takes photos, and it gets written up. You don't have to be there unless you'd like to be.`),
      sec('objections', `
        CUSTOMER: Not interested.
        REP: That's fine. Is that no to the inspection, or no to calls like this? I'll note whichever.`),
      sec('next_step', `
        REP: Want me to put the building down for one? He can come when he's nearby, or we can set a time. Which do you prefer?`),
      sec('branches', `
        NOTE: Busy: offer a callback and take the time they give.`),
      sec('exit', `
        REP: No problem. Thanks for picking up.`),
      sec('do_not_say', `- NEVER: prices, insurance, storm damage, report turnaround, warranties.`),
      sec('crm', `- Record one outcome: yes_inspection with window and access, callback with time, not_interested, do_not_contact, wrong_number, voicemail or no_answer.`),
    ],
    priorVersions: [{ version: 1, savedAt: '2026-12-17T23:00:00Z', by: 'Studio build', note: 'Synthetic weak original for the revision test', sections: [
      sec('objective', `Book an appointment.`), sec('target', `Business owners.`), sec('situation', `Cold call.`),
      sec('opening', `REP: Hi, this is [Rep] calling from Supreme Roofing, how are you today? Great! The reason for my call is we are the premier roofing company in the Midwest with over 20 years of experience, and we're offering free roof inspections in your area this week only.`),
      sec('reason', `REP: There was a big storm recently and your roof was probably damaged. Most people don't know they have damage until it's too late.`),
      sec('value', `REP: We provide top-notch quality and customer service and all our work comes with a lifetime warranty, so you'll have total peace of mind.`),
      sec('development', `REP: Our inspector will come out and if there's damage, insurance will cover it and we'll handle your claim. It's a free roof for most people.`),
      sec('discovery', `- Do you own the building?`), sec('experience', `REP: It only takes 15 minutes and we'll have your report within 24 hours.`),
      sec('objections', `CUSTOMER: Not interested.\nREP: I understand, but don't wait until it's too late. Can I just ask what's holding you back?`),
      sec('next_step', `REP: I have Tuesday at 10 or Wednesday at 2, which works better?`), sec('branches', `NOTE: Keep going until they agree or hang up.`),
      sec('exit', `REP: OK, we'll try you again next week.`), sec('do_not_say', `- none`), sec('crm', `- Mark as follow up.`) ] }] },
];
