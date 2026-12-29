"""Adapt one WorkIt model call without mutating the checkout or shared settings."""

import asyncio
from collections import OrderedDict
from time import perf_counter

from .config import RunConfig


class ReplyCache:
    """Bounded to this lab instance. Cache validated replies, never scores or credentials."""

    def __init__(self):
        self.entries = OrderedDict()

    def get(self, key):
        if key in self.entries:
            self.entries.move_to_end(key)
            return self.entries[key]
        return None

    def put(self, key, reply, answered_by):
        self.entries[key] = (reply.model_copy(deep=True), answered_by)
        self.entries.move_to_end(key)
        if len(self.entries) > 64:
            self.entries.popitem(last=False)

    def clear(self):
        self.entries.clear()


class Prompt:
    """Capture the messages at read_with_model's complete_json boundary, without an endpoint."""

    def __init__(self, config: RunConfig):
        self.config = config
        self.prompt = None

    def prepare(self, messages, schema, identity, kwargs):
        options = self.config
        messages = [dict(m) for m in messages]
        if options.system_prompt is not None:
            for message in messages:
                if message["role"] == "system":
                    message["content"] = options.system_prompt
        if options.temperature is not None:
            kwargs["temperature"] = options.temperature
        if options.max_tokens is not None:
            kwargs["max_tokens"] = options.max_tokens
        if options.timeout is not None:
            kwargs["wait"] = options.timeout
        # Preview applies WorkIt's own identity transform. The actual request goes
        # through Scout's normal masking, including an overridden system prompt.
        self.prompt = {
            **{m["role"]: identity.remove(m["content"]) for m in messages},
            "schema": schema.model_json_schema(),
            "parameters": {
                **options.model_dump(exclude={"system_prompt"}),
                "temperature": kwargs.get("temperature"),
                "timeout": kwargs.get("wait"),
            },
        }
        return messages

    async def complete_json(self, messages, schema, *, identity, **kwargs):
        self.prepare(messages, schema, identity, kwargs)
        return self.prompt


class MemoryModel(Prompt):
    """Expose read_three's meter and last reply without writing WorkIt's .reading_cache."""

    def __init__(self, client, config, cache, preset, unavailable):
        super().__init__(config)
        self.client = client
        self.cache = cache
        self.preset = preset
        self.unavailable = unavailable
        self.last = None
        self.meter = []
        self.missed = False
        self.cached = False
        self.answered_by = None
        self.started = self.finished = None
        self.key = None

    async def complete_json(self, messages, schema, *, identity, **kwargs):
        self.started = perf_counter()
        try:
            messages = self.prepare(messages, schema, identity, kwargs)
            # Only identical masked inputs, schema, model selection and controls qualify.
            self.key = (
                self.preset,
                schema,
                self.prompt["system"],
                self.prompt["user"],
                tuple((k, v) for k, v in self.prompt["parameters"].items() if k != "cache"),
            )
            if self.config.cache == "cached" and (saved := self.cache.get(self.key)):
                self.cached = True
                self.answered_by = saved[1]
                self.last = saved[0].model_copy(deep=True)
                return self.last

            for attempt in range(self.config.retries + 1):
                try:
                    self.last = await self.client.complete_json(
                        messages, schema, identity=identity, **kwargs
                    )
                    return self.last
                except self.unavailable as exc:
                    if self.client.meter and "seconds" in self.client.meter[-1]:
                        self.client.meter[-1].setdefault("error", type(exc).__name__)
                    if attempt == self.config.retries:
                        raise
                    await asyncio.sleep(0.25 * (2**attempt))
        finally:
            self.finished = perf_counter()
            self.meter = self.client.meter
            # Cancellation can interrupt MeteredLLM before it records timing.
            for call in self.meter:
                if "seconds" not in call:
                    call.setdefault("error", "interrupted")
                if len(call.get("sent", [])) == 2 and self.prompt is not None:
                    self.prompt["system"], self.prompt["user"] = call["sent"]
            if self.last is not None and self.meter:
                self.answered_by = self.meter[-1].get("model")

    def remember(self):
        if not self.cached and self.key and self.last is not None:
            self.cache.put(self.key, self.last, self.answered_by)
