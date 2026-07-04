# oj.uz stalker

Small stateless web UI for tracking best `oj.uz` submission scores across usernames and tasks.

The app scrapes URLs like:

```text
https://oj.uz/submissions?handle=edga1&problem=IOI11_crocodile
```

It shows a result table where rows are usernames, columns are task aliases, and each cell contains the highest score found in the selected date interval.
The browser refreshes once per minute and also has a manual refresh button.
The cogwheel opens the configuration dialog.

There is no database and no server-side persistence.
The current configuration exists only in the open browser page.

## Run Locally

```bash
python3 -m venv .venv
. .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload
```

Open `http://localhost:8000`.

## Docker

Build and run:

```bash
docker build -t oj-uz-stalker:latest .
docker run --rm -p 8000:8000 oj-uz-stalker:latest
```

The app listens on port `8000`.

`OJUZ_MAX_PAGES` controls how many paginated `oj.uz` submission pages are checked per username/task pair.
The default is `20`.
Increase it if you need older submissions and accept the extra scraping time.

```bash
docker run --rm -p 8000:8000 -e OJUZ_MAX_PAGES=50 oj-uz-stalker:latest
```

## Upload To A Docker Repository

For Docker Hub:

```bash
docker login
docker build -t your-dockerhub-user/oj-uz-stalker:latest .
docker push your-dockerhub-user/oj-uz-stalker:latest
```

For GitHub Container Registry:

```bash
echo "$GITHUB_TOKEN" | docker login ghcr.io -u your-github-user --password-stdin
docker build -t ghcr.io/your-github-user/oj-uz-stalker:latest .
docker push ghcr.io/your-github-user/oj-uz-stalker:latest
```

Use a real Docker Hub username or GitHub username.
Do not use `your-dockerhub-user` literally.

## Compose For TrueNAS SCALE Community Edition

After pushing the image, use a Compose app with something like:

```yaml
services:
  oj-uz-stalker:
    image: your-dockerhub-user/oj-uz-stalker:latest
    container_name: oj-uz-stalker
    restart: unless-stopped
    ports:
      - "8000:8000"
    environment:
      OJUZ_MAX_PAGES: "20"
```

If you use GHCR instead, replace the image with:

```yaml
image: ghcr.io/your-github-user/oj-uz-stalker:latest
```

No volume is needed because the app has no persistence.

## Tests

```bash
pip install -r requirements.txt
pytest
```
