"""WorkIt AI Lab. ResumeLab runs in-process and LabClient connects over loopback."""

from .api import create_app
from .auto_apply import AutoApplyLab
from .cases import AnswerKey, LabInputError
from .client import LabClient
from .config import RunConfig
from .lab import ResumeLab
from .reader import load

__all__ = ["AutoApplyLab", "AnswerKey", "LabClient", "LabInputError", "ResumeLab", "RunConfig", "create_app", "load"]


def main():
    import argparse
    from pathlib import Path

    import uvicorn

    parser = argparse.ArgumentParser()
    parser.add_argument("tool", choices=["resume"])
    parser.add_argument(
        "--backend", type=Path, help="WorkIt backend directory (defaults to WORKIT_BACKEND or cwd)"
    )
    parser.add_argument("--port", type=int, default=7860)
    args = parser.parse_args()
    uvicorn.run(create_app(ResumeLab(args.backend)), host="127.0.0.1", port=args.port)
