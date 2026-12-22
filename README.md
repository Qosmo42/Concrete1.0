# BrainScan AI

**AI-Assisted Brain MRI Analysis Platform**

BrainScan AI is a doctor-centric web application for managing patient records, uploading brain MRI scans, getting AI-assisted classification with Grad-CAM explanations, and generating PDF reports. It combines a deep-learning study (7 model configurations on 2 datasets) with a full-stack application: React, Express, MongoDB and a separate FastAPI inference service.

> **Academic prototype only.** BrainScan AI is a decision-support demonstration. It is not a clinically validated diagnostic tool and does not replace a radiologist or other medical professional. Use de-identified test images only.

Final-year project, Department of Information Technology, Sarvajanik College of Engineering and Technology, Sarvajanik University (2026-27).


![Doctor dashboard](docs/screenshots/dashboard.png)
![AI analysis with Grad-CAM](docs/screenshots/ai-analysis.png)

## Features

**Doctor workspace**
- Register and sign in; create and edit patient records
- Upload MRI images (PNG/JPG, up to 50 MB) to private storage
- MRI viewer with zoom, pan and contrast controls
- One-click AI analysis: predicted class, confidence, class probabilities and Grad-CAM heatmap
- Saved results: reopening a scan shows the stored analysis without re-running the model
- Clinical notes and recommendation, draft reports, finalized PDF reports

**Administrator workspace**
- System overview metrics and a 14-day upload activity chart
- Doctor account management (activate / deactivate)
- Monitoring of patients, scans and reports (metadata and status only; admins cannot read clinical notes)
- Model insights and an audit log

**Security**
- bcrypt password hashing; JWT in an HttpOnly cookie (7-day expiry)
- Role-based access and doctor ownership checks on every patient, scan and report
- Rate limiting on authentication endpoints; exact-origin CORS
- Zod request validation; MRI type, signature and size checks (DICOM is rejected)
- Private Cloudinary assets opened only through short-lived signed URLs
- Audit log of key actions (patients, scans, reports, doctor accounts)

## Tech stack

| Layer | Technology |
|---|---|
| Frontend | React, Vite, React Router, Tailwind CSS v4 |
| Backend | Node.js, Express, Mongoose, Zod |
| Authentication | JWT (HttpOnly cookie), bcryptjs |
| Database | MongoDB Atlas |
| File storage | Cloudinary (private assets) |
| AI service | Python, FastAPI, TensorFlow / Keras |
| Reports | PDFKit |

## Architecture

```text
Browser (React + Vite)
        |
        v
Express API gateway  -- auth, role and ownership checks, validation
   |        |        |            |
   v        v        v            v
MongoDB  Cloudinary  FastAPI     PDFKit
Atlas    (private)   (model +    (PDF
                     Grad-CAM)   reports)
```

The browser talks only to Express. Express handles authentication, the patient/scan/report APIs, private storage, and the gateway call to the FastAPI service.

## Model and results

Four architecture families were compared: a custom CNN, ResNet50, DenseNet121 and EfficientNetB0 (each pretrained model with transfer learning and fine-tuning, 7 configurations in total). The selected model is the **fine-tuned ResNet50**.

| Model | Dataset A accuracy | Dataset B accuracy |
|---|---|---|
| **ResNet50 fine-tuned** | **93.24%** | **92.27%** |
| ResNet50 transfer | 89.84% | 89.12% |
| Custom CNN | 89.90% | 88.40% |
| DenseNet121 fine-tuned | 85.48% | 82.73% |
| EfficientNetB0 fine-tuned | 85.48% | 79.68% |
| EfficientNetB0 transfer | 83.59% | 76.44% |
| DenseNet121 transfer | 82.01% | 78.69% |

- **Dataset A:** Brain Tumor MRI Dataset (Kaggle, M. Nickparvar): 7,013 images, internal test set of 1,584.
- **Dataset B:** BRISC 2025, balanced evaluation subset of 1,112 images (278 per class), never used for training or tuning.
- Classes: Glioma, Meningioma, No Tumor, Pituitary.
- Dataset B is a supplementary evaluation, not confirmed patient-level independent validation.

## Project structure

```text
brain-scan-ai/
├── client/        React + Vite application
├── server/        Express API, MongoDB models, services
├── ai-service/    FastAPI inference service (model, configs, Grad-CAM)
└── README.md
```

## Requirements

- Node.js 20.19 or later and npm
- Python 3.10 to 3.12 (TensorFlow 2.20)
- A MongoDB Atlas cluster and connection string (use a fresh database)
- A Cloudinary account (cloud name, API key, API secret)
- The final model file and its config files (see step 3)

## Setup

### 1. Clone and install

```bash
git clone https://github.com/NeelMandanka/Brain-Scan-AI.git
cd Brain-Scan-AI
npm install
```

This installs the `client` and `server` npm workspaces.

### 2. Configure the Express server

```bash
cp server/.env.example server/.env
```

Fill in `server/.env`:

```dotenv
NODE_ENV=development
PORT=4000
MONGODB_URI=mongodb+srv://<user>:<password>@<cluster>/<database>
MONGODB_DB_NAME=brainscan_conversion
JWT_SECRET=<random secret, at least 32 characters>
CLIENT_ORIGIN=http://localhost:5173
CLOUDINARY_CLOUD_NAME=<cloud-name>
CLOUDINARY_API_KEY=<api-key>
CLOUDINARY_API_SECRET=<api-secret>
AI_SERVICE_URL=http://localhost:8000/analyze
AI_SERVICE_API_KEY=<shared random secret>
```

Generate two different random secrets:

```bash
openssl rand -hex 32   # use for JWT_SECRET
openssl rand -hex 32   # use for AI_SERVICE_API_KEY
```

In MongoDB Atlas, add your current IP under **Network Access** and make sure the database user has read/write access.

### 3. Add the model and config files

The model file (`*.keras`) is not stored in Git because of its size. Get the final fine-tuned ResNet50 model from the project team: **https://drive.google.com/file/d/111DAJ5Omx3Wpi8XwdepDeUB7wkTBspvX/view?usp=sharing**, and place it at:

```text
ai-service/models/ResNet50_Fine_Tuned.keras
```

Create the folder first if it does not exist (`mkdir -p ai-service/models`). These config files must be from the same model run:

```text
ai-service/config/resnet50_class_names.json
ai-service/config/resnet50_preprocessing_config.json
ai-service/gradcam/resnet50_gradcam_config.json
```

If your model file has a different name or location, change `MODEL_PATH` in `ai-service/.env`. The preprocessing config must match what the model was trained with, and the Grad-CAM config must name a convolutional layer that exists in the loaded model.

### 4. Start the AI service (FastAPI)

```bash
cd ai-service
python3 -m venv .venv
source .venv/bin/activate
python -m pip install --upgrade pip
python -m pip install -r requirements.txt
cp .env.example .env
```

Set the same `AI_SERVICE_API_KEY` in `ai-service/.env` as in `server/.env`, then run:

```bash
set -a; source .env; set +a
python -m uvicorn main:app --host 0.0.0.0 --port 8000
```

Check it in another terminal:

```bash
curl http://localhost:8000/health
```

The response should include `"loaded": true`. If startup fails, the model, config or dependency setup needs attention.

### 5. Start the Express server

From the repository root, in a new terminal:

```bash
npm run dev:server
```

Expected: `BrainScan API listening on port 4000`. Check it with `curl http://localhost:4000/api/health` (expected `{"status":"ok"}`).

### 6. Start the React client

From the repository root, in a new terminal:

```bash
npm run dev:client
```

Open <http://localhost:5173>. Vite proxies `/api` to Express on port 4000. If your backend runs on a different address, copy `client/.env.example` to `client/.env` and set `VITE_BACKEND_ORIGIN`.

### 7. Create doctor and admin accounts

1. Register a doctor at <http://localhost:5173/register>. Public sign-up only creates doctor accounts.
2. To make an account an administrator, run from the repository root:

```bash
npm run admin:promote --workspace @brainscan/server -- doctor@example.com
```

3. Sign out and sign in again to see the admin workspace.

## Environment variables

| File | Variable | Purpose |
|---|---|---|
| `server/.env` | `PORT` | Express port (default 4000) |
| | `MONGODB_URI`, `MONGODB_DB_NAME` | Atlas connection and database name |
| | `JWT_SECRET` | Signs session tokens |
| | `CLIENT_ORIGIN` | Allowed frontend origin for CORS |
| | `CLOUDINARY_*` | Private file storage credentials |
| | `AI_SERVICE_URL` | FastAPI `/analyze` endpoint |
| | `AI_SERVICE_API_KEY` | Shared secret with the AI service |
| `ai-service/.env` | `AI_SERVICE_API_KEY` | Must match the server value |
| | `MODEL_PATH` | Path to the `.keras` model |
| | `CLASS_NAMES_PATH`, `PREPROCESSING_PATH`, `GRADCAM_CONFIG_PATH` | Config file paths |
| | `IMAGE_FETCH_TIMEOUT_SECONDS` | Timeout when fetching the image |
| `client/.env` | `VITE_API_BASE_URL`, `VITE_BACKEND_ORIGIN` | API path and backend address |

Never commit `.env` files. Only the `.env.example` files belong in Git.

## Scripts

| Command (from repository root) | What it does |
|---|---|
| `npm run dev:client` | Start the Vite dev server |
| `npm run dev:server` | Start Express with file watching |
| `npm run build:client` | Production build of the client |
| `npm run test:server` | Run server tests (AI gateway, PDF generation) |
| `npm run admin:promote --workspace @brainscan/server -- <email>` | Make a doctor an admin |

## API overview

| Area | Examples |
|---|---|
| Auth | `POST /api/auth/sign-up/email`, `POST /api/auth/sign-in/email`, `GET /api/auth/get-session` |
| Patients | `GET/POST /api/patients`, `PATCH /api/patients/:patientId` |
| Scans | `GET/POST /api/scans`, `POST /api/scans/:scanId/analyze` |
| Reports | `POST /api/reports`, `PATCH /api/reports/:reportId/finalize`, `GET /api/reports/:reportId/pdf` |
| Admin | `GET /api/admin/overview`, `GET /api/admin/doctors`, `GET /api/audit-logs` |

The exact contract between Express and the AI service is in [`server/AI_SERVICE_CONTRACT.md`](server/AI_SERVICE_CONTRACT.md).

## How AI analysis works

1. The doctor clicks **Analyze** on a scan.
2. Express checks that the doctor owns the scan and creates a short-lived private image URL.
3. Express sends that URL to the FastAPI service with the shared API key.
4. FastAPI loads the image, preprocesses it, runs the model and builds the Grad-CAM overlay.
5. Express validates the response, saves the class, confidence, probabilities and overlay, and returns the result.

If `AI_SERVICE_URL` is not set, Express returns one clearly marked mock response (not saved). If a configured AI service fails, the request returns an error and nothing is stored.

## Manual test checklist

- Register a doctor, sign in, and open the dashboard.
- Create and edit a patient; check that audit entries appear for the admin.
- Upload a PNG/JPG MRI and open its private preview.
- Upload an unsupported file or a DICOM file: it must be rejected and nothing stored.
- Analyze a scan, refresh, and reopen the saved analysis.
- Stop the AI service and analyze again: a clear error appears and no result is saved.
- Save a report draft, finalize it, and open the PDF.
- Sign in as another doctor: the first doctor's patients must not be accessible.
- Promote an admin and check the overview, doctor controls, monitoring, model insights and audit log.

## Troubleshooting

| Problem | What to check |
|---|---|
| `querySrv ENOTFOUND` or `ECONNREFUSED` on start | The Atlas hostname in `MONGODB_URI` is wrong, or DNS/VPN blocks SRV lookups. Copy a fresh connection string from Atlas. |
| Server connects but queries fail | Add your IP in Atlas **Network Access**; check the database user's permissions. |
| Browser shows a CORS error | `CLIENT_ORIGIN` in `server/.env` must match the address you open in the browser. |
| Analysis returns an error | Is the AI service running? Do the `AI_SERVICE_API_KEY` values match in both `.env` files? Check `curl http://localhost:8000/health`. |
| AI service fails at startup | Model file path, config files, and Python/TensorFlow versions. |
| Python errors after moving or renaming the project folder | Delete `ai-service/.venv` and create it again. |
| Strange `node_modules` errors | Delete `node_modules` folders and run `npm install` again. |

## Limitations

- Uses public datasets only; no prospective clinical data.
- Dataset B is not confirmed patient-level external validation.
- Grad-CAM highlights influential regions; it is not a tumor segmentation or proof of diagnosis.
- PNG and JPG only; DICOM ingestion and de-identification are not implemented.

## Future scope

- Evaluate on independent, patient-level external datasets
- Patient-level splits and stronger near-duplicate detection
- Repeat experiments over multiple seeds (mean and standard deviation)
- Vision Transformer and Swin Transformer comparison
- DICOM support with de-identification
- Clinical evaluation with medical professionals

## Datasets and acknowledgements

- Brain Tumor MRI Dataset, M. Nickparvar, Kaggle
- BRISC 2025: A. Fateh et al., *BRISC: Annotated Dataset for Brain Tumor Segmentation and Classification*, Scientific Data, 2026

## Disclaimer

BrainScan AI is an academic research and software prototype. Its classification output and Grad-CAM visualizations are for educational and research demonstration only. They are not a medical diagnosis and have not been clinically validated for patient care. Use only de-identified test images unless proper institutional approvals, privacy controls and clinical governance are in place.
