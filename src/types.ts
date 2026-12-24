export type Locale = 'en' | 'zh'

export type Topic = 'Policy' | 'Legal' | 'Reliability' | 'Quality' | 'Safety'

export type Bilingual = {
  en: string
  zh: string
}

export type Attachment = {
  path: string
  label: Bilingual
  type: 'image' | 'pdf'
}

export type Thread = {
  id: string
  exhibitNumber: string
  category: 'Primary Source' | 'Community Report'
  topic: Topic
  starred: boolean
  date: string
  from: {
    name: string
    handle: string
  }
  to: Bilingual
  subject: Bilingual
  snippet: Bilingual
  body: { en: string[]; zh: string[] }
  quotes: string[]
  attachments: Attachment[]
  sourceUrls: Array<{ label: Bilingual; url: string }>
}

export type Dataset = {
  schemaVersion: string
  project: {
    name: string
    tagline: Bilingual
    repoOwner: string
    timeSpan?: string
  }
  threads: Thread[]
}
