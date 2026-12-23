<div align="center">

# ✦ Baithak

### Shaadi Seating Solver

**400 guests. One winter wedding. Two uncles at separate tables.**

A smart wedding seating planner that handles warmth, accessibility,
mixed furniture and last-minute RSVPs.

[🌐 Live Demo](https://main.d3vk7e4k8jzy92.amplifyapp.com) · [🚀 Quick Tour](#-quick-tour)

</div>

---

## 💍 The Problem

Imagine a winter wedding in Jaipur with 400 guests.

- Grandparents need warm seats.
- Wheelchair users need accessible places.
- Two uncles need separate tables.
- The tent house has limited furniture.
- A family of six confirms at the last minute.

Baithak helps organisers solve these constraints and review seating changes before approving them.

## 🚀 Quick Tour

1. Open the [Live Demo](https://main.d3vk7e4k8jzy92.amplifyapp.com).
2. Click **Run 400-guest demo**.
3. Watch the seating plan update.
4. Explore **Private reservations**, **Edit venue** and **History**.

The practice demo reaches **400 seated with zero existing seat assignments changed**.

---

## ✨ Features

| Feature | What it does |
|---|---|
| 🏛️ Venue Canvas | Resize and draw interactive venue layouts |
| 🪑 Mixed Furniture | Round, square, rectangular tables and chair rows |
| 📐 Spatial Planning | Model seating space, aisles and collisions |
| 🔥 Climate View | Automatically position heaters using estimated coverage |
| ♿ Accessibility | Reserve wheelchair-accessible places |
| 👵 Senior Seating | Protect warm seats for senior citizens |
| 🤫 Private Reservations | Keep selected guests at separate tables |
| ✨ Natural Language | Describe venue changes using text |
| 💌 RSVP Directory | Create events, search invitations and respond |
| 🔐 Organizer Access | Protect editing with event passcodes |
| 📱 QR Check-in | Find guests and confirm arrivals |
| 📜 Version History | Compare and restore previous plans |
| 📤 Export | Download public seating lists and private plans |

---

## ☁️ AWS Architecture

```mermaid
flowchart TD
    A[React Frontend on Amplify] --> B[API Gateway]
    B --> C[Gateway Lambda]
    C --> D[AWS Step Functions]
    D --> E[Validate → Layout → Allocate → Review]
    C --> F[(DynamoDB)]
    C --> G[(Amazon S3)]
    C -. Optional .-> H[Amazon Bedrock]
```

### AWS Services

- **Amplify** — Frontend hosting
- **Lambda** — Backend processing
- **Step Functions** — Seating workflow orchestration
- **DynamoDB** — Version tracking
- **S3** — Plan snapshots
- **Bedrock** — Optional natural-language interpretation
- **CDK** — Infrastructure deployment

---

## 🛠️ Tech Stack

| Layer | Technology |
|---|---|
| Frontend | React, TypeScript, SVG |
| Backend | Python |
| Optimization | Google OR-Tools CP-SAT |
| Geometry | Shapely |
| Cloud | AWS |
| Infrastructure | AWS CDK |
| Build | esbuild, npm |

---

## 💻 Run Locally

### Requirements

- Node.js 22 or 24
- Python 3.12
- npm

### Installation

```bash
git clone YOUR_REPOSITORY_URL
cd YOUR_REPOSITORY_NAME

npm ci
npm run build

python3.12 -m venv .venv
source .venv/bin/activate

pip install -r backend/requirements.txt
python server.py
```

Open http://127.0.0.1:8787

For the standalone version, open `dist/index.html` after building.

---

## ☁️ Deploy to AWS

Requirements include Docker, AWS CLI and an authorized AWS account.

```bash
aws sts get-caller-identity

export AWS_REGION=ap-south-1

npx cdk bootstrap "aws://$(aws sts get-caller-identity --query Account --output text)/$AWS_REGION"

bash infra/deploy.sh
```

Deployment may incur AWS charges.

### Optional Bedrock Integration

Set a supported direct foundation model ID before deployment.

```bash
export BEDROCK_MODEL_ID="YOUR_MODEL_ID"
bash infra/deploy.sh
```

Without Bedrock, local language commands remain available.

---

## 🧪 Testing

```bash
npm test
```

Browser tests and deployment verification are documented in
[the technical guide](docs/guide.md).

---

## 📂 Project Structure

```text
baithak/
├── src/                  # React frontend and venue editor
├── backend/              # Python solver and API
├── infra/                # AWS CDK and deployment
├── tests/                # Solver and browser tests
├── docs/                 # Technical documentation
├── build.mjs             # Frontend build
├── server.py             # Local server
├── DEMO.md               # Demo walkthrough
├── .gitignore
└── README.md
```

---

## 🔒 Privacy & Safety

- Event management requires a passcode.
- Public seating lists omit private reservation reasons.
- Keep real guest data and organizer exports private.
- Verify accessibility, egress and heating conditions on site.
- Add individual authentication and rate limiting before production use.

---

## 🧠 How It Works

1. Model the venue and available furniture.
2. Calculate seating capacity and spatial constraints.
3. Apply warmth, accessibility and separation rules.
4. Optimize assignments while preserving existing seats where possible.
5. Present changes for organizer approval.
6. Save the approved version.

The solver is time-bounded and may leave some guests unseated when
constraints cannot be satisfied.

---

## 🙌 Credits

Built with React, TypeScript, Python, OR-Tools, Shapely and AWS.

Icons by Lucide. Fonts by DM Sans and Young Serif.

OpenAI Codex assisted with implementation and testing.

See [THIRD_PARTY.txt](THIRD_PARTY.txt) for dependency licenses.

---

<div align="center">

### ✦ Baithak

**Every guest has a place.**

[Try the live app](https://main.d3vk7e4k8jzy92.amplifyapp.com)

</div># Baithak
# Baithak
