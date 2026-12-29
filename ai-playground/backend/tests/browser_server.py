"""Local browser tests only. Keep the real API, scorer, timeouts and validation.
The provider transport is replaced before any requests can be accepted.
"""

import asyncio
import json
import logging
import os
from pathlib import Path

import uvicorn

from workit_lab import create_app, load


def main():
    backend = Path(
        os.environ.get("WORKIT_BACKEND", Path(__file__).resolve().parents[4] / "workit/backend")
    )
    lab = load(backend)
    lab.prices = {"First": {"input": 2, "output": 5}}
    from workit_scout.llm import LLM, Spent

    async def reply(self, client, endpoint, *args):
        if endpoint.model == "Timeout":
            await asyncio.sleep(10)
        if endpoint.model == "Invalid":
            return "{}", Spent(300, 2)
        if endpoint.model == "Unsupported":
            return '{"entries":[]}', Spent(300, 4)
        await asyncio.sleep(0.1 if endpoint.model == "First" else 1.2)
        school = {"section": "education", "title": "Pinecrest State University", "degree": "B.A."}
        if endpoint.model == "First":
            school["gpa"] = 3.92
        return json.dumps({"entries": [school]}), Spent(300, 55)

    LLM._complete_schema = reply
    lab.reader.bank_import.MODEL_TRY_SECONDS = 2.5
    lab.endpoints = {
        f"scout-{i}": lab.reader.Endpoint("http://127.0.0.1:1", name)
        for i, name in enumerate(["First", "Second", "Invalid", "Timeout", "Unsupported"], start=1)
    }
    logging.getLogger("pypdf").setLevel(logging.ERROR)
    uvicorn.run(create_app(lab), host="127.0.0.1", port=17862, log_level="error")


if __name__ == "__main__":
    main()
