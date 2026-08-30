(() => {
  "use strict";

  const config = window.BASELINE_CONFIG || {};
  const NOT_SURE = config.notSureValue || "__NOT_SURE__";
  const API_ENDPOINT = String(config.apiEndpoint || "").trim();
  const CLIENT_VERSION = config.clientVersion || "1.0";

  const app = document.getElementById("app");

  const state = {
    manifest: null,
    selectedYear: null,
    firstName: "",
    assessment: null,
    questions: [],
    responses: new Map(),
    orderingDrafts: new Map(),
    currentIndex: 0,
    startedAt: null,
    startedPerf: null,
    submissionId: null,
    submitting: false,
    completed: false
  };

  const deepClone = (value) => JSON.parse(JSON.stringify(value));

  function escapeHtml(value) {
    return String(value)
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#039;");
  }

  function uuid() {
    if (window.crypto && typeof window.crypto.randomUUID === "function") {
      return window.crypto.randomUUID();
    }
    return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, c => {
      const r = Math.random() * 16 | 0;
      const v = c === "x" ? r : (r & 0x3 | 0x8);
      return v.toString(16);
    });
  }

  function getQueryYear() {
    const value = new URLSearchParams(window.location.search).get("year");
    return ["7", "8", "9"].includes(value) ? Number(value) : null;
  }

  async function loadManifest() {
    const response = await fetch("baseline_manifest.json", { cache: "no-store" });
    if (!response.ok) throw new Error("Could not load assessment manifest.");
    return response.json();
  }

  async function loadAssessment(year) {
    const item = state.manifest.assessments[String(year)];
    if (!item) throw new Error("That year group is not available.");
    const response = await fetch(item.public_file, { cache: "no-store" });
    if (!response.ok) throw new Error("Could not load the selected assessment.");
    const data = await response.json();
    if (!data.questions || data.questions.length !== item.question_count) {
      throw new Error("The assessment file is incomplete.");
    }
    return data;
  }

  function setDocumentTitle(extra = "") {
    document.title = extra
      ? `${extra} — Computer Science Baseline`
      : "Computer Science Baseline";
  }

  function focusApp() {
    requestAnimationFrame(() => app.focus());
  }

  function renderFatal(message) {
    app.innerHTML = `
      <section class="panel">
        <h1>Assessment unavailable</h1>
        <p>${escapeHtml(message)}</p>
        <p>Please tell your teacher.</p>
      </section>`;
    focusApp();
  }

  function yearButtons() {
    return [7, 8, 9].map(year => {
      const selected = state.selectedYear === year;
      return `
        <button type="button"
                class="year-card"
                data-year="${year}"
                aria-pressed="${selected}">
          Year ${year}
        </button>`;
    }).join("");
  }

  function renderStart(errorMessage = "") {
    setDocumentTitle();
    const directYear = getQueryYear();
    if (directYear && state.selectedYear === null) state.selectedYear = directYear;

    app.innerHTML = `
      <section class="panel">
        <h1>Computer Science Baseline</h1>
        <p class="lead">
          This is not a grade. It gives your teacher a starting picture of what you already know.
          Some questions may cover things you have never learned. That is completely fine.
          Make your best attempt, or choose <strong>Not sure yet</strong>.
        </p>

        <div class="notice">
          <p>Work independently. You can go back to earlier questions before you submit.</p>
        </div>

        <div class="form-section">
          <h2>1. Choose your year group</h2>
          <div class="year-grid" id="year-grid">
            ${yearButtons()}
          </div>
        </div>

        <div class="form-section">
          <label class="field-label" for="first-name">2. First name only</label>
          <input id="first-name"
                 class="text-input"
                 type="text"
                 maxlength="50"
                 autocomplete="off"
                 spellcheck="false"
                 value="${escapeHtml(state.firstName)}">
          <p class="help-text">Use the name your teacher has asked you to enter. Do not enter your surname.</p>
          ${errorMessage ? `<p class="error-text" role="alert">${escapeHtml(errorMessage)}</p>` : ""}
        </div>

        <div class="actions">
          <span></span>
          <div class="actions-right">
            <button class="btn btn-primary" type="button" id="start-button">Start assessment</button>
          </div>
        </div>
      </section>`;

    document.querySelectorAll("[data-year]").forEach(button => {
      button.addEventListener("click", () => {
        state.selectedYear = Number(button.dataset.year);
        document.querySelectorAll("[data-year]").forEach(b => {
          b.setAttribute("aria-pressed", String(Number(b.dataset.year) === state.selectedYear));
        });
      });
    });

    const nameInput = document.getElementById("first-name");
    nameInput.addEventListener("input", () => {
      state.firstName = nameInput.value;
    });

    document.getElementById("start-button").addEventListener("click", startAssessment);

    if (directYear) {
      requestAnimationFrame(() => nameInput.focus());
    } else {
      focusApp();
    }
  }

  async function startAssessment() {
    state.firstName = state.firstName.trim();

    if (![7, 8, 9].includes(state.selectedYear)) {
      renderStart("Choose Year 7, Year 8 or Year 9.");
      return;
    }

    if (!state.firstName) {
      renderStart("Enter your first name.");
      requestAnimationFrame(() => document.getElementById("first-name")?.focus());
      return;
    }

    try {
      const data = await loadAssessment(state.selectedYear);
      state.assessment = data.assessment;
      state.questions = data.questions;
      state.responses.clear();
      state.orderingDrafts.clear();
      state.currentIndex = 0;
      state.startedAt = new Date();
      state.startedPerf = performance.now();
      state.submissionId = uuid();
      state.completed = false;

      state.questions.forEach(q => {
        state.responses.set(q.id, null);
        if (q.type === "ordering") {
          state.orderingDrafts.set(q.id, q.options.map(o => o.id));
        }
      });

      setDocumentTitle(`Year ${state.selectedYear}`);
      renderQuestion();
    } catch (error) {
      renderFatal(error.message || "Could not start the assessment.");
    }
  }

  function questionStatus(question) {
    const response = state.responses.get(question.id);
    if (response === NOT_SURE) return "unsure";
    if (response === null || response === undefined || response === "") return "unanswered";
    if (Array.isArray(response) && response.length === 0) return "unanswered";
    return "answered";
  }

  function setResponse(question, value) {
    state.responses.set(question.id, value);
  }

  function isNotSure(question) {
    return state.responses.get(question.id) === NOT_SURE;
  }

  function renderStimulus(question) {
    const s = question.stimulus;
    if (!s || s.kind === "none") return "";

    if (s.kind === "text") {
      return `<div class="stimulus stimulus-text">${escapeHtml(s.content || "")}</div>`;
    }

    if (s.kind === "code") {
      const lines = String(s.content || "").split("\n");
      const code = lines.map((line, i) => `
        <span class="code-line">
          <span class="code-number" aria-hidden="true">${i + 1}</span>
          <span class="code-text">${escapeHtml(line) || " "}</span>
        </span>`).join("");
      return `
        <div class="stimulus">
          <pre class="code-block" aria-label="Python code with line numbers"><code>${code}</code></pre>
        </div>`;
    }

    if (s.kind === "table") {
      const columns = (s.columns || []).map(c => `<th scope="col">${escapeHtml(c)}</th>`).join("");
      const rows = (s.rows || []).map(row =>
        `<tr>${row.map(cell => `<td>${escapeHtml(cell)}</td>`).join("")}</tr>`
      ).join("");
      return `
        <div class="stimulus">
          <div style="overflow-x:auto">
            <table class="data-table">
              <thead><tr>${columns}</tr></thead>
              <tbody>${rows}</tbody>
            </table>
          </div>
        </div>`;
    }

    return "";
  }

  function renderSingleChoice(question) {
    const current = state.responses.get(question.id);
    return `
      <div class="option-list" role="radiogroup" aria-label="Choose one answer">
        ${question.options.map(option => {
          const checked = current === option.id;
          return `
            <label class="option-card ${checked ? "selected" : ""}">
              <input type="radio"
                     name="answer"
                     value="${escapeHtml(option.id)}"
                     ${checked ? "checked" : ""}>
              <span class="option-letter">${escapeHtml(option.id)}</span>
              <span>${escapeHtml(option.text)}</span>
            </label>`;
        }).join("")}
      </div>`;
  }

  function renderMultiSelect(question) {
    const current = Array.isArray(state.responses.get(question.id))
      ? state.responses.get(question.id)
      : [];
    return `
      <p class="help-text">Select all answers that apply.</p>
      <div class="option-list">
        ${question.options.map(option => {
          const checked = current.includes(option.id);
          return `
            <label class="option-card ${checked ? "selected" : ""}">
              <input type="checkbox"
                     name="answer"
                     value="${escapeHtml(option.id)}"
                     ${checked ? "checked" : ""}>
              <span class="option-letter">${escapeHtml(option.id)}</span>
              <span>${escapeHtml(option.text)}</span>
            </label>`;
        }).join("")}
      </div>`;
  }

  function renderNumber(question) {
    const current = state.responses.get(question.id);
    const value = typeof current === "number" || typeof current === "string" && current !== NOT_SURE
      ? current
      : "";
    return `
      <label class="field-label" for="numeric-answer">Your answer</label>
      <input id="numeric-answer"
             class="number-input"
             type="text"
             inputmode="numeric"
             autocomplete="off"
             spellcheck="false"
             value="${escapeHtml(value)}">`;
  }

  function renderShortText(question) {
    const current = state.responses.get(question.id);
    const value = typeof current === "string" && current !== NOT_SURE ? current : "";
    return `
      <label class="field-label" for="text-answer">Your answer</label>
      <input id="text-answer"
             class="text-input"
             type="text"
             maxlength="100"
             autocomplete="off"
             spellcheck="false"
             value="${escapeHtml(value)}">`;
  }

  function renderOrdering(question) {
    const draft = state.orderingDrafts.get(question.id) || question.options.map(o => o.id);
    const optionMap = new Map(question.options.map(o => [o.id, o]));
    const confirmed = Array.isArray(state.responses.get(question.id));

    return `
      <p class="help-text">Use the arrows to arrange the steps, then choose <strong>Use this order</strong>.</p>
      <div class="order-list" id="order-list">
        ${draft.map((id, index) => {
          const option = optionMap.get(id);
          return `
            <div class="order-item" data-order-index="${index}">
              <span class="order-position">${index + 1}</span>
              <span>${escapeHtml(option.text)}</span>
              <span class="order-controls">
                <button class="order-button"
                        type="button"
                        data-order-move="up"
                        data-order-index="${index}"
                        aria-label="Move step ${index + 1} up"
                        ${index === 0 ? "disabled" : ""}>↑</button>
                <button class="order-button"
                        type="button"
                        data-order-move="down"
                        data-order-index="${index}"
                        aria-label="Move step ${index + 1} down"
                        ${index === draft.length - 1 ? "disabled" : ""}>↓</button>
              </span>
            </div>`;
        }).join("")}
      </div>
      <button class="btn btn-secondary" type="button" id="confirm-order">Use this order</button>
      ${confirmed ? `<div class="order-confirmed">Order saved.</div>` : ""}`;
  }

  function renderAnswerControl(question) {
    if (isNotSure(question)) {
      if (question.type === "ordering") {
        // Keep the draft visible so the student can resume if they change their mind.
        return renderOrdering(question);
      }
    }

    switch (question.type) {
      case "single_choice": return renderSingleChoice(question);
      case "multi_select": return renderMultiSelect(question);
      case "numeric": return renderNumber(question);
      case "short_text": return renderShortText(question);
      case "ordering": return renderOrdering(question);
      default: return `<p class="error-text">Unsupported question type.</p>`;
    }
  }

  function wireQuestionControls(question) {
    if (question.type === "single_choice") {
      document.querySelectorAll('input[name="answer"][type="radio"]').forEach(input => {
        input.addEventListener("change", () => {
          setResponse(question, input.value);
          renderQuestion();
        });
      });
    }

    if (question.type === "multi_select") {
      document.querySelectorAll('input[name="answer"][type="checkbox"]').forEach(input => {
        input.addEventListener("change", () => {
          const selected = [...document.querySelectorAll('input[name="answer"][type="checkbox"]:checked')]
            .map(el => el.value);
          setResponse(question, selected.length ? selected : null);
          renderQuestion();
        });
      });
    }

    if (question.type === "numeric") {
      const input = document.getElementById("numeric-answer");
      input?.addEventListener("input", () => {
        const raw = input.value.trim();
        setResponse(question, raw === "" ? null : raw);
      });
    }

    if (question.type === "short_text") {
      const input = document.getElementById("text-answer");
      input?.addEventListener("input", () => {
        const raw = input.value;
        setResponse(question, raw.trim() === "" ? null : raw);
      });
    }

    if (question.type === "ordering") {
      document.querySelectorAll("[data-order-move]").forEach(button => {
        button.addEventListener("click", () => {
          const index = Number(button.dataset.orderIndex);
          const direction = button.dataset.orderMove;
          const draft = [...state.orderingDrafts.get(question.id)];
          const swapWith = direction === "up" ? index - 1 : index + 1;
          [draft[index], draft[swapWith]] = [draft[swapWith], draft[index]];
          state.orderingDrafts.set(question.id, draft);
          // Moving anything invalidates a previously confirmed order.
          if (Array.isArray(state.responses.get(question.id))) {
            setResponse(question, null);
          }
          renderQuestion();
        });
      });

      document.getElementById("confirm-order")?.addEventListener("click", () => {
        setResponse(question, [...state.orderingDrafts.get(question.id)]);
        renderQuestion();
      });
    }

    document.getElementById("not-sure")?.addEventListener("click", () => {
      if (isNotSure(question)) {
        setResponse(question, null);
      } else {
        setResponse(question, NOT_SURE);
      }
      renderQuestion();
    });

    document.getElementById("back-button")?.addEventListener("click", () => {
      if (state.currentIndex > 0) {
        state.currentIndex -= 1;
        renderQuestion();
      } else {
        renderStart();
      }
    });

    document.getElementById("next-button")?.addEventListener("click", () => {
      if (state.currentIndex < state.questions.length - 1) {
        state.currentIndex += 1;
        renderQuestion();
      } else {
        renderReview();
      }
    });
  }

  function renderQuestion() {
    const question = state.questions[state.currentIndex];
    const number = state.currentIndex + 1;
    const percent = Math.round((number / state.questions.length) * 100);
    const unsure = isNotSure(question);

    app.innerHTML = `
      <section class="panel">
        <div class="progress-wrap" aria-label="Assessment progress">
          <div class="progress-meta">
            <span>Question ${number} of ${state.questions.length}</span>
            <span>Year ${state.selectedYear}</span>
          </div>
          <div class="progress-track" aria-hidden="true">
            <div class="progress-bar" style="width:${percent}%"></div>
          </div>
        </div>

        <h1 class="question-heading">${escapeHtml(question.prompt)}</h1>
        ${renderStimulus(question)}

        <div class="${unsure ? "answer-disabled" : ""}">
          ${renderAnswerControl(question)}
        </div>

        <div class="not-sure-wrap">
          <button type="button"
                  class="btn btn-warning not-sure-button"
                  id="not-sure"
                  aria-pressed="${unsure}">
            ${unsure ? "Not sure yet — selected" : "Not sure yet"}
          </button>
        </div>

        <div class="actions">
          <button class="btn btn-secondary" type="button" id="back-button">Back</button>
          <div class="actions-right">
            <button class="btn btn-primary" type="button" id="next-button">
              ${number === state.questions.length ? "Review answers" : "Next"}
            </button>
          </div>
        </div>
      </section>`;

    wireQuestionControls(question);
    focusApp();
  }

  function responseSummary() {
    const counts = { answered: 0, unsure: 0, unanswered: 0 };
    state.questions.forEach(q => counts[questionStatus(q)] += 1);
    return counts;
  }

  function renderReview(errorMessage = "") {
    const counts = responseSummary();

    app.innerHTML = `
      <section class="panel">
        <h1>Review your answers</h1>
        <p class="review-intro">
          Check any unanswered questions or questions marked <strong>Not sure yet</strong>.
          You can return to any question before submitting.
        </p>

        <div class="review-summary" aria-label="Answer summary">
          <span class="status-pill status-answered">${counts.answered} answered</span>
          <span class="status-pill status-unsure">${counts.unsure} not sure</span>
          <span class="status-pill status-unanswered">${counts.unanswered} unanswered</span>
        </div>

        <div class="review-list">
          ${state.questions.map((q, index) => {
            const status = questionStatus(q);
            const label = status === "answered"
              ? "Answered"
              : status === "unsure"
                ? "Not sure yet"
                : "Unanswered";
            return `
              <div class="review-row">
                <span class="review-number">${index + 1}</span>
                <span class="review-status">${label}</span>
                <button type="button"
                        class="review-jump"
                        data-jump="${index}">
                  Go to question
                </button>
              </div>`;
          }).join("")}
        </div>

        ${errorMessage ? `<div class="submission-error" role="alert">${escapeHtml(errorMessage)}</div>` : ""}

        ${!API_ENDPOINT ? `
          <div class="dev-note">
            Step 6 build: the assessment interface is complete, but the submission endpoint is intentionally
            not connected until the private Apps Script backend is built in Step 7.
          </div>` : ""}

        <div class="actions">
          <button class="btn btn-secondary" type="button" id="review-back">Back to last question</button>
          <div class="actions-right">
            <button class="btn btn-primary"
                    type="button"
                    id="submit-button"
                    ${state.submitting || !API_ENDPOINT ? "disabled" : ""}>
              ${state.submitting ? "Submitting…" : "Submit assessment"}
            </button>
          </div>
        </div>
      </section>`;

    document.querySelectorAll("[data-jump]").forEach(button => {
      button.addEventListener("click", () => {
        state.currentIndex = Number(button.dataset.jump);
        renderQuestion();
      });
    });

    document.getElementById("review-back")?.addEventListener("click", () => {
      state.currentIndex = state.questions.length - 1;
      renderQuestion();
    });

    document.getElementById("submit-button")?.addEventListener("click", submitAssessment);
    focusApp();
  }

  function buildSubmissionPayload() {
    const submittedAt = new Date();
    const elapsedSeconds = Math.max(
      0,
      Math.round((performance.now() - state.startedPerf) / 1000)
    );

    return {
      schema_version: "1.0",
      client_version: CLIENT_VERSION,
      submission_id: state.submissionId,
      year: state.selectedYear,
      first_name: state.firstName,
      started_at: state.startedAt.toISOString(),
      submitted_at: submittedAt.toISOString(),
      elapsed_seconds: elapsedSeconds,
      responses: state.questions.map(question => {
        const response = state.responses.get(question.id);
        const status = questionStatus(question);
        return {
          question_id: question.id,
          response: status === "unanswered" ? null : deepClone(response),
          status
        };
      })
    };
  }

  function sleep(ms) {
    return new Promise(resolve => window.setTimeout(resolve, ms));
  }

  function statusJsonp(submissionId, timeoutMs = 8000) {
    return new Promise((resolve, reject) => {
      const callbackName = "__baselineStatus_" +
        Date.now().toString(36) +
        "_" +
        Math.random().toString(36).slice(2);

      const script = document.createElement("script");
      let finished = false;

      const cleanup = () => {
        if (finished) return;
        finished = true;
        window.clearTimeout(timer);
        script.remove();
        try {
          delete window[callbackName];
        } catch (_) {
          window[callbackName] = undefined;
        }
      };

      const timer = window.setTimeout(() => {
        cleanup();
        reject(new Error("Save confirmation timed out."));
      }, timeoutMs);

      window[callbackName] = result => {
        cleanup();
        resolve(result);
      };

      script.onerror = () => {
        cleanup();
        reject(new Error("Could not reach the save-confirmation service."));
      };

      const separator = API_ENDPOINT.includes("?") ? "&" : "?";
      script.src =
        API_ENDPOINT +
        separator +
        "action=status" +
        "&submission_id=" + encodeURIComponent(submissionId) +
        "&callback=" + encodeURIComponent(callbackName) +
        "&_=" + Date.now();

      document.head.appendChild(script);
    });
  }

  async function waitForSavedSubmission(submissionId) {
    // Apps Script can take a moment to finish writing and flushing the Sheet.
    // Poll only the harmless saved/not-saved endpoint; no marks or keys return.
    const attempts = 12;

    for (let attempt = 0; attempt < attempts; attempt += 1) {
      try {
        const result = await statusJsonp(submissionId);

        if (result && result.ok === true && result.saved === true) {
          return true;
        }
      } catch (error) {
        // A temporary status lookup failure is retried below.
        console.warn("Save confirmation attempt failed:", error);
      }

      await sleep(900);
    }

    return false;
  }

  async function submitAssessment() {
    if (!API_ENDPOINT || state.submitting) return;

    state.submitting = true;
    renderReview();

    try {
      const payload = buildSubmissionPayload();

      /*
        Google Apps Script ContentService redirects its response to a
        googleusercontent URL. We therefore treat the POST as a simple opaque
        cross-origin request and independently confirm persistence afterwards.

        text/plain keeps this a simple request and avoids a JSON CORS preflight.
      */
      await fetch(API_ENDPOINT, {
        method: "POST",
        mode: "no-cors",
        cache: "no-store",
        redirect: "follow",
        headers: {
          "Content-Type": "text/plain;charset=utf-8"
        },
        body: JSON.stringify(payload)
      });

      const saved = await waitForSavedSubmission(state.submissionId);

      if (!saved) {
        throw new Error("The server did not confirm that the submission was saved.");
      }

      state.completed = true;
      state.submitting = false;
      renderFinished();
    } catch (error) {
      state.submitting = false;
      renderReview(
        "Your responses have not been confirmed as saved yet. Check the connection and try Submit assessment again."
      );
      console.error(error);
    }
  }

  function renderFinished() {
    window.removeEventListener("beforeunload", beforeUnloadHandler);
    app.innerHTML = `
      <section class="panel">
        <div class="finish-mark" aria-hidden="true">✓</div>
        <h1>Finished — thank you.</h1>
        <p class="lead">Your responses have been saved.</p>
        <p>You may now close this page.</p>
      </section>`;
    focusApp();
  }

  function beforeUnloadHandler(event) {
    if (state.startedAt && !state.completed) {
      event.preventDefault();
      event.returnValue = "";
    }
  }

  window.addEventListener("beforeunload", beforeUnloadHandler);

  async function init() {
    try {
      state.manifest = await loadManifest();
      state.selectedYear = getQueryYear();
      renderStart();
    } catch (error) {
      renderFatal(error.message || "Could not load the assessment.");
    }
  }

  init();
})();
