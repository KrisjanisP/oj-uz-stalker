const REFRESH_INTERVAL_MS = 60_000;

const state = {
  usernames: ["edga1"],
  tasks: ["IOI11_crocodile"],
  startAt: "",
  endAt: "",
  loading: false,
  timer: null,
};

const elements = {
  refreshButton: document.getElementById("refreshButton"),
  configButton: document.getElementById("configButton"),
  configDialog: document.getElementById("configDialog"),
  closeConfigButton: document.getElementById("closeConfigButton"),
  configForm: document.getElementById("configForm"),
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
    return `<span class="score missing">-</span><span class="muted">No matching submissions</span>`;
  }

  const maxScore = result.max_score === null || result.max_score === undefined ? "?" : result.max_score;
  const full = result.max_score !== null && result.max_score !== undefined && result.best_score >= result.max_score;
  const submittedAt = result.best_submission ? formatDate(result.best_submission.submitted_at) : "";
  const link = result.best_submission
    ? `<a href="${escapeHtml(result.best_submission.url)}" target="_blank" rel="noreferrer">#${escapeHtml(result.best_submission.submission_id)}</a>`
    : "";

  return `
    <span class="score ${full ? "full" : ""}">${result.best_score} / ${maxScore}</span>
    <span class="muted">${link} ${submittedAt}</span>
  `;
}

function renderEmpty(message) {
  elements.results.innerHTML = `<div style="padding: 1rem" class="muted">${escapeHtml(message)}</div>`;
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
          const error = result.error ? `<div class="error">${escapeHtml(result.error)}</div>` : "";
          const checked = `<div class="muted">${result.submissions_checked} submissions, ${result.pages_checked} pages</div>`;
          return `<td>${formatScore(result)}${checked}${error}</td>`;
        })
        .join("");
      return `<tr><th>${escapeHtml(username)}</th>${cells}</tr>`;
    })
    .join("");

  elements.results.innerHTML = `
    <table>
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

elements.configButton.addEventListener("click", () => {
  updateDialogFromState();
  elements.configDialog.showModal();
});

elements.closeConfigButton.addEventListener("click", () => {
  elements.configDialog.close();
});

elements.configForm.addEventListener("submit", (event) => {
  event.preventDefault();
  state.usernames = splitValues(elements.usernamesInput.value);
  state.tasks = splitValues(elements.tasksInput.value);
  state.startAt = elements.startInput.value;
  state.endAt = elements.endInput.value;
  elements.configDialog.close();
  refreshResults();
});

elements.refreshButton.addEventListener("click", refreshResults);

renderEmpty("Using example config. Open the cogwheel to edit it.");
startAutoRefresh();
refreshResults();
