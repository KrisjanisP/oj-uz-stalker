const REFRESH_INTERVAL_MS = 60_000;

const state = {
  usernames: ["Knight", "edga1", "maxkallai", "ricardsjansons", "diana", "liza", "madarat"],
  tasks: ["IOI11_crocodile", "IOI14_wall", "IOI14_game", "IOI12_scrivener", "BOI17_railway"],
  startAt: "",
  endAt: "",
  loading: false,
  timer: null,
};

const elements = {
  html: document.documentElement,
  refreshButton: document.getElementById("refreshButton"),
  configButton: document.getElementById("configButton"),
  configModal: document.getElementById("configModal"),
  configForm: document.getElementById("configForm"),
  darkThemeSwitch: document.getElementById("darkThemeSwitch"),
  usernamesInput: document.getElementById("usernamesInput"),
  tasksInput: document.getElementById("tasksInput"),
  startInput: document.getElementById("startInput"),
  endInput: document.getElementById("endInput"),
  statusText: document.getElementById("statusText"),
  lastRefresh: document.getElementById("lastRefresh"),
  results: document.getElementById("results"),
};

function splitValues(value) {
  return Array.from(new Set(value.split(/[\s,]+/).map((item) => item.trim()).filter(Boolean)));
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (char) => {
    const escapes = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#039;",
    };
    return escapes[char];
  });
}

function dateTimeLocalToIso(value) {
  if (!value) {
    return null;
  }
  return new Date(value).toISOString();
}

function formatDate(value) {
  if (!value) {
    return "never";
  }
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "medium",
  }).format(new Date(value));
}

function formatScore(result) {
  if (result.best_score === null || result.best_score === undefined) {
    return `<span class="score text-body-secondary">-</span><span class="text-body-secondary">No matching submissions</span>`;
  }

  const maxScore = result.max_score === null || result.max_score === undefined ? "?" : result.max_score;
  const full = result.max_score !== null && result.max_score !== undefined && result.best_score >= result.max_score;
  const submittedAt = result.best_submission ? formatDate(result.best_submission.submitted_at) : "";
  const link = result.best_submission
    ? `<a href="${escapeHtml(result.best_submission.url)}" target="_blank" rel="noreferrer">#${escapeHtml(result.best_submission.submission_id)}</a>`
    : "";

  return `
    <span class="score ${full ? "text-success" : ""}">${result.best_score} / ${maxScore}</span>
    <span class="text-body-secondary">${link} ${submittedAt}</span>
  `;
}

function renderEmpty(message) {
  elements.results.innerHTML = `<div class="p-3 text-body-secondary">${escapeHtml(message)}</div>`;
}

function renderResults(payload) {
  const byKey = new Map(payload.results.map((result) => [`${result.username}\u0000${result.task}`, result]));
  const header = payload.tasks.map((task) => `<th>${escapeHtml(task)}</th>`).join("");
  const rows = payload.usernames
    .map((username) => {
      const cells = payload.tasks
        .map((task) => {
          const result = byKey.get(`${username}\u0000${task}`);
          if (!result) {
            return "<td>-</td>";
          }
          const error = result.error ? `<div class="text-danger">${escapeHtml(result.error)}</div>` : "";
          const checked = `<div class="text-body-secondary">${result.submissions_checked} submissions, ${result.pages_checked} pages</div>`;
          return `<td>${formatScore(result)}${checked}${error}</td>`;
        })
        .join("");
      return `<tr><th>${escapeHtml(username)}</th>${cells}</tr>`;
    })
    .join("");

  elements.results.innerHTML = `
    <table class="table table-striped table-hover align-middle mb-0 score-table">
      <thead>
        <tr><th>Username</th>${header}</tr>
      </thead>
      <tbody>${rows}</tbody>
    </table>
  `;
}

function updateDialogFromState() {
  elements.usernamesInput.value = state.usernames.join("\n");
  elements.tasksInput.value = state.tasks.join("\n");
  elements.startInput.value = state.startAt;
  elements.endInput.value = state.endAt;
}

function setLoading(loading) {
  state.loading = loading;
  elements.refreshButton.disabled = loading;
  if (loading) {
    elements.statusText.textContent = "Refreshing...";
  }
}

async function refreshResults() {
  if (state.loading) {
    return;
  }
  if (!state.usernames.length || !state.tasks.length) {
    renderEmpty("Open configuration and add at least one username and task.");
    return;
  }

  setLoading(true);
  try {
    const response = await fetch("/api/results", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        usernames: state.usernames,
        tasks: state.tasks,
        start_at: dateTimeLocalToIso(state.startAt),
        end_at: dateTimeLocalToIso(state.endAt),
      }),
    });

    if (!response.ok) {
      throw new Error(await response.text());
    }

    const payload = await response.json();
    renderResults(payload);
    elements.lastRefresh.textContent = formatDate(payload.generated_at);
    elements.statusText.textContent = "Idle.";
  } catch (error) {
    elements.statusText.textContent = "Refresh failed.";
    renderEmpty(error.message);
  } finally {
    setLoading(false);
  }
}

function startAutoRefresh() {
  if (state.timer) {
    clearInterval(state.timer);
  }
  state.timer = setInterval(refreshResults, REFRESH_INTERVAL_MS);
}

function setTheme(darkTheme) {
  elements.html.setAttribute("data-bs-theme", darkTheme ? "dark" : "light");
  elements.darkThemeSwitch.checked = darkTheme;
}

elements.configButton.addEventListener("click", () => {
  updateDialogFromState();
});

elements.configForm.addEventListener("submit", (event) => {
  event.preventDefault();
  state.usernames = splitValues(elements.usernamesInput.value);
  state.tasks = splitValues(elements.tasksInput.value);
  state.startAt = elements.startInput.value;
  state.endAt = elements.endInput.value;
  bootstrap.Modal.getOrCreateInstance(elements.configModal).hide();
  refreshResults();
});

elements.refreshButton.addEventListener("click", refreshResults);
elements.darkThemeSwitch.addEventListener("change", () => {
  setTheme(elements.darkThemeSwitch.checked);
});

setTheme(false);
renderEmpty("Using example config. Open the cogwheel to edit it.");
startAutoRefresh();
refreshResults();
