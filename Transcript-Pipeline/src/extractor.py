"""URL parsing and Step 1 YouTube caption extraction."""

from __future__ import annotations

import logging
import re
from typing import Any
from urllib.parse import parse_qs, urlparse

from .schema import TranscriptOutput, TranscriptSegment

logger = logging.getLogger(__name__)

_VIDEO_ID_RE = re.compile(r"^[A-Za-z0-9_-]{11}$")
_ALLOWED_YOUTUBE_HOSTS = {
    "youtube.com",
    "www.youtube.com",
    "m.youtube.com",
    "music.youtube.com",
    "youtu.be",
    "www.youtu.be",
    "youtube-nocookie.com",
    "www.youtube-nocookie.com",
}
_PATH_PREFIXES = ("/embed/", "/shorts/", "/live/", "/v/", "/e/")


def extract_video_id(url: str) -> str:
    """Extract the 11-character YouTube video_id from any valid YouTube URL.

    Raises:
        ValueError: If the URL is empty, malformed, not a YouTube URL, or lacks
            a valid 11-character video ID.
    """
    if not url or not isinstance(url, str):
        raise ValueError("Invalid YouTube URL: URL must be a non-empty string.")

    raw = url.strip()
    if "://" not in raw:
        raw_to_parse = f"https://{raw}"
    else:
        raw_to_parse = raw

    parsed = urlparse(raw_to_parse)
    if parsed.scheme not in ("http", "https"):
        raise ValueError(f"Invalid YouTube URL scheme: '{parsed.scheme}'.")

    host = (parsed.hostname or "").lower()
    if host not in _ALLOWED_YOUTUBE_HOSTS:
        raise ValueError(
            f"Invalid YouTube URL: host '{host or raw}' is not a supported YouTube domain."
        )

    candidate: str | None = None

    if host in ("youtu.be", "www.youtu.be"):
        path_part = parsed.path.strip("/").split("/")[0]
        candidate = path_part or None
    elif parsed.path == "/watch":
        qs = parse_qs(parsed.query)
        v_values = qs.get("v")
        if v_values:
            candidate = v_values[0]
    else:
        for prefix in _PATH_PREFIXES:
            if parsed.path.startswith(prefix):
                rest = parsed.path[len(prefix) :].split("/")[0]
                candidate = rest or None
                break
        if candidate is None:
            qs = parse_qs(parsed.query)
            v_values = qs.get("v")
            if v_values:
                candidate = v_values[0]

    if not candidate or not _VIDEO_ID_RE.match(candidate):
        raise ValueError(
            f"Invalid YouTube URL: could not extract a valid 11-character video_id from '{url}'."
        )

    return candidate


def _snippet_to_segment(snippet: Any) -> TranscriptSegment | None:
    """Convert a youtube-transcript-api snippet (object or dict) to TranscriptSegment."""
    if isinstance(snippet, dict):
        text = str(snippet.get("text", "")).strip()
        start = float(snippet.get("start", 0.0))
        duration = float(snippet.get("duration", 0.0))
    else:
        text = str(getattr(snippet, "text", "")).strip()
        start = float(getattr(snippet, "start", 0.0))
        duration = float(getattr(snippet, "duration", 0.0))

    if not text:
        return None

    end = start + max(0.0, duration)
    return TranscriptSegment(start=start, end=end, text=text)


def _fetch_raw_snippets(video_id: str, languages: tuple[str, ...]) -> tuple[list[Any], str]:
    """Support both youtube-transcript-api v1+ and legacy v0.x interfaces."""
    from youtube_transcript_api import YouTubeTranscriptApi

    api = YouTubeTranscriptApi()
    if hasattr(api, "fetch"):
        fetched = api.fetch(video_id, languages=list(languages))
        lang_code = getattr(fetched, "language_code", None) or languages[0]
        return list(fetched), str(lang_code)

    # Legacy v0.x API fallback
    raw = YouTubeTranscriptApi.get_transcript(video_id, languages=list(languages))
    return list(raw), languages[0]


def fetch_youtube_captions(
    video_id: str,
    languages: tuple[str, ...] = ("en", "en-US", "en-GB"),
) -> TranscriptOutput:
    """Step 1: Fetch English captions via youtube-transcript-api.

    Raises:
        Exception: Propagates caption unavailability or API failures so the
            pipeline orchestrator can seamlessly trigger Step 2.
    """
    snippets, language_code = _fetch_raw_snippets(video_id, languages=languages)
    segments: list[TranscriptSegment] = []
    for snippet in snippets:
        seg = _snippet_to_segment(snippet)
        if seg is not None:
            segments.append(seg)

    if not segments:
        raise RuntimeError(f"Empty caption track returned for video_id={video_id}.")

    duration_seconds = max((seg.end for seg in segments), default=0.0)
    normalized_lang = "en" if language_code.lower().startswith("en") else language_code.lower()

    logger.info(
        "Step 1 succeeded for %s: extracted %d caption segments (%.2fs).",
        video_id,
        len(segments),
        duration_seconds,
    )

    return TranscriptOutput(
        video_id=video_id,
        source="youtube_captions",
        language=normalized_lang,
        duration_seconds=duration_seconds,
        segments=segments,
    )
