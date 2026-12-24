import heroVolunteers from '../assets/hero-volunteers.jpg';
import oppFoodDrive from '../assets/opp-food-drive.jpg';
import oppTreePlanting from '../assets/opp-tree-planting.jpg';
import oppTutoring from '../assets/opp-tutoring.jpg';
import oppBeachCleanup from '../assets/opp-beach-cleanup.jpg';
import oppSeniorCare from '../assets/opp-senior-care.jpg';
import oppMedicalCamp from '../assets/opp-medical-camp.jpg';
import oppAnimalShelter from '../assets/opp-animal-shelter.jpg';
import oppArtWorkshop from '../assets/opp-art-workshop.jpg';
import authCommunity from '../assets/auth-community.jpg';
import aboutStory from '../assets/about-story.jpg';
import ctaHands from '../assets/cta-hands.jpg';
import teamMaya from '../assets/team-maya.jpg';
import teamElena from '../assets/team-elena.jpg';
import teamArjun from '../assets/team-arjun.jpg';

const teamMarcus = null;

export const MEDIA = {
  heroVolunteers,
  authCommunity,
  aboutStory,
  ctaHands,
  oppFoodDrive,
  oppTreePlanting,
  oppTutoring,
  oppBeachCleanup,
  oppSeniorCare,
  oppMedicalCamp,
  oppAnimalShelter,
  oppArtWorkshop,
};

export const CATEGORIES = [
  {
    id: 'Food Relief',
    name: 'Food Relief',
    description: 'Pack farm-fresh groceries, serve warm meals, and nourish local families.',
    count: 28,
    icon: 'Utensils',
    accent: 'bg-peach-100 text-peach-600',
  },
  {
    id: 'Environment',
    name: 'Environment',
    description: 'Plant urban forests, restore parks, and keep our coastlines spotless.',
    count: 34,
    icon: 'Leaf',
    accent: 'bg-sage-100 text-forest',
  },
  {
    id: 'Education',
    name: 'Education',
    description: 'Mentor students, lead reading circles, and unlock brighter futures.',
    count: 22,
    icon: 'BookOpen',
    accent: 'bg-forest-50 text-forest',
  },
  {
    id: 'Senior Care',
    name: 'Senior Care',
    description: 'Bring companionship, warm conversation, and everyday errands to elders.',
    count: 19,
    icon: 'HeartHandshake',
    accent: 'bg-peach-50 text-peach-600',
  },
  {
    id: 'Health & Wellness',
    name: 'Health & Wellness',
    description: 'Support free wellness screenings, blood drives, and neighborhood care clinics.',
    count: 16,
    icon: 'Stethoscope',
    accent: 'bg-sage-100 text-forest-700',
  },
  {
    id: 'Animal Welfare',
    name: 'Animal Welfare',
    description: 'Care for rescued pets, prep sanctuary spaces, and assist adoption mornings.',
    count: 14,
    icon: 'PawPrint',
    accent: 'bg-cream-200 text-forest-800',
  },
  {
    id: 'Arts & Culture',
    name: 'Arts & Culture',
    description: 'Paint neighborhood murals, host youth workshops, and celebrate local heritage.',
    count: 12,
    icon: 'Palette',
    accent: 'bg-peach-100 text-forest-900',
  },
];

export const LOCATIONS = [
  'All Locations',
  'Austin, TX',
  'Portland, OR',
  'Seattle, WA',
  'Denver, CO',
  'Chicago, IL',
  'San Diego, CA',
  'Boston, MA',
  'Remote',
];

export const OPPORTUNITIES = [
  {
    id: 'harvest-food-drive',
    title: 'Weekend Fresh Harvest Food Box Drive',
    shortDescription:
      'Sort and pack organic farm produce crates for 180 neighborhood families experiencing food insecurity.',
    fullDescription:
      'Join our Saturday morning team at the Oakwood Community Pantry to turn surplus regional farm harvests into nourishing weekly family boxes. Together we inspect fresh greens, balance nutrition kits, write warm welcome notes, and assist neighbors with curbside pickup. Every 3-hour shift directly puts fresh, dignified meals onto local dinner tables—no prior pantry experience required, just energy and a welcoming smile.',
    category: 'Food Relief',
    location: 'Austin, TX',
    venue: 'Oakwood Community Pantry, 412 Elmwood Ave',
    date: '2026-12-20',
    time: '8:30 AM – 11:30 AM',
    duration: '3 hours',
    totalSlots: 24,
    availableSlots: 6,
    featured: true,
    urgency: 'Filling Fast',
    image: oppFoodDrive,
    organizer: {
      name: 'Eastside Nourish Collective',
      coordinator: 'Elena Morales',
      avatar: teamElena,
      verified: true,
      email: 'coord@eastsidenourish.org',
      eventsHosted: 64,
      bio: 'A neighborhood-led coalition partnering with 14 family farms to eliminate weekend food gaps.',
    },
    requiredSkills: [
      'Comfortable lifting up to 20 lbs',
      'Teamwork & friendly communication',
      'Closed-toe shoes recommended',
      'Food safety orientation (provided on-site)',
    ],
    responsibilities: [
      'Unload morning deliveries of fresh vegetables, citrus, and baked goods.',
      'Assemble balanced family produce boxes using our seasonal checklist.',
      'Greet pantry visitors warmly and help load boxes into vehicles or totes.',
      'Assist with workspace cleanup and compost sorting during the final 20 minutes.',
    ],
    perks: ['Fresh coffee & pastries', 'Verified service certificate', 'Organic take-home loaf'],
    impactMetric: '180 families nourished each weekend',
  },
  {
    id: 'cedar-park-reforestation',
    title: 'Cedar Creek Urban Tree Canopy Planting',
    shortDescription:
      'Help plant 250 native oak and maple saplings along shaded community trails to cool our city.',
    fullDescription:
      'Urban shade changes lives—it cools summer sidewalks, cleans neighborhood air, and creates joyful green corridors for families. Alongside certified arborists from GreenPath Initiative, you will dig planting pockets, mulch new saplings, set protective stakes, and map GPS coordinates so every young tree can be watered and tracked for the next five years.',
    category: 'Environment',
    location: 'Portland, OR',
    venue: 'Cedar Creek Greenway, North Trailhead',
    date: '2026-12-26',
    time: '9:00 AM – 12:30 PM',
    duration: '3.5 hours',
    totalSlots: 30,
    availableSlots: 11,
    featured: true,
    urgency: 'Open',
    image: oppTreePlanting,
    organizer: {
      name: 'GreenPath Urban Forestry',
      coordinator: 'Marcus Vance',
      avatar: teamMarcus,
      verified: true,
      email: 'trees@greenpath.org',
      eventsHosted: 48,
      bio: 'Restoring thriving native canopies across under-shaded urban neighborhoods since 2019.',
    },
    requiredSkills: [
      'Enjoy working outdoors in mild morning weather',
      'Basic digging & watering (tools supplied)',
      'Refillable water bottle encouraged',
    ],
    responsibilities: [
      'Attend a crisp 15-minute arborist planting demo.',
      'Plant and mulch native saplings in pre-marked greenway zones.',
      'Water young trees and install biodegradable trunk guards.',
      'Log tree locations via our simple mobile tally sheet.',
    ],
    perks: ['Reusable gardening gloves', 'Warm herbal tea bar', 'Group milestone photo'],
    impactMetric: '250 native trees planted per event',
  },
  {
    id: 'reading-buddies-mentorship',
    title: 'After-School Reading Buddies & Homework Lab',
    shortDescription:
      'Pair one-on-one with elementary students to spark confidence in reading, storytelling, and math.',
    fullDescription:
      'Sometimes all a young learner needs is an encouraging adult who listens with patience. Our sunlit neighborhood library hosts a cozy mentorship hour where volunteers read illustrated stories aloud, play word-building games, and help grades 2–5 tackle afternoon assignments. Background checks are completed through our quick zero-cost partner portal.',
    category: 'Education',
    location: 'Seattle, WA',
    venue: 'Beacon Hill Learning Commons, 2801 15th Ave',
    date: '2026-12-23',
    time: '3:30 PM – 5:30 PM',
    duration: '2 hours',
    totalSlots: 15,
    availableSlots: 3,
    featured: true,
    urgency: 'Few Spots Left',
    image: oppTutoring,
    organizer: {
      name: 'BrightPage Youth Foundation',
      coordinator: 'Maya Patel',
      avatar: teamMaya,
      verified: true,
      email: 'mentors@brightpage.org',
      eventsHosted: 92,
      bio: 'Building joyful literacy programs inside 11 public libraries and community centers.',
    },
    requiredSkills: [
      'Patience and warmth with young learners',
      'Clear English reading & writing skills',
      'Ability to encourage curiosity without pressure',
    ],
    responsibilities: [
      'Welcome assigned students and help them choose books for their reading level.',
      'Guide 30 minutes of interactive reading aloud and comprehension chat.',
      'Assist with homework questions or creative writing prompts.',
      'Record one celebratory progress note for the child’s teacher.',
    ],
    perks: ['Verified mentorship hours', 'Snack station', 'Curriculum guide provided'],
    impactMetric: '94% of students gain 1+ reading level/year',
  },
  {
    id: 'sunrise-coastal-cleanup',
    title: 'Sunrise Shoreline & Tidepool Cleanup',
    shortDescription:
      'Gather with coastal stewards at dawn to clear microplastics and restore safe habitats for seabirds.',
    fullDescription:
      'Kick off your weekend beside the ocean with purpose. Our marine conservation team supplies biodegradable sorting totes, grabbers, and weighing scales to keep single-use plastics out of tidepools. After the sweep, stick around for a brief marine-life talk and complimentary iced coffee overlooking the bay.',
    category: 'Environment',
    location: 'San Diego, CA',
    venue: 'Sunset Cliffs Pavilion, South Entry',
    date: '2026-12-27',
    time: '7:00 AM – 9:30 AM',
    duration: '2.5 hours',
    totalSlots: 40,
    availableSlots: 14,
    featured: true,
    urgency: 'Open',
    image: oppBeachCleanup,
    organizer: {
      name: 'BlueHorizon Coast Keepers',
      coordinator: 'Arjun Chen',
      avatar: teamArjun,
      verified: true,
      email: 'hello@bluehorizon.org',
      eventsHosted: 37,
      bio: 'Coastal residents protecting beaches and marine wildlife through monthly action mornings.',
    },
    requiredSkills: [
      'Comfortable walking on soft sand',
      'Sun protection & layered morning wear',
      'Great for individuals, families, and teams',
    ],
    responsibilities: [
      'Check in to receive grabbers, gloves, and recycling tally cards.',
      'Sweep assigned 400-meter shoreline stretches in pairs.',
      'Sort recyclables from landfill debris at the weighing station.',
      'Log unusual wildlife sightings or marine hazards.',
    ],
    perks: ['Artisan cold brew', 'Eco-impact report card', 'Service hour verification'],
    impactMetric: '1,400+ lbs of coastal waste removed monthly',
  },
  {
    id: 'porch-tea-companions',
    title: 'Golden Afternoon Companions for Seniors',
    shortDescription:
      'Share warm tea, board games, stories, and gentle tech help with beloved neighborhood elders.',
    fullDescription:
      'Loneliness is one of the quietest challenges facing older adults. Our porch-and-garden social visits pair thoughtful volunteers with residents at Maplewood Terrace for relaxed afternoons filled with herbal tea, photo albums, acoustic music, and setting up video calls with distant grandchildren.',
    category: 'Senior Care',
    location: 'Denver, CO',
    venue: 'Maplewood Terrace Gardens, 1540 Pearl St',
    date: '2026-12-29',
    time: '2:00 PM – 4:30 PM',
    duration: '2.5 hours',
    totalSlots: 16,
    availableSlots: 2,
    featured: false,
    urgency: 'Few Spots Left',
    image: oppSeniorCare,
    organizer: {
      name: 'Kindred Years Network',
      coordinator: 'Elena Morales',
      avatar: teamElena,
      verified: true,
      email: 'care@kindredyears.org',
      eventsHosted: 55,
      bio: 'Connecting generations through shared storytelling, music, and compassionate friendship.',
    },
    requiredSkills: [
      'Warm listener and conversationalist',
      'Basic smartphone & tablet familiarity',
      'Gentle, respectful demeanor',
    ],
    responsibilities: [
      'Greet resident hosts and serve warm tea or light refreshments.',
      'Lead relaxed conversations, trivia cards, or short garden walks.',
      'Offer one-on-one help organizing photos or video calls.',
      'Share brief reflection notes with the recreation coordinator.',
    ],
    perks: ['Afternoon tea service', 'Intergenerational pin', 'Verified care hours'],
    impactMetric: '65+ weekly companionship visits hosted',
  },
  {
    id: 'neighborhood-wellness-clinic',
    title: 'Community Wellness & Blood Pressure Camp',
    shortDescription:
      'Support nurses and clinicians with guest welcome, translation, and preventative health kits.',
    fullDescription:
      'Accessible wellness care builds stronger, calmer communities. During our pop-up health pavilion, volunteers handle check-in hospitality, help neighbors navigate screening booths, distribute nutrition guides, and assist licensed nurses with logistics. Both clinical students and non-medical helpers are warmly welcomed.',
    category: 'Health & Wellness',
    location: 'Chicago, IL',
    venue: 'Logan Square Civic Pavilion, 3102 Kedzie Blvd',
    date: '2027-01-02',
    time: '9:00 AM – 1:00 PM',
    duration: '4 hours',
    totalSlots: 20,
    availableSlots: 7,
    featured: false,
    urgency: 'Open',
    image: oppMedicalCamp,
    organizer: {
      name: 'HeartBridge Health Allies',
      coordinator: 'Maya Patel',
      avatar: teamMaya,
      verified: true,
      email: 'clinics@heartbridge.org',
      eventsHosted: 41,
      bio: 'Pop-up community wellness events connecting neighbors with free preventive screenings.',
    },
    requiredSkills: [
      'Calm, empathetic guest hospitality',
      'Bilingual skills (Spanish/Polish) a bonus',
      'Nursing/pre-med background optional',
    ],
    responsibilities: [
      'Welcome guests and guide quick, private registration.',
      'Hand out seasonal wellness and blood pressure tracking booklets.',
      'Keep screening tables sanitized and replenished with supplies.',
      'Assist guests who need directions to local follow-up clinics.',
    ],
    perks: ['Catered lunch box', 'Community health letter', 'CPR mini-demo'],
    impactMetric: '320+ free checkups delivered per camp',
  },
  {
    id: 'sunshine-paws-sanctuary',
    title: 'Sanctuary Care & Adoption Morning',
    shortDescription:
      'Walk rescued dogs, refresh cozy kennel spaces, and help match pets with loving forever homes.',
    fullDescription:
      'Spend a joyful morning surrounded by wagging tails at Meadowbrook Rescue Sanctuary. Volunteers walk friendly dogs around our shaded lawn, socialize shy pups with gentle treats, refresh water stations, and chat with families arriving for our weekend meet-and-greet adoption hours.',
    category: 'Animal Welfare',
    location: 'Austin, TX',
    venue: 'Meadowbrook Rescue Yard, 8821 Ridge Rd',
    date: '2027-01-09',
    time: '9:30 AM – 12:30 PM',
    duration: '3 hours',
    totalSlots: 18,
    availableSlots: 5,
    featured: false,
    urgency: 'Open',
    image: oppAnimalShelter,
    organizer: {
      name: 'Meadowbrook Paws Rescue',
      coordinator: 'Marcus Vance',
      avatar: teamMarcus,
      verified: true,
      email: 'adopt@meadowbrookpaws.org',
      eventsHosted: 73,
      bio: 'No-kill sanctuary fostering and rehoming over 450 companion animals each year.',
    },
    requiredSkills: [
      'Comfort around dogs of all sizes',
      'Patience with shy or recovering animals',
      'Sturdy outdoor sneakers',
    ],
    responsibilities: [
      'Prepare clean bedding, toys, and fresh water bowls.',
      'Walk and play with paired dogs in shaded courtyard runs.',
      'Introduce prospective adopters to animal personalities and care tips.',
      'Capture cheerful adoption portraits for social updates.',
    ],
    perks: ['Unconditional tail wags', 'Sanctuary tote bag', 'Refreshments provided'],
    impactMetric: '12+ pets matched with forever homes weekly',
  },
  {
    id: 'botanical-mural-revival',
    title: 'Courtyard Botanical Mural Painting Day',
    shortDescription:
      'Transform a dull neighborhood alley wall into a vibrant sage-and-peach botanical mural together.',
    fullDescription:
      'Public art turns everyday streets into places of pride. Under the guidance of local muralist Sofia Alvarez, volunteers will transfer sketched leaf motifs, blend warm earth-toned acrylics, and paint bold geometric flourishes along the South End Youth Center courtyard. No artistic mastery required—just come ready to collaborate!',
    category: 'Arts & Culture',
    location: 'Boston, MA',
    venue: 'South End Youth Center Courtyard, 145 Shawmut',
    date: '2027-01-16',
    time: '10:00 AM – 2:00 PM',
    duration: '4 hours',
    totalSlots: 22,
    availableSlots: 9,
    featured: false,
    urgency: 'Open',
    image: oppArtWorkshop,
    organizer: {
      name: 'CommonCanvas Arts Guild',
      coordinator: 'Arjun Chen',
      avatar: teamArjun,
      verified: true,
      email: 'studio@commoncanvas.org',
      eventsHosted: 29,
      bio: 'Co-creating welcoming community murals and free youth art labs across Boston.',
    },
    requiredSkills: [
      'No prior painting experience needed',
      'Clothing you do not mind getting paint on',
      'Collaborative, upbeat spirit',
    ],
    responsibilities: [
      'Help prime wall sections and lay out reusable drop cloths.',
      'Mix palette hues and fill numbered mural botanical sections.',
      'Support younger teen painters with edging and brush care.',
      'Clean brushes and join our ribbon-cutting unveiling photo.',
    ],
    perks: ['Free pizza & lemonade', 'Signed print postcard', 'Local artist Q&A'],
    impactMetric: '18 neighborhood walls transformed since 2022',
  },
  {
    id: 'virtual-resume-coaching',
    title: 'Virtual Career & Resume Review Sprint',
    shortDescription:
      'Help first-generation graduates polish resumes and practice confident mock interviews online.',
    fullDescription:
      'Make meaningful impact straight from your desk. In this structured 90-minute evening sprint, we match volunteers with job seekers transitioning into healthcare, tech, and nonprofit roles for encouraging resume feedback, LinkedIn storytelling, and two quick practice interview questions.',
    category: 'Education',
    location: 'Remote',
    venue: 'HelpHands Live Video Rooms (link sent upon RSVP)',
    date: '2026-12-22',
    time: '6:00 PM – 7:30 PM EST',
    duration: '1.5 hours',
    totalSlots: 25,
    availableSlots: 10,
    featured: false,
    urgency: 'Open',
    image: oppTutoring,
    organizer: {
      name: 'NextStep Career Bridge',
      coordinator: 'Maya Patel',
      avatar: teamMaya,
      verified: true,
      email: 'coaching@nextstepbridge.org',
      eventsHosted: 53,
      bio: 'Empowering emerging professionals through peer mentorship and hiring workshops.',
    },
    requiredSkills: [
      'Experience reading resumes or hiring peers',
      'Stable webcam & internet connection',
      'Encouraging, actionable feedback style',
    ],
    responsibilities: [
      'Review two assigned candidate resumes prior to breakout chats.',
      'Lead 25-minute feedback sessions with clear next steps.',
      'Run one short behavioral mock interview question.',
      'Submit a brief strengths summary after the session.',
    ],
    perks: ['100% remote flexibility', 'Coaching playbook PDF', 'Impact badge'],
    impactMetric: '78% of mentees land interviews within 6 weeks',
  },
];

export const TESTIMONIALS = [
  {
    id: 't1',
    quote:
      'HelpHands turned "I should volunteer more" into my favorite Saturday ritual. Within ten minutes I signed up for a food box drive and met neighbors I now call close friends.',
    name: 'Hannah Lindqvist',
    role: 'Product Designer · 42 hrs logged',
    location: 'Austin, TX',
    avatar: teamElena,
    event: 'Fresh Harvest Food Drive',
  },
  {
    id: 't2',
    quote:
      'The platform feels refreshingly thoughtful—clear schedules, real organizer details, and instant impact tracking. My engineering team now books one HelpHands morning every month.',
    name: 'David Okafor',
    role: 'Engineering Lead · 68 hrs logged',
    location: 'Portland, OR',
    avatar: teamMarcus,
    event: 'Urban Tree Canopy Planting',
  },
  {
    id: 't3',
    quote:
      'When my grandmother needed help setting up weekly grocery check-ins after surgery, a local HelpHands volunteer responded the very same afternoon. True kindness, seamlessly organized.',
    name: 'Priya Subramanian',
    role: 'Community Member & Donor',
    location: 'Denver, CO',
    avatar: teamMaya,
    event: 'Community Help Request',
  },
];

export const SUCCESS_STORIES = [
  {
    id: 's1',
    eyebrow: 'Food Security · Austin',
    title: 'How 48 Weekend Volunteers Delivered 12,000 Fresh Meals in One Season',
    summary:
      'By coordinating surplus crates from regional orchards with local families, Eastside Nourish cut weekend grocery wait times by 60% and built lasting neighborhood trust.',
    stat: '12,400 meals',
    statLabel: 'Delivered in 2026',
    image: oppFoodDrive,
    date: 'Nov 2026',
  },
  {
    id: 's2',
    eyebrow: 'Urban Climate · Portland',
    title: 'Turning an Unused Lot Into Cedar Creek’s Coolest Community Shade Trail',
    summary:
      'Over four golden autumn mornings, students, parents, and retired gardeners planted 850 native trees that will shade local walkers and cool temperatures for decades.',
    stat: '850 saplings',
    statLabel: 'Planted & thriving',
    image: oppTreePlanting,
    date: 'Oct 2026',
  },
  {
    id: 's3',
    eyebrow: 'Youth Literacy · Seattle',
    title: 'Reading Circles That Sparked Confidence for 210 Elementary Readers',
    summary:
      'Consistent one-on-one mentorship paired warm volunteers with local classrooms, helping nearly every participating child leap forward in reading fluency.',
    stat: '94% growth',
    statLabel: 'Reading confidence gain',
    image: oppTutoring,
    date: 'Sep 2026',
  },
];

export const TEAM_MEMBERS = [
  {
    name: 'Maya Patel',
    role: 'Co-Founder & CEO',
    bio: 'Former civic technologist passionate about making neighborhood generosity effortless and measurable.',
    image: teamMaya,
  },
  {
    name: 'Marcus Vance',
    role: 'Head of Community Partnerships',
    bio: 'Spent a decade leading urban food and forestry initiatives with 140+ grassroots nonprofits.',
    image: teamMarcus,
  },
  {
    name: 'Elena Morales',
    role: 'Director of Volunteer Experience',
    bio: 'Designs warm, inclusive onboarding flows so every first-time volunteer feels right at home.',
    image: teamElena,
  },
  {
    name: 'Arjun Chen',
    role: 'VP of Product & Impact Data',
    bio: 'Builds transparent reporting tools that help charities celebrate real human milestones.',
    image: teamArjun,
  },
];

export const INITIAL_HELP_REQUESTS = [
  {
    id: 'req-101',
    title: 'Winter Coat & Blanket Sorting Support',
    category: 'Food Relief',
    description:
      'Our community center received 180 donated winter coats and wool blankets. Looking for 4–5 volunteers to sort by size and prepare warm bundles before Friday evening distribution.',
    location: 'Chicago, IL',
    urgency: 'High',
    status: 'In Review',
    createdAt: new Date(Date.now() - 1000 * 60 * 60 * 5).toISOString(),
    requesterName: 'Riverfront Shelter',
    image: oppFoodDrive,
    supporters: 6,
  },
  {
    id: 'req-102',
    title: 'Gentle Porch Companion for Neighbor Recovering from Surgery',
    category: 'Senior Care',
    description:
      'Mr. Alvarez (78) loves morning crosswords and tea. Seeking two friendly local volunteers to stop by twice a week for light grocery drop-off and warm conversation.',
    location: 'Denver, CO',
    urgency: 'Medium',
    status: 'Active',
    createdAt: new Date(Date.now() - 1000 * 60 * 60 * 28).toISOString(),
    requesterName: 'Sofia A.',
    image: oppSeniorCare,
    supporters: 9,
  },
  {
    id: 'req-103',
    title: 'After-School Garden Bed Mulching at Lincoln Elementary',
    category: 'Environment',
    description:
      'Students are preparing spring vegetable beds! We need weekend help spreading compost, repairing two cedar frames, and labeling herbs for the science club.',
    location: 'Portland, OR',
    urgency: 'Low',
    status: 'Active',
    createdAt: new Date(Date.now() - 1000 * 60 * 60 * 72).toISOString(),
    requesterName: 'Lincoln PTA Green Team',
    image: oppTreePlanting,
    supporters: 14,
  },
];

export const ACTIVITY_CHART_DATA = [
  { month: 'Jul', hours: 4, events: 1 },
  { month: 'Aug', hours: 7, events: 2 },
  { month: 'Sep', hours: 6, events: 2 },
  { month: 'Oct', hours: 11, events: 3 },
  { month: 'Nov', hours: 9, events: 3 },
  { month: 'Dec', hours: 14, events: 4 },
];

export const DEFAULT_NOTIFICATIONS = [
  {
    id: 'n1',
    title: 'Shift Reminder: Fresh Harvest Food Drive',
    message: 'Your Sunday morning shift at Oakwood Community Pantry starts at 8:30 AM. Bring a reusable bottle!',
    time: new Date(Date.now() - 1000 * 60 * 42).toISOString(),
    read: false,
    tone: 'peach',
  },
  {
    id: 'n2',
    title: 'Application Confirmed',
    message: 'Cedar Creek Urban Tree Canopy Planting welcomed you to the team. Gloves and tools are waiting.',
    time: new Date(Date.now() - 1000 * 60 * 60 * 6).toISOString(),
    read: false,
    tone: 'sage',
  },
  {
    id: 'n3',
    title: 'Milestone Unlocked: 50+ Impact Hours',
    message: 'You reached Gold Community Steward status this season. Thank you for showing up with heart!',
    time: new Date(Date.now() - 1000 * 60 * 60 * 48).toISOString(),
    read: true,
    tone: 'forest',
  },
];

export const DEFAULT_USER = {
  name: 'Clara Bennett',
  email: 'clara.bennett@helphands.demo',
  location: 'Austin, TX',
  bio: 'Weekend gardener, avid reader, and proud community volunteer focused on food equity and urban green spaces.',
  skills: ['Event Logistics', 'Mentoring', 'Food Prep', 'Community Outreach'],
  hoursLogged: 51,
  avatar: teamElena,
  joinedDate: 'March 2026',
  phone: '+1 (512) 555-0194',
  availability: 'Weekends & Tue evenings',
};

export const IMPACT_STATS = [
  { label: 'Active Volunteers', value: 18420, suffix: '+', helper: 'Across 42 neighborhoods' },
  { label: 'Hours Donated', value: 142800, suffix: '+', helper: 'Verified community service' },
  { label: 'Partner Nonprofits', value: 315, suffix: '', helper: 'Vetted local organizations' },
  { label: 'Meals & Lives Touched', value: 94500, suffix: '+', helper: 'Real measurable impact' },
];
