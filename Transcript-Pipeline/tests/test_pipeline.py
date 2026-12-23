"""Unit tests for URL parsing, schema validation, fallback orchestration, and cleanup."""

from __future__ import annotations

import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from src.extractor import extract_video_id
from src.pipeline import get_transcript
from src.schema import TranscriptOutput, TranscriptSegment
from src.transcriber import ensure_ffmpeg_available, fallback_download_and_transcribe


class TestExtractVideoId(unittest.TestCase):
    def test_standard_watch_url(self) -> None:
        self.assertEqual(
            extract_video_id("https://www.youtube.com/watch?v=iOdFUJiB0Zc"),
            "iOdFUJiB0Zc",
        )

    def test_watch_url_with_extra_params(self) -> None:
        self.assertEqual(
            extract_video_id("https://youtube.com/watch?list=PL123&v=dQw4w9WgXcQ&t=42s"),
            "dQw4w9WgXcQ",
        )

    def test_short_youtu_be_url(self) -> None:
        self.assertEqual(
            extract_video_id("https://youtu.be/iOdFUJiB0Zc?si=abc123"),
            "iOdFUJiB0Zc",
        )

    def test_embed_shorts_live_urls(self) -> None:
        self.assertEqual(
            extract_video_id("https://www.youtube.com/embed/iOdFUJiB0Zc"),
            "iOdFUJiB0Zc",
        )
        self.assertEqual(
            extract_video_id("https://www.youtube.com/shorts/iOdFUJiB0Zc"),
            "iOdFUJiB0Zc",
        )
        self.assertEqual(
            extract_video_id("https://www.youtube.com/live/iOdFUJiB0Zc"),
            "iOdFUJiB0Zc",
        )

    def test_invalid_urls_raise_value_error(self) -> None:
        invalid_urls = [
            "",
            "not a url",
            "https://example.com/watch?v=iOdFUJiB0Zc",
            "https://www.youtube.com/watch?v=tooShort",
            "https://www.youtube.com/watch",
            "ftp://www.youtube.com/watch?v=iOdFUJiB0Zc",
        ]
        for bad in invalid_urls:
            with self.subTest(url=bad):
                with self.assertRaises(ValueError):
                    extract_video_id(bad)


class TestPipelineFallbackAndCleanup(unittest.TestCase):
    def test_step1_success_skips_step2(self) -> None:
        expected = TranscriptOutput(
            video_id="iOdFUJiB0Zc",
            source="youtube_captions",
            language="en",
            duration_seconds=5.5,
            segments=[TranscriptSegment(start=0.0, end=5.5, text="Hello world.")],
        )
        with (
            patch("src.pipeline.fetch_youtube_captions", return_value=expected) as mock_step1,
            patch("src.pipeline.fallback_download_and_transcribe") as mock_step2,
        ):
            result = get_transcript("https://youtu.be/iOdFUJiB0Zc")
            self.assertEqual(result.source, "youtube_captions")
            self.assertEqual(result.video_id, "iOdFUJiB0Zc")
            mock_step1.assert_called_once_with("iOdFUJiB0Zc")
            mock_step2.assert_not_called()

    def test_step1_failure_triggers_step2(self) -> None:
        expected = TranscriptOutput(
            video_id="iOdFUJiB0Zc",
            source="faster_whisper_local",
            language="en",
            duration_seconds=12.0,
            segments=[TranscriptSegment(start=0.0, end=12.0, text="Transcribed audio.")],
        )
        with (
            patch("src.pipeline.fetch_youtube_captions", side_effect=RuntimeError("Captions disabled")),
            patch("src.pipeline.fallback_download_and_transcribe", return_value=expected) as mock_step2,
        ):
            result = get_transcript("https://youtu.be/iOdFUJiB0Zc")
            self.assertEqual(result.source, "faster_whisper_local")
            mock_step2.assert_called_once()

    def test_temp_audio_deleted_even_on_asr_error(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            temp_dir = Path(tmp)
            fake_audio = temp_dir / "iOdFUJiB0Zc.m4a"
            fake_audio.write_bytes(b"fake audio bytes")

            with (
                patch("src.transcriber.download_audio", return_value=fake_audio),
                patch(
                    "src.transcriber.transcribe_with_faster_whisper",
                    side_effect=RuntimeError("ASR crashed"),
                ),
            ):
                with self.assertRaises(RuntimeError):
                    fallback_download_and_transcribe(
                        url="https://youtu.be/iOdFUJiB0Zc",
                        video_id="iOdFUJiB0Zc",
                        temp_dir=temp_dir,
                    )

            self.assertEqual(list(temp_dir.iterdir()), [])

    def test_missing_ffmpeg_raises_clear_error(self) -> None:
        with patch("src.transcriber.shutil.which", return_value=None):
            with self.assertRaises(RuntimeError) as ctx:
                ensure_ffmpeg_available()
            self.assertIn("ffmpeg", str(ctx.exception).lower())


if __name__ == "__main__":
    unittest.main()
