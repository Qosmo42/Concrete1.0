# Deploy Guide — GitHub + Streamlit Community Cloud (100% Free!)

> **Why Streamlit Community Cloud?** It is **100% free with no credit card required**, deploys directly from your GitHub repository, and gives everyone a permanent public link (`https://<your-app>.streamlit.app`). *(Hugging Face now requires PRO for compute-backed Gradio Spaces.)*

---

## Step 1 — Push This Clean Repo to GitHub (~1 min)
1. Open [github.com/new](https://github.com/new) and create a new **Public** repo named:
   `ancient-script-analysis` *(keep "Add a README" UNCHECKED)*.
2. Copy the repo URL shown on GitHub (replace `YOUR_USERNAME` with your real username — **without `< >`!**):
   ```bash
   cd ~/Downloads/script-project
   git remote add origin https://github.com/YOUR_USERNAME/ancient-script-analysis.git
   git push -u origin main
   ```
   *(Personal VITAE files, passport photo, `.docx` drafts, `venv/`, and `data/` are all safely blocked by `.gitignore`!)*

---

## Step 2 — Deploy Live on Streamlit Community Cloud (~2 min, Free!)
1. Open [share.streamlit.io](https://share.streamlit.io) and sign in with **GitHub**.
2. Click **Create app** / **Deploy an app** → **Yup, I have an app**.
3. Fill in:
   - **Repository:** `YOUR_USERNAME/ancient-script-analysis`
   - **Branch:** `main`
   - **Main file path:** `streamlit_app.py`
4. Click **Deploy!**
5. Wait ~2–4 minutes while Streamlit installs `requirements.txt` and starts the app.
6. Share your permanent public URL (`https://<your-app>.streamlit.app`) on your GitHub `README.md` and resume!

---

## Local Offline Demo (No Internet Needed!)
For college viva / lab demos without Wi-Fi, keep using the included Gradio app locally:
```bash
cd ~/Downloads/script-project
source venv/bin/activate
python app.py
# Open http://127.0.0.1:7860
```
