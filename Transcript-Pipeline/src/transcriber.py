"""Step 2 fallback: yt-dlp audio download + local faster-whisper ASR."""

from __future__ import annotations

import logging
import shutil
from pathlib import Path

from .schema import TranscriptOutput, TranscriptSegment

logger = logging.getLogger(__name__)

DEFAULT_TEMP_DIR = Path("./temp_audio")


def ensure_ffmpeg_available() -> str:
    """Verify ffmpeg is available in PATH and return its resolved executable path."""
    ffmpeg_path = shutil.which("ffmpeg")
    if not ffmpeg_path:
        raise RuntimeError(
            "Missing system dependency: 'ffmpeg' was not found in PATH. "
            "Install ffmpeg and ensure it is accessible in PATH to use the "
            "Step 2 local transcription fallback."
        )
    return ffmpeg_path


def detect_compute_device() -> tuple[str, str]:
    """Auto-detect CUDA (float16) or fall back to CPU (int8)."""
    try:
        import ctranslate2  # type: ignore

        if ctranslate2.get_cuda_device_count() > 0:
            return "cuda", "float16"
    except Exception:
        pass

    try:
        import torch  # type: ignore

        if torch.cuda.is_available():
            return "cuda", "float16"
    except Exception:
        pass

    return "cpu", "int8"


def _canonical_youtube_url(video_id: str) -> str:
    return f"https://www.youtube.com/watch?v={video_id}"


def download_audio(
    url: str,
    video_id: str,
    temp_dir: Path = DEFAULT_TEMP_DIR,
) -> Path:
    """Download audio-only stream via yt-dlp to ./temp_audio/{video_id}.m4a."""
    ensure_ffmpeg_available()
    temp_dir.mkdir(parents=True, exist_ok=True)
    target_path = temp_dir / f"{video_id}.m4a"

    try:
        import yt_dlp
    except ImportError as exc:
        raise RuntimeError(
            "Missing Python dependency 'yt-dlp'. Install requirements.txt first."
        ) from exc

    ydl_opts = {
        "format": "m4a/bestaudio/best",
        "outtmpl": str(temp_dir / f"{video_id}.%(ext)s"),
        "quiet": True,
        "no_warnings": True,
        "noplaylist": True,
        "postprocessors": [
            {
                "key": "FFmpegExtractAudio",
                "preferredcodec": "m4a",
            }
        ],
    }

    logger.info("Downloading audio for %s into %s", video_id, target_path)
    try:
        with yt_dlp.YoutubeDL(ydl_opts) as ydl:
            ydl.download([url or _canonical_youtube_url(video_id)])
    except Exception as exc:
        raise RuntimeError(
            f"Failed to download audio for video '{video_id}': {exc}"
        ) from exc

    if target_path.exists():
        return target_path

    # Handle case where yt-dlp wrote a different extension before cleanup
    matches = sorted(temp_dir.glob(f"{video_id}.*"))
    if matches:
        return matches[0]

    raise RuntimeError(
        f"Audio download completed without producing an output file for video '{video_id}'."
    )


def _cleanup_temp_audio(video_id: str, temp_dir: Path, explicit_path: Path | None = None) -> None:
    """Delete all temporary audio files for video_id so zero leftovers remain."""
    candidates: set[Path] = set()
    if explicit_path is not None:
        candidates.add(explicit_path)
    if temp_dir.exists():
        for match in temp_dir.glob(f"{video_id}*"):
            if match.is_file():
                candidates.add(match)

    for path in candidates:
        try:
            if path.exists():
                path.unlink()
                logger.info("Deleted temporary audio file: %s", path)
        except OSError as exc:
            logger.warning("Failed to delete temporary audio file %s: %s", path, exc)


def transcribe_with_faster_whisper(
    audio_path: Path,
    video_id: str,
    model_size: str = "base",
    language: str | None = "en",
) -> TranscriptOutput:
    """Run local ASR with faster-whisper using VAD filtering."""
    try:
        from faster_whisper import WhisperModel
    except ImportError as exc:
        raise RuntimeError(
            "Missing Python dependency 'faster-whisper'. Install requirements.txt first."
        ) from exc

    device, compute_type = detect_compute_device()
    logger.info(
        "Running faster-whisper model=%s device=%s compute_type=%s on %s",
        model_size,
        device,
        compute_type,
        audio_path,
    )

    model = WhisperModel(model_size, device=device, compute_type=compute_type)
    raw_segments, info = model.transcribe(
        str(audio_path),
        language=language,
        vad_filter=True,
    )

    segments: list[TranscriptSegment] = []
    for seg in raw_segments:
        text = str(seg.text).strip()
        if not text:
            continue
        segments.append(
            TranscriptSegment(
                start=float(seg.start),
                end=float(seg.end),
                text=text,
            )
        )

    detected_lang = getattr(info, "language", None) or language or "en"
    info_duration = float(getattr(info, "duration", 0.0) or 0.0)
    seg_duration = max((s.end for s in segments), default=0.0)
    duration_seconds = max(info_duration, seg_duration)

    return TranscriptOutput(
        video_id=video_id,
        source="faster_whisper_local",
        language=str(detected_lang),
        duration_seconds=duration_seconds,
        segments=segments,
    )


def fallback_download_and_transcribe(
    url: str,
    video_id: str,
    temp_dir: Path = DEFAULT_TEMP_DIR,
    model_size: str = "base",
) -> TranscriptOutput:
    """Step 2 orchestrator guaranteeing temporary audio cleanup in finally."""
    audio_path: Path | None = None
    try:
        audio_path = download_audio(url=url, video_id=video_id, temp_dir=temp_dir)
        return transcribe_with_faster_whisper(
            audio_path=audio_path,
            video_id=video_id,
            model_size=model_size,
        )
    finally:
        _cleanup_temp_audio(video_id=video_id, temp_dir=temp_dir, explicit_path=audio_path)
