"""Loopback HTTP adapter. Uploaded filenames never select a local path."""

from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, File, Form, Request, UploadFile
from fastapi.responses import JSONResponse, Response
from fastapi.staticfiles import StaticFiles
from starlette.middleware.trustedhost import TrustedHostMiddleware

from .cases import DOCUMENT_LIMIT, KEY_LIMIT, AnswerKey, Document, LabInputError
from .config import RunConfig
from .evaluations import EvaluationRequest
from .lab import ResumeLab
from .reader import ResumeReader
from .auto_apply import AutoApplyLab
from .auto_apply.routes import routes


async def _document(upload: UploadFile | None):
    if upload is None:
        return None
    name = Path((upload.filename or "").replace("\\", "/")).name
    return Document(name, await upload.read(DOCUMENT_LIMIT + 1))


def create_app(reader: ResumeReader | ResumeLab):
    lab = reader if isinstance(reader, ResumeLab) else ResumeLab(reader)
    auto = AutoApplyLab(lab.reader)

    @asynccontextmanager
    async def lifespan(app):
        yield
        await auto.close()
        await lab.evaluations.close()

    app = FastAPI(title="WorkIt AI Lab", lifespan=lifespan)
    app.include_router(routes(auto))
    app.add_middleware(TrustedHostMiddleware, allowed_hosts=["localhost", "127.0.0.1"])

    @app.middleware("http")
    async def local_only(request: Request, call_next):
        if not request.url.path.startswith(("/resume", "/auto-apply")):
            return await call_next(request)
        origin = request.headers.get("origin")
        if origin and origin != str(request.base_url).rstrip("/"):
            return JSONResponse({"detail": "Use the local playground origin."}, status_code=403)
        response = await call_next(request)
        response.headers["Cache-Control"] = "no-store"
        response.headers["Cross-Origin-Resource-Policy"] = "same-origin"
        response.headers["X-Content-Type-Options"] = "nosniff"
        return response

    @app.exception_handler(LabInputError)
    async def invalid_input(request: Request, error: LabInputError):
        return JSONResponse({"detail": str(error)}, status_code=error.status)

    @app.get("/resume")
    async def catalog():
        return lab.catalog()

    @app.post("/resume/preview")
    async def preview(case: str | None = Form(None), document: UploadFile | None = File(None)):
        """Extract the same text used by the reader. No model call or database write."""
        return await lab.preview(case=case, document=await _document(document))

    @app.get("/resume/cases/{case}/document")
    async def case_document(case: str):
        doc = lab.case_document(case)
        content_type = (
            "application/pdf"
            if doc.suffix == ".pdf"
            else "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
        )
        return Response(doc.data, media_type=content_type, headers={"Content-Disposition": "attachment"})

    @app.get("/resume/config/schema")
    async def config_schema():
        return RunConfig.model_json_schema()

    @app.post("/resume/prompt")
    async def prompt(
        case: str | None = Form(None),
        document: UploadFile | None = File(None),
        config: str | None = Form(None, description="JSON matching /resume/config/schema"),
    ):
        """Preview WorkIt's masked messages and response schema without a model call."""
        return await lab.prompt(
            case=case, document=await _document(document), config=RunConfig.parse(config)
        )

    @app.delete("/resume/cache", status_code=204)
    async def clear_cache():
        lab.reader.cache.clear()

    @app.post("/resume/compare")
    async def compare(
        case: str | None = Form(None),
        document: UploadFile | None = File(None),
        models: list[str] = Form(default=[]),
        config: str | None = Form(None, description="JSON matching /resume/config/schema"),
    ):
        """Omit models to run the parser only. Live models may cost money."""
        return await lab.compare(
            case=case, document=await _document(document), models=models, config=RunConfig.parse(config)
        )

    @app.get("/resume/tests/schema")
    async def schema():
        """JSON Schema for the answer_key file."""
        return AnswerKey.model_json_schema()

    @app.post("/resume/tests", status_code=201)
    async def add_test(
        answer_key: UploadFile = File(...),
        case: str | None = Form(None),
        document: UploadFile | None = File(None),
    ):
        """Create an in-memory test with an answer key and either a file or a case ID.

        Never changes the original case or runs a model. Pass the returned id as
        the case in /resume/compare. Session tests expire on server shutdown.
        """
        key = AnswerKey.parse(await answer_key.read(KEY_LIMIT + 1))
        test_id = await lab.add_test(answer_key=key, case=case, document=await _document(document))
        return {"id": test_id}

    @app.delete("/resume/tests/{case}", status_code=204)
    async def delete_test(case: str):
        """Drop a session test. Built-in cases cannot be removed."""
        lab.delete_test(case)

    @app.post("/resume/evaluations", status_code=202)
    async def evaluate(request: EvaluationRequest):
        """Queue case/model comparisons. Each selected model may incur provider charges."""
        return lab.evaluations.start(cases=request.cases, models=request.models, config=request.config)

    @app.get("/resume/evaluations")
    async def evaluations():
        return lab.evaluations.list()

    @app.get("/resume/evaluations/{id}")
    async def progress(id: str):
        return lab.evaluations.get(id).snapshot()

    @app.get("/resume/evaluations/{id}/cases/{case}")
    async def results(id: str, case: str):
        return lab.evaluations.get(id).case_results(case)

    @app.post("/resume/evaluations/{id}/cancel")
    async def cancel(id: str):
        return await lab.evaluations.get(id).cancel()

    @app.post("/resume/evaluations/{id}/retry", status_code=202)
    async def retry(id: str):
        return lab.evaluations.retry(id)

    @app.delete("/resume/evaluations/{id}", status_code=204)
    async def delete_evaluation(id: str):
        lab.evaluations.remove(id)

    # Register last so the API and OpenAPI routes always take priority.
    static = Path(__file__).parent / "static"
    if (static / "index.html").is_file():
        app.mount("/", StaticFiles(directory=static, html=True), name="playground")
    return app
