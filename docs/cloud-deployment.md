# النشر السحابي | Cloud deployment

## Architecture

Market Pulse has two inference transports. Ollama (Qwen3 8B) remains the default local transport; the optional Groq transport uses Qwen 3.8 27B on a Groq Free-plan organization. Both call the same data preparation, market analysis, marketing strategy and verification agents through structured Pydantic contracts. Both retain programmatic counts, source IDs, review of disputed classifications and one targeted re-analysis. The dashboard and PDF explicitly identify the transport that actually generated the result. The first dashboard is always the labeled, manually curated demonstration.

The hosted mode runs on Streamlit Community Cloud independently of the local computer. Install the application on Windows for private offline analysis; the hosted app has no connection to the user's Ollama instance.

## Privacy and quota

- Only upload already anonymized or fictional comments to the hosted server. Remove names, phone numbers, precise addresses, account identifiers, and other identifying details before entering them. A pre-entry confirmation is required. Excel parsing, validation and deterministic masking run on the app server; only the selected comment column is used.
- Review the sanitized comments and confirm consent again before the first Groq call, including the Data Preparation Agent's privacy review. A final outbound check blocks recognized identifiers, and the model treats comment content as untrusted data. Automatic masking cannot guarantee that all identifying information is removed; the user must manually review the sample. Keep sensitive or unreviewed data in local Ollama mode.
- Each live cloud run accepts at most 12 valid, deduplicated comments. A balanced 12-row fictional Excel sample is available in cloud mode. The 100-row reference dashboard remains available in full; the local workflow still accepts up to 2,000 comments.
- Cloud inference is serialized across sessions to protect the shared free quota. The process allows up to eight requests per rolling minute and 90 per rolling 24 hours, including retries. It briefly retries rate-limit responses using Groq's `Retry-After` header when the wait is at most 60 seconds. Groq's own organization and token limits also apply. Restarting the app resets the process-local counter; provider quotas remain authoritative. When quota is exhausted, the app reports the failure and retains the previous labeled result.
- The Groq key is loaded only from server environment variables or Streamlit Secrets. Nothing in this repository contains the real key. No payment, subscription or developer-plan upgrade is required; use a Free-plan organization with no billing enabled. Current quotas can change, so review [Groq Free-plan limits](https://console.groq.com/docs/rate-limits).

## Deploy on Streamlit Community Cloud

1. Create a GitHub repository with the project source, data, `requirements.txt`, `packages.txt`, and `.streamlit/config.toml`. Exclude the virtual environment, model files, actual secrets, personal customer data and temporary files. `packages.txt` provides the DejaVu font on the Linux host for Arabic PDF rendering.
2. Sign in to [Groq Console](https://console.groq.com/keys) and create an API key in your Free-plan organization. Do not share the key through chat or commit it to GitHub.
3. At [Streamlit Community Cloud](https://share.streamlit.io/), sign in with GitHub, create an app, select the repository and its `main` branch, and set the main file to `app.py`. Choose Python 3.12 in Advanced settings.
4. Paste the following structure into the app's **Secrets** settings, replacing the empty value with your private Free-plan key directly inside the settings editor. Save and deploy.

   ```toml
   MARKET_PULSE_MODE = "cloud"
   GROQ_API_KEY = ""
   GROQ_MODEL = "qwen/qwen3.8-27b"
   ```

5. Make the app public and open the actual assigned `https://…streamlit.app` URL in a separate browser session. Expand the input panel, acknowledge the privacy notice, enter a few fictional Arabic comments, review the sanitized sample, and start cloud analysis. Verify the `Groq` source badge, the four-agent timings, evidence IDs, and downloadable Arabic PDF. A successful demonstration render alone does not establish that live inference works.

Community Cloud may put an inactive free app to sleep. Visitors can wake it using Streamlit's prompt. See [deployment instructions](https://docs.streamlit.io/deploy/streamlit-community-cloud/deploy-your-app/deploy), [secrets management](https://docs.streamlit.io/deploy/concepts/secrets), and [dependency management](https://docs.streamlit.io/deploy/streamlit-community-cloud/deploy-your-app/app-dependencies).

## Run the optional cloud mode locally

Copy `.streamlit/secrets.example.toml` to `.streamlit/secrets.toml`, insert your key privately, then run `start.bat`. The example mode is `cloud`; change it to `local` to choose between both inference modes. With no cloud secret configured, the regular Windows installation defaults to Ollama.

## دليل المستخدم المختصر

1. افتح رابط الموقع العام. تظهر لوحة تجريبية من مئة تعليق اصطناعي مع التصنيفات المرجعية.
2. افتح «إدخال التعليقات وبدء تحليل جديد»، وأكد أن تعليقاتك مجهولة الهوية. استخدم الإدخال اليدوي أو ملف Excel التجريبي السحابي.
3. راجع النصوص بعد الحجب الآلي، وأكد الموافقة على إرسالها إلى Groq. اضغط «بدء التحليل السحابي».
4. تابع عمل الوكلاء الأربعة، ثم استعرض المشاعر والاحتياجات والمشكلات والتوصيات والشواهد. يظهر اسم Groq بعد التحليل الفعلي.
5. اضغط «تنزيل تقرير PDF». عند انتهاء الحصة المجانية، حاول لاحقاً أو استخدم النسخة المحلية مع Ollama.

