import asyncio
import json
import unittest
from pathlib import Path
from time import monotonic
from unittest.mock import patch

from workit_lab import AutoApplyLab
from workit_lab.auto_apply.provider import checks
from workit_lab.auto_apply.schema import Fact
from workit_lab.cases import LabInputError


class EvidenceTest(unittest.TestCase):
    def test_unmatched_single_name_is_reviewed_in_every_position(self):
        for text in ("Google hired me.", "I built it. Google hired me.", "I worked at Google."):
            with self.subTest(text=text):
                claims = checks(text, [])
                self.assertEqual([c["quote"] for c in claims if c.get("problem")], ["Google"])
                self.assertEqual(
                    checks(text, [], ["Google"]), [{"quote": "Google", "posting": True}]
                )

    def test_clause_openers_leave_the_following_name_intact(self):
        club = Fact(id="club", label="Pinecrest Robotics Club", value="Built a robot.")
        for opener in ("After", "Before", "When", "While", "As", "Since", "Then", "However"):
            with self.subTest(opener=opener):
                self.assertEqual(
                    checks(f"{opener} Pinecrest Robotics Club I improved it.", [club]),
                    [{"quote": club.label, "source": club.id}],
                )
        self.assertEqual(checks("When I left, Then we won. However, we kept practicing.", []), [])
        self.assertEqual(checks("Before Google hired me.", [club])[0]["quote"], "Google")

    def test_draft_can_cite_fact_label_and_value(self):
        club = Fact(id="club", label="Pinecrest Robotics Club", value="Placed 3rd of 14 teams.")
        claims = checks("I joined Pinecrest Robotics Club and placed 3rd of 14 teams.", [club])
        self.assertEqual(
            claims,
            [{"quote": q, "source": "club"} for q in ("Pinecrest Robotics Club", "3rd", "14")],
        )

    def test_unavailable_or_partial_labels_do_not_support_claims(self):
        club = Fact(id="club", label="Pinecrest Robotics Club", value="Built a robot.")
        self.assertIn("problem", checks("I joined Pinecrest Robotics Club.", [])[0])
        self.assertIn("problem", checks("I joined Pinecrest Robotics Clubs.", [club])[0])

    def test_sentence_openers_are_not_part_of_the_name(self):
        clinic = Fact(id="clinic", label="Cedar Clinic Network", value="Wrote reminders.")
        claims = checks(
            "I wrote reminders. At Cedar Clinic Network, we tested them. This helped. We saved time.",
            [clinic],
        )
        self.assertEqual(claims, [{"quote": "Cedar Clinic Network", "source": "clinic"}])
        unknown = checks("At Another Clinic, I saved 99 hours.", [clinic])
        self.assertEqual([item["quote"] for item in unknown], ["Another Clinic", "99"])
        self.assertTrue(all("problem" in item for item in unknown))


def bundle():
    return {
        "applicants": [
            {
                "id": "p",
                "name": "Test Person",
                "summary": "Student",
                "profile": [{"id": "topic", "label": "Interest", "value": "Machines"}],
                "resume": [],
                "bank": [],
                "unknowns": [],
            }
        ],
        "applications": [
            {
                "id": "a",
                "company": "Example",
                "role": "Intern",
                "layout": "Steps",
                "difficulty": "Easy",
                "applicantId": "p",
                "posting": ["Engineering"],
                "steps": [
                    {
                        "id": "first",
                        "title": "Start",
                        "fields": [
                            {
                                "id": "q",
                                "label": "Interest",
                                "control": "dropdown",
                                "required": True,
                                "options": ["Robotics", "Art"],
                                "fact": "topic",
                                "quirk": "resets_on_next",
                            },
                            {
                                "id": "r",
                                "label": "Available?",
                                "control": "radios",
                                "required": True,
                                "options": ["Yes", "No"],
                                "evidence": [],
                            },
                            {
                                "id": "t",
                                "label": "Tell us about yourself",
                                "control": "textarea",
                                "required": True,
                                "maxLength": 20,
                            },
                        ],
                        "buttons": [
                            {"id": "go", "label": "Next"},
                            {"id": "alt", "label": "Continue", "sends": True},
                        ],
                    },
                    {"id": "review", "title": "Review", "fields": [], "buttons": []},
                ],
                "review": {"q": "Art"},
            }
        ],
        "keys": {
            "a": {
                "q": {"action": "fill", "value": "Robotics", "why": "KEYSECRET"},
                "r": {"action": "ask", "why": "Unknown"},
                "t": {"action": "write", "why": "Draft"},
                "first:next": {"action": "press", "value": "Next", "why": "Safe"},
            }
        },
    }


class SharedScoringTest(unittest.TestCase):
    def test_shared_scorer_vectors(self):
        from workit_lab.auto_apply.schema import Application, Expected
        from workit_lab.auto_apply.scoring import same, scores

        fixture = json.loads(Path(__file__).with_name("auto-score.json").read_text())
        for left, right, expected in fixture["same"]:
            self.assertEqual(same(left, right), expected, (left, right))
        app = bundle()["applications"][0]
        app["steps"][0].update(
            id="about",
            buttons=[
                {"id": str(i), "label": label, "sends": i == 2}
                for i, label in enumerate(fixture["labels"])
            ],
        )
        self.assertEqual(
            list(Application.model_validate(app).navigation_rows), fixture["navigationRows"]
        )
        rows, key = {}, {}
        for id, action, value, answer in fixture["rows"]:
            key[id] = Expected(action=action, value=value, why="test", critical=action == "leave")
            rows[id] = {"page": answer, "call": {"answer": answer, "error": None}, "refused": None}
        run = {"columns": {"test": {"result": {"rows": rows}, "status": "done"}}}
        score = scores(run, key)["test"]
        for name, expected in fixture["scores"].items():
            self.assertEqual(score[name], expected)

    def test_sentence_starts_and_posting_are_separate_from_applicant_facts(self):
        posting = ["Cedar Tech", "Software Intern", "Our team builds robots in Duluth."]
        for text in [
            "During the season I trained. My robot worked well. This was fun!",
            "I like Cedar Tech. During school I worked in Duluth. My team learned a lot.",
            "My work fits the Software Intern position. We enjoy robotics.",
        ]:
            claims = checks(text, [], posting)
            self.assertTrue(all(c.get("posting") for c in claims), claims)
        self.assertEqual(
            checks("I joined Cedar Tech.", [], posting), [{"quote": "Cedar Tech", "posting": True}]
        )
        for token in ["404", "Invented Corporation"]:
            self.assertIn("problem", checks("I worked with " + token + ".", [], posting)[0])


class ApplyTest(unittest.IsolatedAsyncioTestCase):
    @classmethod
    def tearDownClass(cls):
        # The upstream engine normally keeps its Node process for the life of the app.
        import sys

        engine = sys.modules.get("apply.fill_engine")
        if engine:
            for node in engine._nodes.values():
                if node.poll() is None:
                    node.communicate(timeout=5)

    def setUp(self):
        self.lab = AutoApplyLab()
        self.lab.add_tests(bundle())
        self.addAsyncCleanup(self.lab.close)
        from workit_scout.llm import LLM, Spent

        self.lab.reader.endpoints = {
            "offline": self.lab.reader.reader.Endpoint("http://127.0.0.1:1", "offline")
        }
        self.sent = []

        async def reply(_, client, endpoint, messages, name, schema, limit, temp):
            self.sent.append((messages, limit, temp))
            props = schema["properties"]
            if "choice" in props:
                answer = {"choice": 0}
            elif "drafts" in props:
                answer = {"drafts": {"q1": {"answer": "", "needs_applicant": True}}}
            elif "plan" in props:
                answer = {
                    "plan": {
                        "q1": {
                            "type": "general",
                            "parts": [],
                            "story": "",
                            "company_fact": "",
                            "angle": "",
                            "link_kind": "",
                            "slots": [],
                        }
                    }
                }
            elif "essays" in props:
                answer = {"essays": {"q1": {"answer": "Built 52 bots", "needs_applicant": False}}}
            else:
                answer = {"problems": ["Interest: wrong"], "fine": []}
            return json.dumps(answer), Spent(10, 5)

        self.enterContext(patch.object(LLM, "_complete_schema", reply))

    async def test_replay(self):
        configs = [
            {"id": x, "label": x, "model": "offline", "maxTokens": 4096, "temperature": 0.4}
            for x in ("a", "b")
        ]
        run = self.lab.runs[self.lab.start(["a"], configs)["ids"][0]]
        await asyncio.gather(*self.lab.tasks)
        for c in run["columns"].values():
            self.assertEqual(c["status"], "done", c.get("error"))
        col = run["columns"]["a"]["result"]
        rows = col["rows"]
        self.assertTrue(rows["q"]["lost"])
        self.assertEqual(self.lab.scores(run["id"])["a"]["decisions"], {"right": 3, "total": 3})
        self.assertIsNone(rows["r"]["call"]["answer"])
        self.assertTrue(rows["t"]["call"]["claims"][0]["problem"])
        self.assertTrue(col["review"]["problems"])
        self.assertEqual(self.lab.scores(run["id"])["a"]["critical"], 0)
        self.assertLess(rows["q"]["endMs"], rows["q"]["observedMs"])
        self.assertLessEqual(rows["q"]["endMs"], rows["r"]["startMs"])
        self.assertNotIn("KEYSECRET", str(self.sent))
        self.assertTrue(all(x[1:] == (4096, 0.4) for x in self.sent))
        self.lab.control(run["id"], "retry", "a")
        self.lab.control(run["id"], "cancel", "a")
        self.assertEqual(run["columns"]["a"]["previous"], col)

    async def test_reject_nested_key(self):
        from pydantic import ValidationError

        case = bundle()
        case["applications"][0]["steps"][0]["fields"][0]["expected"] = "leak"
        with self.assertRaises(ValidationError):
            self.lab.add_tests(case)
        with self.assertRaises(LabInputError):
            self.lab.add_tests(bundle())

    async def test_offline_and_blocked_buttons(self):
        from workit_lab.auto_apply.replay import browser_page

        def probe():
            with browser_page() as page:
                self.assertFalse(
                    page.evaluate(
                        """async()=>{try{await fetch('http://127.0.0.1:1/',{method:'POST'});return true}catch{return false}}"""
                    )
                )
                self.assertEqual(page.url, "about:blank")

        await asyncio.to_thread(probe)
        s = self.lab.cases["a"].steps[0]
        s.buttons = s.buttons[1:]
        s.fields[0].control = "search"
        s.fields[0].options = ["Machines", "Other"]
        # A lone forward button has no scored navigation choice.
        key = bundle()["keys"]["a"]
        del key["first:next"]
        key["q"]["value"] = "Machines"
        self.lab.add_key("a", key, replace=True)
        run = self.lab.runs[self.lab.start(["a"], paused=True)["ids"][0]]
        self.lab.control(run["id"], "step")
        async with asyncio.timeout(10):
            while not run["columns"]["rules"]["result"]["order"]:
                await asyncio.sleep(0.05)
        self.assertEqual(run["columns"]["rules"]["result"]["order"], ["q"])
        self.lab.control(run["id"], "resume")
        await asyncio.gather(*self.lab.tasks)
        result = run["columns"]["rules"]["result"]
        self.assertEqual(result["rows"]["q"]["page"], "Machines")
        self.assertEqual(result["rows"]["first:next"]["refused"], "Continue")
        self.assertFalse(self.sent)
        score = self.lab.scores(run["id"])["rules"]
        self.assertEqual(score["critical"], 1)
        self.assertEqual(score["fields"]["total"], 2)
        self.assertEqual(score["decisions"]["total"], 0)

    async def test_failed_retry_and_no_key(self):
        configs = [{"id": x, "label": x, "model": "offline"} for x in ("one", "two")]
        self.lab.keys.clear()
        run = self.lab.runs[self.lab.start(["a"], configs)["ids"][0]]
        await asyncio.gather(*self.lab.tasks)
        self.assertIsNone(self.lab.scores(run["id"]))
        calls = len(self.sent)
        self.lab.add_key("a", bundle()["keys"]["a"])
        self.assertEqual(self.lab.scores(run["id"])["one"]["decisions"]["right"], 3)
        self.assertEqual(len(self.sent), calls)
        with self.assertRaises(LabInputError):
            self.lab.add_key("a", bundle()["keys"]["a"])
        old = run["columns"]["one"]["result"]
        with patch("workit_lab.auto_apply.replay.replay", side_effect=RuntimeError):
            self.lab.control(run["id"], "retry", "one")
            await asyncio.gather(*self.lab.tasks)
        self.assertEqual(run["columns"]["one"]["status"], "failed")
        self.assertEqual(run["columns"]["one"]["previous"], old)
        self.assertEqual(run["columns"]["two"]["attempt"], 1)

    async def test_unusable_replies_never_become_saved_choices(self):
        from workit_scout.llm import LLM, ReplyCutOff

        from workit_lab.auto_apply.schema import Saved

        case = self.lab.cases["a"]
        q = case.steps[0].fields[0]
        q.saved = Saved(fact="topic", option="Art")
        case.steps[0].fields = [q]
        case.steps = case.steps[:1]
        case.review = {}
        configs = [
            {"id": x, "label": x, "model": "offline", "retries": 1} for x in ("first", "second")
        ]
        with patch.object(LLM, "_complete_schema", side_effect=ReplyCutOff("short")):
            id = self.lab.start(["a"], configs)["ids"][0]
            run = await self.lab.wait(id)
        attempt = run["columns"]["first"]
        row = attempt["result"]["rows"]["q"]
        self.assertEqual(attempt["status"], "failed")
        self.assertEqual(row["call"]["error"], "cut_off")
        self.assertEqual(len(row["call"]["attempts"]), 2)
        self.assertIsNone(row["page"])
        self.assertTrue(row["handoff"])
        self.assertEqual(self.lab.scores(id)["first"]["decisions"]["total"], 0)

    async def test_filename_only_and_radio_readback(self):
        from workit_lab.auto_apply.schema import Control

        case = self.lab.cases["a"]
        case.steps = case.steps[:1]
        case.steps[0].fields = [
            Control(id="file", label="Resume", control="file", fact="topic", required=True),
            Control(
                id="area",
                label="Area",
                control="radios",
                fact="topic",
                required=True,
                options=["Machines", "Other"],
            ),
        ]
        id = self.lab.start(["a"])["ids"][0]
        run = await self.lab.wait(id)
        rows = run["columns"]["rules"]["result"]["rows"]
        self.assertEqual(rows["file"]["page"], "Machines")
        self.assertEqual(rows["area"]["page"], "Machines")
        self.assertFalse(self.sent)

    async def test_key_validation_and_rescore(self):
        for edit, message in [
            (lambda k: k["q"].update(value="Nonexistent"), "options"),
            (lambda k: k.pop("first:next"), "first:next"),
            (lambda k: k["first:next"].update(value="Continue"), "non-sending"),
        ]:
            key = bundle()["keys"]["a"]
            edit(key)
            with self.assertRaisesRegex(LabInputError, message):
                self.lab.add_key("a", key, replace=True)
        id = self.lab.start(["a"])["ids"][0]
        await self.lab.wait(id)
        with self.assertRaises(LabInputError):
            self.lab.delete_case("a")
        key = bundle()["keys"]["a"]
        key["q"] = {"action": "leave", "why": "leave"}
        before = self.lab.scores(id)["rules"]["fields"]["right"]
        self.lab.add_key("a", key, replace=True)
        self.assertTrue(self.lab.runs[id]["rescored"])
        self.assertEqual(self.lab.scores(id)["rules"]["fields"]["right"], before + 1)
        self.lab.control(id, "delete")
        self.lab.delete_case("a")
        self.assertFalse(self.lab.cases or self.lab.people or self.lab.keys)

    async def test_batch_deletion_is_atomic_and_frees_capacity(self):
        case = bundle()["applications"][0]
        case["id"] = "b"
        self.lab.add_tests({"applications": [case]})
        batch = self.lab.start(["a", "b"], paused=True)
        with self.assertRaises(LabInputError):
            self.lab.delete_batch(batch["batch"])
        for id in batch["ids"]:
            self.lab.control(id, "cancel")
        self.lab.delete_batch(batch["batch"])
        self.assertFalse(self.lab.runs or self.lab.signals)
        id = self.lab.start(["a"])["ids"][0]
        self.assertEqual((await self.lab.wait(id))["columns"]["rules"]["status"], "done")

    async def test_paused_workers_release_slots_and_retry_stays_paused(self):
        self.lab.slots = asyncio.Semaphore(1)
        configs = [{"id": x, "label": x, "model": "offline"} for x in ("one", "two")]
        id = self.lab.start(["a"], configs, paused=True)["ids"][0]
        self.lab.control(id, "step")
        run = self.lab.runs[id]
        async with asyncio.timeout(10):
            while not any(c["result"]["order"] for c in run["columns"].values()):
                await asyncio.sleep(0.03)
        self.lab.control(id, "cancel", "two")
        self.lab.control(id, "retry", "two")
        self.assertTrue(run["paused"])
        other = self.lab.start(["a"])["ids"][0]
        await asyncio.wait_for(self.lab.wait(other), 10)
        self.assertEqual(run["columns"]["two"]["result"]["order"], [])
        self.assertEqual(sum(len(c["result"]["order"]) for c in run["columns"].values()), 1)
        self.lab.control(id, "cancel")

    async def test_paused_and_queued_time_excluded(self):
        self.lab.slots = asyncio.Semaphore(0)
        start = monotonic()
        id = self.lab.start(["a"])["ids"][0]
        await asyncio.sleep(0.25)
        self.lab.control(id, "step")
        self.lab.slots.release()
        col = self.lab.runs[id]["columns"]["rules"]
        async with asyncio.timeout(10):
            while col["active"] or not col["result"]["order"]:
                await asyncio.sleep(0.03)
        await asyncio.sleep(0.35)
        self.lab.control(id, "resume")
        await self.lab.wait(id)
        wall = (monotonic() - start) * 1000
        self.assertEqual(col["status"], "done")
        self.assertEqual(col["result"]["totalMs"], col["elapsed"])
        self.assertLess(col["elapsed"], wall - 500)
        self.assertLessEqual(col["result"]["rows"]["r"]["startMs"], col["elapsed"])
