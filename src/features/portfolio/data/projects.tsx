import {
  AudioLinesIcon,
  BotIcon,
  FilmIcon,
  LayersIcon,
  MicIcon,
  TerminalIcon,
  WorkflowIcon,
} from "lucide-react"

import type { Project } from "../types/projects"

export const PROJECTS: Project[] = [
  {
    id: "zuno",
    title: "Zuno AI",
    period: {
      start: "2026",
    },
    link: "https://github.com/xo-o/zuno",
    skills: [
      "Kotlin",
      "Jetpack Compose",
      "Python",
      "LiveKit",
      "Silero VAD",
      "Deepgram STT",
      "Gemini 2.5 Flash",
      "ElevenLabs TTS",
      "TypeScript",
      "Hono",
      "Drizzle ORM",
    ],
    description: `Low-latency, real-time conversational Voice AI system. [Live demo](https://zuno-xi-weld.vercel.app)
- Native Android app built with Kotlin & Jetpack Compose
- Auth & API server using Node.js, TypeScript, Hono, Better Auth & Drizzle ORM
- Real-time Voice AI worker powered by Python LiveKit Agents, Silero VAD, Deepgram STT, Google Gemini 2.5 Flash LLM, and ElevenLabs TTS over WebRTC`,
    icon: <MicIcon />,
    isExpanded: true,
  },
  {
    id: "combo-sh",
    title: "@combo-sh/cli",
    period: {
      start: "2026",
    },
    link: "https://github.com/xo-o/combo-sh",
    skills: ["TypeScript", "CLI", "MCP Server", "Node.js", "Next.js"],
    description: `Official CLI and Model Context Protocol (MCP) server for [combo.sh](https://combo.sh). [Live demo](https://combo-sh.vercel.app)
- Enables AI agents and developers to interact directly with combo.sh workflows from the terminal or MCP clients`,
    icon: <TerminalIcon />,
    isExpanded: true,
  },
  {
    id: "axle",
    title: "Axle",
    period: {
      start: "2026",
    },
    link: "https://github.com/xo-o/axle",
    skills: ["Python", "AI Agents", "GenAI", "Video Workflows", "Tool Calling"],
    description: `A composable Python toolset for agentic video workflows.
- Atomic tools designed for AI agents covering database operations, asset generation (image, audio, text), storyboard management, and video manipulation`,
    icon: <WorkflowIcon />,
  },
  {
    id: "assistant",
    title: "Assistant (Virtual Advisor)",
    period: {
      start: "2026",
    },
    link: "https://github.com/xo-o/assistant",
    skills: [
      "TypeScript",
      "Google ADK",
      "Google Gen AI SDK",
      "React 19",
      "Next.js",
      "Zod",
      "Langfuse",
      "OpenTelemetry",
      "Drizzle ORM",
      "Supabase",
    ],
    description: `Conversational automotive advisor powered by Google ADK & Google Gen AI SDK. [Live demo](https://assistant-coral-iota.vercel.app)
- Strict Zod contract validation and clean architecture
- Frontend built with React 19, Next.js, Tailwind CSS, and \`assistant-ui\`
- Full LLM tracing & observability with Langfuse Cloud and OpenTelemetry`,
    icon: <BotIcon />,
  },
  {
    id: "react-video-editor",
    title: "React Video Editor",
    period: {
      start: "2025",
    },
    link: "https://github.com/xo-o/react-video-editor",
    skills: ["TypeScript", "React", "Video Editing", "@designcombo", "Canvas"],
    description: `Online React video editor alternative to Canva and CapCut built with \`@designcombo\` components. [Live demo](https://react-video-editor-dc.vercel.app/)`,
    icon: <FilmIcon />,
  },
  {
    id: "audio-analysis",
    title: "Audio Analysis Service (VAD)",
    period: {
      start: "2026",
    },
    link: "https://github.com/xo-o/audio-analysis",
    skills: ["Python", "PyTorch", "Silero VAD", "FFmpeg", "Audio Processing"],
    description: `Voice Activity Detection (VAD) service for UGC videos.
- Combines Silero VAD (PyTorch) with custom energy-based refinement and FFmpeg audio extraction to accurately detect speech onset`,
    icon: <AudioLinesIcon />,
  },
  {
    id: "pixi-controls",
    title: "Pixi Controls",
    period: {
      start: "2025",
    },
    link: "https://github.com/xo-o/pixi-controls",
    skills: ["TypeScript", "React", "PixiJS", "WebGL", "Vite"],
    description: `Interactive canvas and WebGL control primitives built with PixiJS, React, and TypeScript. [Live demo](https://pixi-controls.vercel.app)`,
    icon: <LayersIcon />,
  },
]
