import type { AccordionItemData } from '../components/ui/primitives.tsx';
import type { BodyType } from '../types/index.ts';

export const SHOWROOM_BRANDS = [
  { name: 'Toyota', origin: 'Japan', code: 'TY' },
  { name: 'Honda', origin: 'Japan', code: 'HN' },
  { name: 'Suzuki', origin: 'Japan', code: 'SZ' },
  { name: 'Hyundai', origin: 'South Korea', code: 'HY' },
  { name: 'Kia', origin: 'South Korea', code: 'KA' },
  { name: 'BMW', origin: 'Germany', code: 'BMW' },
  { name: 'Mercedes-Benz', origin: 'Germany', code: 'MB' },
  { name: 'Tesla', origin: 'USA', code: 'TS' },
  { name: 'Ford', origin: 'USA', code: 'FD' },
  { name: 'Nissan', origin: 'Japan', code: 'NS' },
];

export const BODY_TYPE_CARDS: {
  type: BodyType;
  subtitle: string;
  image: string;
}[] = [
  {
    type: 'SUV',
    subtitle: 'Commanding space & AWD',
    image: '/src/assets/images/av014_mercedes_glc300_suv_1797851176796.jpg',
  },
  {
    type: 'Sedan',
    subtitle: 'Executive poise & pace',
    image: '/src/assets/images/av011_bmw_330i_msport_1797851177550.jpg',
  },
  {
    type: 'Hatchback',
    subtitle: 'Sharp urban agility',
    image: '/src/assets/images/av005_swift_glx_1797855537870.jpg',
  },
  {
    type: 'Electric',
    subtitle: 'Zero-emission touring',
    image: '/src/assets/images/av015_tesla_model3_silver_1797851176574.jpg',
  },
];

export const TESTIMONIALS = [
  {
    id: 't1',
    name: 'Daniel Kowalski',
    role: 'Architect · West Hollywood',
    vehicle: '2025 Tesla Model 3',
    quote:
      'From booking my Saturday test drive online to signing financing papers at the showroom, everything took under 45 minutes with zero surprise fees.',
  },
  {
    id: 't2',
    name: 'Priya Nair',
    role: 'Product Director · Santa Monica',
    vehicle: '2026 Toyota Fortuner Legender',
    quote:
      'The 210-point inspection sheet walked through every tire depth, paint panel, and service record before I ever stepped inside. Best car buying experience I have had.',
  },
  {
    id: 't3',
    name: 'Marcus Delgado',
    role: 'Creative Producer · Pasadena',
    vehicle: '2025 BMW M440i',
    quote:
      'The online EMI slider matched my final lender quote to the dollar. Enclosed delivery dropped the M440i right outside my studio two days later.',
  },
];

export const HOME_FAQS: AccordionItemData[] = [
  {
    id: 'faq-1',
    question: 'What is included in your 210-point certified inspection?',
    answer:
      'Every vehicle undergoes mechanical diagnostics, brake and tire depth measurement, battery health testing on EVs and hybrids, paint-meter panel verification, and a full road test by master technicians before joining our showroom.',
  },
  {
    id: 'faq-2',
    question: 'How does the 7-day return guarantee work?',
    answer:
      'If your vehicle is not the right fit within 7 calendar days or 400 miles of delivery, contact our concierge team for a full refund or seamless exchange with no restocking penalty.',
  },
  {
    id: 'faq-3',
    question: 'Can I arrange financing before visiting the showroom?',
    answer:
      'Yes. Use our EMI calculator to estimate your monthly payment, then bring the listed documents to your appointment or submit an inquiry through our Finance page for same-day pre-approval across 12+ partner lenders.',
  },
  {
    id: 'faq-4',
    question: 'Do you accept trade-ins or offer enclosed delivery?',
    answer:
      'We evaluate trade-ins on-site or remotely using your VIN and photos, applying the equity directly toward your down payment. Complimentary enclosed delivery is included within 150 miles of West Hollywood, with nationwide transport available.',
  },
];

export const FINANCE_FAQS: AccordionItemData[] = [
  {
    id: 'fin-1',
    question: 'What credit score is required for AutoVista financing?',
    answer:
      'We work with prime and near-prime lenders covering credit scores from 620 and above. Competitive APR tiers starting near 5.49% are available for qualified buyers choosing 36- to 60-month terms.',
  },
  {
    id: 'fin-2',
    question: 'Can I pay off my loan early without penalties?',
    answer:
      'All partner finance agreements featured through AutoVista Motors carry zero prepayment penalties, letting you make additional principal payments or settle early anytime.',
  },
  {
    id: 'fin-3',
    question: 'How much down payment do you recommend?',
    answer:
      'Most buyers put down 10% to 20% to minimize total interest and qualify for the sharpest APR tiers, though qualified applicants can finance up to 100% including taxes and registration.',
  },
  {
    id: 'fin-4',
    question: 'How quickly can I get approved?',
    answer:
      'Soft-pull pre-qualification quotes are typically returned within 2 hours during showroom business hours, with final funding completed the same day you take delivery.',
  },
];

export const FINANCE_DOCUMENTS = [
  {
    id: 'doc-id',
    title: 'Valid Government Photo ID',
    detail: 'Unexpired driver’s license matching the primary applicant name.',
  },
  {
    id: 'doc-income',
    title: 'Proof of Income',
    detail: 'Two most recent pay stubs, or last two years of tax returns if self-employed.',
  },
  {
    id: 'doc-residence',
    title: 'Proof of Residence',
    detail: 'Recent utility bill, lease agreement, or mortgage statement within 60 days.',
  },
  {
    id: 'doc-insurance',
    title: 'Auto Insurance Binder',
    detail: 'Active comprehensive and collision policy covering the new vehicle VIN.',
  },
  {
    id: 'doc-down',
    title: 'Down Payment Method',
    detail: 'Cashier’s check, wire confirmation, or verified debit funds at signing.',
  },
  {
    id: 'doc-trade',
    title: 'Trade-In Title & Payoff (Optional)',
    detail: 'Current registration, lienholder payoff letter, and all spare key fobs.',
  },
];
