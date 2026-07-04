from __future__ import annotations

import os
import re
from dataclasses import asdict, dataclass
from datetime import datetime, timezone
from typing import Optional
from urllib.parse import parse_qs, urlencode, urljoin, urlparse

import httpx
from bs4 import BeautifulSoup

BASE_URL = "https://oj.uz"
USER_AGENT = "oj-uz-stalker/0.1"
DEFAULT_TIMEOUT_SECONDS = 20
DEFAULT_MAX_PAGES = int(os.getenv("OJUZ_MAX_PAGES", "20"))


@dataclass
class Submission:
    submission_id: str
    url: str
    submitted_at: datetime
    username: str
    problem_alias: str
    problem_name: str
    language: str
    result: str
    score: Optional[float]
    max_score: Optional[float]
    execution_time_ms: Optional[int]
    memory_kib: Optional[int]


@dataclass
class PairResult:
    username: str
    task: str
    best_score: Optional[float]
    max_score: Optional[float]
    best_submission: Optional[Submission]
    submissions_checked: int
    pages_checked: int
    error: Optional[str] = None

    def to_json(self) -> dict:
        data = asdict(self)
        if self.best_submission:
            data["best_submission"]["submitted_at"] = self.best_submission.submitted_at.isoformat()
        return data


def parse_datetime(value: str) -> datetime:
    if value.endswith("Z"):
        value = value[:-1] + "+00:00"
    parsed = datetime.fromisoformat(value)
    if parsed.tzinfo is None:
        return parsed.replace(tzinfo=timezone.utc)
    return parsed.astimezone(timezone.utc)


def parse_int(text: str) -> Optional[int]:
    match = re.search(r"\d+", text.replace(",", ""))
    return int(match.group(0)) if match else None


def parse_score(text: str) -> tuple[Optional[float], Optional[float]]:
    match = re.search(r"(-?\d+(?:\.\d+)?)\s*/\s*(-?\d+(?:\.\d+)?)", text)
    if not match:
        return None, None
    return float(match.group(1)), float(match.group(2))


def parse_problem_alias(problem_cell) -> str:
    link = problem_cell.find("a", href=True)
    if link:
        path = urlparse(link["href"]).path.rstrip("/")
        if "/problem/view/" in path:
            return path.rsplit("/", 1)[-1]
    text = problem_cell.get_text(" ", strip=True)
    match = re.search(r"\(([^()]+)\)\s*$", text)
    return match.group(1) if match else text


def parse_submissions(html: str) -> list[Submission]:
    soup = BeautifulSoup(html, "html.parser")
    table = soup.select_one("table.table")
    if table is None:
        return []

    submissions: list[Submission] = []
    for row in table.select("tbody tr"):
        cells = row.find_all("td")
        if len(cells) < 8:
            continue

        id_link = cells[0].find("a", href=True)
        time_span = cells[1].find(attrs={"data-timestamp-iso": True})
        if not id_link or not time_span:
            continue

        result = cells[5].get_text(" ", strip=True)
        score, max_score = parse_score(result)
        submission_id = id_link.get_text(strip=True)
        problem_alias = parse_problem_alias(cells[3])

        submissions.append(
            Submission(
                submission_id=submission_id,
                url=urljoin(BASE_URL, id_link["href"]),
                submitted_at=parse_datetime(time_span["data-timestamp-iso"]),
                username=cells[2].get_text(" ", strip=True),
                problem_alias=problem_alias,
                problem_name=cells[3].get_text(" ", strip=True),
                language=cells[4].get_text(" ", strip=True),
                result=result,
                score=score,
                max_score=max_score,
                execution_time_ms=parse_int(cells[6].get_text(" ", strip=True)),
                memory_kib=parse_int(cells[7].get_text(" ", strip=True)),
            )
        )
    return submissions


def find_next_page_params(html: str) -> Optional[dict[str, str]]:
    soup = BeautifulSoup(html, "html.parser")
    for link in soup.find_all("a", href=True):
        href = link["href"]
        if "direction=down" not in href:
            continue
        query = parse_qs(urlparse(href).query)
        if query.get("direction") == ["down"] and "id" in query:
            return {"direction": "down", "id": query["id"][0]}
    return None


def in_interval(submitted_at: datetime, start_at: Optional[datetime], end_at: Optional[datetime]) -> bool:
    if start_at and submitted_at < start_at:
        return False
    if end_at and submitted_at > end_at:
        return False
    return True


def better_submission(current: Optional[Submission], candidate: Submission) -> bool:
    if candidate.score is None:
        return False
    if current is None or current.score is None:
        return True
    if candidate.score != current.score:
        return candidate.score > current.score
    return candidate.submitted_at > current.submitted_at


async def fetch_best_for_pair(
    client: httpx.AsyncClient,
    username: str,
    task: str,
    start_at: Optional[datetime],
    end_at: Optional[datetime],
    max_pages: int = DEFAULT_MAX_PAGES,
) -> PairResult:
    best: Optional[Submission] = None
    submissions_checked = 0
    pages_checked = 0
    page_params: dict[str, str] = {}

    try:
        for _ in range(max_pages):
            params = {"handle": username, "problem": task, "locale": "en", **page_params}
            url = f"{BASE_URL}/submissions?{urlencode(params)}"
            response = await client.get(url, headers={"User-Agent": USER_AGENT})
            response.raise_for_status()
            pages_checked += 1

            submissions = parse_submissions(response.text)
            for submission in submissions:
                if submission.username != username or submission.problem_alias != task:
                    continue
                if not in_interval(submission.submitted_at, start_at, end_at):
                    continue
                submissions_checked += 1
                if better_submission(best, submission):
                    best = submission

            if start_at and submissions and min(s.submitted_at for s in submissions) < start_at:
                break

            next_params = find_next_page_params(response.text)
            if not next_params:
                break
            page_params = next_params
    except Exception as exc:
        return PairResult(
            username=username,
            task=task,
            best_score=best.score if best else None,
            max_score=best.max_score if best else None,
            best_submission=best,
            submissions_checked=submissions_checked,
            pages_checked=pages_checked,
            error=str(exc),
        )

    return PairResult(
        username=username,
        task=task,
        best_score=best.score if best else None,
        max_score=best.max_score if best else None,
        best_submission=best,
        submissions_checked=submissions_checked,
        pages_checked=pages_checked,
    )
