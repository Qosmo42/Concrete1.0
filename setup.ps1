$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
if (!(Test-Path ../.venv/Scripts/python.exe)) { python -m venv ../.venv }
& ../.venv/Scripts/python.exe -m pip install -r requirements.txt --extra-index-url https://abetlen.github.io/llama-cpp-python/whl/cpu --only-binary=llama-cpp-python
if ($LASTEXITCODE) { throw 'Dependency installation failed' }
New-Item -ItemType Directory -Force ../models | Out-Null
$base='https://huggingface.co/Xenova/paraphrase-multilingual-MiniLM-L12-v2/resolve/main'
foreach($file in @(
@('tokenizer.json',"$base/tokenizer.json",'B60B6B43406A48BF3638526314F3D232D97058BC93472FF2DE930D43686FA441'),
@('model_quantized.onnx',"$base/onnx/model_quantized.onnx",'66FC00F5F29AFCAFF34092E1BDD20008CA3918265A82FB9695A551E510CC4EBC'),
@('qwen.gguf','https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct-GGUF/resolve/main/qwen2.5-0.5b-instruct-q4_k_m.gguf','74A4DA8C9FDBCD15BD1F6D01D621410D31C6FC00986F5EB687824E7B93D7A9DB')
)){
    $dest=Join-Path ../models $file[0]
    if (!(Test-Path $dest)) { Invoke-WebRequest $file[1] -OutFile $dest }
    if ((Get-FileHash $dest).Hash -ne $file[2]) { throw "Model hash mismatch $dest" }
}
