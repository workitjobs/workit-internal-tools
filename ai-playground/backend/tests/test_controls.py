"""Exercise the WorkIt boundary with a network-free Scout transport."""

import asyncio
import json
import os
import unittest
from unittest.mock import patch

from fastapi.testclient import TestClient

from workit_lab import ResumeLab, RunConfig, create_app


class ControlTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.lab = ResumeLab(os.getenv("WORKIT_BACKEND", "../../../workit/backend"))
        cls.api = TestClient(create_app(cls.lab), base_url="http://localhost")
        cls.reader = cls.lab.reader.reader
        cls.case = "01_latex_jakes"
        cls.lab.reader.endpoints = {
            name: cls.reader.Endpoint("http://127.0.0.1:1", name, "private-provider-key")
            for name in ("scout-1", "scout-2")
        }
        cls.lab.reader.prices = {"scout-1": {"input": 1, "output": 2}}

    def setUp(self):
        self.lab.reader.cache.clear()
        self.calls = []
        self.failures = 0
        from workit_scout.llm import Spent

        async def reply(client, connection, endpoint, messages, name, schema, max_tokens, temperature):
            self.calls.append((messages, max_tokens, temperature, endpoint.model))
            if len(self.calls) <= self.failures:
                return "{}", Spent(10, 2)
            return json.dumps(
                {"entries": [{"section": "education", "title": "Pinecrest State University"}]}
            ), Spent(100, 20)

        self.enterContext(patch.object(self.reader.LLM, "_complete_schema", reply))

    def run_model(self, config):
        response = self.api.post(
            "/resume/compare",
            data={"case": self.case, "models": "scout-1", "config": json.dumps(config)},
        )
        self.assertEqual(response.status_code, 200)
        self.assertNotIn("private-provider-key", response.text)
        return response.json()["runs"][0]

    def test_prompt_controls_cost_trace_and_cache(self):
        options = {
            "system_prompt": "Read the resume. Contact sample@example.com.",
            "timeout": 4,
            "temperature": 0.3,
            "max_tokens": 512,
            "cache": "cached",
        }
        preview = self.api.post(
            "/resume/prompt", data={"case": self.case, "config": json.dumps(options)}
        ).json()
        self.assertFalse(self.calls)
        self.assertNotIn("sample@example.com", preview["system"])
        run = self.run_model(options)
        self.assertFalse(run["fallback"])
        self.assertFalse(run["cached"])
        self.assertEqual(self.calls[0][1:3], (512, 0.3))
        self.assertEqual(self.calls[0][0][0]["content"], preview["system"])
        self.assertEqual(self.calls[0][0][1]["content"], preview["user"])
        self.assertEqual(run["prompt"]["parameters"]["timeout"], 4)
        self.assertEqual(run["prompt"]["user"], preview["user"])
        self.assertEqual(run["cost_usd"], 140 / 1_000_000)
        self.assertTrue(all(s["ms"] >= 0 for s in run["trace"]))
        self.assertEqual(
            [s["id"] for s in run["trace"]], ["extract", "parser", "prepare", "model", "merge", "score"]
        )
        replay = self.run_model(options)
        self.assertTrue(replay["cached"])
        self.assertEqual(replay["attempts"], [])
        self.assertEqual(replay["cost_usd"], 0)
        self.assertEqual(replay["ai"], run["ai"])
        self.assertEqual(len(self.calls), 1)
        self.assertFalse(self.run_model({**options, "temperature": 0.5})["cached"])
        self.assertEqual(self.api.delete("/resume/cache").status_code, 204)
        self.assertFalse(self.run_model(options)["cached"])
        self.assertEqual(len(self.calls), 3)

    def test_extra_retry(self):
        self.failures = 1
        run = self.run_model({"retries": 1})
        self.assertFalse(run["fallback"])
        self.assertEqual(len(run["attempts"]), 2)
        self.assertAlmostEqual(run["cost_usd"], 154 / 1_000_000)
        # The lab's elapsed wait includes retry backoff. WorkIt reports only the reply time.
        model_stage = next(s for s in run["trace"] if s["id"] == "model")
        self.assertGreaterEqual(model_stage["ms"], 245)

    def test_catalog_and_validation(self):
        response = self.api.get("/resume")
        self.assertNotIn("private-provider-key", response.text)
        catalog = response.json()
        self.assertIn(self.case, catalog["documents"])
        self.assertEqual(catalog["models"][0]["price"]["output"], 2)
        self.assertIsNone(catalog["models"][1]["price"])
        if catalog["git"]:
            self.assertRegex(catalog["git"]["commit"], r"^[0-9a-f]{9}$")
        self.assertEqual(self.api.get("/resume/config/schema").json(), RunConfig.model_json_schema())
        for bad in [
            {"temperature": 10},
            {"fallback_model": "unconfigured"},
            {"retries": 3},
            {"timeout": 0},
            {"max_tokens": -1},
            {"api_key": "secret"},
            {"system_prompt": " "},
        ]:
            data = {"case": self.case, "models": "scout-1", "config": json.dumps(bad)}
            self.assertEqual(self.api.post("/resume/compare", data=data).status_code, 422)
        self.assertFalse(self.calls)

    def test_concurrent_overrides_stay_separate(self):
        async def check():
            runs = await asyncio.gather(
                *[
                    self.lab.compare(
                        case=self.case, models=["scout-1"], config=RunConfig(system_prompt=text)
                    )
                    for text in ("First prompt", "Second prompt")
                ]
            )
            return [r["runs"][0]["prompt"]["system"] for r in runs]

        self.assertEqual(asyncio.run(check()), ["First prompt", "Second prompt"])
        prompt = asyncio.run(self.lab.prompt(case=self.case))
        self.assertEqual(prompt["system"], self.reader.bank_import.MODEL_PROMPT)

    def test_fallback_endpoint_and_evaluation_totals(self):
        from workit_scout.llm import Spent

        async def reply(client, connection, endpoint, *args):
            if endpoint.model == "scout-1":
                raise TimeoutError()
            return json.dumps(
                {"entries": [{"section": "education", "title": "Pinecrest State University"}]}
            ), Spent(100, 20)

        with patch.object(self.reader.LLM, "_complete_schema", reply):
            result = self.run_model({"fallback_model": "scout-2"})
            self.assertFalse(result["fallback"])
            self.assertEqual(result["answered_by"], "scout-2")
            self.assertEqual(len(result["attempts"]), 2)
            self.assertIsNone(result["cost_usd"])
        job = asyncio.run(self.lab.evaluate(cases=[self.case], models=["scout-1"]))
        item = next(iter(job["items"].values()))
        self.assertEqual(item["status"], "completed")
        self.assertEqual(sum(row[1] for row in item["by_section"].values()), item["ai"]["total"])
        self.assertEqual(sum(row[0] for row in item["by_section"].values()), item["ai"]["right"])
        self.lab.evaluations.remove(job["id"])

    def test_job_retry_and_drilldown_never_repeat_completed_calls(self):
        import time

        self.failures = 1
        with TestClient(create_app(self.lab), base_url="http://localhost") as api:
            data = {"cases": [self.case], "models": ["scout-1", "scout-2"]}
            response = api.post("/resume/evaluations", json=data)
            self.assertEqual(response.status_code, 202)
            url = "/resume/evaluations/" + response.json()["id"]

            def finished():
                for _ in range(120):
                    result = api.get(url).json()
                    if result["state"] == "done":
                        return result
                    time.sleep(0.05)
                self.fail("Dataset job did not complete.")

            job = finished()
            self.assertEqual(len(self.calls), 2)
            self.assertNotIn("reply", json.dumps(job["items"]))
            self.assertEqual(len(api.get(url + "/cases/" + self.case).json()["runs"]), 2)
            self.assertEqual(len(self.calls), 2)
            failure = next(v for v in job["items"].values() if v["status"] == "failed")
            self.assertIsNone(failure["ai"])
            self.assertTrue(failure["by_section"])
            self.assertTrue(all(row[0] == 0 for row in failure["by_section"].values()))
            self.assertEqual(api.post(url + "/retry").status_code, 202)
            retried = finished()
            self.assertEqual(len(self.calls), 3)
            self.assertTrue(all(v["status"] == "completed" for v in retried["items"].values()))
            self.assertEqual(api.post(url + "/retry").status_code, 409)
            self.assertEqual(api.delete(url).status_code, 204)
            self.assertEqual(api.get(url).status_code, 404)

    def test_job_cancellation_and_limits(self):
        async def blocked(*args, **kwargs):
            await asyncio.sleep(30)

        with (
            TestClient(create_app(self.lab), base_url="http://localhost") as api,
            patch.object(self.reader.LLM, "_complete_schema", blocked),
        ):
            data = {"cases": [self.case], "models": ["scout-1", "scout-2"]}
            for invalid in [
                {"cases": []},
                {"models": []},
                {"cases": [self.case] * 2},
                {"models": ["scout-1"] * 2},
            ]:
                self.assertEqual(
                    api.post("/resume/evaluations", json={**data, **invalid}).status_code, 422
                )
            response = api.post("/resume/evaluations", json=data)
            self.assertEqual(response.status_code, 202)
            url = "/resume/evaluations/" + response.json()["id"]
            self.assertEqual(api.post("/resume/evaluations", json=data).status_code, 409)
            self.assertEqual(api.delete(url).status_code, 409)
            canceled = api.post(url + "/cancel").json()
            self.assertEqual(canceled["state"], "canceled")
            self.assertTrue(all(i["status"] == "canceled" for i in canceled["items"].values()))
            self.assertEqual(api.delete(url).status_code, 204)
