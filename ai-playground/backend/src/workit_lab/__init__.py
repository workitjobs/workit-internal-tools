"""Local resume comparison API."""

import argparse
from pathlib import Path

import uvicorn
from fastapi import FastAPI, File, Form, HTTPException, Request, UploadFile
from starlette.middleware.trustedhost import TrustedHostMiddleware

from .reader import load


def create_app(reader):
    app = FastAPI(title="WorkIt Resume Lab")
    app.add_middleware(TrustedHostMiddleware, allowed_hosts=["localhost", "127.0.0.1"])

    @app.get("/resume")
    def catalog():
        return reader.catalog()

    @app.post("/resume/compare")
    async def compare(
        request: Request,
        case: str | None = Form(None),
        document: UploadFile | None = File(None),
        models: list[str] = Form(default=[]),
    ):
        origin = request.headers.get("origin")
        if origin and origin != str(request.base_url).rstrip("/"):
            raise HTTPException(403, "Use the local playground origin.")
        if bool(case) == bool(document):
            raise HTTPException(422, "Choose one example or one document.")
        if len(set(models)) != len(models) or any(m not in reader.endpoints for m in models):
            raise HTTPException(422, "Choose distinct configured models from GET /resume.")
        if document:
            suffix = Path(document.filename or "").suffix.lower()
            data = await document.read(5 * 1024 * 1024 + 1)
            if len(data) > 5 * 1024 * 1024:
                raise HTTPException(413, "Document exceeds 5 MiB.")
            magic = {".pdf": b"%PDF", ".docx": b"PK\x03\x04"}
            if suffix not in magic or not data.startswith(magic[suffix]):
                raise HTTPException(422, "Expected a PDF or DOCX.")
            try:
                inputs = await reader.upload(data, suffix)
            except Exception:
                raise HTTPException(422, "Could not extract the document.") from None
        else:
            if case not in reader.cases:
                raise HTTPException(404, "Unknown resume example.")
            inputs = await reader.example(case)
        if not inputs[0] or not inputs[0].strip():
            raise HTTPException(422, "No readable text.")
        return await reader.compare(*inputs, models)

    return app


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("tool", choices=["resume"])
    parser.add_argument("--backend", type=Path, default=Path.cwd())
    parser.add_argument("--port", type=int, default=7860)
    args = parser.parse_args()
    uvicorn.run(create_app(load(args.backend)), host="127.0.0.1", port=args.port)
