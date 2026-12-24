# SpecForge

**Скармливаете датасет → получаете open-source LLM, заточенную под вашу задачу.**
Всё работает на вашем железе, одной командой.

> *Feed a dataset, get a specialized open-source LLM. One-command LoRA/QLoRA fine-tuning on your own hardware, with automatic data checks, a before/after evaluation and an honest "did it actually help?" verdict.*

Чтобы адаптировать модель под свои данные, не нужно разбираться в ML. Ставите open-weight модель на своё железо, запускаете SpecForge, даёте ему датасет, и он сам делает всё остальное:

1. **Проверка данных.** Сам распознаёт формат, чистит пустые строки и дубликаты, предупреждает о проблемах.
2. **План под железо.** Видит GPU/Apple Silicon/CPU и VRAM, выбирает LoRA или 4-bit QLoRA, ранг, число эпох, размер батча и длину контекста.
3. **Замер «до».** Оценивает исходную модель на отложенной выборке.
4. **Обучение.** LoRA-адаптер, лосс только на ответах модели, early stopping, сохраняется лучший чекпоинт.
5. **Замер «после» и вердикт.** Если дообучение не дало заметного улучшения, отчёт прямо советует оставить базовую модель.
6. **Отчёт.** `report.md` с метриками и примерами ответов «до / после» на одних и тех же вопросах.
7. **Экспорт.** Merge в самостоятельную модель, GGUF для llama.cpp и Modelfile для Ollama.

---

## Установка

```bash
git clone https://github.com/rtinddev-glitch/specforge.git
cd specforge
pip install -e .            # базовая установка (CPU / Apple Silicon / NVIDIA)
pip install -e ".[cuda]"    # + bitsandbytes для 4-bit QLoRA на NVIDIA
pip install -e ".[data]"    # + parquet и датасеты с HuggingFace
```

Нужен Python 3.9+ и PyTorch под ваше железо ([pytorch.org](https://pytorch.org/get-started/locally/)).

## Быстрый старт

```bash
# 1. Проверить датасет (быстро, модель не грузится)
specforge inspect my_data.jsonl

# 2. Дообучить модель, которую вы поставили (HF id или локальная папка)
specforge train --model Qwen/Qwen2.5-1.5B-Instruct --data my_data.jsonl \
                --system "Ты помощник службы поддержки банка." \
                --output runs/bank-support

# 3. Поговорить с результатом
specforge chat runs/bank-support

# 4. Собрать самостоятельную модель / GGUF / Ollama
specforge merge  runs/bank-support
specforge export runs/bank-support --llama-cpp ~/llama.cpp --quant q4_k_m
```

Хотите сначала посмотреть, что будет сделано, ничего не обучая? Добавьте `--dry-run`.

То же самое через конфиг: `specforge train -c examples/specforge.yaml` (флаги CLI имеют приоритет над конфигом).

## Форматы датасета

Подходят файлы `.jsonl`, `.json`, `.csv`, `.tsv`, `.parquet`, `.txt`, папка с такими файлами или `hf:<имя_датасета>`. Формат записей определяется автоматически:

| Формат | Пример записи |
|---|---|
| Чат (OpenAI-стиль) | `{"messages": [{"role": "user", "content": "…"}, {"role": "assistant", "content": "…"}]}` |
| ShareGPT | `{"conversations": [{"from": "human", "value": "…"}, {"from": "gpt", "value": "…"}]}` |
| Alpaca | `{"instruction": "…", "input": "…", "output": "…"}` |
| Пары | `prompt/completion`, `question/answer`, `input/output`, `query/response` … |
| Свои колонки | `--prompt-col ticket_text --response-col category` |
| Сырой текст | `{"text": "…"}` или `.txt` (абзацы через пустую строку) для дообучения на корпусе |

Примеры лежат в [`examples/`](examples/).

## Что получится на выходе

```
runs/bank-support/
├── adapter/              # LoRA-адаптер + токенизатор (десятки МБ)
├── merged/               # (с --merge или после `specforge merge`) полная модель
├── report.md             # метрики, вердикт, примеры «до / после»
└── specforge_run.json    # все параметры запуска, история обучения
```

## Какую модель брать

| Железо | Что реально дообучить |
|---|---|
| CPU | 0.5–1.5B (медленно, но работает: Qwen2.5-0.5B/1.5B-Instruct) |
| Apple Silicon 16–32 ГБ | 1–4B в LoRA (Qwen2.5-3B, Llama-3.2-3B, Gemma-3-4B) |
| NVIDIA 8–12 ГБ | до ~8B в QLoRA (Llama-3.1-8B, Qwen2.5-7B) |
| NVIDIA 24 ГБ | до ~14B в QLoRA, 7–8B в LoRA |
| NVIDIA 48–80 ГБ | 30B+ в QLoRA |

Для задач на русском языке хорошо стартуют Qwen2.5/Qwen3 Instruct.

## Полезные флаги `train`

| Флаг | Значение |
|---|---|
| `--system` | Описание задачи, добавляется как системный промпт в каждый пример |
| `--eval-data` | Отдельный файл для оценки (по умолчанию отложено 10%) |
| `--epochs --lr --lora-r --batch-size --max-seq-len` | Ручная настройка вместо авто |
| `--qlora` / `--no-quant` | Принудительно включить или выключить 4-bit |
| `--merge` | Сразу собрать полную модель |
| `--dry-run` | Только проверить данные и показать план |

## Сколько данных нужно

- **50–200 примеров**: модель усваивает формат и стиль ответа.
- **500–2 000**: заметный прирост на узкой задаче (классификация, извлечение полей, ответы в стиле компании).
- **5 000+**: новые навыки и терминология предметной области.

Качество важнее количества: 500 чистых, согласованных примеров дадут больше, чем 10 000 шумных.

## Честно об ограничениях

- Метрика по умолчанию: loss/perplexity на отложенной выборке плюс примеры «до / после». Для задач с точным ответом (классификация, извлечение) добавьте свою проверку точности по `--eval-data`.
- Дообучение учит **поведению и формату**. Новые факты, которые часто меняются, лучше подключать через RAG.
- Несколько GPU используются через `device_map="auto"` (модель делится между картами). Распределённое обучение (DDP/FSDP) пока не поддерживается.

## Разработка

```bash
pip install -e ".[dev]"
pytest -q          # тесты данных + сквозной прогон на крошечной локальной модели
```

## Лицензия

MIT
