"""YouTube Audio Ingestion & Local Transcription Pipeline (Phase 1)."""

from .pipeline import get_transcript
from .schema import TranscriptOutput, TranscriptSegment, TranscriptSource

__all__ = [
    "get_transcript",
    "TranscriptOutput",
    "TranscriptSegment",
    "TranscriptSource",
]
