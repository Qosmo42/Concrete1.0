import type { DepartmentId } from './types.ts';

export interface DepartmentOption {
  id: DepartmentId;
  label: string;
  shortLabel: string;
}

export const DEPARTMENTS: DepartmentOption[] = [
  { id: 'all', label: 'All Departments', shortLabel: 'All' },
  { id: 'software-fullstack', label: 'Software & Full-Stack', shortLabel: 'Full-Stack' },
  { id: 'frontend-mobile', label: 'Frontend & Mobile Apps', shortLabel: 'Frontend & Mobile' },
  { id: 'backend-cloud', label: 'Backend, Cloud & DevOps', shortLabel: 'Backend & Cloud' },
  { id: 'data-ai', label: 'Data Science, AI & ML', shortLabel: 'AI & ML' },
  { id: 'analytics-bi', label: 'Data Engineering & BI', shortLabel: 'Data & BI' },
  { id: 'qa-security', label: 'QA, SDET & Cybersecurity', shortLabel: 'QA & Security' },
  { id: 'product', label: 'Product Management', shortLabel: 'Product' },
  { id: 'design', label: 'UI/UX & Product Design', shortLabel: 'UI/UX Design' },
  { id: 'marketing', label: 'Digital Marketing & Growth', shortLabel: 'Marketing' },
  { id: 'sales-bd', label: 'Sales, BD & Partnerships', shortLabel: 'Sales & BD' },
  { id: 'consulting-erp', label: 'Consulting & ERP (SAP/CRM)', shortLabel: 'Consulting & ERP' },
  { id: 'finance', label: 'Finance, Accounting & FP&A', shortLabel: 'Finance' },
  { id: 'operations', label: 'Operations, Supply Chain & PMO', shortLabel: 'Operations' },
  { id: 'hr-people', label: 'HR, Talent & People Ops', shortLabel: 'HR & Talent' },
  { id: 'support', label: 'Customer Success & Support', shortLabel: 'Support' },
];

export const POPULAR_ROLES: string[] = [
  'Full Stack Developer',
  'Frontend / React',
  'Backend Engineer',
  'DevOps / SRE',
  'Data Scientist / AI',
  'Data Analyst',
  'QA / SDET',
  'Product Manager',
  'UI/UX Designer',
  'SAP / Salesforce',
  'Digital Marketing',
  'Sales / Account Exec',
];

const DEPT_RULES: Array<{ id: Exclude<DepartmentId, 'all'>; keywords: RegExp[] }> = [
  {
    id: 'data-ai',
    keywords: [
      /\b(data scientist|machine learning|ml engineer|ai engineer|llm|genai|nlp|computer vision|deep learning|research scientist|mlops|applied scientist)\b/i,
    ],
  },
  {
    id: 'analytics-bi',
    keywords: [
      /\b(data engineer|analytics engineer|data analyst|business intelligence|bi analyst|tableau|power bi|snowflake|etl|data warehouse)\b/i,
    ],
  },
  {
    id: 'qa-security',
    keywords: [
      /\b(qa\b|sdet|automation engineer|quality assurance|test engineer|playwright|selenium|security engineer|cybersecurity|devsecops|appsec|infosec|soc analyst|penetration)\b/i,
    ],
  },
  {
    id: 'frontend-mobile',
    keywords: [
      /\b(front[\s-]?end|ui engineer|react(?:\.js)?|next\.?js|angular|vue|android|ios|kotlin|swift|flutter|react native|mobile engineer|mobile developer)\b/i,
    ],
  },
  {
    id: 'backend-cloud',
    keywords: [
      /\b(back[\s-]?end|devops|sre|site reliability|platform engineer|cloud engineer|kubernetes|terraform|distributed systems|infrastructure|systems engineer|golang|spring boot)\b/i,
    ],
  },
  {
    id: 'software-fullstack',
    keywords: [
      /\b(full[\s-]?stack|software engineer|software developer|sde|product engineer|web developer|application developer|java developer|python developer|node\.?js|architect)\b/i,
    ],
  },
  {
    id: 'product',
    keywords: [
      /\b(product manager|product lead|apm|group product|head of product|product owner|product strategist)\b/i,
    ],
  },
  {
    id: 'design',
    keywords: [
      /\b(ux designer|ui designer|ui\/ux|product designer|user research|design system|figma|creative director|visual designer|brand designer|interaction designer)\b/i,
    ],
  },
  {
    id: 'consulting-erp',
    keywords: [
      /\b(sap\b|salesforce|servicenow|workday consultant|oracle erp|dynamics 365|crm consultant|solutions architect|transformation consultant|technology consultant)\b/i,
    ],
  },
  {
    id: 'marketing',
    keywords: [
      /\b(marketing|growth|seo|sem|performance marketing|content writer|copywriter|social media|brand manager|demand generation|digital marketing|pr manager|communications)\b/i,
    ],
  },
  {
    id: 'sales-bd',
    keywords: [
      /\b(sales|account executive|business development|bdr|sdr|enterprise sales|partnerships|revenue|key account|inside sales|channel partner|presales|solutions consultant)\b/i,
    ],
  },
  {
    id: 'finance',
    keywords: [
      /\b(finance|chartered accountant|ca\b|fp&a|financial analyst|audit|taxation|controller|treasury|investment analyst|accounting)\b/i,
    ],
  },
  {
    id: 'operations',
    keywords: [
      /\b(operations manager|supply chain|logistics|procurement|program manager|project manager|pmo|scrum master|strategy & ops|compliance|legal)\b/i,
    ],
  },
  {
    id: 'hr-people',
    keywords: [
      /\b(hr\b|human resources|talent acquisition|recruiter|recruiting|people partner|hrbp|payroll|l&d|learning and development|people operations)\b/i,
    ],
  },
  {
    id: 'support',
    keywords: [
      /\b(customer success|customer support|technical support|client servicing|implementation specialist|onboarding specialist|support engineer)\b/i,
    ],
  },
];

export function classifyDepartment(
  title: string,
  description = '',
  rawCategory = ''
): Exclude<DepartmentId, 'all'> {
  const primary = `${title} ${rawCategory}`;
  for (const rule of DEPT_RULES) {
    if (rule.keywords.some((rx) => rx.test(primary))) {
      return rule.id;
    }
  }
  const secondary = `${primary} ${description.slice(0, 600)}`;
  for (const rule of DEPT_RULES) {
    if (rule.keywords.some((rx) => rx.test(secondary))) {
      return rule.id;
    }
  }
  return 'software-fullstack';
}

export const SKILL_LEXICON: Array<{ label: string; pattern: RegExp }> = [
  { label: 'TypeScript', pattern: /\btypescript\b/i },
  { label: 'JavaScript', pattern: /\bjavascript\b|\bjs\b/i },
  { label: 'React', pattern: /\breact(?:\.js|js)?\b/i },
  { label: 'Next.js', pattern: /\bnext\.?js\b/i },
  { label: 'Angular', pattern: /\bangular\b/i },
  { label: 'Node.js', pattern: /\bnode\.?js\b|\bnodejs\b/i },
  { label: 'Python', pattern: /\bpython\b/i },
  { label: 'Java', pattern: /\bjava\b/i },
  { label: 'Spring Boot', pattern: /\bspring\s?boot\b/i },
  { label: 'Go', pattern: /\bgolang\b|\bgo\s+developer\b/i },
  { label: 'Rust', pattern: /\brust\b/i },
  { label: 'C++', pattern: /\bc\+\+\b/i },
  { label: 'SQL', pattern: /\bsql\b|\bpostgres(?:ql)?\b|\bmysql\b/i },
  { label: 'NoSQL', pattern: /\bmongodb\b|\bdynamodb\b|\bredis\b|\bnosql\b/i },
  { label: 'GraphQL', pattern: /\bgraphql\b/i },
  { label: 'REST APIs', pattern: /\brest\s?apis?\b|\brestful\b/i },
  { label: 'AWS', pattern: /\baws\b|\bamazon web services\b/i },
  { label: 'GCP', pattern: /\bgcp\b|\bgoogle cloud\b/i },
  { label: 'Azure', pattern: /\bazure\b/i },
  { label: 'Docker', pattern: /\bdocker\b/i },
  { label: 'Kubernetes', pattern: /\bkubernetes\b|\bk8s\b/i },
  { label: 'Terraform', pattern: /\bterraform\b/i },
  { label: 'CI/CD', pattern: /\bci\/cd\b|\bgithub actions\b|\bjenkins\b/i },
  { label: 'System Design', pattern: /\bsystem design\b|\bdistributed systems\b|\bmicroservices\b/i },
  { label: 'Machine Learning', pattern: /\bmachine learning\b|\bml\b|\bscikit-learn\b/i },
  { label: 'PyTorch', pattern: /\bpytorch\b/i },
  { label: 'TensorFlow', pattern: /\btensorflow\b/i },
  { label: 'LLMs / GenAI', pattern: /\bllm\b|\bgenai\b|\bgenerative ai\b|\brag\b|\blangchain\b/i },
  { label: 'Spark', pattern: /\bspark\b|\bpyspark\b|\bdatabricks\b/i },
  { label: 'Kafka', pattern: /\bkafka\b/i },
  { label: 'Snowflake', pattern: /\bsnowflake\b/i },
  { label: 'Power BI', pattern: /\bpower\s?bi\b/i },
  { label: 'Tableau', pattern: /\btableau\b/i },
  { label: 'Excel', pattern: /\bexcel\b|\badvanced excel\b/i },
  { label: 'Figma', pattern: /\bfigma\b/i },
  { label: 'UI/UX', pattern: /\bui\/ux\b|\buser experience\b|\bwireframing\b|\bdesign systems?\b/i },
  { label: 'Product Strategy', pattern: /\bproduct strategy\b|\broadmap\b|\bproduct management\b|\bprd\b/i },
  { label: 'A/B Testing', pattern: /\ba\/b testing\b|\bexperimentation\b/i },
  { label: 'Agile / Scrum', pattern: /\bagile\b|\bscrum\b|\bjira\b/i },
  { label: 'SEO / SEM', pattern: /\bseo\b|\bsem\b|\bgoogle ads\b/i },
  { label: 'Performance Marketing', pattern: /\bperformance marketing\b|\bmeta ads\b|\bpaid acquisition\b|\broas\b/i },
  { label: 'Content Strategy', pattern: /\bcontent strategy\b|\bcopywriting\b|\bbrand storytelling\b/i },
  { label: 'Salesforce', pattern: /\bsalesforce\b|\bcrm\b|\bhubspot\b/i },
  { label: 'B2B Sales', pattern: /\bb2b sales\b|\benterprise sales\b|\bpipeline management\b|\bsaas sales\b/i },
  { label: 'Financial Modeling', pattern: /\bfinancial modeling\b|\bfp&a\b|\bvaluation\b|\bp&l\b/i },
  { label: 'SAP / ERP', pattern: /\bsap\b|\bs\/4hana\b|\berp\b|\bgst\b|\btally\b/i },
  { label: 'Supply Chain', pattern: /\bsupply chain\b|\blogistics\b|\bprocurement\b|\binventory\b/i },
  { label: 'Talent Acquisition', pattern: /\btalent acquisition\b|\brecruitment\b|\bsourcing\b|\bhrbp\b/i },
  { label: 'Customer Success', pattern: /\bcustomer success\b|\bclient retention\b|\bonboarding\b|\bzendesk\b/i },
  { label: 'Kotlin / Android', pattern: /\bkotlin\b|\bandroid\b/i },
  { label: 'Swift / iOS', pattern: /\bswift\b|\bios\b/i },
  { label: 'Tailwind CSS', pattern: /\btailwind\b|\bcss3?\b/i },
  { label: 'QA / Playwright', pattern: /\bplaywright\b|\bselenium\b|\bcypress\b|\bautomation testing\b/i },
  { label: 'Cybersecurity', pattern: /\bcybersecurity\b|\bdevsecops\b|\bsoc\b|\biam\b|\bzero trust\b/i },
];

export function extractSkillsFromText(text: string): string[] {
  const found: string[] = [];
  for (const item of SKILL_LEXICON) {
    if (item.pattern.test(text)) {
      found.push(item.label);
    }
  }
  return found;
}
