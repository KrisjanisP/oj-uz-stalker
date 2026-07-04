from __future__ import annotations

import asyncio
from datetime import datetime, timezone
from pathlib import Path
from typing import Optional

import httpx
from fastapi import FastAPI, HTTPException
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field, field_validator

from app.scraper import DEFAULT_TIMEOUT_SECONDS, fetch_best_for_pair, parse_datetime

STATIC_DIR = Path(__file__).parent / "static"
MAX_ITEMS = 50
MAX_PAIRS = 200
SCRAPE_CONCURRENCY = 8

app = FastAPI(title="oj.uz stalker")
app.mount("/static", StaticFiles(directory=STATIC_DIR), name="static")


class ResultsRequest(BaseModel):
    usernames: list[str] = Field(min_length=1, max_length=MAX_ITEMS)
    tasks: list[str] = Field(min_length=1, max_length=MAX_ITEMS)
    start_at: Optional[str] = None
    end_at: Optional[str] = None

    @field_validator("usernames", "tasks")
    @classmethod
    def clean_items(cls, values: list[str]) -> list[str]:
        cleaned = [value.strip() for value in values if value.strip()]
        deduped = list(dict.fromkeys(cleaned))
        if not deduped:
            raise ValueError("At least one non-empty value is required.")
        if len(deduped) > MAX_ITEMS:
            raise ValueError(f"At most {MAX_ITEMS} values are allowed.")
        return deduped


def parse_optional_datetime(value: Optional[str]) -> Optional[datetime]:
    if not value:
        return None
    return parse_datetime(value).astimezone(timezone.utc)


@app.get("/")
async def index() -> FileResponse:
    return FileResponse(STATIC_DIR / "index.html")


@app.get("/healthz")
async def healthz() -> dict[str, str]:
    return {"status": "ok"}


@app.post("/api/results")
async def results(payload: ResultsRequest) -> dict:
    start_at = parse_optional_datetime(payload.start_at)
    end_at = parse_optional_datetime(payload.end_at)
    if start_at and end_at and start_at > end_at:
        start_at, end_at = end_at, start_at
    if len(payload.usernames) * len(payload.tasks) > MAX_PAIRS:
        raise HTTPException(status_code=400, detail=f"At most {MAX_PAIRS} username/task pairs are allowed.")

    timeout = httpx.Timeout(DEFAULT_TIMEOUT_SECONDS)
    semaphore = asyncio.Semaphore(SCRAPE_CONCURRENCY)

    async def fetch_with_limit(username: str, task: str):
        async with semaphore:
            return await fetch_best_for_pair(client, username, task, start_at, end_at)

    async with httpx.AsyncClient(timeout=timeout, follow_redirects=True) as client:
        tasks = [
            fetch_with_limit(username, task)
            for username in payload.usernames
            for task in payload.tasks
        ]
        pair_results = await asyncio.gather(*tasks)

    return {
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "usernames": payload.usernames,
        "tasks": payload.tasks,
        "results": [result.to_json() for result in pair_results],
    }
