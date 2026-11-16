from __future__ import annotations

import hashlib
from pathlib import Path
from typing import Dict


def calculate_file_sha256(filepath: Path) -> str:
    hasher = hashlib.sha256()
    with open(filepath, "rb") as f:
        while chunk := f.read(65536):
            hasher.update(chunk)
    return hasher.hexdigest()


def generate_dataset_fingerprint(data_dir: Path) -> Dict[str, str]:
    fingerprints = {}
    for filename in ["train.jsonl", "valid.jsonl", "test.jsonl"]:
        p = data_dir / filename
        if p.exists():
            fingerprints[filename] = calculate_file_sha256(p)
    return fingerprints
