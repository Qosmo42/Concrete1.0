# Demo Video Recording Guide (3–4 Minutes)

1. **Problem & Prototype Scope (0:00–0:25)** — Open **Overview**, explain CareGesture helps patients communicate basic needs non-verbally, and state clearly it is an internship prototype (not a medical device).
2. **Structured Dataset Collection (0:25–1:05)** — Open **Dataset Collection**, show participant/session/angle/lighting/distance/hand metadata, capture live hand landmarks (or show CSV import), and highlight the **Dataset Quality Audit**.
3. **Leakage-Free ML Training (1:05–1:55)** — Open **Model Training**, select **FS-C**, explain wrist-to-MCP(9) scaling + GroupKFold + Dummy baseline, run training, and compare **FS-A vs FS-B vs FS-C** and **KNN vs RBF SVM vs Random Forest**.
4. **Evaluation & Reports (1:55–2:30)** — Open **Model Evaluation**, show Confusion Matrix, False-Alert Rate, Missed-Request Rate, Wrong Requests, Rejected count, Latency, Model Size, and CSV/JSON export.
5. **Live Gesture Detection & Reliability Gates (2:30–3:25)** — Open **Live Detection**, demonstrate:
   - Showing **No Hand Detected** (resets stability window).
   - Holding a gesture for ~1.0s to trigger a request.
   - Holding the same gesture again (**Awaiting Release** / **Suppressed Pending**).
   - Returning to **Neutral** or removing hand, then triggering a **different** gesture.
   - Using the **Manual Request Fallback** buttons.
6. **Caregiver Workflow & History (3:25–3:50)** — Open **Caregiver Dashboard**, acknowledge the request, and show persistent timestamped entries in **Request History**.
