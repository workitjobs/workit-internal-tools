"""The HTTP adapter and importable package should give the same parser reading."""

import asyncio
import json
import os
import unittest

from fastapi.testclient import TestClient

from workit_lab import AnswerKey, LabInputError, ResumeLab, create_app


class AgentTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.lab = ResumeLab(os.getenv("WORKIT_BACKEND", "../../../workit/backend"))
        cls.api = TestClient(create_app(cls.lab), base_url="http://localhost")
        cls.case = next(iter(cls.lab.reader.cases))
        path = cls.lab.reader.cases[cls.case]
        cls.key = path.read_bytes()
        cls.pdf = path.with_suffix(".pdf")

    def test_schema_and_synthetic_keys(self):
        schema = self.api.get("/resume/tests/schema")
        self.assertEqual(schema.json(), AnswerKey.model_json_schema())
        for path in self.lab.reader.cases.values():
            AnswerKey.parse(path.read_bytes())

    def test_agent_upload_and_delete(self):
        created = self.api.post(
            "/resume/tests",
            files={
                "document": ("../../resume.pdf", self.pdf.read_bytes()),
                "answer_key": ("key.json", self.key),
            },
        )
        self.assertEqual(created.status_code, 201)
        case = created.json()["id"]
        catalog = self.api.get("/resume").json()
        self.assertIn(case, catalog["cases"])
        self.assertEqual(catalog["tests"][case], "resume.pdf")
        response = self.api.post("/resume/compare", data={"case": case})
        self.assertEqual(response.headers["cache-control"], "no-store")
        direct = asyncio.run(self.lab.compare(case=self.case))
        self.assertEqual(response.json()["parser"], direct["parser"])
        self.assertEqual([s["id"] for s in direct["trace"]], ["extract", "parser", "score"])
        self.assertGreater(direct["parser"]["score"]["total"], 0)
        self.assertEqual(direct["runs"], [])
        self.assertEqual(self.api.delete(f"/resume/tests/{case}").status_code, 204)
        self.assertNotIn(case, self.lab.catalog()["cases"])
        self.assertEqual(self.api.post("/resume/compare", data={"case": case}).status_code, 404)

    def test_case_override_is_isolated(self):
        key = {"entries": [{"section": "education", "title": "Pinecrest State University"}]}
        created = self.api.post(
            "/resume/tests",
            data={"case": self.case},
            files={"answer_key": ("key.json", json.dumps(key))},
        )
        self.assertEqual(created.status_code, 201)
        case = created.json()["id"]
        alternate = asyncio.run(self.lab.compare(case=case))
        original = asyncio.run(self.lab.compare(case=self.case))
        self.assertEqual(alternate["parser"]["score"]["entries"], 1)
        self.assertGreater(original["parser"]["score"]["entries"], 1)
        self.assertEqual(self.api.delete(f"/resume/tests/{self.case}").status_code, 404)
        self.lab.delete_test(case)

    def test_direct_api(self):
        async def run():
            plain = await self.lab.compare(document=self.pdf)
            self.assertIsNone(plain["parser"]["score"])
            case = await self.lab.add_test(document=self.pdf, answer_key=json.loads(self.key))
            self.assertIsNotNone((await self.lab.compare(case=case))["parser"]["score"])
            self.lab.delete_test(case)
            with self.assertRaises(LabInputError):
                await self.lab.compare(document=self.pdf, case=self.case)
            with self.assertRaises(LabInputError):
                await self.lab.compare(case=self.case, models=["nonexistent"])

        asyncio.run(run())

    def test_python_accepts_key_files_and_rejects_oversized_keys(self):
        async def check():
            original = self.lab.reader.cases[self.case]
            case = await self.lab.add_test(case=self.case, answer_key=original)
            try:
                self.assertEqual(
                    await self.lab.preview(case=case), await self.lab.preview(case=self.case)
                )
            finally:
                self.lab.delete_test(case)
            key = json.loads(self.key)
            key["layout"] = "a" * 524289
            with self.assertRaises(LabInputError) as rejected:
                await self.lab.add_test(case=self.case, answer_key=key)
            self.assertEqual(rejected.exception.status, 413)

        asyncio.run(check())

    def test_reject_invalid_input(self):
        for content in [
            b"{",
            b'{"entries":[]}',
            b'{"entries":[{"section":"unknown","title":"Title"}]}',
            b'{"entries":[{"section":"projects","title":"Title","end":"2020-16"}]}',
        ]:
            response = self.api.post(
                "/resume/tests", data={"case": self.case}, files={"answer_key": ("key.json", content)}
            )
            self.assertEqual(response.status_code, 422)
        too_large = self.api.post(
            "/resume/tests", data={"case": self.case}, files={"answer_key": ("key.json", b"x" * 524289)}
        )
        self.assertEqual(too_large.status_code, 413)
        for endpoint in ["/resume/tests", "/resume/compare"]:
            response = self.api.post(endpoint, headers={"Origin": "https://other.example"})
            self.assertEqual(response.status_code, 403)
        self.assertFalse(self.lab.tests.items)

    def test_preview_and_file_use_only_the_selected_case(self):
        response = self.api.post("/resume/preview", data={"case": self.case})
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.headers["cache-control"], "no-store")
        self.assertEqual(response.headers["cross-origin-resource-policy"], "same-origin")
        preview = response.json()
        self.assertEqual(preview["answer"]["entries"], json.loads(self.key)["entries"])
        self.assertNotIn("person", preview["answer"])
        self.assertTrue(preview["text"])
        self.assertEqual(preview["size"], self.pdf.stat().st_size)
        download = self.api.get(f"/resume/cases/{self.case}/document")
        self.assertEqual(download.content, self.pdf.read_bytes())
        self.assertEqual(download.headers["content-type"], "application/pdf")
        self.assertEqual(download.headers["content-disposition"], "attachment")
        upload = self.api.post(
            "/resume/preview", files={"document": (self.pdf.name, self.pdf.read_bytes())}
        )
        self.assertIsNone(upload.json()["answer"])
        self.assertEqual(upload.json()["text"], preview["text"])
        self.assertEqual(self.api.get("/resume/cases/unknown/document").status_code, 404)
        self.assertEqual(self.api.post("/resume/preview", data={"case": ".env"}).status_code, 404)
        self.assertEqual(
            self.api.post("/resume/preview", headers={"origin": "https://external.example"}).status_code,
            403,
        )
        self.assertEqual(self.api.get("/resume", headers={"host": "external.example"}).status_code, 400)

    def test_file_in_answer_key_cannot_select_a_path(self):
        key = json.loads(self.key)
        key["file"] = "../../../.env"
        created = self.api.post(
            "/resume/tests",
            data={"case": self.case},
            files={"answer_key": ("answer.json", json.dumps(key))},
        )
        case = created.json()["id"]
        try:
            self.assertEqual(
                self.api.get(f"/resume/cases/{case}/document").content, self.pdf.read_bytes()
            )
            self.assertEqual(
                self.api.post("/resume/preview", data={"case": case}).json()["file"], self.pdf.name
            )
        finally:
            self.lab.delete_test(case)
        self.assertEqual(self.api.get(f"/resume/cases/{case}/document").status_code, 404)
