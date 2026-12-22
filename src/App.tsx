import { useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import {
  BarChart3,
  Bookmark,
  BookmarkCheck,
  BookOpen,
  Bot,
  CalendarDays,
  Check,
  ClipboardCopy,
  CircleDollarSign,
  ClipboardList,
  Download,
  FileBadge,
  GraduationCap,
  LayoutDashboard,
  ListChecks,
  MessageCircle,
  Mic,
  MicOff,
  Moon,
  Phone,
  RotateCcw,
  Search,
  Send,
  Settings,
  Sparkles,
  Sun,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react'
import { getHealth, sendChat, testDataConnection, type Health, type Message, type ReplyMode, type ResponseLanguage } from './api'

type View = 'chat' | 'dashboard' | 'study' | 'exam'
type ChatMessage = Message & { studyKind?: 'notes' }
type StorageLocation = 'local' | 'session'
type RecentConversation = { id: string; title: string; messages: ChatMessage[]; updatedAt: number }
type SavedNote = { id: string; title: string; content: string; savedAt: number }

type SpeechResultEvent = {
  results: ArrayLike<ArrayLike<{ transcript: string }>>
}

type SpeechRecognitionLike = {
  lang: string
  interimResults: boolean
  maxAlternatives: number
  onresult: ((event: SpeechResultEvent) => void) | null
  onerror: (() => void) | null
  onend: (() => void) | null
  start: () => void
  stop: () => void
}

type SpeechWindow = Window & {
  SpeechRecognition?: new () => SpeechRecognitionLike
  webkitSpeechRecognition?: new () => SpeechRecognitionLike
}

type QuizQuestion = {
  question: string
  options: string[]
  answerIndex: number
  explanation: string
}

type ActiveQuiz = {
  topic: string
  questions: QuizQuestion[]
  answers: number[]
  currentIndex: number
  score: number | null
}

type QuizRecord = {
  topic: string
  score: number
  total: number
  completedAt: number
}

const quickActions = [
  { label: 'Library Timing', question: 'What are the library timings?', Icon: BookOpen },
  { label: 'Exam Schedule', question: 'What is the latest exam schedule?', Icon: CalendarDays },
  { label: 'Fees', question: 'Explain the college fee structure.', Icon: CircleDollarSign },
  { label: 'Bonafide', question: 'How can I apply for a bonafide certificate?', Icon: FileBadge },
]

const campusCards = [
  {
    title: 'Upcoming examinations',
    detail: 'No verified exam schedule is loaded.',
    Icon: CalendarDays,
    question: 'What are the upcoming official examination dates and schedules?',
    private: false,
  },
  {
    title: 'College announcements',
    detail: 'No verified announcements are loaded.',
    Icon: MessageCircle,
    question: 'What are the latest official college announcements?',
    private: false,
  },
  {
    title: 'Attendance overview',
    detail: 'Personal attendance requires a secure student-portal connection.',
    Icon: BarChart3,
    question: 'How can I check my attendance through the official student portal?',
    private: true,
  },
  {
    title: 'Assignment deadlines',
    detail: 'Personal assignment deadlines require a secure student-portal connection.',
    Icon: ClipboardList,
    question: 'Where can I find the official assignment deadlines for my courses?',
    private: true,
  },
  {
    title: 'Upcoming college events',
    detail: 'No verified event calendar is loaded.',
    Icon: Sparkles,
    question: 'What upcoming college events are on the official calendar?',
    private: false,
  },
]

const studyTasks: { label: string; prompt: string; savesAsNote?: boolean }[] = [
  { label: 'Make study notes', prompt: 'Create clear, well-organized study notes', savesAsNote: true },
  { label: 'Explain simply', prompt: 'Explain the topic in simple language with one helpful example' },
  { label: 'Generate MCQs', prompt: 'Create 5 multiple-choice practice questions and put the answer key with brief explanations at the end' },
  { label: 'Important questions', prompt: 'Suggest important practice questions for revision, without claiming they will appear in an exam' },
  { label: '5-mark answer', prompt: 'Write a concise model answer suitable for a 5-mark question' },
  { label: '10-mark answer', prompt: 'Write a structured model answer suitable for a 10-mark question' },
]

const storageKeys = {
  currentMessages: 'speed-chatbot:messages',
  recentConversations: 'speed-chatbot:recent',
  savedNotes: 'speed-chatbot:notes',
  quizHistory: 'speed-chatbot:quiz-history',
  darkMode: 'speed-chatbot:dark-mode',
}

function makeMessage(
  role: Message['role'],
  content: string,
  usedDataConnector = false,
  studyKind?: ChatMessage['studyKind'],
): ChatMessage {
  return {
    role,
    content,
    id: crypto.randomUUID(),
    createdAt: Date.now(),
    usedDataConnector,
    ...(studyKind ? { studyKind } : {}),
  }
}

function formatTime(timestamp: number): string {
  return new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' }).format(timestamp)
}

function isResponseLanguage(value: string): value is ResponseLanguage {
  return value === 'auto' || value === 'en' || value === 'te'
}

function isReplyMode(value: string): value is ReplyMode {
  return value === 'auto' || value === 'fast' || value === 'detailed'
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isChatMessage(value: unknown): value is ChatMessage {
  return isRecord(value)
    && (value.role === 'user' || value.role === 'assistant')
    && typeof value.content === 'string'
    && typeof value.id === 'string'
    && typeof value.createdAt === 'number'
    && (value.usedDataConnector === undefined || typeof value.usedDataConnector === 'boolean')
    && (value.studyKind === undefined || value.studyKind === 'notes')
}

function isRecentConversation(value: unknown): value is RecentConversation {
  return isRecord(value)
    && typeof value.id === 'string'
    && typeof value.title === 'string'
    && typeof value.updatedAt === 'number'
    && Array.isArray(value.messages)
    && value.messages.every(isChatMessage)
}

function isSavedNote(value: unknown): value is SavedNote {
  return isRecord(value)
    && typeof value.id === 'string'
    && typeof value.title === 'string'
    && typeof value.content === 'string'
    && typeof value.savedAt === 'number'
}

function isQuizRecord(value: unknown): value is QuizRecord {
  return isRecord(value)
    && typeof value.topic === 'string'
    && typeof value.score === 'number'
    && typeof value.total === 'number'
    && typeof value.completedAt === 'number'
}

function readStoredItems<T>(location: StorageLocation, key: string, validate: (value: unknown) => value is T): T[] {
  if (typeof window === 'undefined') return []
  try {
    const storage = location === 'local' ? window.localStorage : window.sessionStorage
    const stored = storage.getItem(key)
    if (!stored) return []
    const parsed: unknown = JSON.parse(stored)
    return Array.isArray(parsed) ? parsed.filter(validate) : []
  } catch (error) {
    console.warn(`Could not read ${key} from browser storage.`, error)
    return []
  }
}

function readDarkMode(): boolean {
  if (typeof window === 'undefined') return false
  try {
    return window.localStorage.getItem(storageKeys.darkMode) === 'true'
  } catch (error) {
    console.warn('Could not read the display preference from browser storage.', error)
    return false
  }
}

function formatLocalDateInput(date: Date): string {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function parseQuizResponse(response: string): QuizQuestion[] | null {
  const fencedJson = response.match(/```(?:json)?\s*([\s\S]*?)```/i)?.[1]
  const firstBrace = response.indexOf('{')
  const lastBrace = response.lastIndexOf('}')
  const jsonText = fencedJson?.trim() || (firstBrace >= 0 && lastBrace > firstBrace ? response.slice(firstBrace, lastBrace + 1) : '')
  if (!jsonText) return null

  try {
    const parsed: unknown = JSON.parse(jsonText)
    if (!isRecord(parsed) || !Array.isArray(parsed.questions) || parsed.questions.length !== 5) return null

    const questions: QuizQuestion[] = []
    for (const item of parsed.questions) {
      if (!isRecord(item) || !Array.isArray(item.options)) return null
      const { question, options, answerIndex, explanation } = item
      if (
        typeof question !== 'string'
        || options.length !== 4
        || !options.every((option) => typeof option === 'string')
        || typeof answerIndex !== 'number'
        || !Number.isInteger(answerIndex)
        || answerIndex < 0
        || answerIndex > 3
        || typeof explanation !== 'string'
      ) return null
      questions.push({ question, options, answerIndex, explanation })
    }
    return questions
  } catch {
    return null
  }
}

function App() {
  const [activeView, setActiveView] = useState<View>('chat')
  const [messages, setMessages] = useState<ChatMessage[]>(() => readStoredItems('session', storageKeys.currentMessages, isChatMessage))
  const [recentConversations, setRecentConversations] = useState<RecentConversation[]>(() => readStoredItems('session', storageKeys.recentConversations, isRecentConversation))
  const [savedNotes, setSavedNotes] = useState<SavedNote[]>(() => readStoredItems('local', storageKeys.savedNotes, isSavedNote))
  const [draft, setDraft] = useState('')
  const [health, setHealth] = useState<Health | null>(null)
  const [healthError, setHealthError] = useState(false)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const [retryConversation, setRetryConversation] = useState<ChatMessage[] | null>(null)
  const [searchOpen, setSearchOpen] = useState(false)
  const [searchTerm, setSearchTerm] = useState('')
  const [menuOpen, setMenuOpen] = useState(false)
  const [officeDialogOpen, setOfficeDialogOpen] = useState(false)
  const [connectionTesting, setConnectionTesting] = useState(false)
  const [connectionMessage, setConnectionMessage] = useState('')
  const [connectionError, setConnectionError] = useState(false)
  const [connectorVerified, setConnectorVerified] = useState(false)
  const [responseLanguage, setResponseLanguage] = useState<ResponseLanguage>('auto')
  const [replyMode, setReplyMode] = useState<ReplyMode>('auto')
  const [voiceEnabled, setVoiceEnabled] = useState(false)
  const [voiceListening, setVoiceListening] = useState(false)
  const [voiceNotice, setVoiceNotice] = useState('')
  const [darkMode, setDarkMode] = useState(readDarkMode)
  const [copiedMessageId, setCopiedMessageId] = useState('')
  const [storageNotice, setStorageNotice] = useState('')
  const [reminderTime, setReminderTime] = useState('')
  const [reminderNotice, setReminderNotice] = useState('')
  const [reminderActive, setReminderActive] = useState(false)
  const [studyTopic, setStudyTopic] = useState('')
  const [studyError, setStudyError] = useState('')
  const [examSubjects, setExamSubjects] = useState('')
  const [examDate, setExamDate] = useState('')
  const [studyMinutes, setStudyMinutes] = useState(90)
  const [quizLoading, setQuizLoading] = useState(false)
  const [quizError, setQuizError] = useState('')
  const [activeQuiz, setActiveQuiz] = useState<ActiveQuiz | null>(null)
  const [quizHistory, setQuizHistory] = useState<QuizRecord[]>(() => readStoredItems('session', storageKeys.quizHistory, isQuizRecord))
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const endRef = useRef<HTMLDivElement>(null)
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null)
  const reminderTimerRef = useRef<number | null>(null)

  useEffect(() => {
    let active = true
    getHealth()
      .then((result) => {
        if (active) setHealth(result)
      })
      .catch(() => {
        if (active) setHealthError(true)
      })
    return () => { active = false }
  }, [])

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })
  }, [messages, pending, error, activeView])

  useEffect(() => () => {
    recognitionRef.current?.stop()
    if ('speechSynthesis' in window) window.speechSynthesis.cancel()
    if (reminderTimerRef.current !== null) window.clearTimeout(reminderTimerRef.current)
  }, [])

  useEffect(() => {
    try {
      window.sessionStorage.setItem(storageKeys.currentMessages, JSON.stringify(messages))
      window.sessionStorage.setItem(storageKeys.recentConversations, JSON.stringify(recentConversations))
      window.sessionStorage.setItem(storageKeys.quizHistory, JSON.stringify(quizHistory))
    } catch {
      setStorageNotice('This browser session could not save chat history or quiz scores.')
    }
  }, [messages, recentConversations, quizHistory])

  useEffect(() => {
    try {
      window.localStorage.setItem(storageKeys.darkMode, String(darkMode))
    } catch {
      setStorageNotice('This browser could not save your display preference.')
    }
  }, [darkMode])

  const visibleMessages = useMemo(() => {
    const needle = searchTerm.trim().toLocaleLowerCase()
    if (!needle) return messages
    return messages.filter((message) => message.content.toLocaleLowerCase().includes(needle))
  }, [messages, searchTerm])
  const visibleRecentConversations = useMemo(() => {
    const needle = searchTerm.trim().toLocaleLowerCase()
    if (!needle) return []
    return recentConversations.filter((conversation) =>
      conversation.title.toLocaleLowerCase().includes(needle)
      || conversation.messages.some((message) => message.content.toLocaleLowerCase().includes(needle)),
    )
  }, [recentConversations, searchTerm])
  const dashboardConversations = useMemo(() => {
    const currentConversation = messages.some((message) => message.role === 'user')
      ? [{
        id: 'current-session',
        title: messages.find((message) => message.role === 'user')?.content ?? 'Current conversation',
        messages,
        updatedAt: messages[messages.length - 1]?.createdAt ?? Date.now(),
      }]
      : []
    return [...currentConversation, ...recentConversations.filter((item) => item.id !== 'current-session')].slice(0, 8)
  }, [messages, recentConversations])

  const apiOnline = health !== null && !healthError
  const today = new Intl.DateTimeFormat(undefined, {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  }).format(new Date())

  function speakAnswer(text: string) {
    if (!voiceEnabled || !('speechSynthesis' in window)) return
    window.speechSynthesis.cancel()
    const utterance = new SpeechSynthesisUtterance(text)
    const hasTeluguText = /[\u0C00-\u0C7F]/.test(text)
    utterance.lang = responseLanguage === 'te' || (responseLanguage === 'auto' && hasTeluguText) ? 'te-IN' : 'en-IN'
    window.speechSynthesis.speak(utterance)
  }

  function clearConversation() {
    setMessages([])
    setDraft('')
    setError('')
    setRetryConversation(null)
    setSearchTerm('')
    setMenuOpen(false)
    inputRef.current?.focus()
  }

  function startNewConversation() {
    if (messages.some((message) => message.role === 'user')) {
      const firstQuestion = messages.find((message) => message.role === 'user')?.content ?? 'Conversation'
      const snapshot: RecentConversation = {
        id: crypto.randomUUID(),
        title: firstQuestion.length > 58 ? `${firstQuestion.slice(0, 55)}…` : firstQuestion,
        messages,
        updatedAt: Date.now(),
      }
      setRecentConversations((conversations) => [snapshot, ...conversations].slice(0, 8))
    }
    clearConversation()
  }

  function openRecentConversation(conversation: RecentConversation) {
    setMessages(conversation.messages)
    setActiveView('chat')
    setSearchOpen(false)
    setSearchTerm('')
    setError('')
    setRetryConversation(null)
  }

  function removeRecentConversation(conversationId: string) {
    setRecentConversations((conversations) => conversations.filter((conversation) => conversation.id !== conversationId))
  }

  async function submitMessage(event?: FormEvent<HTMLFormElement>, question?: string, studyKind?: ChatMessage['studyKind']) {
    event?.preventDefault()
    const content = (question ?? draft).trim()
    if (!content || pending) return

    const userMessage = makeMessage('user', content)
    const conversation = [...messages, userMessage]
    setMessages(conversation)
    setRetryConversation(conversation)
    setDraft('')
    setError('')
    setVoiceNotice('')
    setPending(true)
    try {
      const result = await sendChat(conversation, responseLanguage, replyMode)
      const assistantMessage = makeMessage('assistant', result.reply, result.used_data_connector, studyKind)
      setMessages([...conversation, assistantMessage])
      setRetryConversation(null)
      speakAnswer(result.reply)
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Sorry, I couldn’t get an answer. Please try again.')
    } finally {
      setPending(false)
      inputRef.current?.focus()
    }
  }

  async function retryLastRequest() {
    if (!retryConversation || pending) return
    setPending(true)
    setError('')
    try {
      const result = await sendChat(retryConversation, responseLanguage, replyMode)
      setMessages([...retryConversation, makeMessage('assistant', result.reply, result.used_data_connector)])
      setRetryConversation(null)
      speakAnswer(result.reply)
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Sorry, I couldn’t get an answer. Please try again.')
    } finally {
      setPending(false)
    }
  }

  async function regenerateLastResponse() {
    const lastMessage = messages[messages.length - 1]
    if (!lastMessage || lastMessage.role !== 'assistant' || pending) return
    const conversation = messages.slice(0, -1)
    if (!conversation.length) return
    setPending(true)
    setError('')
    try {
      const result = await sendChat(conversation, responseLanguage, replyMode)
      setMessages([...conversation, makeMessage('assistant', result.reply, result.used_data_connector, lastMessage.studyKind)])
      speakAnswer(result.reply)
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Sorry, I couldn’t regenerate that answer.')
    } finally {
      setPending(false)
    }
  }

  async function copyResponse(message: ChatMessage) {
    try {
      await navigator.clipboard.writeText(message.content)
      setCopiedMessageId(message.id)
      window.setTimeout(() => setCopiedMessageId(''), 1800)
    } catch {
      setStorageNotice('Could not access the clipboard. Select and copy the response instead.')
    }
  }

  function saveStudyNote(message: ChatMessage) {
    const existing = savedNotes.find((note) => note.id === message.id)
    if (existing) return
    const firstLine = message.content.split(/\r?\n/).find((line) => line.trim())?.trim() ?? 'Study notes'
    const note: SavedNote = {
      id: message.id,
      title: firstLine.length > 58 ? `${firstLine.slice(0, 55)}…` : firstLine,
      content: message.content,
      savedAt: Date.now(),
    }
    const updatedNotes = [note, ...savedNotes]
    setSavedNotes(updatedNotes)
    try {
      window.localStorage.setItem(storageKeys.savedNotes, JSON.stringify(updatedNotes))
      setStorageNotice('Study notes saved on this device.')
    } catch {
      setStorageNotice('These notes could not be saved in browser storage.')
    }
  }

  function removeSavedNote(noteId: string) {
    const updatedNotes = savedNotes.filter((note) => note.id !== noteId)
    setSavedNotes(updatedNotes)
    try {
      window.localStorage.setItem(storageKeys.savedNotes, JSON.stringify(updatedNotes))
      setStorageNotice('Study note removed from this device.')
    } catch {
      setStorageNotice('The note was removed for this session but browser storage could not be updated.')
    }
  }

  function exportConversation() {
    if (!messages.length) {
      setStorageNotice('There is no conversation to export yet.')
      return
    }
    const transcript = messages
      .map((message) => `${message.role === 'user' ? 'You' : 'Speed Chatbot'} (${formatTime(message.createdAt)}):\n${message.content}`)
      .join('\n\n')
    const url = URL.createObjectURL(new Blob([transcript], { type: 'text/plain;charset=utf-8' }))
    const link = document.createElement('a')
    link.href = url
    link.download = `speed-chatbot-${new Date().toISOString().slice(0, 10)}.txt`
    document.body.append(link)
    link.click()
    link.remove()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
    setMenuOpen(false)
  }

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault()
      void submitMessage()
    }
  }

  function toggleVoiceInput() {
    if (recognitionRef.current) {
      recognitionRef.current.stop()
      recognitionRef.current = null
      setVoiceListening(false)
      return
    }

    const speechWindow = window as SpeechWindow
    const Recognition = speechWindow.SpeechRecognition ?? speechWindow.webkitSpeechRecognition
    if (!Recognition) {
      setVoiceNotice('Voice input is not supported in this browser. You can type your question instead.')
      return
    }

    const recognition = new Recognition()
    recognition.lang = responseLanguage === 'te'
      ? 'te-IN'
      : responseLanguage === 'en'
        ? 'en-IN'
        : navigator.language.toLowerCase().startsWith('te') ? 'te-IN' : 'en-IN'
    recognition.interimResults = false
    recognition.maxAlternatives = 1
    recognition.onresult = (event) => {
      const latestResult = event.results[event.results.length - 1]
      const transcript = latestResult?.[0]?.transcript?.trim()
      if (transcript) {
        setDraft((current) => current.trim() ? `${current.trim()} ${transcript}` : transcript)
        setVoiceNotice('')
      }
    }
    recognition.onerror = () => {
      setVoiceNotice('Microphone access failed. Check your browser permission and try again.')
      setVoiceListening(false)
      recognitionRef.current = null
    }
    recognition.onend = () => {
      setVoiceListening(false)
      recognitionRef.current = null
    }
    recognitionRef.current = recognition
    setVoiceNotice('Listening…')
    setVoiceListening(true)
    try {
      recognition.start()
    } catch {
      recognitionRef.current = null
      setVoiceListening(false)
      setVoiceNotice('Could not start voice input. Check your microphone permission and try again.')
    }
  }

  function toggleVoiceOutput() {
    if (!voiceEnabled && !('speechSynthesis' in window)) {
      setVoiceNotice('Voice playback is not supported in this browser.')
      return
    }
    if (voiceEnabled && 'speechSynthesis' in window) window.speechSynthesis.cancel()
    setVoiceEnabled((enabled) => !enabled)
    setVoiceNotice('')
  }

  async function runConnectionTest() {
    setConnectionTesting(true)
    setConnectionMessage('')
    setConnectionError(false)
    setConnectorVerified(false)
    try {
      await testDataConnection()
      setConnectorVerified(true)
      setConnectionMessage('College data connection is responding.')
    } catch (requestError) {
      setConnectionError(true)
      setConnectionMessage(requestError instanceof Error ? requestError.message : 'The data connection could not be reached.')
    } finally {
      setConnectionTesting(false)
    }
  }

  function askInChat(question: string, studyKind?: ChatMessage['studyKind']) {
    setActiveView('chat')
    setSearchOpen(false)
    setMenuOpen(false)
    setVoiceNotice('')
    void submitMessage(undefined, question, studyKind)
  }

  function sendStudyTask(taskPrompt: string, savesAsNote = false) {
    if (!studyTopic.trim()) {
      setStudyError('Enter a topic or subject first.')
      return
    }
    setStudyError('')
    askInChat(
      `${taskPrompt} about “${studyTopic.trim()}”. Keep it useful for studying. Do not claim it follows an official college syllabus unless verified material is available.`,
      savesAsNote ? 'notes' : undefined,
    )
  }

  async function generateQuiz(topic: string) {
    const subject = topic.trim()
    if (!subject) {
      setQuizError('Enter a topic or subject first.')
      return
    }
    setQuizLoading(true)
    setQuizError('')
    setActiveQuiz(null)
    setActiveView('exam')
    const quizPrompt = [
      `Create exactly 5 original practice multiple-choice questions about "${subject}".`,
      'Return only valid JSON with this shape: {"questions":[{"question":"...","options":["...","...","...","..."],"answerIndex":0,"explanation":"..."}]}.',
      'Each question must have exactly four options and answerIndex must be an integer from 0 to 3.',
      'Make this a practice quiz, not a prediction of official exam questions. Do not invent college policies or syllabus details.',
    ].join(' ')
    try {
      const result = await sendChat([makeMessage('user', quizPrompt)], responseLanguage, replyMode)
      const questions = parseQuizResponse(result.reply)
      if (!questions) {
        setQuizError('The quiz could not be formatted correctly. Please generate it again.')
        return
      }
      setActiveQuiz({
        topic: subject,
        questions,
        answers: Array.from({ length: questions.length }, () => -1),
        currentIndex: 0,
        score: null,
      })
    } catch (requestError) {
      setQuizError(requestError instanceof Error ? requestError.message : 'The quiz could not be generated. Please try again.')
    } finally {
      setQuizLoading(false)
    }
  }

  function selectQuizAnswer(optionIndex: number) {
    setActiveQuiz((quiz) => {
      if (!quiz || quiz.score !== null) return quiz
      const answers = [...quiz.answers]
      answers[quiz.currentIndex] = optionIndex
      return { ...quiz, answers }
    })
  }

  function moveQuizQuestion(direction: -1 | 1) {
    setActiveQuiz((quiz) => {
      if (!quiz || quiz.score !== null) return quiz
      return {
        ...quiz,
        currentIndex: Math.max(0, Math.min(quiz.questions.length - 1, quiz.currentIndex + direction)),
      }
    })
  }

  function finishQuiz() {
    if (!activeQuiz) return
    if (activeQuiz.answers.some((answer) => answer < 0)) {
      setQuizError('Choose an answer for each question before finishing.')
      return
    }
    const score = activeQuiz.questions.reduce(
      (total, question, index) => total + (question.answerIndex === activeQuiz.answers[index] ? 1 : 0),
      0,
    )
    setActiveQuiz({ ...activeQuiz, score })
    setQuizHistory((history) => [
      { topic: activeQuiz.topic, score, total: activeQuiz.questions.length, completedAt: Date.now() },
      ...history,
    ].slice(0, 10))
    setQuizError('')
  }

  function generateStudyPlan(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const subjects = examSubjects.trim()
    if (!subjects) {
      setStudyError('Add at least one subject to create your plan.')
      return
    }
    if (!examDate) {
      setStudyError('Choose your exam date to create a daily plan.')
      return
    }
    if (studyMinutes < 15 || studyMinutes > 600) {
      setStudyError('Choose a daily target between 15 and 600 minutes.')
      return
    }
    setStudyError('')
    askInChat(
      `Create a personalized study timetable and daily preparation targets for these student-provided subjects: ${subjects}. The student says their exam date is ${examDate} and they can study ${studyMinutes} minutes per day. Include a realistic subject-wise schedule, daily measurable targets, short breaks, and revision checkpoints. Treat this as a suggested study plan, not an official college schedule. Do not add college-specific exam dates or syllabus facts that the student did not provide.`,
    )
  }

  async function setRevisionReminder() {
    if (!reminderTime) {
      setReminderNotice('Choose a time for your daily revision reminder.')
      return
    }
    const [hour, minute] = reminderTime.split(':').map(Number)
    if (!Number.isInteger(hour) || !Number.isInteger(minute)) {
      setReminderNotice('Enter a valid reminder time.')
      return
    }
    if (reminderTimerRef.current !== null) window.clearTimeout(reminderTimerRef.current)

    if ('Notification' in window && Notification.permission === 'default') {
      void Notification.requestPermission().catch(() => {
        setReminderNotice('The in-page reminder is set, but browser notification permission could not be checked.')
      })
    }

    const scheduleNextReminder = () => {
      const now = new Date()
      const nextReminder = new Date()
      nextReminder.setHours(hour, minute, 0, 0)
      if (nextReminder <= now) nextReminder.setDate(nextReminder.getDate() + 1)
      reminderTimerRef.current = window.setTimeout(() => {
        const message = 'Time for your daily revision target.'
        setReminderNotice(message)
        if ('Notification' in window && Notification.permission === 'granted') {
          try {
            new Notification('Speed Chatbot study reminder', { body: message })
          } catch {
            setReminderNotice('Your in-page reminder is active, but the browser notification could not be displayed.')
          }
        }
        scheduleNextReminder()
      }, nextReminder.getTime() - now.getTime())
    }
    scheduleNextReminder()
    setReminderActive(true)
    setReminderNotice(`Daily revision reminder set for ${reminderTime}. Keep this tab open.`)
  }

  function cancelRevisionReminder() {
    if (reminderTimerRef.current !== null) window.clearTimeout(reminderTimerRef.current)
    reminderTimerRef.current = null
    setReminderActive(false)
    setReminderNotice('Revision reminder cancelled.')
  }

  const quizAccuracy = quizHistory.length
    ? Math.round((quizHistory.reduce((total, record) => total + record.score, 0)
      / quizHistory.reduce((total, record) => total + record.total, 0)) * 100)
    : null

  return (
    <main className={`college-app ${darkMode ? 'theme-dark' : ''}`}>
      <section className="chat-window" aria-label="Speed Chatbot">
        <header className="chat-header">
          <div className="college-brand">
            <div className="college-logo"><Bot size={25} strokeWidth={2} /><Sparkles className="logo-sparkle" size={11} /></div>
            <div className="college-title">
              <h1>Speed Chatbot</h1>
              <div className={`online-status ${healthError ? 'status-offline' : ''}`} aria-live="polite">
                <span className="online-dot" />
                <span>{healthError ? 'Offline' : health ? 'Online' : 'Connecting'}</span>
              </div>
            </div>
          </div>
          <div className="header-controls">
            <label className="reply-mode-control">
              <span>Reply mode</span>
              <select value={replyMode} onChange={(event) => {
                if (isReplyMode(event.target.value)) setReplyMode(event.target.value)
              }} aria-label="Reply mode">
                <option value="auto">Auto</option>
                <option value="fast">Fast</option>
                <option value="detailed">Detailed</option>
              </select>
            </label>
            <label className="language-control">
              <span>Reply in</span>
              <select value={responseLanguage} onChange={(event) => {
                if (isResponseLanguage(event.target.value)) setResponseLanguage(event.target.value)
              }} aria-label="Response language">
                <option value="auto">Auto</option>
                <option value="en">English</option>
                <option value="te">తెలుగు</option>
              </select>
            </label>
            <button
              className={`header-icon voice-output-button ${voiceEnabled ? 'action-selected' : ''}`}
              type="button"
              onClick={toggleVoiceOutput}
              aria-label={voiceEnabled ? 'Turn voice replies off' : 'Turn voice replies on'}
              aria-pressed={voiceEnabled}
              title={voiceEnabled ? 'Voice replies on' : 'Voice replies off'}
            >
              {voiceEnabled ? <Volume2 size={19} /> : <VolumeX size={19} />}
            </button>
            <div className="header-actions">
              <button
                className={`header-icon ${searchOpen ? 'action-selected' : ''}`}
                type="button"
                onClick={() => {
                  setActiveView('chat')
                  setSearchOpen((open) => !open)
                  setSearchTerm('')
                }}
                title="Search chat history"
                aria-label={searchOpen ? 'Close chat history search' : 'Search chat history'}
              >
                {searchOpen ? <X size={20} /> : <Search size={20} />}
              </button>
              <button className="header-icon" type="button" onClick={() => setOfficeDialogOpen(true)} aria-label="College office contact" title="College office contact">
                <Phone size={19} />
              </button>
              <div className="menu-anchor">
                <button
                  className={`header-icon ${menuOpen ? 'action-selected' : ''}`}
                  type="button"
                  onClick={() => setMenuOpen((open) => !open)}
                  aria-label="Settings"
                  aria-expanded={menuOpen}
                  title="Settings"
                >
                  <Settings size={19} />
                </button>
                {menuOpen && (
                  <div className="options-menu" role="menu">
                    <div className="menu-status">
                      <span className={`menu-status-dot ${connectorVerified || health?.magnitude_configured ? 'connected' : ''}`} />
                      <span>{connectorVerified ? 'College data connected' : health?.magnitude_configured ? 'Data connector configured' : 'No college data connected'}</span>
                    </div>
                    {connectionMessage && (
                      <p className={`connection-feedback ${connectionError ? 'feedback-error' : ''}`} role="status">{connectionMessage}</p>
                    )}
                    <button type="button" role="menuitem" onClick={() => void runConnectionTest()} disabled={connectionTesting}>
                      <RotateCcw size={15} />
                      {connectionTesting ? 'Testing connection…' : 'Test data connection'}
                    </button>
                    <button type="button" role="menuitem" onClick={startNewConversation}>
                      <MessageCircle size={15} />
                      New conversation
                    </button>
                    <button type="button" role="menuitem" onClick={exportConversation}>
                      <Download size={15} />
                      Export conversation
                    </button>
                    <button type="button" role="menuitem" onClick={() => {
                      setDarkMode((enabled) => !enabled)
                      setMenuOpen(false)
                    }}>
                      {darkMode ? <Sun size={15} /> : <Moon size={15} />}
                      {darkMode ? 'Use light appearance' : 'Use dark appearance'}
                    </button>
                    <button type="button" role="menuitem" onClick={clearConversation}>
                      <X size={15} />
                      Clear conversation
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
        </header>

        <nav className="workspace-nav" aria-label="Student tools">
          <button className={activeView === 'chat' ? 'tab-active' : ''} onClick={() => setActiveView('chat')} type="button"><MessageCircle size={16} />Chat</button>
          <button className={activeView === 'dashboard' ? 'tab-active' : ''} onClick={() => setActiveView('dashboard')} type="button"><LayoutDashboard size={16} />Dashboard</button>
          <button className={activeView === 'study' ? 'tab-active' : ''} onClick={() => setActiveView('study')} type="button"><BookOpen size={16} />Study Assistant</button>
          <button className={activeView === 'exam' ? 'tab-active' : ''} onClick={() => setActiveView('exam')} type="button"><GraduationCap size={16} />Exam Prep</button>
        </nav>

        {activeView === 'chat' && searchOpen && (
          <div className="search-bar">
            <Search size={17} />
            <input
              value={searchTerm}
              onChange={(event) => setSearchTerm(event.target.value)}
              placeholder="Search chat history"
              aria-label="Search chat history"
            />
            {searchTerm && <span className="search-count">{visibleMessages.length + visibleRecentConversations.length} found</span>}
          </div>
        )}

        {activeView === 'chat' && apiOnline && !health?.gemini_configured && (
          <div className="setup-notice" role="status">
            The chat service is online, but Gemini is not configured on the backend yet.
          </div>
        )}
        {storageNotice && (
          <div className="storage-notice" role="status">
            <span>{storageNotice}</span>
            <button type="button" onClick={() => setStorageNotice('')} aria-label="Dismiss notification"><X size={14} /></button>
          </div>
        )}

        {activeView === 'chat' && (
          <>
            <section className="conversation-area" aria-label="Conversation">
              <div className="date-divider"><span />{today}<span /></div>
              {messages.length === 0 ? (
                <div className="welcome-card">
                  <div className="welcome-robot"><Bot size={34} strokeWidth={1.7} /><Sparkles className="robot-sparkle" size={15} /></div>
                  <span className="welcome-label">YOUR CAMPUS, MADE EASIER</span>
                  <h2>Hi there! How can I help?</h2>
                  <p>Ask me about college services, exams, fees, certificates, and more. I’ll only share official details provided by your college. If information isn’t available, I’ll point you to the right office.</p>
                  <div className="welcome-hint"><span className="hint-dot" />Your conversation stays in this browser session.</div>
                </div>
              ) : (
                <div className="message-list" aria-live="polite">
                  {visibleMessages.map((message) => (
                    <article className={`message-row ${message.role}`} key={message.id}>
                      {message.role === 'assistant' && (
                        <div className="message-avatar bot-avatar" aria-hidden="true"><Bot size={18} /></div>
                      )}
                      <div className="message-stack">
                        <div className={`message-bubble ${message.role === 'user' ? 'user-bubble' : 'assistant-bubble'}`}>
                          <p>{message.content}</p>
                        </div>
                        {message.role === 'assistant' && (
                          <div className="message-tools">
                            <button type="button" onClick={() => void copyResponse(message)} aria-label="Copy response" title="Copy response">
                              {copiedMessageId === message.id ? <Check size={13} /> : <ClipboardCopy size={13} />}
                              <span>{copiedMessageId === message.id ? 'Copied' : 'Copy'}</span>
                            </button>
                            {message.studyKind === 'notes' && (
                              <button type="button" onClick={() => saveStudyNote(message)} aria-label="Save study notes" title="Save study notes">
                                {savedNotes.some((note) => note.id === message.id) ? <BookmarkCheck size={13} /> : <Bookmark size={13} />}
                                <span>{savedNotes.some((note) => note.id === message.id) ? 'Saved' : 'Save notes'}</span>
                              </button>
                            )}
                            {message.id === messages[messages.length - 1]?.id && (
                              <button type="button" onClick={() => void regenerateLastResponse()} disabled={pending} aria-label="Regenerate response" title="Regenerate response">
                                <RotateCcw size={13} /><span>Regenerate</span>
                              </button>
                            )}
                          </div>
                        )}
                        <div className="message-details">
                          {message.usedDataConnector && <span className="source-note"><Check size={12} />Verified college data</span>}
                          <time dateTime={new Date(message.createdAt).toISOString()}>{formatTime(message.createdAt)}</time>
                        </div>
                      </div>
                      {message.role === 'user' && <div className="message-avatar user-avatar" aria-hidden="true">You</div>}
                    </article>
                  ))}
                  {searchTerm && visibleMessages.length === 0 && (
                    <div className="no-search-results">No messages match “{searchTerm}”.</div>
                  )}
                  {pending && (
                    <article className="message-row assistant typing-row" aria-label="Speed Chatbot is typing">
                      <div className="message-avatar bot-avatar" aria-hidden="true"><Bot size={18} /></div>
                      <div className="typing-bubble"><span /><span /><span /><span className="typing-label">Thinking</span></div>
                    </article>
                  )}
                  {error && (
                    <div className="chat-error" role="alert">
                      <span>{error}</span>
                      <button type="button" onClick={() => void retryLastRequest()} disabled={!retryConversation || pending}>
                        <RotateCcw size={14} />Try again
                      </button>
                    </div>
                  )}
                  <div ref={endRef} />
                </div>
              )}
              {searchOpen && searchTerm && visibleRecentConversations.length > 0 && (
                <section className="search-history-results" aria-label="Matching recent conversations">
                  <h3>Recent conversations</h3>
                  {visibleRecentConversations.map((conversation) => (
                    <button type="button" key={conversation.id} onClick={() => openRecentConversation(conversation)}>
                      <MessageCircle size={15} />
                      <span>{conversation.title}</span>
                      <time>{formatTime(conversation.updatedAt)}</time>
                    </button>
                  ))}
                </section>
              )}
            </section>

            <footer className="chat-footer">
              <div className="quick-actions" aria-label="Quick questions">
                {quickActions.map(({ label, question, Icon }) => (
                  <button className="quick-action" type="button" key={label} onClick={() => void submitMessage(undefined, question)} disabled={pending}>
                    <Icon size={16} strokeWidth={1.9} />
                    <span>{label}</span>
                  </button>
                ))}
              </div>
              <form className="message-composer" onSubmit={(event) => void submitMessage(event)}>
                <button className={`microphone-button ${voiceListening ? 'listening' : ''}`} type="button" onClick={toggleVoiceInput} aria-label={voiceListening ? 'Stop voice input' : 'Start voice input'} aria-pressed={voiceListening} disabled={pending}>
                  {voiceListening ? <MicOff size={18} /> : <Mic size={18} />}
                </button>
                <textarea
                  ref={inputRef}
                  value={draft}
                  onChange={(event) => setDraft(event.target.value)}
                  onKeyDown={handleKeyDown}
                  placeholder="Type a message..."
                  rows={1}
                  aria-label="Type a message"
                  disabled={pending}
                />
                <span className="composer-hint">Enter to send · Shift + Enter for a new line</span>
                <button className="send-button" type="submit" disabled={!draft.trim() || pending} aria-label="Send message">
                  <Send size={18} />
                </button>
              </form>
              {voiceNotice && <div className="voice-notice" role="status">{voiceNotice}</div>}
              <div className="footer-note">Speed Chatbot can make mistakes. Confirm important details with your college office.</div>
            </footer>
          </>
        )}

        {activeView === 'dashboard' && (
          <section className="tool-view dashboard-view" aria-labelledby="dashboard-title">
            <div className="tool-heading">
              <div>
                <span className="view-eyebrow">YOUR COLLEGE, AT A GLANCE</span>
                <h2 id="dashboard-title">Welcome to your dashboard</h2>
                <p>Only verified public information is shown. Personal records need a secure student-portal connection.</p>
              </div>
              <div className={`data-source-state ${connectorVerified ? 'source-verified' : ''}`}>
                <span />
                {connectorVerified ? 'Data source verified' : health?.magnitude_configured ? 'Connector configured' : 'No college data connected'}
              </div>
            </div>
            <div className="dashboard-grid">
              {campusCards.map(({ title, detail, Icon, question, private: personal }) => (
                <article className="dashboard-card" key={title}>
                  <div className="dashboard-card-top">
                    <div className="dashboard-icon"><Icon size={18} /></div>
                    <span className={`data-tag ${personal ? 'private-tag' : ''}`}>{personal ? 'Private record' : 'Official info'}</span>
                  </div>
                  <h3>{title}</h3>
                  <p>{detail}</p>
                  <button type="button" onClick={() => askInChat(question)}>
                    {personal ? 'How to access' : 'Ask Speed Chatbot'}
                    <span aria-hidden="true">→</span>
                  </button>
                </article>
              ))}
            </div>
            <section className="recent-panel">
              <div className="recent-heading">
                <div><h3>Recent conversations</h3><p>Saved in this browser session.</p></div>
                <button type="button" onClick={() => setActiveView('chat')}><MessageCircle size={14} />Open chat</button>
              </div>
              {dashboardConversations.length === 0
                ? <p className="empty-recent">Start a new conversation from the settings menu to keep a recent-chat shortcut here.</p>
                : <div className="recent-list">{dashboardConversations.map((conversation) => (
                  <article className="recent-item" key={conversation.id}>
                    <button className="recent-open" type="button" onClick={() => openRecentConversation(conversation)}>
                      <span className="recent-message-icon"><MessageCircle size={15} /></span>
                      <span className="recent-title">{conversation.title}</span>
                      <time>{conversation.id === 'current-session' ? 'Current' : formatTime(conversation.updatedAt)}</time>
                    </button>
                    {conversation.id !== 'current-session' && (
                      <button className="recent-remove" type="button" onClick={() => removeRecentConversation(conversation.id)} aria-label={`Remove recent conversation ${conversation.title}`} title="Remove from recent conversations">
                        <X size={14} />
                      </button>
                    )}
                  </article>
                ))}</div>}
            </section>
            <section className="services-panel">
              <div className="services-heading">
                <div className="dashboard-icon"><ListChecks size={18} /></div>
                <div><h3>Quick access to student services</h3><p>Ask the assistant for verified guidance.</p></div>
              </div>
              <div className="service-links">
                {[
                  ['Admissions', 'What are the official admission requirements and application steps?'],
                  ['Departments', 'What departments does the college have? Only share verified information.'],
                  ['Academic calendar', 'Where can I find the official academic calendar?'],
                  ['Student services', 'What student services are available at the college?'],
                ].map(([label, question]) => (
                  <button key={label} type="button" onClick={() => askInChat(question)}>{label}<span aria-hidden="true">↗</span></button>
                ))}
              </div>
            </section>
          </section>
        )}

        {activeView === 'study' && (
          <section className="tool-view study-view" aria-labelledby="study-title">
            <div className="tool-heading">
              <div>
                <span className="view-eyebrow">LEARN IT YOUR WAY</span>
                <h2 id="study-title">AI Study Assistant</h2>
                <p>Enter a topic, then choose the kind of help you need. Answers use your selected language.</p>
              </div>
              <div className="study-heading-icon"><GraduationCap size={26} /></div>
            </div>
            <label className="field-label" htmlFor="study-topic">Topic or subject</label>
            <input id="study-topic" className="tool-input topic-input" value={studyTopic} onChange={(event) => setStudyTopic(event.target.value)} placeholder="e.g. Photosynthesis, data structures, accounting…" />
            {studyError && <p className="inline-form-error" role="alert">{studyError}</p>}
            <div className="study-task-grid">
              {studyTasks.map(({ label, prompt, savesAsNote }, index) => (
                <button className="study-task" key={label} type="button" onClick={() => sendStudyTask(prompt, savesAsNote)} disabled={pending}>
                  <span className="study-task-number">0{index + 1}</span>
                  <span>{label}</span>
                  <span className="task-arrow" aria-hidden="true">↗</span>
                </button>
              ))}
            </div>
            <div className="study-quiz-callout">
              <div className="dashboard-icon"><ListChecks size={19} /></div>
              <div><h3>Test what you’ve learned</h3><p>Generate a 5-question interactive practice quiz and track your score.</p></div>
              <button type="button" onClick={() => void generateQuiz(studyTopic)} disabled={quizLoading}>Create quiz</button>
            </div>
            <section className="saved-notes-panel">
              <div className="recent-heading">
                <div><h3>Saved study notes</h3><p>Stored only on this device.</p></div>
                <Bookmark size={16} />
              </div>
              {savedNotes.length === 0
                ? <p className="empty-recent">Use “Make study notes,” then choose Save notes on the assistant response.</p>
                : <div className="saved-notes-list">{savedNotes.map((note) => (
                  <article key={note.id}>
                    <div className="saved-note-heading"><strong>{note.title}</strong><time>{new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' }).format(note.savedAt)}</time></div>
                    <p>{note.content}</p>
                    <button type="button" onClick={() => removeSavedNote(note.id)} aria-label={`Delete saved note ${note.title}`}><Trash2 size={13} />Remove note</button>
                  </article>
                ))}</div>}
            </section>
            <p className="tool-disclaimer">Study materials are for practice and do not represent official syllabus or exam predictions unless your verified college materials are connected.</p>
          </section>
        )}

        {activeView === 'exam' && (
          <section className="tool-view exam-view" aria-labelledby="exam-title">
            <div className="tool-heading">
              <div>
                <span className="view-eyebrow">PREPARE WITH A PLAN</span>
                <h2 id="exam-title">Smart Exam Prep</h2>
                <p>Build a revision plan from your subjects and date, or take an AI-generated practice test.</p>
              </div>
              <div className="study-heading-icon"><CalendarDays size={24} /></div>
            </div>
            <form className="plan-form" onSubmit={generateStudyPlan}>
              <label className="field-label" htmlFor="exam-subjects">Subjects</label>
              <input id="exam-subjects" className="tool-input" value={examSubjects} onChange={(event) => setExamSubjects(event.target.value)} placeholder="e.g. Biology, Chemistry, Mathematics" />
              <div className="plan-fields">
                <div>
                  <label className="field-label" htmlFor="exam-date">Your exam date</label>
                  <input id="exam-date" className="tool-input" type="date" min={formatLocalDateInput(new Date())} value={examDate} onChange={(event) => setExamDate(event.target.value)} />
                </div>
                <div>
                  <label className="field-label" htmlFor="study-minutes">Study time per day</label>
                  <div className="minutes-input"><input id="study-minutes" className="tool-input" type="number" min={15} max={600} step={15} value={studyMinutes} onChange={(event) => setStudyMinutes(Number(event.target.value))} /><span>minutes</span></div>
                </div>
              </div>
              {studyError && <p className="inline-form-error" role="alert">{studyError}</p>}
              <button className="primary-tool-button" type="submit" disabled={pending}><Sparkles size={16} />Create my study plan</button>
              <p className="tool-disclaimer">Plans are suggestions based on the subjects and date you enter, not official college schedules.</p>
            </form>

            <section className="reminder-panel">
              <div className="reminder-copy">
                <div className="dashboard-icon"><CalendarDays size={17} /></div>
                <div><h3>Daily revision reminder</h3><p>In-app reminders run while this tab stays open. Browser notifications are optional.</p></div>
              </div>
              <div className="reminder-controls">
                <label className="visually-hidden" htmlFor="reminder-time">Reminder time</label>
                <input id="reminder-time" className="tool-input" type="time" value={reminderTime} onChange={(event) => setReminderTime(event.target.value)} />
                <button type="button" onClick={() => void setRevisionReminder()}>Set reminder</button>
                {reminderActive && <button className="cancel-reminder" type="button" onClick={cancelRevisionReminder}>Cancel</button>}
              </div>
              {reminderNotice && <p className="reminder-status" role="status">{reminderNotice}</p>}
            </section>

            <div className="mock-test-panel">
              <div className="mock-test-heading">
                <div><h3>Mock test</h3><p>Generate five practice questions for a subject.</p></div>
                <button type="button" onClick={() => void generateQuiz(examSubjects.split(',')[0] ?? '')} disabled={quizLoading || !examSubjects.trim()}>
                  <ListChecks size={15} />Start mock test
                </button>
              </div>
              {quizLoading && <div className="quiz-loading"><span className="mini-spinner" />Preparing your questions…</div>}
              {quizError && <p className="inline-form-error" role="alert">{quizError}</p>}
              {activeQuiz && (
                <div className="active-quiz">
                  {activeQuiz.score === null ? (
                    <>
                      <div className="quiz-progress">
                        <span>{activeQuiz.topic}</span>
                        <span>Question {activeQuiz.currentIndex + 1} of {activeQuiz.questions.length}</span>
                      </div>
                      <h4>{activeQuiz.questions[activeQuiz.currentIndex].question}</h4>
                      <div className="quiz-options">
                        {activeQuiz.questions[activeQuiz.currentIndex].options.map((option, index) => (
                          <button
                            key={`${activeQuiz.currentIndex}-${option}`}
                            type="button"
                            className={activeQuiz.answers[activeQuiz.currentIndex] === index ? 'option-selected' : ''}
                            onClick={() => selectQuizAnswer(index)}
                            aria-pressed={activeQuiz.answers[activeQuiz.currentIndex] === index}
                          >
                            <span>{String.fromCharCode(65 + index)}</span>{option}
                          </button>
                        ))}
                      </div>
                      <div className="quiz-controls">
                        <button type="button" onClick={() => moveQuizQuestion(-1)} disabled={activeQuiz.currentIndex === 0}>Previous</button>
                        {activeQuiz.currentIndex < activeQuiz.questions.length - 1
                          ? <button className="primary-tool-button" type="button" onClick={() => moveQuizQuestion(1)}>Next</button>
                          : <button className="primary-tool-button" type="button" onClick={finishQuiz}>Finish quiz</button>}
                      </div>
                    </>
                  ) : (
                    <div className="quiz-results">
                      <div className="score-circle">{activeQuiz.score}<span>/{activeQuiz.questions.length}</span></div>
                      <h4>Practice complete</h4>
                      <p>{Math.round(activeQuiz.score / activeQuiz.questions.length * 100)}% correct · Review the explanations below.</p>
                      <div className="answer-review">
                        {activeQuiz.questions.map((question, index) => (
                          <article key={question.question}>
                            <strong>{index + 1}. {question.question}</strong>
                            <span className={activeQuiz.answers[index] === question.answerIndex ? 'answer-correct' : 'answer-incorrect'}>
                              Your answer: {question.options[activeQuiz.answers[index]]}
                            </span>
                            {activeQuiz.answers[index] !== question.answerIndex && <span className="answer-correct">Correct answer: {question.options[question.answerIndex]}</span>}
                            <p>{question.explanation}</p>
                          </article>
                        ))}
                      </div>
                      <button className="primary-tool-button" type="button" onClick={() => {
                        setActiveQuiz(null)
                        setQuizError('')
                      }}>Take another quiz</button>
                    </div>
                  )}
                </div>
              )}
            </div>

            <section className="performance-panel">
              <div className="performance-heading"><div><h3>My practice performance</h3><p>Scores stay in this browser session.</p></div>{quizAccuracy !== null && <strong>{quizAccuracy}% average</strong>}</div>
              {quizHistory.length === 0
                ? <p className="empty-performance">Finish a practice quiz to see your scores here.</p>
                : <div className="score-history">{quizHistory.map((record) => (
                  <div key={record.completedAt}><span>{record.topic}</span><strong>{record.score}/{record.total}</strong><time>{formatTime(record.completedAt)}</time></div>
                ))}</div>}
            </section>
          </section>
        )}

        {voiceNotice && activeView !== 'chat' && <div className="global-voice-notice" role="status">{voiceNotice}</div>}

        {officeDialogOpen && (
          <div className="dialog-backdrop" onMouseDown={(event) => {
            if (event.target === event.currentTarget) setOfficeDialogOpen(false)
          }}>
            <section className="office-dialog" role="dialog" aria-modal="true" aria-labelledby="office-dialog-title">
              <button className="dialog-close" type="button" onClick={() => setOfficeDialogOpen(false)} aria-label="Close contact information"><X size={19} /></button>
              <div className="office-icon"><Phone size={21} /></div>
              <h2 id="office-dialog-title">Contact your college office</h2>
              <p>No official phone number is configured in this chatbot. Please use the contact details on your college’s official website or contact the relevant office directly.</p>
              <button className="office-dismiss" type="button" onClick={() => setOfficeDialogOpen(false)}>Got it</button>
            </section>
          </div>
        )}
      </section>
    </main>
  )
}

export default App
