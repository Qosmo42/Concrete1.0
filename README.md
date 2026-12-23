# BioTwinX

Empower Your Wellness Journey with AI Insights

## Tech Stack

- **Next.js 13** (App Router)
- **TypeScript**
- **Tailwind CSS** & **shadcn/ui** (Radix UI)
- **Zustand** (local state & `localStorage` persistence)
- **Recharts** (wellness charts & trends)
- **Framer Motion** (UI animations)

## 🧠 Overview

**BioTwinX** is an innovative AI-powered wellness companion designed to enhance your self-health and emotional well-being.

### Why BioTwinX?

This project empowers users to understand and improve their health through advanced analytics and personalized insights. The core features include:

- 🧠 **AI-Powered Wellness Insights**: Get tailored health recommendations based on your unique data.
- 🎤 **Voice and Selfie Analysis**: Analyze stress levels and biological age through voice recordings and selfies.
- 📓 **Emotional Journaling**: Engage in self-reflection with AI-assisted journaling for mental wellness.
- 🔒 **Privacy-Focused Architecture**: Your data is stored locally, ensuring your privacy is prioritized.
- 💻 **Responsive UI with Tailwind CSS**: Enjoy a modern, responsive design that enhances user experience across devices.
- 🌈 **Customizable Theme Support**: Switch between themes for a personalized and accessible interface.


## 📐 Architecture

BioTwinX is designed to run entirely in the browser, prioritizing privacy and local data storage:

- All user data is stored locally using Zustand's persistence
- No user accounts or server-side storage
- AI processing is performed via API calls to open-source models

## 🧠 AI Models

BioTwinX leverages several AI models for its features:

1. **Face Analysis Model**: For biological age estimation
2. **Voice Analysis Model**: For stress/fatigue detection
3. **NLP Model**: For emotional state analysis from journal entries
4. **Multimodal LLM**: For generating personalized wellness advice

## 🔒 Privacy & Ethics

### Privacy-First Approach

- No data leaves your device without explicit consent
- All processing happens locally when possible
- No user accounts or personal identification required
- Clear data deletion options

### Ethical AI Principles

- **Transparency**: Clear disclosure of how AI is used in the application
- **User Control**: Users maintain ownership and control of their data
- **Accuracy**: Continuous improvement of models for better insights
- **Wellness Focus**: Designed to supplement, not replace, professional health advice

### Disclaimer

BioTwinX is not a medical device and should not be used for diagnosis, treatment, or prevention of any disease or health condition. The estimates and suggestions provided are for informational purposes only. Always consult with healthcare professionals for medical advice.

## 🔍 Model Transparency

- Biological age estimation has a typical margin of error of ±3-5 years
- Voice stress analysis is based on acoustic features, not content analysis
- Emotional analysis from text uses sentiment analysis and emotion classification
- All recommendations are generated using general wellness principles

## 🚀 Getting Started

1. Navigate to the project directory
2. Install dependencies: `npm install`
3. Run the development server: `npm run dev`
4. Open http://localhost:3000 in your browser

## 📁 Project Structure

```
/
├── app/                # Next.js app directory
│   ├── selfie/         # Biological age estimation
│   ├── voice/          # Voice stress/fatigue analysis
│   ├── journal/        # Emotional journaling
│   └── insights/       # Data visualization and trends
├── components/         # Reusable UI components
├── lib/                # Utilities and state
│   ├── store.ts        # Zustand state management
│   └── ai-utils.ts     # AI processing utilities
└── data/               # Local sample data
```