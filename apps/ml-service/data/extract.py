from __future__ import annotations

import logging
from typing import Any, Dict, List
import psycopg
from psycopg.rows import dict_row

logger = logging.getLogger(__name__)


def extract_essays_from_db(database_url: str) -> List[Dict[str, Any]]:
    """Extracts submissions joined with their latest scoring_results,
    score_revisions, and published_results from the local database.
    """
    query = """
    SELECT 
        s.id AS submission_id,
        s.task_type,
        s.task_prompt,
        s.essay_text,
        s.word_count,
        s.source,
        s.submitted_at,
        sr.id AS scoring_result_id,
        sr.scores AS ai_scores,
        sr.feedback AS ai_feedback,
        sr.status AS scoring_status,
        rev.final_scores AS teacher_final_scores,
        rev.final_feedback AS teacher_final_feedback,
        rev.changes AS teacher_changes,
        (pr.id IS NOT NULL) AS is_published
    FROM submissions s
    LEFT JOIN LATERAL (
        SELECT id, scores, feedback, status
        FROM scoring_results
        WHERE submission_id = s.id AND status = 'completed' AND scores != '{}'::jsonb
        ORDER BY created_at DESC
        LIMIT 1
    ) sr ON true
    LEFT JOIN LATERAL (
        SELECT final_scores, final_feedback, changes
        FROM score_revisions
        WHERE submission_id = s.id
        ORDER BY revision_number DESC
        LIMIT 1
    ) rev ON true
    LEFT JOIN published_results pr ON pr.submission_id = s.id
    WHERE s.essay_text IS NOT NULL 
      AND LENGTH(TRIM(s.essay_text)) > 0
      AND sr.id IS NOT NULL;
    """

    records: List[Dict[str, Any]] = []
    with psycopg.connect(database_url, row_factory=dict_row) as conn:
        with conn.cursor() as cur:
            cur.execute(query)
            for row in cur:
                records.append(dict(row))

    logger.info(f"Extracted {len(records)} submissions with valid scorings from database.")
    return records
