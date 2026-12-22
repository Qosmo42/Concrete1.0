# 🚀 StatNova AI — Intelligent Competency-Based Learning & Development Platform

**Innovating Statistical Learning Through AI.**

StatNova AI is an AI-powered personalized learning platform designed to strengthen capacity building in India's Official Statistical System. It identifies learners' competency gaps, recommends personalized learning resources, generates quizzes and MCQs from uploaded study materials, and provides an AI-powered learning assistant to support continuous learning and skill development.

## 🚀 Project Overview

Traditional learning platforms often provide the same learning materials to every learner without considering individual knowledge levels or competency gaps.

StatNova AI addresses this challenge using Artificial Intelligence, document processing, and Retrieval-Augmented Generation (RAG).

Learners can upload educational materials, interact with an AI learning assistant, generate quizzes, assess their knowledge, and monitor their learning progress. Administrators can manage the learning environment, monitor learner performance, and analyze competency development through dashboards and analytics.

The platform is designed to support future integration with the iGOT Karmayogi ecosystem.

## ✨ Key Features

- **🔐 Secure Authentication:** JWT-based authentication with role-based access control.
- **👨‍🎓 Learner Dashboard:** Personalized learning overview, progress tracking, and learning activities.
- **🛡️ Admin Dashboard:** Administrative monitoring and learner performance management.
- **📊 Competency Gap Analysis:** Identify knowledge and skill gaps based on competency frameworks.
- **🎯 Personalized Recommendations:** Recommend relevant learning resources based on identified competency gaps.
- **📄 Multi-Format Document Upload:** Upload PDF, DOCX, PPTX, and TXT learning materials.
- **🤖 AI Learning Assistant:** Ask questions and receive answers grounded in uploaded learning content.
- **🔍 RAG-Based Document Retrieval:** Extract, chunk, retrieve, and process relevant document information using TF-IDF-based retrieval.
- **📝 Automatic MCQ Generation:** Generate quizzes and multiple-choice questions from uploaded materials.
- **🎚️ Difficulty Levels:** Create questions with different difficulty levels.
- **💡 Answer Explanations:** Provide explanations to help learners understand correct answers.
- **🏷️ Competency Tags:** Associate quiz questions with relevant competency areas.
- **📈 Quiz Assessment:** Evaluate learner answers and calculate assessment scores.
- **📚 Attempt History:** Maintain records of previous quiz attempts.
- **🔥 Progress Analytics:** Track learning performance and competency improvements.
- **🗺️ Competency Heatmap:** Visualize competency strengths and development areas.
- **🔗 iGOT Integration Ready:** Configurable connector for authorized iGOT Karmayogi API integration.
- **📋 Audit Logs:** Maintain records of important platform activities.
- **🐳 Docker Support:** Simplified application deployment using Docker Compose.

## 🛠️ Technologies Used

| Technology | Purpose |
|---|---|
| Python 3.14 | Backend development |
| FastAPI | REST API development |
| Uvicorn | ASGI application server |
| HTML5 | Frontend structure |
| CSS3 | Styling and responsive design |
| JavaScript | Frontend functionality |
| JWT | Authentication and authorization |
| TF-IDF | Document retrieval |
| RAG | Grounded AI question answering |
| PostgreSQL | Relational database support |
| pgvector | Vector database readiness |
| Docker | Containerization and deployment |
| OpenAI-Compatible API | Optional external LLM integration |
| iGOT Karmayogi Connector | Future authorized ecosystem integration |

## 📂 Project Structure

```text
StatNova_AI/
│
├── backend/
│   ├── app/
│   │   ├── main.py
│   │   ├── routes/
│   │   ├── models/
│   │   ├── schemas/
│   │   ├── services/
│   │   ├── core/
│   │   └── utils/
│   │
│   ├── requirements.txt
│   └── uploads/
│
├── frontend/
│   ├── index.html
│   ├── css/
│   ├── js/
│   └── assets/
│
├── .env.example
├── .gitignore
├── docker-compose.yml
├── Dockerfile
└── README.md
```

## ⚙️ Installation and Setup

### 1. Clone the Repository

```bash
git clone https://github.com/YOUR_USERNAME/StatNova-AI.git
cd StatNova-AI
```

### 2. Create a Virtual Environment

```bash
python -m venv .venv
```

Activate the virtual environment in Windows PowerShell:

```powershell
.\.venv\Scripts\Activate.ps1
```

### 3. Install Backend Dependencies

```bash
python -m pip install --upgrade pip
pip install -r backend/requirements.txt
```

### 4. Configure Environment Variables

Create the environment file from the example:

```powershell
Copy-Item .env.example .env
```

Configure the required settings in `.env` according to your project configuration.

### 5. Start the Backend Server

```powershell
cd backend
python -m uvicorn app.main:app --reload --port 8000
```

Backend API:

```text
http://localhost:8000
```

API Documentation:

```text
http://localhost:8000/docs
```

### 6. Start the Frontend

Open another terminal from the project root:

```powershell
cd frontend
python -m http.server 5173
```

Open the application in your browser:

```text
http://localhost:5173
```

## 👨‍🎓 Demo Credentials

Use the following sample accounts to explore the platform:

| Role | Email | Password |
|---|---|---|
| Learner | `learner@statlearn.local` | `Learner@123` |
| Admin | `admin@statlearn.local` | `Admin@123` |

**Note:** These are demonstration credentials. Change or disable default accounts before production deployment.

## 🤖 AI and RAG Capabilities

StatNova AI uses document processing and retrieval techniques to provide learning assistance based on uploaded materials.

### RAG Workflow

1. Upload a learning document.
2. Extract text from the uploaded file.
3. Divide the extracted text into smaller chunks.
4. Retrieve relevant content using TF-IDF-based semantic retrieval.
5. Generate a response grounded in the retrieved content.
6. Display the answer with relevant source citations.

### AI Features

- Context-based question answering.
- Learning material summarization and understanding.
- Automatic MCQ and quiz generation.
- Difficulty-based question generation.
- Answer explanations.
- Competency-based learning support.
- Personalized learning recommendations.

### Optional LLM Configuration

The default `AI_PROVIDER=local` configuration works without an external API key.

For an OpenAI-compatible provider, configure the following environment variables:

```env
AI_PROVIDER=openai_compatible
AI_API_KEY=your_api_key
AI_MODEL=your_model_name
```

The AI adapter communicates through the `/chat/completions` endpoint.

## 🔗 iGOT Karmayogi Integration

StatNova AI is designed to support future integration with the iGOT Karmayogi ecosystem.

The connector can be configured using:

```env
IGOT_BASE_URL=your_authorized_igot_base_url
IGOT_API_KEY=your_authorized_igot_api_key
```

Actual integration requires authorized API access and the relevant official API specifications.

## 🐳 Docker Deployment

Run the application using Docker Compose:

```bash
docker compose up --build
```

The backend API is available at:

```text
http://localhost:8000
```

The frontend can be served separately or configured behind a reverse proxy.

## 🎯 Project Objectives

- Identify individual competency gaps among learners.
- Deliver personalized learning recommendations.
- Improve knowledge through AI-generated quizzes and assessments.
- Simplify access to learning materials using an AI assistant.
- Monitor learner progress and competency development.
- Support capacity building within India's Official Statistical System.
- Enable future integration with the iGOT Karmayogi ecosystem.
- Encourage continuous professional learning and development.

## 🔮 Future Enhancements

- Full authorized iGOT Karmayogi API integration.
- Persistent PostgreSQL database deployment.
- Advanced vector-based retrieval using pgvector.
- Support for additional Indian regional languages.
- Voice-enabled AI learning assistant.
- Advanced learning recommendation algorithms.
- Automated competency assessment.
- Real-time learning analytics and reporting.
- Mobile-friendly learning application.
- Single Sign-On (SSO) integration.
- Advanced AI-based learner performance prediction.

## 🔒 Production Security and Improvements

Before production deployment, the platform should include:

- Strong, unique authentication secrets.
- PostgreSQL-based persistent storage.
- HTTPS-enabled communication.
- Managed identity and SSO.
- API rate limiting.
- Malware scanning for uploaded documents.
- Encrypted file storage.
- Approved AI model and provider configuration.
- Authorized iGOT API integration.
- Secure management of environment variables and API keys.

## 🎯 Project Significance

StatNova AI aims to transform traditional learning into a personalized, competency-driven experience.

By combining AI-powered learning assistance, document intelligence, automated assessments, and progress analytics, the platform supports continuous professional development and capacity building.

It provides a technology-driven approach to identifying skill gaps, improving knowledge, and strengthening India's Official Statistical System.

## 👨‍💻 Developer

**GOKILAMANIKANDAN P**

B.E. Computer Science and Engineering

Interested in Artificial Intelligence, Full-Stack Development, Cloud Computing, and DevOps.

## 📄 License

This project is available under the **MIT License**. Refer to the `LICENSE` file for details.

---

⭐ If you find this project useful, consider giving it a star on GitHub!

**StatNova AI — Innovating Statistical Learning Through AI.**
