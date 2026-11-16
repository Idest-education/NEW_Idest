# IELTS Writing Fine-Tuning & Inference Service

A standalone Python microservice built for automated IELTS Writing Task 1 and Task 2 assessment, fine-tuning, and evaluation on Apple Silicon using Apple's native **MLX** framework (`mlx-lm`).

---

## 🏗 Architecture & Modules

```
apps/ml-service/
├── api/             # FastAPI HTTP routes (/health, /train, /evaluate, /grade, /models)
├── data/            # Extraction from PostgreSQL, prompt-grouped splits, deduplication, dataset cards
├── training/        # Asynchronous QLoRA training engine using mlx-lm, job tracking, checkpointing
├── evaluation/      # Metrics: QWK, MAE, Exact & Adjacent Agreement, per-criterion & task breakdowns
├── models/          # Singleton MLX unified-memory model loader & adapter management
├── inference/       # Structured IELTS grading with Pydantic JSON validation & band score snapping
├── schemas/         # Request/response contracts matching official IELTS band criteria
├── tests/           # Automated Pytest suite
├── main.py          # FastAPI application entrypoint
└── config.py        # Environment-driven service configuration
```

---

## 🚀 Setup & Local Execution

### 1. Requirements
- macOS on Apple Silicon (M1/M2/M3/M4)
- Python 3.11+
- Local PostgreSQL instance (`idest_demo` on port 54329)

### 2. Virtual Environment Setup
```bash
cd apps/ml-service
python3 -m venv venv
source venv/bin/activate
pip install -r requirements.txt
```

### 3. Running Unit Tests
```bash
pytest -v
```

### 4. Running the Service
```bash
uvicorn main:app --host 0.0.0.0 --port 8001
```

Interactive API documentation (Swagger) is available at:
`http://localhost:8001/docs`

---

## 📡 API Reference

### Health Check
`GET /health`
Returns service status, GPU/MPS device status, and active model information.

### Grade Essay
`POST /grade`
Evaluates an IELTS essay and returns structured JSON scores and feedback.

**Request:**
```json
{
  "task_type": "task_2",
  "task_prompt": "Some people believe that universities should focus on practical workplace skills, while others think academic knowledge matters more. Discuss both views and give your opinion.",
  "essay_text": "Whether universities should train students for employment or pursue knowledge for its own sake is a debate that has intensified..."
}
```

**Response:**
```json
{
  "task_type": "task_2",
  "word_count": 289,
  "scores": {
    "task_response": 7.0,
    "coherence_cohesion": 7.5,
    "lexical_resource": 7.0,
    "grammatical_range_accuracy": 7.0,
    "overall": 7.0
  },
  "feedback": {
    "overall": 7.0,
    "criteria": {
      "task_response": {
        "band": 7.0,
        "comment": "Well-supported arguments with a clear stance throughout.",
        "evidence": ["The vocational argument rests on economics..."]
      },
      ...
    },
    "sentence_feedback": [...],
    "comment": "Strong response effectively balancing both perspectives."
  },
  "model_version": "mlx-community/Qwen2.5-3B-Instruct-4bit",
  "execution_time_ms": 1420.5
}
```

### Start Fine-Tuning Job
`POST /train`
Spawns an asynchronous QLoRA fine-tuning run on the local M3 GPU.

```json
{
  "model_name": "mlx-community/Qwen2.5-3B-Instruct-4bit",
  "iters": 800,
  "batch_size": 4,
  "learning_rate": 0.0002,
  "lora_layers": 16,
  "lora_rank": 16,
  "save_every": 100,
  "seed": 42
}
```

### Check Training Job Status
`GET /train/{job_id}`
Returns real-time iteration progress, training loss, validation loss, and log tail.

### Evaluate Checkpoint
`POST /evaluate`
Evaluates a model or LoRA checkpoint against the gold held-out test split (145 teacher-reviewed essays). Returns Quadratic Weighted Kappa (QWK), Mean Absolute Error (MAE), Exact Match %, and Adjacent Agreement %.

---

## 🔬 Data Preparation & Splitting

To refresh or regenerate dataset splits from PostgreSQL:
```bash
python -c "
from pathlib import Path
from data.extract import extract_essays_from_db
from data.prepare import prepare_dataset_splits
from config import DATABASE_URL

records = extract_essays_from_db(DATABASE_URL)
stats = prepare_dataset_splits(records, Path('data_store/processed'))
print(stats)
"
```
- **Anti-leakage:** Split is strictly grouped by essay prompt hash.
- **Gold Benchmark:** 145 teacher-revised/published essays are held out exclusively in `test.jsonl`.
- **Training Pool:** ~780 prompt-grouped essays.
- **Validation Pool:** ~176 prompt-grouped essays.
