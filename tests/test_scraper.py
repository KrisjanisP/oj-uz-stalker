from datetime import timezone

from app.scraper import find_next_page_params, parse_score, parse_submissions


HTML = """
<html>
  <body>
    <table class="table table-striped table-condensed">
      <tbody>
        <tr>
          <td><a href="/submission/1397541">1397541</a></td>
          <td><span data-timestamp-iso="2026-07-04T07:39:29.000Z"></span></td>
          <td><a href="/profile/edga1">edga1</a></td>
          <td><a href="/problem/view/IOI11_crocodile">Crocodile's Underground City (IOI11_crocodile)</a></td>
          <td>C++20</td>
          <td><div class="text">100 / 100</div></td>
          <td><span>223</span> ms</td>
          <td><span>47292</span> KiB</td>
        </tr>
      </tbody>
    </table>
    <a href="/submissions?handle=edga1&amp;problem=IOI11_crocodile&amp;direction=down&amp;id=1397541">Older</a>
  </body>
</html>
"""


def test_parse_score():
    assert parse_score("100 / 100") == (100.0, 100.0)
    assert parse_score("46.5 / 100") == (46.5, 100.0)
    assert parse_score("Compilation Error") == (None, None)


def test_parse_submissions():
    submissions = parse_submissions(HTML)

    assert len(submissions) == 1
    submission = submissions[0]
    assert submission.submission_id == "1397541"
    assert submission.url == "https://oj.uz/submission/1397541"
    assert submission.submitted_at.tzinfo == timezone.utc
    assert submission.username == "edga1"
    assert submission.problem_alias == "IOI11_crocodile"
    assert submission.score == 100.0
    assert submission.max_score == 100.0
    assert submission.execution_time_ms == 223
    assert submission.memory_kib == 47292


def test_find_next_page_params():
    assert find_next_page_params(HTML) == {"direction": "down", "id": "1397541"}
