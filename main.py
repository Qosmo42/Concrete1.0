import os
from flask import Flask, request, jsonify, render_template_string
from huggingface_hub import hf_hub_download
from llama_cpp import Llama

REPO_ID = "Qwen/Qwen2.5-Coder-0.5B-Instruct-GGUF"
FILENAME = "qwen2.5-coder-0.5b-instruct-q4_k_m.gguf"

model_path = hf_hub_download(repo_id=REPO_ID, filename=FILENAME)
llm = Llama(model_path=model_path, n_ctx=2048, n_threads=2, verbose=False)

app = Flask(name)

PAGE = """
<!doctype html>
<html>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Coding Model Test</title>
<style>
 body{font-family:sans-serif;background:#111;color:#eee;padding:16px}
 textarea{width:100%;height:110px;background:#222;color:#eee;border:1px solid #444;border-radius:8px;padding:10px;font-size:16px;box-sizing:border-box}
 button{margin-top:10px;padding:12px 20px;background:#2e7d32;color:#fff;border:0;border-radius:8px;font-size:16px}
 pre{background:#1b1b1b;padding:12px;border-radius:8px;white-space:pre-wrap;word-wrap:break-word}
</style>
</head>
<body>
<h2>Coding Model Test</h2>
<textarea id="q" placeholder="Apna sawal likho..."></textarea><br>
<button onclick="ask()">Puchho</button>
<h3>Jawab</h3>
<pre id="a">Yahan jawab aayega.</pre>
<script>
async function ask(){
  const out=document.getElementById('a');
  out.textContent='Soch raha hoon...';
  try{
    const r=await fetch('/ask',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({prompt:document.getElementById('q').value})});
    const d=await r.json();
    out.textContent=d.answer||d.error;
  }catch(e){out.textContent='Error: '+e;}
}
</script>
</body>
</html>
"""

@app.route("/")
def home():
    return render_template_string(PAGE)

@app.route("/ask", methods=["POST"])
def ask():
    data = request.get_json(silent=True) or {}
    prompt = (data.get("prompt") or "").strip()
    if not prompt:
        return jsonify({"error": "Sawal khali hai."})
    result = llm.create_chat_completion(
        messages=[
            {"role": "system", "content": "You are a helpful coding assistant."},
            {"role": "user", "content": prompt},
        ],
        max_tokens=512,
        temperature=0.3,
    )
    return jsonify({"answer": result["choices"][0]["message"]["content"]})

if name == "main":
    app.run(host="0.0.0.0", port=int(os.environ.get("PORT", 10000)))
