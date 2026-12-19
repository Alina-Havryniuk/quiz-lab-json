(() => {
  "use strict";

  const $ = (selector) => document.querySelector(selector);
  const views = ["upload-view", "loading-view", "setup-view", "practice-view", "results-view"];
  const state = {
    bank: [], run: [], index: 0, mode: "quiz", selected: null,
    submitted: false, answers: [], settings: {}, startedAt: 0, filter: "all"
  };

  const showView = (id) => views.forEach(view => $("#" + view).classList.toggle("hidden", view !== id));
  const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const shuffle = (items) => {
    const copy = [...items];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  };
  const getCorrectOption = (q) => q.options.find(o => o.mark === q.correctOption);
  const currentQuestion = () => state.run[state.index];
  const answeredCount = () => state.answers.filter(a => a && a.selected !== null).length;

  async function loadQuestions(file) {
    if (!file) return;
    $("#upload-error").classList.add("hidden");
    $("#upload-error").textContent = "";
    showView("loading-view");

    try {
      const data = JSON.parse(await file.text());
      if (!Array.isArray(data) || !data.length) throw new Error("The JSON file must contain an array of questions.");
      const valid = data.filter(q =>
        q && q.id && typeof q.question === "string" && q.question.trim() &&
        Array.isArray(q.options) && q.options.length &&
        q.options.every(option => option && option.mark != null && typeof option.text === "string") &&
        q.correctOption && q.options.some(option => option.mark === q.correctOption)
      );
      if (valid.length !== data.length) throw new Error("Some questions have an invalid structure. Check the JSON file and try again.");
      state.bank = valid;
      $("#total-count").textContent = valid.length;
      $("#bank-number").textContent = valid.length;
      $("#question-count").max = valid.length;
      const defaultCount = Math.min(25, valid.length);
      $("#question-count").value = defaultCount;
      const defaultPreset = [10, 25, 50].includes(defaultCount) ? String(defaultCount) : "all";
      document.querySelectorAll(".quick-counts button").forEach(button => {
        button.classList.toggle("selected", button.dataset.count === defaultPreset);
      });
      $("#count-hint").textContent = `1–${valid.length}`;
      const warningCount = valid.filter(q => q.isWarning).length;
      $("#warning-count").textContent = warningCount;
      $("#warning-bar").style.width = `${warningCount / valid.length * 100}%`;
      $("#side-warnings").textContent = warningCount;
      showView("setup-view");
    } catch (error) {
      $("#upload-error").textContent = `Could not load "${file.name}": ${error.message}`;
      $("#upload-error").classList.remove("hidden");
      $("#question-file").value = "";
      showView("upload-view");
    }
  }

  function setupModeButtons() {
    document.querySelectorAll(".mode-option").forEach(button => {
      button.addEventListener("click", () => {
        document.querySelectorAll(".mode-option").forEach(b => {
          const active = b === button;
          b.classList.toggle("active", active);
          b.setAttribute("aria-pressed", String(active));
        });
      });
    });
    document.querySelectorAll(".quick-counts button").forEach(button => {
      button.addEventListener("click", () => {
        const max = Number($("#question-count").max);
        $("#question-count").value = button.dataset.count === "all" ? max : Math.min(Number(button.dataset.count), max);
        document.querySelectorAll(".quick-counts button").forEach(b => b.classList.toggle("selected", b === button));
      });
    });
    $("#question-count").addEventListener("input", () => {
      document.querySelectorAll(".quick-counts button").forEach(b => b.classList.remove("selected"));
      const input = $("#question-count");
      const max = Number(input.max);
      if (Number(input.value) > max) input.value = max;
      if (Number(input.value) < 1 && input.value !== "") input.value = 1;
    });
    document.querySelectorAll('input[name="order"]').forEach(input => {
      input.addEventListener("change", () => {
        document.querySelectorAll(".radio-card").forEach(card => card.classList.toggle("selected", card.querySelector("input").checked));
      });
    });
  }

  function startRun(onlyWrong = false) {
    const modeButton = $(".mode-option.active");
    const mode = modeButton?.dataset.mode || "quiz";
    const excludeWarnings = $("#exclude-warnings").checked;
    let pool = state.bank.filter(q => !(excludeWarnings && q.isWarning));
    if (onlyWrong && state.answers.length) {
      const wrongIds = new Set(state.answers.filter(a => a && a.selected !== null && a.selected !== a.correctOption).map(a => a.id));
      const skippedIds = new Set(state.answers.filter(a => a && a.selected === null).map(a => a.id));
      const retryIds = new Set([...wrongIds, ...skippedIds]);
      pool = state.bank.filter(q => retryIds.has(q.id));
      if (!pool.length) return;
      if (excludeWarnings) pool = pool.filter(q => !q.isWarning);
      if (!pool.length) return;
    }
    if (!onlyWrong) {
      if ($('input[name="order"]:checked').value === "random") pool = shuffle(pool);
      else pool.sort((a, b) => String(a.id).localeCompare(String(b.id), undefined, {numeric:true}));
      const count = Math.max(1, Math.min(Number($("#question-count").value) || 1, pool.length));
      pool = pool.slice(0, count);
    }
    state.mode = onlyWrong ? "study" : mode;
    state.settings = {
      showOriginalId: $("#show-original-id").checked,
      shuffleOptions: $("#shuffle-options").checked
    };
    state.run = pool.map(q => ({
      ...q,
      options: state.settings.shuffleOptions ? shuffle(q.options) : [...q.options]
    }));
    state.index = 0;
    state.selected = null;
    state.submitted = false;
    state.answers = new Array(state.run.length).fill(null);
    state.startedAt = Date.now();
    $("#session-mode-label").textContent = state.mode === "quiz" ? "Quiz" : "Study";
    $("#mode-chip").textContent = state.mode === "quiz" ? "QUIZ MODE" : "STUDY MODE";
    $("#session-tip-text").textContent = state.mode === "quiz"
      ? "Your answers stay hidden until you finish the quiz."
      : "Submit an answer to see the correct option and any source note.";
    showView("practice-view");
    renderQuestion();
  }

  function renderQuestion() {
    const q = currentQuestion();
    if (!q) return finishRun();
    state.selected = null;
    state.submitted = false;
    const number = state.index + 1;
    $("#question-number").textContent = `QUESTION ${String(number).padStart(2, "0")}`;
    $("#question-source-id").textContent = state.settings.showOriginalId && q.originalId && q.originalId !== q.id ? `Source ${q.originalId}` : (state.settings.showOriginalId ? q.id : "");
    $("#warning-chip").classList.toggle("hidden", !q.isWarning);
    $("#question-text").textContent = q.question;
    $("#select-hint").textContent = "Select one answer";
    $("#options-list").innerHTML = "";
    q.options.forEach(option => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "option-card";
      button.innerHTML = `<span class="option-mark">${escapeHtml(option.mark)}</span><span class="option-text">${escapeHtml(option.text)}</span>`;
      button.addEventListener("click", () => selectOption(option.mark));
      $("#options-list").appendChild(button);
    });
    $("#feedback-panel").classList.add("hidden");
    $("#submit-button").classList.remove("hidden");
    $("#submit-button").disabled = true;
    $("#next-button").classList.add("hidden");
    $("#answered-count").textContent = `${answeredCount()} answered`;
    updateProgress();
  }

  function selectOption(mark) {
    if (state.submitted) return;
    state.selected = mark;
    document.querySelectorAll(".option-card").forEach(button => {
      const isSelected = button.querySelector(".option-mark").textContent === mark;
      button.classList.toggle("selected", isSelected);
    });
    $("#submit-button").disabled = false;
  }

  function submitAnswer() {
    if (state.submitted) return;
    const q = currentQuestion();
    state.submitted = true;
    state.answers[state.index] = {
      id: q.id, originalId: q.originalId, question: q.question,
      options: q.options, selected: state.selected,
      correctOption: q.correctOption, isWarning: !!q.isWarning,
      warningText: q.warningText || null
    };
    $("#submit-button").classList.add("hidden");
    $("#next-button").classList.remove("hidden");
    $("#next-button").innerHTML = state.index === state.run.length - 1
      ? 'View results <span>→</span>' : 'Next question <span>→</span>';
    $("#answered-count").textContent = `${answeredCount()} answered`;
    if (state.mode === "study") showFeedback(q);
    else {
      $("#select-hint").textContent = state.selected ? "Answer saved. Correct answers are hidden until the end." : "Question skipped. Correct answers are hidden until the end.";
      document.querySelectorAll(".option-card").forEach(button => button.disabled = true);
    }
    updateProgress();
  }

  function showFeedback(q) {
    const correct = state.selected === q.correctOption;
    document.querySelectorAll(".option-card").forEach(button => {
      const mark = button.querySelector(".option-mark").textContent;
      button.disabled = true;
      if (mark === q.correctOption) button.classList.add("correct");
      else if (mark === state.selected) button.classList.add("incorrect");
    });
    const panel = $("#feedback-panel");
    panel.className = `feedback-panel ${correct ? "correct-feedback" : "wrong-feedback"}`;
    const correctText = getCorrectOption(q)?.text || "";
    panel.innerHTML = `<strong>${state.selected === null ? "Not answered" : (correct ? "Correct — nice work!" : "Not quite — review this one.")}</strong><p>${state.selected === null ? `The correct answer is ${escapeHtml(q.correctOption)}.` : (correct ? "You selected the correct answer." : `Correct answer: ${escapeHtml(q.correctOption)} — ${escapeHtml(correctText)}`)}</p>${q.isWarning && q.warningText ? `<div class="feedback-note"><b>Source note:</b> ${escapeHtml(q.warningText).replace(/\n/g, "<br>")}</div>` : ""}`;
    panel.classList.remove("hidden");
    $("#select-hint").textContent = "Answer submitted";
  }

  function updateProgress() {
    const total = state.run.length;
    const percent = total ? ((state.index + (state.submitted ? 1 : 0)) / total) * 100 : 0;
    $("#progress-label").textContent = `Question ${state.index + 1} of ${total}`;
    $("#progress-bar").style.width = `${percent}%`;
    $("#session-progress").innerHTML = `${state.index + 1}<span>/${total}</span>`;
    $("#mini-progress-bar").style.width = `${percent}%`;
    $("#side-answered").textContent = answeredCount();
    $("#side-remaining").textContent = total - answeredCount();
  }

  function nextQuestion() {
    if (!state.submitted) return;
    if (state.index >= state.run.length - 1) return finishRun();
    state.index++;
    renderQuestion();
  }

  function finishRun() {
    const answered = state.answers.filter(a => a && a.selected !== null);
    const correct = answered.filter(a => a.selected === a.correctOption).length;
    const incorrect = answered.length - correct;
    const skipped = state.run.length - answered.length;
    const percent = answered.length ? Math.round(correct / answered.length * 100) : 0;
    $("#results-title").textContent = percent >= 85 ? "Excellent work." : percent >= 65 ? "Good progress." : "Keep building.";
    $("#results-subtitle").textContent = `${state.run.length} questions completed in ${formatDuration(Date.now() - state.startedAt)}.`;
    $("#score-percent").textContent = `${percent}%`;
    $("#score-ring").style.setProperty("--score", `${percent * 3.6}deg`);
    $("#score-title").textContent = percent >= 85 ? "Strong result" : percent >= 65 ? "Solid effort" : "Room to improve";
    $("#score-message").textContent = `${correct} correct out of ${answered.length} answered`;
    $("#correct-total").textContent = correct;
    $("#incorrect-total").textContent = incorrect;
    $("#skipped-total").textContent = skipped;
    $("#filter-all-count").textContent = state.run.length;
    $("#filter-incorrect-count").textContent = incorrect;
    $("#filter-skipped-count").textContent = skipped;
    state.filter = "all";
    document.querySelectorAll(".filter-button").forEach(b => b.classList.toggle("active", b.dataset.filter === "all"));
    renderReview();
    $("#retry-wrong-button").classList.toggle("hidden", incorrect + skipped === 0);
    showView("results-view");
  }

  function formatDuration(ms) {
    const seconds = Math.floor(ms / 1000);
    const minutes = Math.floor(seconds / 60);
    return minutes ? `${minutes}m ${seconds % 60}s` : `${seconds}s`;
  }

  function renderReview() {
    const list = $("#review-list");
    list.innerHTML = "";
    const items = state.answers.filter(Boolean).filter(a => {
      if (state.filter === "incorrect") return a.selected !== null && a.selected !== a.correctOption;
      if (state.filter === "skipped") return a.selected === null;
      return true;
    });
    if (!items.length) {
      list.innerHTML = `<div class="empty-review">No questions in this category.</div>`;
      return;
    }
    items.forEach((a, index) => {
      const isSkipped = a.selected === null;
      const isCorrect = !isSkipped && a.selected === a.correctOption;
      const status = isSkipped ? "skipped" : isCorrect ? "correct" : "incorrect";
      const icon = isSkipped ? "—" : isCorrect ? "✓" : "×";
      const details = document.createElement("details");
      details.className = "review-item";
      const optionsHtml = a.options.map(o => {
        const classes = ["review-option"];
        if (o.mark === a.correctOption) classes.push("is-correct");
        if (o.mark === a.selected && !isCorrect) classes.push("is-picked-wrong");
        const suffix = o.mark === a.correctOption ? " · Correct answer" : (o.mark === a.selected ? " · Your answer" : "");
        return `<div class="${classes.join(" ")}"><b>${escapeHtml(o.mark)}.</b> ${escapeHtml(o.text)}${suffix}</div>`;
      }).join("");
      const selectedOption = a.options.find(o => o.mark === a.selected);
      const correctOption = a.options.find(o => o.mark === a.correctOption);
      details.innerHTML = `
        <summary class="review-summary">
          <span class="review-status ${status}">${icon}</span>
          <span class="review-summary-text"><strong>${escapeHtml(a.id)} · ${escapeHtml(a.question)}</strong><small>${isSkipped ? "Skipped" : isCorrect ? "Correct" : "Incorrect"}${a.originalId && a.originalId !== a.id ? ` · Source ${escapeHtml(a.originalId)}` : ""}${a.isWarning ? " · Has source note" : ""}</small></span>
          <span class="review-chevron">⌄</span>
        </summary>
        <div class="review-content">
          <p class="review-question">${escapeHtml(a.question)}</p>
          <p class="review-answer ${isCorrect ? "good" : "bad"}"><strong>Your answer:</strong> ${isSkipped ? "Not answered" : `${escapeHtml(a.selected)} — ${escapeHtml(selectedOption?.text || "")}`}</p>
          <p class="review-answer good"><strong>Correct answer:</strong> ${escapeHtml(a.correctOption)} — ${escapeHtml(correctOption?.text || "")}</p>
          <div class="review-options">${optionsHtml}</div>
          ${a.isWarning && a.warningText ? `<div class="review-warning"><b>Source note:</b><br>${escapeHtml(a.warningText).replace(/\n/g, "<br>")}</div>` : ""}
        </div>`;
      list.appendChild(details);
    });
  }

  function resetToSettings() {
    showView("setup-view");
  }

  $("#start-button").addEventListener("click", () => {
    const count = Number($("#question-count").value);
    if (!Number.isInteger(count) || count < 1) {
      $("#question-count").focus();
      $("#question-count").setCustomValidity("Enter at least 1 question.");
      $("#question-count").reportValidity();
      return;
    }
    $("#question-count").setCustomValidity("");
    startRun(false);
  });
  $("#submit-button").addEventListener("click", submitAnswer);
  $("#next-button").addEventListener("click", nextQuestion);
  $("#exit-button").addEventListener("click", resetToSettings);
  $("#new-run-button").addEventListener("click", resetToSettings);
  $("#retry-wrong-button").addEventListener("click", () => startRun(true));
  $("#question-file").addEventListener("change", event => loadQuestions(event.target.files[0]));
  document.querySelectorAll(".filter-button").forEach(button => button.addEventListener("click", () => {
    state.filter = button.dataset.filter;
    document.querySelectorAll(".filter-button").forEach(b => b.classList.toggle("active", b === button));
    renderReview();
  }));

  document.addEventListener("keydown", event => {
    if ($("#practice-view").classList.contains("hidden")) return;
    if (!state.submitted && ["1", "2", "3"].includes(event.key)) {
      const option = currentQuestion().options[Number(event.key) - 1];
      if (option) selectOption(option.mark);
    }
    if (event.key === "Enter") {
      if (!state.submitted && !$("#submit-button").disabled) submitAnswer();
      else if (state.submitted) nextQuestion();
    }
  });

  setupModeButtons();
  showView("upload-view");
})();