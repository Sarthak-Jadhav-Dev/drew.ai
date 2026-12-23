"""Pydantic models for the standardized transcript output schema."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field, field_validator

TranscriptSource = Literal["youtube_captions", "faster_whisper_local"]


class TranscriptSegment(BaseModel):
    """A single timestamped transcript segment."""

    start: float = Field(..., ge=0.0, description="Segment start time in seconds.")
    end: float = Field(..., ge=0.0, description="Segment end time in seconds.")
    text: str = Field(..., description="Transcribed or captioned text.")

    @field_validator("end")
    @classmethod
    def ensure_end_not_before_start(cls, v: float, info) -> float:
        start = info.data.get("start")
        if start is not None and v < start:
            return start
        return v

    @field_validator("start", "end")
    @classmethod
    def round_timestamps(cls, v: float) -> float:
        return round(float(v), 3)

    @field_validator("text")
    @classmethod
    def normalize_text(cls, v: str) -> str:
        return " ".join(v.replace("\n", " ").split())


class TranscriptOutput(BaseModel):
    """Standardized output contract shared by Step 1 and Step 2."""

    video_id: str = Field(..., min_length=11, max_length=11)
    source: TranscriptSource
    language: str = Field(default="en", min_length=2)
    duration_seconds: float = Field(..., ge=0.0)
    segments: list[TranscriptSegment] = Field(default_factory=list)

    @field_validator("duration_seconds")
    @classmethod
    def round_duration(cls, v: float) -> float:
        return round(float(v), 3)
