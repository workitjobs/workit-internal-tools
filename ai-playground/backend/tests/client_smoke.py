"""Exercise the public client over loopback as part of the browser suite."""

import os
import sys
import time
from pathlib import Path

from workit_lab import LabClient


def main(port: int):
    backend = Path(os.environ.get("WORKIT_BACKEND", "../../../workit/backend"))
    cases = backend / "data/reading_set"
    client = LabClient(port=port)
    # Only the browser test server exposes these IDs with these model names.
    models = {m["id"]: m["model"] for m in client.catalog()["models"]}
    assert (models.get("scout-1"), models.get("scout-2")) == ("First", "Second")
    example = "01_latex_jakes"
    key = cases / f"{example}.json"
    source = key.with_suffix(".pdf")
    assert client.preview(document=source)["answer"] is None
    assert client.compare(document=source)["parser"]["score"] is None
    original = client.compare(case=example)
    assert not original["runs"]
    test = client.add_test(case=example, answer_key=key)
    try:
        assert client.compare(case=test)["parser"] == original["parser"]
        prompt = client.prompt(case=test, config={"max_tokens": 512})
        assert prompt["parameters"]["max_tokens"] == 512
        comparison = client.compare(case=test, models=["scout-1", "scout-2"])
        assert [r["model"] for r in comparison["runs"]] == ["First", "Second"]
        assert all(not r["fallback"] for r in comparison["runs"])
        started = client.start_evaluation(cases=[test], models=["scout-1"], config={"cache": "cached"})
        job_id = started["id"]
        try:
            for _ in range(60):
                result = client.evaluation(job_id)
                if result["state"] != "running":
                    break
                time.sleep(0.05)
            assert result["state"] == "done"
            assert job_id in [j["id"] for j in client.evaluations()]
            run = client.evaluation_case(job_id, test)["runs"][0]
            assert run["cached"] and run["attempts"] == []
        finally:
            client.cancel_evaluation(job_id)
            client.delete_evaluation(job_id)
            client.clear_cache()
    finally:
        client.delete_test(test)
    assert test not in client.catalog()["cases"]
    # Leave this second test available for the UI to open and remove.
    print(
        client.add_test(
            document=source,
            answer_key={
                "entries": [
                    {"section": "education", "title": "Pinecrest State University", "gpa": 3.91},
                ]
            },
        )
    )


if __name__ == "__main__":
    main(int(sys.argv[1]))
