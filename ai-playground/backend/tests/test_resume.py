import os
import unittest
from io import BytesIO
from pathlib import Path
from unittest.mock import patch

from docx import Document
from fastapi.testclient import TestClient

from workit_lab import create_app, load


class ResumeTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.lab = load(Path(os.getenv("WORKIT_BACKEND", "../../../workit/backend")))
        cls.api = TestClient(create_app(cls.lab), base_url="http://localhost")
        cls.case = next(iter(cls.lab.cases))

    def test_all_examples_offline(self):
        cases = self.api.get("/resume").json()["cases"]
        self.assertTrue(cases)
        for case in cases:
            with self.subTest(case=case):
                response = self.api.post("/resume/compare", data={"case": case})
                self.assertEqual(response.status_code, 200)
                self.assertGreater(response.json()["parser"]["score"]["total"], 0)
                self.assertEqual(response.json()["runs"], [])

    def test_comparison(self):
        r = self.lab.reader
        endpoints = {k: r.Endpoint("http://localhost", k) for k in ["first", "second"]}

        async def fake(client, messages, schema, **kwargs):
            client.meter.append({"sent": ["private"], "input_tokens": 10, "seconds": 0.1})
            if len(calls) == 1:
                raise TimeoutError()
            calls.append(messages)
            return schema.model_validate({"entries": [
                {"section": "education", "title": "Pinecrest State University"}
            ]})

        calls = []
        with patch.dict(self.lab.endpoints, endpoints), patch.object(r.MeteredLLM, "complete_json", fake):
            response = self.api.post("/resume/compare", data={"case": "01_latex_jakes", "models": list(endpoints)})
        first, second = response.json()["runs"]
        self.assertFalse(first["fallback"])
        self.assertEqual(first["attempts"], [{"input_tokens": 10, "seconds": 0.1}])
        self.assertTrue(second["fallback"])
        self.assertIsNone(second["ai"])
        self.assertEqual(second["combined"], response.json()["parser"])

    def test_upload(self):
        doc = Document()
        doc.add_paragraph("Education\nPinecrest State University\nMathematics")
        stream = BytesIO()
        doc.save(stream)
        for path in [self.lab.cases[self.case].with_suffix(".pdf"), None]:
            file = (path.name, path.read_bytes()) if path else ("resume.docx", stream.getvalue())
            response = self.api.post("/resume/compare", files={"document": file})
            self.assertEqual(response.status_code, 200, response.text[:100])
            self.assertIsNone(response.json()["parser"]["score"])

    def test_rejections(self):
        post = lambda **kw: self.api.post("/resume/compare", **kw).status_code
        self.assertEqual(post(data={"case": "../secret"}), 404)
        self.assertEqual(post(data={"case": self.case, "models": ["unknown"]}), 422)
        self.assertEqual(post(files={"document": ("bad.pdf", b"bad")}), 422)
        self.assertEqual(post(headers={"origin": "https://other.example"}), 403)
