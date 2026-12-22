// Material types: one catalog shared by every studio. Each type fixes the structure of the deliverable,
// the voice profile it writes in, and the rules that are specific to the medium.

const S = (key, label, hint, fmt = 'text') => ({ key, label, hint, fmt });

export const AUDIENCES = [
  ['property_manager', 'Property manager'], ['commercial_owner', 'Commercial owner or landlord'], ['owner_occupant', 'Owner-occupant'],
  ['facility_director', 'Industrial facility director'], ['procurement', 'Procurement manager'], ['general_contractor', 'General contractor'],
  ['institutional', 'Institutional or portfolio buyer'], ['homeowner', 'Residential homeowner'],
];
export const SERVICES = [
  ['inspection', 'Roof inspection'], ['commercial', 'Commercial roofing'], ['industrial', 'Industrial roofing'], ['residential', 'Residential roofing'],
  ['tpo', 'TPO systems'], ['metal', 'Metal roofing'], ['modbit', 'Modified bitumen'], ['coatings', 'Coatings and restoration'],
  ['replacement', 'Roof replacement'], ['maintenance', 'Preventive maintenance'], ['storm', 'Storm education'],
];

export const TYPES = {
  script: { label: 'Telephone script', studio: 'sales', nav: 'scripts', voice: 'KB-VOICE-05', channel: 'phone',
    variants: ['Appointment setter', 'Cold outreach', 'Warm lead', 'Inbound inquiry', 'Commercial property outreach', 'Industrial facility outreach', 'Residential homeowner', 'Post-inspection conversation', 'Follow-up call', 'Re-engagement call', 'Referral request', 'Voicemail', 'Gatekeeper conversation', 'Appointment confirmation', 'Missed appointment recovery'],
    sections: [
      S('objective', '1 Objective', 'The one outcome this call exists for.'), S('target', '2 Target customer', 'Who answers, what they own or manage, what they already believe.'),
      S('situation', '3 Situation and context', 'Why this record is in the queue today and what is and is not known.'),
      S('opening', '4 Opening', 'Spoken words. Earn the next 30 seconds with relevance, not a gimmick.', 'dialogue'),
      S('reason', '5 Reason for contacting them', 'Spoken. The honest reason, in one breath.', 'dialogue'),
      S('value', '6 Customer-centered value', 'Spoken. What they get, in their terms.', 'dialogue'),
      S('development', '7 Conversation development', 'How the talk moves once they engage. Leave room for them.', 'dialogue'),
      S('discovery', '8 Discovery questions', 'Questions worth asking, and why each one.', 'list'),
      S('experience', '9 Explaining the experience', 'Spoken. What actually happens if they say yes.', 'dialogue'),
      S('objections', '10 Common objections and responses', 'CUSTOMER and REP lines with an alternative for each.', 'dialogue'),
      S('next_step', '11 Next-step transition', 'Spoken. The ask, and the two ways to say yes.', 'dialogue'),
      S('branches', '12 Branches by customer reaction', 'Warm, neutral, busy, hostile, wrong person.', 'dialogue'),
      S('exit', '13 Exit when they decline', 'Spoken. Leave well, record honestly.', 'dialogue'),
      S('do_not_say', '14 What not to say', 'Lines that break a rule or a promise the company cannot keep.', 'list'),
      S('crm', '15 CRM recording', 'Outcome to record and what goes in the note.', 'list'),
    ],
    rules: ['Write spoken language a person would actually say, with contractions and short sentences.', 'Use CUSTOMER: and REP: line prefixes for dialogue, NOTE: for stage directions. Never write a monologue longer than three sentences without a customer turn.', 'The setter\'s only conversion is permission for a free roof inspection. No quote, no insurance advice, no award.', 'Never open with "How are you today?" or the company name followed by a pitch.', 'CRM outcomes are exactly: no_answer, voicemail, callback (with a time), not_interested, wrong_number, do_not_contact, yes_inspection (with flexible or fixed window).'] },

  objection: { label: 'Objection response', studio: 'sales', nav: 'objections', voice: 'KB-VOICE-05', channel: 'phone', variants: ['Phone', 'In person', 'Email reply'],
    sections: [S('said', 'What the customer said', 'Verbatim.'), S('underlying', 'Possible underlying concerns', 'Several, not one. They are hypotheses.', 'list'), S('dont_assume', 'What not to assume', '', 'list'),
      S('response', 'Recommended response', 'Spoken words and when it fits.', 'dialogue'), S('alternative', 'Alternative responses', 'Each with the circumstance it suits.', 'dialogue'),
      S('followup', 'Natural follow-up', 'What to ask or offer next.', 'dialogue'), S('stop', 'When to stop pursuing', '', 'list'), S('crm', 'CRM disposition', '', 'list')],
    rules: ['An objection is information, not an opponent. Understand it before answering.', 'Never argue with what the customer said, and never disparage their current contractor.', 'Give at least three genuinely different responses, each tied to a circumstance.'] },

  email: { label: 'Email', studio: 'sales', nav: 'emails', voice: 'KB-VOICE-03', channel: 'email',
    variants: ['Initial outreach', 'Introduction', 'Post-call', 'Appointment confirmation', 'Inspection follow-up', 'Proposal delivery', 'Proposal follow-up', 'Dormant lead re-engagement', 'Commercial account outreach', 'Partnership outreach', 'Customer education', 'Service reminder', 'Referral request', 'Lost opportunity follow-up', 'Sequence (3 emails)'],
    sections: [S('purpose', 'Purpose and recipient', 'Who gets it, why now, what one action.'), S('subject_options', 'Subject lines', 'Three options, different angles.', 'list'), S('preview', 'Preview text', 'One line.'),
      S('body', 'Body', 'Plain text. Short paragraphs.'), S('cta', 'Call to action', 'One.'), S('followup_note', 'Follow-up plan', 'What happens if there is no reply, and when to stop.')],
    rules: ['Plain text, under 140 words per email unless it is educational.', 'One call to action. No "just checking in", no "I hope this finds you well".', 'Every commercial email needs a working opt-out line and may only go to contacts who pass the CRM suppression check. The Studio does not send.'] },

  onepager: { label: 'Sales one-pager', studio: 'sales', nav: 'library', voice: 'KB-VOICE-01', channel: 'print', visual: 'onepager',
    variants: ['Company introduction', 'Commercial roofing overview', 'Industrial roofing overview', 'Residential roofing overview', 'TPO systems overview', 'Metal roofing overview', 'Roof restoration overview', 'Preventive maintenance overview', 'Inspection experience', 'Roof lifecycle education', 'Property owner information', 'Facility manager information', 'Property management information', 'Why work with Supreme Roofing', 'Project qualification'],
    sections: [S('audience_purpose', 'Audience and purpose', 'One reader, one job for the page.'), S('eyebrow', 'Eyebrow', 'Two to four words above the headline.'), S('headline', 'Headline', 'Under ten words.'), S('subhead', 'Subhead', 'One sentence.'),
      S('body', 'Opening paragraph', 'Fifty words at most.'), S('process', 'Process or contents (3 to 4 blocks)', 'One block per line as "Title | one or two sentences".', 'list'),
      S('proof', 'Evidence line', 'Only approved or publicly advertised facts, each with its KB id.', 'list'), S('cta', 'Call to action', 'What to do and how.'), S('footer', 'Footer', 'Company line as published.')],
    rules: ['One page, about 170 words of body copy. Benefits, experience, process and evidence, not a feature list.', 'The evidence line may only use proof register entries that are approved or publicly advertised.'] },

  presentation: { label: 'Sales presentation', studio: 'sales', nav: 'presentations', voice: 'KB-VOICE-02', channel: 'meeting', visual: 'slides',
    variants: ['Commercial property owners', 'Industrial facility operators', 'Property management companies', 'Institutional buyers', 'Real estate investors', 'General contractors', 'Residential customers', 'Maintenance and service agreements', 'Strategic partnerships', 'Large roofing opportunities'],
    sections: [S('narrative_arc', 'Narrative arc', 'The story in four sentences.'), S('slides', 'Slides', 'One block per slide: "## N. Title", bullet lines, then "NOTES:" with what the presenter says.', 'slides'),
      S('speaker_prep', 'Presenter preparation', 'What to learn about this customer before the meeting.', 'list'), S('leave_behind', 'Leave-behind', 'What stays with them.')],
    rules: ['A story, not a stack of bullets: at most four bullets a slide, each under twelve words.', 'Any slide that needs a number or project example Supreme has not verified says "[Insert verified example: ...]" instead of inventing one.'] },

  directmail: { label: 'Direct mail or print', studio: 'sales', nav: 'library', voice: 'KB-VOICE-07', channel: 'print', visual: 'postcard',
    variants: ['Postcard', 'Door hanger', 'Brochure', 'Leave-behind', 'Property owner letter', 'Facility manager mailer', 'Seasonal maintenance campaign', 'Storm education piece', 'Commercial outreach package', 'Inspection invitation'],
    sections: [S('purpose', 'Purpose and audience', ''), S('format_spec', 'Format', 'Size, stock, sides.'), S('front', 'Front', 'Headline and at most one supporting line.'), S('back', 'Back', 'Body, evidence, how to respond.'), S('cta_tracking', 'Call to action and how it is measured', 'A response path that can be counted.')],
    rules: ['Mail lists must pass the CRM suppression check before any print run.', 'Storm pieces educate. They never state or imply that a property was damaged.'] },

  field: { label: 'Field sales material', studio: 'sales', nav: 'library', voice: 'KB-VOICE-05', channel: 'in_person',
    variants: ['Inspection introduction sheet', 'Customer preparation guide', 'Inspection process explainer', 'Roof system comparison sheet', 'Photo documentation guide', 'Customer meeting guide', 'Sales leave-behind', 'FAQ sheet', 'Follow-up checklist', 'Property manager information packet'],
    sections: [S('purpose', 'Purpose and who uses it', ''), S('content', 'Content', ''), S('rep_guidance', 'How the representative uses it', '', 'list')], rules: ['Something a representative can use standing on a loading dock.'] },

  campaign: { label: 'Campaign strategy', studio: 'marketing', nav: 'campaigns', voice: 'KB-VOICE-07', channel: 'multi',
    variants: ['Brand awareness', 'Commercial lead generation', 'Industrial lead generation', 'Residential lead generation', 'Roof inspections', 'Preventive maintenance', 'Roof replacement', 'Roof restoration', 'Storm education', 'Seasonal maintenance', 'Property management accounts', 'Facility management accounts', 'Referral generation', 'Customer retention', 'Re-engagement', 'Strategic partnerships'],
    sections: [S('objective', 'Campaign objective', ''), S('audience', 'Target audience', ''), S('problem', 'Audience problem', ''), S('insight', 'Market insight', 'Label what is research, what is interpretation.'), S('positioning', 'Positioning', ''), S('core_message', 'Core message', 'One sentence.'),
      S('concept', 'Creative concepts', 'Three genuinely different angles, each with why it might resonate and its risk.'), S('headlines', 'Headline options', '', 'list'), S('copy', 'Supporting copy', ''), S('visual', 'Visual direction', ''), S('cta', 'Call to action', ''),
      S('channels', 'Channel strategy', '', 'list'), S('assets', 'Campaign assets', 'The asset family to produce.', 'list'), S('followup', 'Follow-up sequence', '', 'list'), S('metrics', 'Performance metrics', 'What will be measured. No targets without a baseline.', 'list'), S('compliance', 'Compliance review', '', 'list')],
    rules: ['Generating a campaign is not permission to launch it. Distribution needs approval, a consent-checked audience and an authorized integration.', 'Concepts must differ in strategic angle, not adjectives.'] },

  landing: { label: 'Web page', studio: 'marketing', nav: 'library', voice: 'KB-VOICE-07', channel: 'web', variants: ['Landing page', 'Service page', 'Industry page', 'Location page', 'Educational article', 'FAQ'],
    sections: [S('purpose', 'Purpose and search intent', ''), S('hero', 'Hero', 'Headline, subhead, primary action.'), S('sections', 'Page sections', 'In order, each with heading and copy.'), S('form', 'Form', 'Fields, and why each is asked.'), S('cta', 'Calls to action', '', 'list'), S('seo_meta', 'Title tag and meta description', '')],
    rules: ['Location pages only for territory in the proof register.', 'A form asks for the least it needs and states what happens next.'] },

  social: { label: 'Social content', studio: 'marketing', nav: 'library', voice: 'KB-VOICE-07', channel: 'social', variants: ['Instagram post', 'Instagram carousel', 'TikTok video', 'YouTube Short', 'Educational series', 'Project showcase', 'Behind the scenes', 'Company update', 'Industry commentary'],
    sections: [S('purpose', 'Purpose and platform', ''), S('posts', 'Posts', 'Each post complete, separated by a line of three dashes.'), S('visual_direction', 'Visual direction', 'What the image or carousel shows. Real photography only if it is in the image library with usage rights.'), S('cta', 'Call to action', '')],
    rules: ['Project showcases need an approved project record and photo permission.', 'A TikTok caption is not a YouTube description.'] },

  ads: { label: 'Paid advertising', studio: 'marketing', nav: 'library', voice: 'KB-VOICE-07', channel: 'paid', variants: ['Search ads', 'Display concepts', 'Retargeting creative', 'Social ads', 'Headline test set'],
    sections: [S('purpose', 'Purpose and audience', ''), S('headlines', 'Headlines', 'Within platform limits; say which limit.', 'list'), S('descriptions', 'Descriptions', '', 'list'), S('landing_alignment', 'Landing page alignment', ''), S('test_plan', 'Test plan', 'What varies, what is held constant, the sample needed before reading it.', 'list')],
    rules: ['Creative generated here is not a live campaign.'] },

  video: { label: 'Video', studio: 'marketing', nav: 'video', voice: 'KB-VOICE-07', channel: 'video', variants: ['Brand video', 'Company introduction', 'Project walkthrough', 'Roof system explainer', 'Customer education', 'Inspection experience', 'Sales representative video', 'Short-form social'],
    sections: [S('purpose', 'Purpose, audience, length', ''), S('concept', 'Visual concept', ''), S('script', 'Script by scene', 'Scene number, what is seen, what is heard.'), S('voiceover', 'Voiceover', ''), S('shotlist', 'Shot list', '', 'list')],
    rules: ['Shots of real projects, crews or customers need permission recorded in the image library.'] },

  seo: { label: 'SEO and content', studio: 'marketing', nav: 'library', voice: 'KB-VOICE-06', channel: 'web', variants: ['Topic cluster', 'Editorial calendar', 'Commercial roofing guide', 'Industrial roofing guide', 'System comparison', 'Maintenance education', 'Technical article', 'FAQ set'],
    sections: [S('intent', 'Search intent and reader', ''), S('outline', 'Outline or cluster', ''), S('article', 'Draft', ''), S('faq', 'Questions answered', '', 'list'), S('seo_meta', 'Title tag and meta description', '')],
    rules: ['Technical statements are general industry knowledge unless a source is cited; say so. No keyword stuffing.'] },
};

TYPES.visual = { label: 'Visual creative', studio: 'engine', nav: 'prompts', voice: 'KB-VOICE-07', channel: 'social', visual: 'social',
  variants: ['Premium architectural', 'Cinematic industrial', 'Technical editorial', 'Minimalist commercial', 'Documentary realism', 'Conceptual advertising', 'Modern infographic', 'Bold social advertising'],
  sections: [
    S('idea', 'Concept', 'Title, central idea, the business outcome and the emotional objective. Why this image should exist.'),
    S('psychology', 'Visual psychology', 'What the eye lands on first, why someone stops, what signals expertise or trust, what is remembered.', 'list'),
    S('subject', 'Subject', 'Exactly what appears, and its characteristics.'), S('environment', 'Environment and architecture', 'Building type, surroundings, weather, time of day.'),
    S('roofing', 'Roofing and construction detail', 'Accurate materials and details: membrane, seams, flashings, drains, curbs, units.'),
    S('composition', 'Composition and hierarchy', 'Framing, focal point, leading lines, depth, what is secondary.'), S('camera', 'Camera', 'Position, height, lens character, perspective.'),
    S('lighting', 'Lighting and shadow', ''), S('color', 'Colour and atmosphere', 'Grade, contrast, mood.'), S('texture', 'Materials and realism', 'Surface texture and photographic or illustrative treatment.'),
    S('space', 'Space for type', 'Where the frame stays clean for a headline added later. The model renders no text.'),
    S('format', 'Format and platform', 'Aspect ratio, pixel size, safe areas, crop behaviour.'), S('negatives', 'Negative constraints', 'One per line, each starting "No".', 'list'),
    S('references', 'Reference images', 'What to attach, or none.'), S('brand', 'Brand in layout', 'How the real logo and exact headline are placed after generation.'),
    S('headline', 'Headline (exact text)', 'Placed in layout, never generated.'), S('caption_instagram', 'Instagram caption', ''), S('caption_tiktok', 'TikTok caption', ''), S('caption_youtube', 'YouTube description', ''),
    S('cta', 'Call to action', ''), S('hashtags', 'Hashtags', ''), S('alt_prompt', 'Alternative image direction', 'Same idea, different picture.'), S('carousel', 'Carousel sequence', 'Frame by frame, or "Single image."', 'list'), S('publishing', 'Publishing format', '')],
  rules: ['Describe an actual scene: objects, positions, light. No vague aesthetic adjectives, no "stunning", "beautiful", "8k".', 'The roofing must be technically plausible for the building type. Use the roofing visual reference in KNOWLEDGE.', 'Never ask the image model for words, numbers, logos, badges or the company name. Exact text and the real logo are placed afterwards in layout.', 'Never describe the scene as a Supreme Roofing project, crew or customer: a generated image is an illustration.', 'Do not show identifiable faces. Hands, tools and backs are acceptable.', 'No dramatized damage or disaster imagery. Storm content educates and never asserts damage.', 'One clear focal point that survives a phone screen. State where the frame stays clean for type.', 'Captions: each platform in its own register. Not every caption sells: some teach, some build authority. No statistics, warranties, prices or promises.'] };

export const VREVISIONS = [['v_detail', 'Increase visual detail'], ['v_photo', 'Make more photorealistic'], ['v_camera', 'Change camera perspective'], ['v_light', 'Change lighting'], ['v_compose', 'Keep the concept, change the composition'], ['v_alt', 'Generate an alternative']];

export const typeLabel = (t) => (TYPES[t] ? TYPES[t].label : t);
export const audienceLabel = (a) => (AUDIENCES.find((x) => x[0] === a) || [a, a || 'Any'])[1];
export const serviceLabel = (a) => (SERVICES.find((x) => x[0] === a) || [a, a || 'General'])[1];

// The twelve evaluation dimensions from the product specification.
export const DIMENSIONS = [
  ['strategy', 'Strategic relevance'], ['audience', 'Audience fit'], ['differentiation', 'Differentiation'], ['credibility', 'Credibility'],
  ['psychology', 'Psychology'], ['persuasion', 'Persuasion'], ['naturalness', 'Naturalness'], ['clarity', 'Clarity'],
  ['visual', 'Visual quality'], ['brand', 'Brand consistency'], ['conversion', 'Conversion'], ['compliance', 'Compliance'],
];

export const REVISIONS = [
  ['persuasive', 'Make it more persuasive'], ['conversational', 'Make it more conversational'], ['technical', 'Make it more technically credible'],
  ['industrial', 'Adapt it for industrial customers'], ['shorter', 'Shorten it without losing substance'], ['opening', 'Improve the opening'], ['cta', 'Improve the call to action'],
];
export const CONVERSIONS = [['presentation', 'Convert to a presentation'], ['script', 'Create a phone version'], ['email', 'Create an email version'], ['onepager', 'Create a one-pager']];

// Real departments: every material type belongs to exactly one working area.
export const DEPT_TYPES = {
  marketing: ['visual', 'social', 'video', 'ads', 'landing', 'seo'],
  sales: ['script', 'objection', 'email', 'onepager', 'presentation', 'directmail', 'field'],
  campaigns: ['campaign'],
};
export const DEPT_VIEW = { marketing: 'start', sales: 'dsales', campaigns: 'dcampaigns' };
export const deptViewOfAsset = (a) => (!a ? 'start' : a.campaignId ? 'dcampaigns' : DEPT_TYPES.sales.includes(a.type) ? 'dsales' : a.type === 'campaign' ? 'dcampaigns' : 'start');
