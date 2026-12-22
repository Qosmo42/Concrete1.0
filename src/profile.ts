export type SkillIcon = 'typescript' | 'react' | 'database'

export interface Profile {
  name: string
  firstLine: string
  lastLine: string
  role: string
  location: string
  email: string
  portfolio: string
  linkedin: string
  bio: string
  skills: { name: string; icon: SkillIcon }[]
}

export const profile: Profile = {
  name: 'Galileon A. Destura',
  firstLine: 'Galileon A.',
  lastLine: 'Destura',
  role: 'Full-stack Web Developer',
  location: 'Davao City, Philippines',
  email: 'galileon.destura@gmail.com',
  portfolio: 'https://destura.abacus.ph/',
  linkedin: 'https://www.linkedin.com/in/galileon-destura-127a87237/',
  bio: 'I build full-stack web applications with a focus on useful interfaces and reliable systems.',
  skills: [
    { name: 'TypeScript', icon: 'typescript' },
    { name: 'React', icon: 'react' },
    { name: 'PostgreSQL', icon: 'database' },
  ],
}
