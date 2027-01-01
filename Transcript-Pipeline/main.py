"""CLI entry point for the YouTube Audio Ingestion & Local Transcription Pipeline."""

from __future__ import annotations

import argparse
import json
import logging
import sys
from pathlib import Path

from src.extractor import extract_video_id, fetch_youtube_captions
from src.pipeline import get_transcript


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        description="Fetch YouTube captions or transcribe audio locally into standardized JSON."
    )
    parser.add_argument("url", help="YouTube video URL")
    parser.add_argument(
        "-o",
        "--output",
        default="output.json",
        help="Path to write the output JSON file (default: output.json). Use '-' for stdout only.",
    )
    parser.add_argument(
        "--model",
        default="base",
        help="faster-whisper model size for Step 2 fallback (default: base).",
    )
    parser.add_argument(
        "--temp-dir",
        default="./temp_audio",
        help="Temporary directory for downloaded audio (default: ./temp_audio).",
    )
    parser.add_argument(
        "--force-fallback",
        action="store_true",
        help="Skip Step 1 caption extraction and run Step 2 local ASR directly.",
    )
    parser.add_argument(
        "--check-captions-only",
        action="store_true",
        help="Check if English YouTube captions exist without downloading audio or running Whisper.",
    )
    parser.add_argument(
        "--verbose",
        action="store_true",
        help="Enable INFO-level logging on stderr.",
    )
    return parser


def main(argv: list[str] | None = None) -> int:
    parser = build_parser()
    args = parser.parse_args(argv)

    logging.basicConfig(
        level=logging.INFO if args.verbose else logging.WARNING,
        format="%(levelname)s %(name)s: %(message)s",
        stream=sys.stderr,
    )

    if args.check_captions_only:
        try:
            video_id = extract_video_id(args.url)
        except ValueError as exc:
            print(f"ERROR (invalid input): {exc}", file=sys.stderr)
            return 2
        try:
            captions = fetch_youtube_captions(video_id)
            print(
                json.dumps(
                    {
                        "has_captions": True,
                        "video_id": video_id,
                        "language": captions.language,
                        "segment_count": len(captions.segments),
                        "duration_seconds": captions.duration_seconds,
                    }
                )
            )
        except Exception as exc:
            print(
                json.dumps(
                    {
                        "has_captions": False,
                        "video_id": video_id,
                        "reason": str(exc),
                    }
                )
            )
        return 0

    try:
        result = get_transcript(
            args.url,
            temp_dir=Path(args.temp_dir),
            model_size=args.model,
            force_fallback=args.force_fallback,
        )
    except ValueError as exc:
        print(f"ERROR (invalid input): {exc}", file=sys.stderr)
        return 2
    except RuntimeError as exc:
        print(f"ERROR: {exc}", file=sys.stderr)
        return 1
    except Exception as exc:
        print(f"ERROR (unexpected): {exc}", file=sys.stderr)
        return 1

    payload = json.dumps(result.model_dump(), indent=2, ensure_ascii=False)

    if args.output == "-":
        print(payload)
    else:
        output_path = Path(args.output)
        output_path.parent.mkdir(parents=True, exist_ok=True)
        output_path.write_text(payload + "\n", encoding="utf-8")
        print(f"Saved transcript ({result.source}) to {output_path}", file=sys.stderr)

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
