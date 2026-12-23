import { IMAGES } from '../config/images';

export const EVENT_CATEGORIES = ['All', 'Technical', 'Management', 'Cultural', 'Workshops'];

export const EVENTS = [
  {
    id: 'code-sprint',
    title: 'Nexus Hackathon',
    category: 'Technical',
    date: 'March 14, 2027',
    time: '10:00 AM – 6:00 PM',
    venue: 'Innovation Lab 1',
    prize: '₹1,00,000',
    teamSize: '2 – 4 Members',
    image: IMAGES.events.hackathon,
    shortDesc: 'An intensive 8-hour product engineering sprint solving real-world enterprise challenges.',
    fullDesc:
      'Nexus Hackathon brings together student engineers, designers, and problem-solvers to architect scalable prototypes around fintech, sustainability, and enterprise automation. Mentors from partner tech firms will guide teams throughout the sprint.',
    rules: [
      'Teams must consist of 2 to 4 members from any recognized institution.',
      'All code must be written during the competition hours.',
      'Open-source libraries and public APIs are permitted with proper attribution.',
    ],
  },
  {
    id: 'stratagem-case',
    title: 'Stratagem Case Study',
    category: 'Management',
    date: 'March 14, 2027',
    time: '11:30 AM – 3:30 PM',
    venue: 'Executive Seminar Hall',
    prize: '₹60,000',
    teamSize: '2 – 3 Members',
    image: IMAGES.events.caseStudy,
    shortDesc: 'Boardroom-style business strategy competition judged by senior consulting leaders.',
    fullDesc:
      'Analyze a live market-entry and operational turnaround case study. Finalists present their financial models, go-to-market strategy, and risk mitigation roadmap to an executive panel.',
    rules: [
      'Teams of 2–3 members; cross-college teams are allowed.',
      'Presentation deck must not exceed 10 slides.',
      '10 minutes for presentation followed by 5 minutes of Q&A.',
    ],
  },
  {
    id: 'genai-systems',
    title: 'Applied GenAI & LLM Systems',
    category: 'Workshops',
    date: 'March 14, 2027',
    time: '2:00 PM – 5:00 PM',
    venue: 'Auditorium Annex B',
    prize: 'Certificate',
    teamSize: 'Individual',
    image: IMAGES.events.aiWorkshop,
    shortDesc: 'Hands-on technical workshop on retrieval-augmented generation and agentic workflows.',
    fullDesc:
      'Led by principal AI engineers, this workshop covers vector indexing, prompt evaluation, and deploying production-ready LLM microservices. Participants receive cloud credits and a verified completion certificate.',
    rules: [
      'Bring your own laptop with Python 3.10+ installed.',
      'Basic familiarity with REST APIs is recommended.',
    ],
  },
  {
    id: 'venture-pitch',
    title: 'Venture Pitch Arena',
    category: 'Management',
    date: 'March 15, 2027',
    time: '10:30 AM – 2:00 PM',
    venue: 'Main Auditorium',
    prize: '₹75,000',
    teamSize: '1 – 4 Members',
    image: IMAGES.events.productPitch,
    shortDesc: 'Pitch your early-stage startup or product concept to angel investors and VC associates.',
    fullDesc:
      'Founders present their MVP, unit economics, and traction roadmap. Top teams stand a chance to win seed grants and incubation mentorship.',
    rules: [
      'Pitch duration is strictly 7 minutes + 5 minutes Q&A.',
      'Working prototype or interactive wireframe is strongly encouraged.',
    ],
  },
  {
    id: 'quant-alpha',
    title: 'Quant & Algorithmic Trading',
    category: 'Technical',
    date: 'March 15, 2027',
    time: '11:00 AM – 4:00 PM',
    venue: 'Computing Center 2',
    prize: '₹50,000',
    teamSize: '1 – 2 Members',
    image: IMAGES.events.quantChallenge,
    shortDesc: 'Backtest statistical arbitrage strategies on historical market datasets.',
    fullDesc:
      'Test your quantitative modeling skills in a simulated market environment. Strategies are evaluated on Sharpe ratio, maximum drawdown, and execution efficiency.',
    rules: [
      'Submissions must be in Python using provided sandbox datasets.',
      'Look-ahead bias or external data leakage results in disqualification.',
    ],
  },
  {
    id: 'symphony-eve',
    title: 'Executive Networking & Cultural Eve',
    category: 'Cultural',
    date: 'March 15, 2027',
    time: '5:30 PM – 8:30 PM',
    venue: 'Central Amphitheatre',
    prize: 'Awards & Gala',
    teamSize: 'Open to All',
    image: IMAGES.events.culturalNight,
    shortDesc: 'Closing keynote, valedictory awards, and curated acoustic performances.',
    fullDesc:
      'Celebrate the conclusion of Inspiria 6.0 with the grand prize distribution, alumni networking mixer, and live acoustic performances under the stars.',
    rules: [
      'Valid symposium pass required for entry.',
      'Formal or smart-casual attire recommended.',
    ],
  },
];
