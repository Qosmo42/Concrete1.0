// The Model Builder guide: every step of building MiniLLM from an empty folder.
//
// Each file listed here is read from the real project at render time, so the
// code shown in the guide is always exactly the code in the repository.
// tests/test_builder_guide.py checks that every project file is covered.

export type BuildFile = { path: string; why: string };
export type Check = { cmd: string; expect?: string; note?: string };

export type BuildStep = {
  slug: string;
  title: string;
  part: string;
  minutes: number; // rough time to complete the step
  goal: string;
  why: string[];
  diagram?: string;
  folders?: string[]; // folders created in this step
  files: BuildFile[];
  commands?: Check[]; // run BEFORE/WHILE creating files (setup, installs)
  checks: Check[]; // run AFTER creating the files, to verify
  chapters: string[]; // chapter slugs shown in the "Understand" tab
  tip?: string;
};

export const PARTS = [
  "Setup",
  "Data",
  "Model & training",
  "Using the model",
  "Application",
  "Wrap-up",
] as const;

// What every folder is for (shown in the project trees).
export const FOLDER_NOTES: Record<string, string> = {
  config: "all hyper-parameters in one editable JSON file",
  minillm: "the library: the actual language model",
  "minillm/tokenizer": "text ⇄ token IDs (BPE)",
  "minillm/data": "files → documents → token batches",
  "minillm/model": "the Transformer",
  "minillm/training": "training loop, checkpoints, plots",
  "minillm/inference": "load weights, generate tokens",
  "minillm/tools": "tools, validation, agent loop",
  scripts: "command-line entry points",
  api: "FastAPI backend",
  tests: "one test file per module",
  data: "training data",
  "data/raw": "hand-written source data",
  frontend: "Next.js web app",
  "frontend/app": "pages",
  "frontend/components": "React components",
  "frontend/lib": "API client + types",
  docs: "reference documentation",
};

export const STEPS: BuildStep[] = [
  // ───────────────────────────────────────────── SETUP
  {
    slug: "project-setup",
    title: "Create the project & Python environment",
    part: "Setup",
    minutes: 5,
    goal: "An empty folder with its own Python environment and PyTorch installed.",
    why: [
      "A virtual environment (.venv) gives this project its own private set of packages, so versions never clash with other projects.",
      "requirements.txt lists every Python package, so anyone can recreate the environment with one command.",
      ".gitignore marks what is generated (environment, data, checkpoints) so only source code is committed.",
      "No model library like transformers or openai is installed: everything model-related will be written by hand.",
    ],
    diagram: `  your machine
   ├── python3.11          (brew install python@3.11  if you only have 3.9)
   ├── node 18+ / npm      (for the web app, later)
   └── mini-llm/           ◄── we create this now
        ├── .venv/         private Python packages
        ├── requirements.txt
        └── .gitignore`,
    files: [
      { path: "requirements.txt", why: "PyTorch (tensors + autograd + MPS), FastAPI/uvicorn/pydantic (API), matplotlib (loss plot), pytest/httpx (tests)." },
      { path: ".gitignore", why: "Keeps the venv, generated data, checkpoints and node_modules out of git." },
    ],
    commands: [
      { cmd: "mkdir mini-llm && cd mini-llm", note: "Any folder name works. Every later command runs from this folder." },
      { cmd: "python3.11 -m venv .venv", note: "Create the private environment." },
      { cmd: "source .venv/bin/activate", note: "Activate it. You'll see (.venv) in your prompt. Repeat this in EVERY new terminal." },
      { cmd: "# now create requirements.txt and .gitignore (below), then:" },
      { cmd: "pip install -r requirements.txt", note: "Takes a minute or two (PyTorch is large)." },
    ],
    checks: [
      {
        cmd: `python -c "import torch; print(torch.__version__, 'MPS available:', torch.backends.mps.is_available())"`,
        expect: "2.… MPS available: True",
        note: "On Intel Macs, Linux or Windows this prints False. Everything still works on the CPU, just slower.",
      },
    ],
    chapters: ["02-project-layout"],
  },
  {
    slug: "folder-skeleton",
    title: "Design the folder structure",
    part: "Setup",
    minutes: 5,
    goal: "Create every folder up front, so each piece of the system has an obvious home.",
    why: [
      "One responsibility per folder: tokenizer, data, model, training, inference and tools are separate packages inside minillm/.",
      "Dependencies only point DOWN (api → tools → inference → model → tokenizer), so you can read and test each layer alone.",
      "minillm/ is the engine. scripts/ (command line) and api/ (HTTP) are thin entry points that call the same engine functions.",
      "An __init__.py file turns a folder into an importable Python package. tests/conftest.py lets pytest import minillm from the project root.",
    ],
    diagram: `  DEPENDENCIES POINT DOWN

   frontend ──HTTP──► api ──► minillm/tools (agent) ──► minillm/inference ──┐
                       │                                                   ▼
                       └────► minillm/training ──► minillm/data ──►  minillm/model
                                                                         │
                                                                 minillm/tokenizer

   minillm/   = the engine      (classes & functions)
   scripts/   = the keys        (python -m scripts.<name>)
   api/       = the dashboard   (HTTP endpoints)`,
    folders: [
      "config",
      "minillm/tokenizer",
      "minillm/data",
      "minillm/model",
      "minillm/training",
      "minillm/inference",
      "minillm/tools",
      "scripts",
      "api",
      "tests",
      "data/raw",
      "docs",
    ],
    files: [
      { path: "minillm/__init__.py", why: "Makes minillm a package and documents that no pretrained weights are used." },
      { path: "scripts/__init__.py", why: "Empty file. Makes `python -m scripts.train` work." },
      { path: "api/__init__.py", why: "Empty file. Makes `uvicorn api.main:app` importable." },
      { path: "tests/__init__.py", why: "Empty file. Marks the tests folder as a package." },
      { path: "tests/conftest.py", why: "pytest loads this first; it puts the project root on sys.path so tests can `import minillm`." },
    ],
    commands: [
      {
        cmd: "mkdir -p config minillm/{tokenizer,data,model,training,inference,tools} scripts api tests data/raw docs",
        note: "The {a,b,c} syntax creates several folders in one command.",
      },
      { cmd: "touch scripts/__init__.py api/__init__.py tests/__init__.py", note: "Create the three empty files." },
    ],
    checks: [
      {
        cmd: "find . -type d -not -path './.venv*' | sort",
        expect: `.
./api
./config
./data
./data/raw
./docs
./minillm
./minillm/data
./minillm/inference
./minillm/model
./minillm/tokenizer
./minillm/tools
./minillm/training
./scripts
./tests`,
      },
    ],
    chapters: ["02-project-layout", "01-the-big-picture"],
  },
  {
    slug: "configuration",
    title: "Configuration & device selection",
    part: "Setup",
    minutes: 10,
    goal: "One place for every setting, and automatic use of the Apple GPU (MPS).",
    why: [
      "Without a config system, numbers like 256 or 0.001 end up scattered over many files and drift apart.",
      "Settings are layered: dataclass defaults ← config/default.json ← overrides from the command line or the API.",
      "Unknown keys raise an error, so a typo like \"n_layers\" fails loudly instead of being ignored.",
      "device.py picks MPS (Apple GPU), then CUDA (NVIDIA), then CPU, with a safe fallback.",
    ],
    diagram: `  dataclass defaults      ModelConfig.n_layer = 4
          ▼ overwritten by
  config/default.json     "n_layer": 4
          ▼ overwritten by
  overrides               --n-layer 6   or   {"model": {"n_layer": 6}}
          ▼
  validate()  ──►  ProjectConfig used everywhere

  get_device("auto"):  mps? ─► cuda? ─► cpu`,
    files: [
      { path: "minillm/config.py", why: "Dataclasses for model, tokenizer, data, synthetic data, training and paths, plus load_config()." },
      { path: "config/default.json", why: "The values students edit. Mirrors the dataclass defaults." },
      { path: "minillm/device.py", why: "get_device() and describe_device()." },
    ],
    checks: [
      { cmd: `python -c "from minillm.config import load_config; print(load_config().model)"`, expect: "ModelConfig(vocab_size=4096, block_size=256, n_layer=4, n_head=4, n_embd=256, ffn_mult=4, dropout=0.1, bias=True, tie_weights=False)" },
      { cmd: `python -c "from minillm.config import load_config; load_config(overrides={'model': {'n_head': 3}})"`, expect: "ValueError: n_embd (256) must be divisible by n_head (3) so every head gets an equal slice of the embedding." },
      { cmd: `python -c "from minillm.device import get_device; print(get_device())"`, expect: "mps" },
    ],
    chapters: ["03-configuration-and-device"],
  },

  // ───────────────────────────────────────────── DATA
  {
    slug: "tokenizer",
    title: "Build the BPE tokenizer",
    part: "Data",
    minutes: 25,
    goal: "Turn any text into token IDs and back, with a vocabulary learned from data.",
    why: [
      "Neural networks only understand numbers. The tokenizer is the bridge between text and the model.",
      "Byte-level BPE starts from the 256 bytes, so no input is ever \"unknown\". Frequent pairs are merged into new tokens.",
      "Special tokens (<|user|>, <|tool_call|>, <|end|> …) mark the structure of chats and tool calls.",
      "Digits are kept as single tokens, so the model can copy any number digit by digit into a tool call.",
    ],
    diagram: `  ID  0 ───── 8 │ 9 ──────────── 264 │ 265 ─────────────── …
      special     │ the 256 raw bytes   │ learned merges
      <|pad|> 0   │ byte b → b + 9      │ 265 = '":'  266 = 'in' …
      <|bos|> 1   │                     │ ' blockchain', ' reentrancy'
      …           │                     │
      <|end|> 8   │                     │

  "What is 20% off $150?"
     → ['What',' is',' 2','0','%',' off',' $','1','5','0','?']
     → [492, 320, 362, 57, 46, 436, 408, 58, 62, 57, 72]`,
    files: [
      { path: "minillm/tokenizer/bpe.py", why: "BPETokenizer: train(), encode(), decode(), save(), load(), plus the special tokens and the pre-tokenisation regex." },
      { path: "minillm/tokenizer/__init__.py", why: "Exports BPETokenizer and SPECIAL_TOKENS." },
      { path: "tests/test_tokenizer.py", why: "Round trips, compression, special tokens, save/load." },
    ],
    checks: [
      { cmd: "pytest tests/test_tokenizer.py -q", expect: "4 passed" },
      {
        cmd: `python -c "
from minillm.tokenizer import BPETokenizer
t = BPETokenizer.train(['the cat sat on the mat'] * 50, vocab_size=300)
ids = t.encode('the cat sat'); print(ids, [t.token_to_str(i) for i in ids], repr(t.decode(ids)))"`,
        expect: "[…] ['the', ' cat', ' sat'] 'the cat sat'",
      },
    ],
    chapters: ["04-tokenizer"],
  },
  {
    slug: "chat-template",
    title: "Write the chat template",
    part: "Data",
    minutes: 15,
    goal: "Turn a conversation (user / assistant / tool messages) into ONE token stream with a loss mask.",
    why: [
      "A language model only sees one flat sequence. Special tokens act as punctuation for who is speaking.",
      "The loss mask marks which tokens the model is graded on: only what the assistant writes, including its closing <|end|>.",
      "Training and inference must use exactly the same template, so both call these same functions.",
      "to_json() writes compact JSON everywhere, so tool calls are tokenised identically in training and at runtime.",
    ],
    diagram: `  <|bos|><|user|>What is 20% off $150?<|end|>                     mask 0
  <|assistant|>                                                  mask 0
  <|tool_call|>{"name":"calculate_price","arguments":{…}}<|end|>   mask 1  ◄ learn
  <|tool|>{"original_price":150.0,…,"final_price":120.0}<|end|>    mask 0
  <|assistant|>                                                  mask 0
  With a 20.0% discount the price drops from 150.0 to 120.0.<|end|> mask 1  ◄ learn
  <|eos|>`,
    files: [{ path: "minillm/chat_format.py", why: "render_conversation(), encode_segments(), to_json(), validate_messages()." }],
    checks: [
      {
        cmd: `python -c "
from minillm.chat_format import render_conversation
for s in render_conversation([{'role':'user','content':'Hi'},{'role':'assistant','content':'Hello!'}]): print(s)"`,
        expect: `Segment(text='<|bos|>', train=False)
Segment(text='<|user|>Hi<|end|>', train=False)
Segment(text='<|assistant|>', train=False)
Segment(text='Hello!<|end|>', train=True)
Segment(text='<|eos|>', train=False)`,
      },
    ],
    chapters: ["06-chat-template"],
  },
  {
    slug: "tools",
    title: "Create the tools & the registry",
    part: "Data",
    minutes: 15,
    goal: "Three safe Python functions the model will learn to request: get_courses, calculate_price, get_blockchain_information.",
    why: [
      "We build tools BEFORE the training data, because the data generator runs the real tools to produce real results.",
      "The registry is an allow-list: only registered names can ever run. Model output is never passed to eval or exec.",
      "Every argument is validated (type, required, range, no extras) before a tool runs.",
      "knowledge.py holds the data behind the tools: 4 courses and 18 one-sentence blockchain facts.",
    ],
    diagram: `   model output (untrusted)  {"name":"calculate_price","arguments":{"price":150,"discount":20}}
                │
                ▼
   ┌──────────── ToolRegistry ────────────┐
   │ "get_courses"                → fn    │
   │ "calculate_price"            → fn    │   validate → execute → result dict
   │ "get_blockchain_information" → fn    │
   │ anything else                → ✘     │
   └──────────────────────────────────────┘`,
    files: [
      { path: "minillm/tools/knowledge.py", why: "COURSES, BLOCKCHAIN_TOPICS and TOPIC_ALIASES: static data, fully offline." },
      { path: "minillm/tools/registry.py", why: "Tool / ToolParameter / ToolRegistry, the three tool functions, argument validation, build_default_registry()." },
      { path: "minillm/tools/__init__.py", why: "Exports the registry classes." },
    ],
    checks: [
      {
        cmd: `python -c "
from minillm.tools import build_default_registry
r = build_default_registry()
print(r.execute('calculate_price', {'price': 150, 'discount': 20}))
print(r.execute('get_blockchain_information', {'topic': 'PoS'})['topic'])"`,
        expect: `{'original_price': 150.0, 'discount_percent': 20.0, 'final_price': 120.0, 'savings': 30.0}
proof of stake`,
      },
    ],
    chapters: ["14-tools-registry"],
  },
  {
    slug: "sample-data",
    title: "Add the sample training data",
    part: "Data",
    minutes: 10,
    goal: "Hand-written blockchain data in all three supported formats.",
    why: [
      "Plain text teaches language and domain words (like pre-training).",
      "Question → answer pairs teach answering (like instruction tuning).",
      "Conversations teach chat behaviour: greetings, identity, multi-turn and one complete tool-call example.",
      "Replace these files with your own domain later. The pipeline doesn't care what the text is about.",
    ],
    diagram: `  data/raw/
   ├── blockchain_corpus.txt     34 paragraphs   (blank line = new document)
   ├── blockchain_qa.jsonl       36 lines        {"question": "...", "answer": "..."}
   └── conversations.jsonl       13 lines        {"messages": [{"role": ..., "content": ...}]}`,
    files: [
      { path: "data/raw/blockchain_corpus.txt", why: "Prose about blocks, hashes, keys, consensus, the EVM, gas, Solidity, security, tooling, DeFi and more." },
      { path: "data/raw/blockchain_qa.jsonl", why: "36 practical developer questions with short answers." },
      { path: "data/raw/conversations.jsonl", why: "Small talk, identity, two multi-turn chats and a full get_courses tool conversation." },
    ],
    checks: [{ cmd: "wc -l data/raw/*", expect: `      67 data/raw/blockchain_corpus.txt
      36 data/raw/blockchain_qa.jsonl
      13 data/raw/conversations.jsonl
     116 total` }],
    chapters: ["05-raw-data-and-formats"],
  },
  {
    slug: "data-loaders",
    title: "Write the file-format loaders",
    part: "Data",
    minutes: 10,
    goal: "Read .txt, .jsonl and .json files into one common shape: documents.",
    why: [
      "Everything after the loader only ever sees two shapes: {kind: \"text\"} and {kind: \"chat\"}.",
      "Supported records: {text}, {messages}, {question, answer}, {prompt, response}, {instruction, input, output}.",
      "Bad records fail immediately with the file name and line number, not halfway through training.",
    ],
    diagram: `  .txt paragraph                         ─►  {"kind": "text", "text": "..."}
  {"question": "...", "answer": "..."}   ─►  {"kind": "chat", "messages": [user, assistant]}
  {"messages": [...]}                    ─►  {"kind": "chat", "messages": [...]}`,
    files: [{ path: "minillm/data/formats.py", why: "load_source(), load_text(), load_jsonl(), load_json(), document_texts()." }],
    checks: [
      {
        cmd: `python -c "
from pathlib import Path
from minillm.data.formats import load_source
for f in ['blockchain_corpus.txt', 'blockchain_qa.jsonl', 'conversations.jsonl']:
    docs = load_source(Path('data/raw') / f); print(f, len(docs), docs[0]['kind'])"`,
        expect: `blockchain_corpus.txt 34 text
blockchain_qa.jsonl 36 chat
conversations.jsonl 13 chat`,
      },
    ],
    chapters: ["05-raw-data-and-formats"],
  },
  {
    slug: "synthetic-data",
    title: "Generate synthetic tool-calling data",
    part: "Data",
    minutes: 20,
    goal: "Thousands of training conversations that teach the model when and how to call each tool.",
    why: [
      "A model only learns behaviour it has seen many times. One hand-written tool example is not enough. 5,150 generated ones are.",
      "Templates and random numbers create variety, so the model learns to COPY numbers instead of memorising them.",
      "Tool results come from running the real tool functions, so training data always matches what the app returns.",
      "QA pairs are paraphrased 12 ways, and a few two-turn conversations teach that earlier turns are context.",
    ],
    diagram: `  gen_price():  p=150, d=20 → "What is 20% off $150?"
                → calculate_price(150, 20)  ◄── the REAL function
                → user / tool_call / tool result / answer

  tool_calls.jsonl    2,500 price · 1,500 info · 400 courses · 600 chains · 150 unknown = 5,150
  qa_augmented.jsonl  432 paraphrased QA · 60 greetings · 49 multi-turn              =   541`,
    folders: ["data/generated"],
    files: [
      { path: "minillm/data/synthetic.py", why: "Templates, the five generators, QA paraphrasing and generate_all()." },
      { path: "scripts/generate_data.py", why: "Command-line entry point: python -m scripts.generate_data." },
    ],
    checks: [
      {
        cmd: "python -m scripts.generate_data",
        expect: "Generated {'tool_calls': 5150, 'qa_augmented': 541} conversations in …/data/generated",
      },
      { cmd: "head -c 400 data/generated/tool_calls.jsonl", note: "Look at a real generated example." },
    ],
    chapters: ["07-synthetic-data"],
  },
  {
    slug: "dataset",
    title: "Train the tokenizer & build the dataset",
    part: "Data",
    minutes: 20,
    goal: "Turn all documents into train.pt / val.pt: long streams of token IDs plus a loss mask, ready for batching.",
    why: [
      "Split by DOCUMENT (after de-duplication), so validation text is truly unseen and validation loss is honest.",
      "Pack documents end to end into one stream: no padding is wasted, and <|bos|>/<|eos|> mark the borders.",
      "A batch is 32 random windows of 257 tokens: x = window[:-1], y = window[1:]. Masked targets become −100.",
      "The tokenizer is trained on the same documents, so its vocabulary fits our domain.",
    ],
    diagram: `  documents (5,917) ─ dedupe ─► 3,569 unique ─ shuffle & split ─┬─► train 90 % ─► train.pt  584,761 tokens
                                                                └─► val   10 % ─► val.pt     39,255 tokens

  window = ids[s : s+257]
  x = [ 37  12  88  41 … ]
  y = [ 12  88  41   9 … ]   ← the NEXT token at every position (−100 where masked)`,
    folders: ["data/processed", "artifacts"],
    files: [
      { path: "minillm/data/prepare.py", why: "collect_documents(), iter_tokenizer_texts(), prepare_dataset(): split, tokenise, pack, save." },
      { path: "minillm/data/dataset.py", why: "TokenStream.get_batch(): random (x, y) windows with masked targets." },
      { path: "minillm/data/__init__.py", why: "Exports the data API. Created now because it imports prepare.py and dataset.py." },
      { path: "scripts/train_tokenizer.py", why: "python -m scripts.train_tokenizer → artifacts/tokenizer.json" },
      { path: "scripts/prepare_data.py", why: "python -m scripts.prepare_data → data/processed/" },
      { path: "tests/test_dataset.py", why: "Loss mask, shift-by-one, ignored targets, formats." },
    ],
    checks: [
      { cmd: "python -m scripts.train_tokenizer", expect: `Learned 2334 merges -> vocab size 2599 in 0.3s
…
Tokens:    ['What', ' is', ' 2', '0', '%', ' off', ' $', '1', '5', '0', '?', ' ', '<|tool_call|>', …]` },
      { cmd: "python -m scripts.prepare_data", expect: `"train": {
    "documents": 5283,
    "tokens": 584761,
    "target_tokens": 277936,
    "longest_document_tokens": 212
  }` },
      { cmd: "pytest tests/test_dataset.py -q", expect: "4 passed" },
    ],
    chapters: ["08-dataset-and-batches", "04-tokenizer"],
  },

  // ───────────────────────────────────────────── MODEL & TRAINING
  {
    slug: "model",
    title: "Build the Transformer model",
    part: "Model & training",
    minutes: 40,
    goal: "A decoder-only Transformer (GPT-style) with 4 layers, 4 heads and 256 dimensions, starting from random weights.",
    why: [
      "Token and position embeddings turn IDs into vectors. The model must know WHERE each token is.",
      "Causal self-attention lets each token look at earlier tokens only. The mask blocks the future.",
      "The feed-forward network transforms each token. LayerNorm and residual connections keep training stable.",
      "Weights start as Normal(0, 0.02) noise, so the first loss is ≈ ln(vocab) = 7.86: proof it starts from scratch.",
    ],
    diagram: `  idx (B,T) ─► tok_emb + pos_emb ─► x (B,T,256)
                                     │
                    ┌─ block × 4 ────┴──────────────────────┐
                    │  x = x + Attention(LayerNorm(x))      │
                    │  x = x + FeedForward(LayerNorm(x))    │
                    └─────────────────┬─────────────────────┘
                                      ▼
                         LayerNorm ─► Linear ─► logits (B,T,2599)

  parameters: 4,555,776   (embeddings 0.73M · blocks 3.16M · head 0.67M)`,
    files: [
      { path: "minillm/model/transformer.py", why: "CausalSelfAttention, FeedForward, TransformerBlock, MiniGPT (init, forward, parameter counts, optimizer)." },
      { path: "minillm/model/__init__.py", why: "Exports MiniGPT and its parts." },
      { path: "tests/test_model.py", why: "Shapes, initial loss ≈ ln V, the causal mask, overfitting a tiny batch, attention rows." },
    ],
    checks: [
      {
        cmd: `python -c "
import math, torch
from minillm.config import ModelConfig
from minillm.model import MiniGPT
torch.manual_seed(0)
m = MiniGPT(ModelConfig(vocab_size=2599)); x = torch.randint(0, 2599, (2, 16))
logits, loss = m(x, x)
print(f'{m.num_parameters():,} params', tuple(logits.shape), round(loss.item(), 2), 'vs ln(V) =', round(math.log(2599), 2))"`,
        expect: "4,555,776 params (2, 16, 2599) 7.88 vs ln(V) = 7.86",
      },
      { cmd: "pytest tests/test_model.py -q", expect: "4 passed" },
    ],
    chapters: ["09-model-embeddings", "10-model-attention", "11-model-blocks-and-parameters"],
  },
  {
    slug: "training-code",
    title: "Write the training loop",
    part: "Model & training",
    minutes: 30,
    goal: "The loop that turns random weights into useful ones: forward, loss, backprop, AdamW, evaluate, checkpoint.",
    why: [
      "Each step: sample a batch → forward → cross-entropy → loss.backward() → clip gradients → AdamW step.",
      "Learning rate: linear warmup, then cosine decay. Big steps early, small steps at the end.",
      "Every 100 steps: evaluate train AND validation loss, save best.pt (lowest val loss) and last.pt, and write metrics.json.",
      "pipeline.py chains everything (data → tokenizer → dataset → train) so the CLI and the API share one function.",
    ],
    diagram: `  ┌───────────────────────────── one step ─────────────────────────────┐
  │ lr = lr_at(step) → x,y = get_batch() → loss = model(x,y)           │
  │ zero_grad → loss.backward() → clip_grad_norm_(1.0) → optimizer.step│
  └──────────────────────────────┬─────────────────────────────────────┘
                every 100 steps  ▼  evaluate → best.pt / last.pt / metrics.json
                at the end       ▼  loss.png`,
    folders: ["checkpoints"],
    files: [
      { path: "minillm/training/trainer.py", why: "Trainer: LR schedule, estimate_loss(), save_checkpoint(), train() with callbacks and a stop flag." },
      { path: "minillm/training/plot.py", why: "Draws checkpoints/loss.png with matplotlib." },
      { path: "minillm/training/pipeline.py", why: "run_pipeline(): synthetic data → tokenizer → dataset → Trainer." },
      { path: "minillm/training/__init__.py", why: "Exports Trainer and run_pipeline." },
      { path: "scripts/train.py", why: "python -m scripts.train with flags like --max-steps, --lr, --n-layer." },
      { path: "scripts/plot_loss.py", why: "Re-draws loss.png from metrics.json." },
    ],
    checks: [
      {
        cmd: "python -m scripts.train --max-steps 60 --eval-interval 30",
        expect: `[train] device=mps params=4,555,776 vocab=2599 train_tokens=584,761 val_tokens=39,255
[train] step 0: loss 7.921 (random-guess baseline ln(V) = 7.863)
…
[eval]  step    30 train 2.1069 val 1.8770  * new best, saved best.pt
[eval]  step    60 train 1.6848 val 1.5700  * new best, saved best.pt
[train] completed in …s, best val loss 1.5700`,
        note: "A 30-second smoke test. The loss must start near 7.9 and fall quickly.",
      },
    ],
    chapters: ["12-training-loop"],
  },
  {
    slug: "full-training",
    title: "Train the real model",
    part: "Model & training",
    minutes: 15,
    goal: "Run 2,000 training steps (~11 minutes on an M1) and watch the loss fall from 7.9 to about 0.2.",
    why: [
      "This step creates no files. The program writes checkpoints/ for you.",
      "Steps 0–300 learn the format (chat roles, JSON tool calls). Steps 300–2,000 polish exact numbers and rare answers.",
      "Watch validation loss: if it rose while training loss fell, the model would be overfitting.",
      "Inference and tool calling (next steps) need this trained model. A 60-step model only babbles.",
    ],
    diagram: `  loss
  7.9 ●  step 0  (random guess)
      │
  1.3 │ ● 100
  0.9 │  ● 200
  0.3 │    ● 400
  0.2 │      ●  ●  ●  ●  ●  ●  ●  ●  ●  ● 0.199 (step 2,000)
      └───────────────────────────────────────► step`,
    files: [],
    checks: [
      { cmd: "python -m scripts.train", expect: `[eval]  step  2000 train 0.0687 val 0.1994  * new best, saved best.pt
[train] completed in 672.9s, best val loss 0.1994` },
      { cmd: "ls checkpoints/", expect: "best.pt  last.pt  loss.png  metrics.json  tokenizer.json" },
      { cmd: "open checkpoints/loss.png", note: "Your loss curve." },
    ],
    chapters: ["12-training-loop"],
    tip: "Every training run overwrites checkpoints/. Keep a good model with: cp -R checkpoints checkpoints_2000steps",
  },

  // ───────────────────────────────────────────── USING THE MODEL
  {
    slug: "inference",
    title: "Build the inference engine",
    part: "Using the model",
    minutes: 20,
    goal: "Load the trained weights and generate text one token at a time, with temperature, top-k and a length limit.",
    why: [
      "Inference never trains. It loads best.pt and the matching tokenizer.json, then runs the model in eval mode.",
      "Autoregressive loop: predict a distribution, sample one token, append it, repeat until <|end|>.",
      "Temperature sharpens or flattens the distribution. Top-k cuts off the long tail of unlikely tokens.",
      "It runs on the CPU by default: for one token at a time, the CPU is ~6× faster than MPS for a model this small.",
    ],
    diagram: `  ids = encode(prompt)
  repeat:  logits = model(ids[-256:])[-1]  →  /temperature  →  top-k  →  softmax
           next = sample(p)   (argmax if temperature = 0)
           ids.append(next)   stop at <|end|> or max_new_tokens`,
    files: [
      { path: "minillm/inference/engine.py", why: "InferenceEngine.from_checkpoint(), stream(), complete(), info(); GenerationSettings." },
      { path: "minillm/inference/__init__.py", why: "Exports the engine classes." },
      { path: "scripts/complete.py", why: "python -m scripts.complete \"text\": raw continuation, no chat template." },
    ],
    checks: [
      {
        cmd: `python -m scripts.complete "A smart contract is" --temperature 0`,
        expect: "A smart contract is a program deployed to a blockchain address. It has code, which cannot change after deployment, …",
      },
    ],
    chapters: ["13-inference"],
  },
  {
    slug: "agent",
    title: "Add function calling (the agent loop)",
    part: "Using the model",
    minutes: 30,
    goal: "Let the model request tools, then have the application parse, validate, execute and inject the results.",
    why: [
      "Function calling = a learned structured-output skill + application-side execution.",
      "If the first generated token is <|tool_call|>, the app parses the JSON, validates it against the registry and runs the function.",
      "The result is injected as <|tool|>…<|end|> and the model generates again, up to 3 tool rounds (for chains).",
      "Every step is emitted as an event, so the terminal, the API and the browser can all show what happened.",
    ],
    diagram: `  generate ─► <|tool_call|>? ── no ──► final answer
                    │ yes
                    ▼
        parse JSON ─✘─► error
        validate   ─✘─► error
        execute    ─► <|tool|>{result}<|end|> appended ─► generate again`,
    files: [
      { path: "minillm/tools/agent.py", why: "parse_tool_call(), AgentSettings, ChatAgent.run() (events) and ChatAgent.chat() (collected trace)." },
      { path: "scripts/chat.py", why: "Interactive terminal chat; --prompt for one question, --show-tokens to see every token." },
      { path: "tests/test_tools.py", why: "Parsing, validation, unknown tools, aliases. Needs agent.py, so it's added here." },
      { path: "tests/test_inference.py", why: "Greedy determinism, top-k=1, context cropping, the agent always finishing." },
    ],
    checks: [
      {
        cmd: `python -m scripts.chat --temperature 0 --prompt "What is 20% off \\$150?"`,
        expect: `  🔧 tool call: calculate_price {"price": 150, "discount": 20}  (raw: {"name":"calculate_price",…})
  📦 result:    {"original_price": 150.0, "discount_percent": 20.0, "final_price": 120.0, "savings": 30.0}

MiniLLM: With a 20.0% discount the price drops from 150.0 to 120.0. You save 30.0.`,
      },
      { cmd: `python -m scripts.chat --temperature 0 --prompt "How much does Smart Contract Security cost with a 25% discount?"`, note: "Two tool calls in a row: get_courses, then calculate_price(199, 25)." },
      { cmd: "pytest tests/test_tools.py tests/test_inference.py -q", expect: "19 passed" },
    ],
    chapters: ["15-agent-loop", "14-tools-registry"],
  },

  // ───────────────────────────────────────────── APPLICATION
  {
    slug: "backend-api",
    title: "Serve it with FastAPI",
    part: "Application",
    minutes: 25,
    goal: "An HTTP API for chatting (normal and streaming), training in the background, and model information.",
    why: [
      "Pydantic validates every request before our code runs: 422 for bad input, 409 for wrong timing, 503 if no model is loaded.",
      "Training runs in a background thread. The browser polls /training-status, and the new model is hot-loaded when training finishes.",
      "/chat/stream sends one JSON event per line (NDJSON), so tokens appear in the browser as they are generated.",
      "CORS allows the web app on port 3000 to call the API on port 8000.",
    ],
    diagram: `  GET  /health            GET  /model-info          GET /training-status
  POST /chat              POST /chat/stream (NDJSON)
  POST /train  ─► background thread ─► run_pipeline() ─► holder.load() new model
  POST /train/stop`,
    files: [
      { path: "api/schemas.py", why: "ChatRequest, ChatResponse and TrainRequest with all limits and cross-field checks." },
      { path: "api/state.py", why: "ModelHolder (loaded model + lock) and TrainingManager (thread, status, history)." },
      { path: "api/main.py", why: "The FastAPI app: endpoints, CORS, startup model loading." },
      { path: "tests/test_api.py", why: "Health, tools, validation errors and the status shape." },
    ],
    checks: [
      { cmd: "uvicorn api.main:app --port 8000", expect: "[api] model loaded from …/checkpoints/best.pt", note: "Keep this terminal open. Run the next commands in a second terminal (with the venv activated)." },
      { cmd: "curl -s localhost:8000/health", expect: `{"status":"ok","model_loaded":true,"training":false}` },
      {
        cmd: `curl -s localhost:8000/chat -H 'Content-Type: application/json' -d '{"messages":[{"role":"user","content":"What is 15% off $80?"}],"temperature":0}'`,
        expect: `{"reply":"With a 15.0% discount the price drops from 80.0 to 68.0. You save 12.0.", …}`,
      },
      { cmd: "pytest tests/test_api.py -q", expect: "4 passed" },
      { cmd: "open http://localhost:8000/docs", note: "Interactive docs generated by FastAPI." },
    ],
    chapters: ["16-backend-api"],
  },
  {
    slug: "frontend-setup",
    title: "Set up the Next.js app",
    part: "Application",
    minutes: 10,
    goal: "A Next.js + React + Tailwind project with the base layout.",
    why: [
      "Next.js (App Router) gives pages, routing and a dev server. React builds the UI from components. Tailwind styles it with utility classes.",
      "TypeScript is pinned to 5.9: Next.js 16 expects 5.x, and the newest TypeScript (7) doesn't fit.",
      "Tailwind v4 needs no config file: one @import line plus the PostCSS plugin.",
      "NEXT_PUBLIC_API_URL tells the browser where the backend is (default http://localhost:8000).",
    ],
    diagram: `  frontend/
   ├── package.json          dependencies + scripts (dev, build)
   ├── next.config.mjs       Next.js settings
   ├── postcss.config.mjs    Tailwind hook
   ├── tsconfig.json         TypeScript + "@/…" imports
   ├── .env.local.example    API URL
   └── app/
        ├── layout.tsx       <html><body> shell
        └── globals.css      @import "tailwindcss"`,
    folders: ["frontend/app", "frontend/components", "frontend/lib"],
    files: [
      { path: "frontend/package.json", why: "next, react, react-dom; dev: tailwindcss, @tailwindcss/postcss, typescript, types. (react-markdown, remark-gfm and shiki are only needed by this Model Builder guide. You can leave them out.)" },
      { path: "frontend/next.config.mjs", why: "React strict mode." },
      { path: "frontend/postcss.config.mjs", why: "Runs Tailwind through PostCSS." },
      { path: "frontend/tsconfig.json", why: "Strict TypeScript and the @/ path alias." },
      { path: "frontend/.env.local.example", why: "Copy to .env.local if your API runs elsewhere." },
      { path: "frontend/.gitignore", why: "node_modules, .next and local env files." },
      { path: "frontend/app/globals.css", why: "Loads Tailwind and sets the page background." },
      { path: "frontend/app/layout.tsx", why: "Root HTML layout and the page title." },
    ],
    commands: [{ cmd: "mkdir -p frontend/app frontend/components frontend/lib" }],
    checks: [
      { cmd: "cd frontend && npm install", expect: "added … packages", note: "Creates node_modules/ and package-lock.json." },
    ],
    chapters: ["17-frontend"],
  },
  {
    slug: "frontend-data",
    title: "Connect the frontend to the API",
    part: "Application",
    minutes: 15,
    goal: "Typed data shapes and every HTTP call in one place, including the streaming reader.",
    why: [
      "types.ts mirrors the API's JSON, so TypeScript catches mistakes like a misspelled field.",
      "api.ts is the only file that talks HTTP. Components never call fetch directly.",
      "streamChat() reads the NDJSON stream chunk by chunk, splits it on newlines and hands each event to the UI.",
    ],
    diagram: `  fetch POST /chat/stream
     └─ reader.read() ─► bytes ─► text buffer ─► split "\\n" ─► JSON.parse ─► onEvent(event)`,
    files: [
      { path: "frontend/lib/types.ts", why: "Settings, AgentEvent, TimelineItem, Turn, ModelInfo, TrainingStatus." },
      { path: "frontend/lib/api.ts", why: "getModelInfo, getTrainingStatus, startTraining, stopTraining, streamChat." },
    ],
    checks: [{ cmd: "cd frontend && npx tsc --noEmit", expect: "(no output = no type errors)" }],
    chapters: ["17-frontend"],
  },
  {
    slug: "chat-ui",
    title: "Build the chat components",
    part: "Application",
    minutes: 30,
    goal: "The chat panel, the assistant message with its tool-call timeline, and token chips coloured by probability.",
    why: [
      "ChatPanel owns the conversation and streams each reply. A pure reduce() applies every event to the message being built.",
      "AssistantMessage shows what happened inside the model: each generation phase, tool call (validated or rejected), tool result and the final text.",
      "TokenStream colours each token by the probability the model gave it, so you can see confidence and sampling.",
    ],
    diagram: `  ChatPanel
   ├── user bubble
   └── AssistantMessage
        ├── Generation 1 · tool call   [TokenStream chips]
        ├── 🔧 Tool call card           validated / rejected
        ├── 📦 Tool result card         injected into the prompt
        ├── Generation 2 · text
        └── final answer`,
    files: [
      { path: "frontend/components/TokenStream.tsx", why: "Token chips + legend." },
      { path: "frontend/components/AssistantMessage.tsx", why: "The timeline of one answer." },
      { path: "frontend/components/ChatPanel.tsx", why: "Messages, input, example prompts, streaming." },
    ],
    checks: [{ cmd: "cd frontend && npx tsc --noEmit", expect: "(no output = no type errors)" }],
    chapters: ["17-frontend"],
    tip: "Write useEffect(() => { … }) WITH braces. An arrow without braces returns a value, and React rejects anything except a cleanup function (Chapter 20, story 9).",
  },
  {
    slug: "dashboard",
    title: "Build the dashboard & run the app",
    part: "Application",
    minutes: 25,
    goal: "Model info, training controls with a live loss chart, generation settings, and the page that ties it all together.",
    why: [
      "page.tsx holds the shared state (model info, training status, settings) and polls the API: every 8 s normally, every 1.5 s while training.",
      "TrainingPanel starts and stops training. LossChart draws train/val curves as hand-made SVG, with the ln(V) baseline.",
      "ModelInfoPanel shows the parameter count and breakdown. SettingsPanel controls temperature, top-k, max tokens and tool execution.",
    ],
    diagram: `  ┌───────────────┬─────────────────────────────────┐
  │ ModelInfoPanel│                                 │
  │ TrainingPanel │          ChatPanel              │
  │  └ LossChart  │                                 │
  │ SettingsPanel │                                 │
  └───────────────┴─────────────────────────────────┘
          page.tsx: state + polling`,
    files: [
      { path: "frontend/components/LossChart.tsx", why: "Dependency-free SVG line chart." },
      { path: "frontend/components/TrainingPanel.tsx", why: "Start/stop, progress bar, metrics, loss chart." },
      { path: "frontend/components/ModelInfoPanel.tsx", why: "Parameters, architecture, breakdown, tools." },
      { path: "frontend/components/SettingsPanel.tsx", why: "Temperature, top-k, max tokens, toggles." },
      { path: "frontend/app/page.tsx", why: "The page: layout, state, polling. (Its header links to this Model Builder guide. Keep or remove that link.)" },
    ],
    checks: [
      { cmd: "uvicorn api.main:app --port 8000", note: "Terminal 1 (project root, venv active)." },
      { cmd: "cd frontend && npm run dev", expect: "✓ Ready … Local: http://localhost:3000", note: "Terminal 2." },
      { cmd: "open http://localhost:3000", note: "Click \"What is 20% off $150?\". You should see the tool-call card, the result and the answer." },
    ],
    chapters: ["17-frontend"],
  },

  // ───────────────────────────────────────────── WRAP-UP
  {
    slug: "finishing-touches",
    title: "Shortcuts & documentation",
    part: "Wrap-up",
    minutes: 15,
    goal: "Short commands for everything, and documentation so others can learn from your project.",
    why: [
      "The Makefile turns long commands into make train, make api, make web and make test.",
      "README.md explains the concepts (tokens, attention, loss, backprop, function calling) with math and examples.",
      "docs/MODULES.md is the per-module reference. The chapters/ folder (shown in each step's Understand tab) is the diagram-first walkthrough.",
    ],
    diagram: `  make help         list the shortcuts
  make data         generate + tokenizer + dataset
  make train        full training
  make chat         terminal chat
  make api / web    servers
  make test         all 35 tests`,
    files: [
      { path: "Makefile", why: "Shortcuts for setup, data, training, chat, servers and tests." },
      { path: "README.md", why: "Concepts, quick start, API reference, experiments, limitations." },
      { path: "docs/MODULES.md", why: "What, how, commands, a test and experiments for every module." },
    ],
    checks: [
      { cmd: "make help" },
      { cmd: "make test", expect: "35 passed" },
    ],
    chapters: ["19-runbook", "20-debugging-stories", "21-experiments"],
    tip: "🎉 You built a language model from scratch: tokenizer, Transformer, training, inference, tool calling, API and UI. Try the experiments in Chapter 21 next.",
  },
];

export function stepIndex(slug: string): number {
  return STEPS.findIndex((s) => s.slug === slug);
}

/** Every file path in the guide, mapped to the 1-based step that creates it. */
export function fileStepMap(): Map<string, number> {
  const m = new Map<string, number>();
  STEPS.forEach((s, i) => s.files.forEach((f) => m.set(f.path, i + 1)));
  return m;
}
