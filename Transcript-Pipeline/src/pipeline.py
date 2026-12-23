"""Orchestrator handling URL validation and Step 1 -> Step 2 fallback."""

from __future__ import annotations

import logging
from pathlib import Path

from .extractor import extract_video_id, fetch_youtube_captions
from .schema import TranscriptOutput
from .transcriber import DEFAULT_TEMP_DIR, fallback_download_and_transcribe

logger = logging.getLogger(__name__)


def get_transcript(
    url: str,
    *,
    temp_dir: Path = DEFAULT_TEMP_DIR,
    model_size: str = "base",
    force_fallback: bool = False,
) -> TranscriptOutput:
    """Extract a standardized timestamped transcript from a YouTube URL.

    Attempts fast English caption extraction (Step 1) first, and automatically
    falls back to local yt-dlp + faster-whisper ASR (Step 2) on failure.
    """
    video_id = extract_video_id(url)

    if not force_fallback:
        try:
            return fetch_youtube_captions(video_id)
        except Exception as exc:
            logger.warning(
                "Step 1 captions unavailable for video_id=%s (%s). Falling back to Step 2.",
                video_id,
                exc,
            )

    return fallback_download_and_transcribe(
        url=url,
        video_id=video_id,
        temp_dir=temp_dir,
        model_size=model_size,
    )
