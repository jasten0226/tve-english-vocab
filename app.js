(() => {
  "use strict";

  const DATA = window.TVE_DATA;
  if (!DATA) {
    console.error("TVE_DATA missing.");
    return;
  }

  // ===== Persistent State (localStorage) =====
  const LS_KNOWN = "tve_vocab_known_v1";
  const LS_STARS = "tve_vocab_stars_v1";
  const LS_THEME = "tve_vocab_theme_v1";

  const loadSet = (key) => {
    try {
      const raw = localStorage.getItem(key);
      return new Set(raw ? JSON.parse(raw) : []);
    } catch {
      return new Set();
    }
  };

  const saveSet = (key, set) => {
    try {
      localStorage.setItem(key, JSON.stringify([...set]));
    } catch {
      // Ignore storage quota / private mode issues
    }
  };

  const knownSet = loadSet(LS_KNOWN);
  const starSet = loadSet(LS_STARS);

  // Build quick lookup map across core + filtered for bookmarks tab
  const allByWord = new Map();
  DATA.core.forEach((item) => allByWord.set(item.w, { ...item, _pool: "core" }));
  DATA.filtered.forEach((item) => allByWord.set(item.w, { ...item, _pool: "filtered" }));

  // ===== UI State =====
  const state = {
    tab: "core", // core | vocab | bookmarks | filtered
    query: "",
    level: "all",
    year: "all",
    section: "all",
    sort: "freq_years",
    maskDef: false,
    hideKnown: false,
    page: 1,
    perPage: 50,
    currentList: [],
  };

  // ===== DOM References =====
  const el = {
    hdrCoreCount: document.getElementById("hdr-core-count"),
    totalCoreCount: document.getElementById("total-core-count"),
    knownCount: document.getElementById("known-count"),
    knownPct: document.getElementById("known-pct"),
    knownProgressBar: document.getElementById("known-progressbar"),
    knownProgressFill: document.getElementById("known-progress-fill"),
    countTabCore: document.getElementById("count-tab-core"),
    countTabVocab: document.getElementById("count-tab-vocab"),
    countTabBookmarks: document.getElementById("count-tab-bookmarks"),
    countTabFiltered: document.getElementById("count-tab-filtered"),
    statsBtn: document.getElementById("btn-stats"),
    statsDrawer: document.getElementById("stats-drawer"),
    statsLevelBars: document.getElementById("stats-level-bars"),
    statsYearBars: document.getElementById("stats-year-bars"),
    statsExcludedProper: document.getElementById("stats-excluded-proper"),
    searchInput: document.getElementById("search-input"),
    filterYear: document.getElementById("filter-year"),
    filterSection: document.getElementById("filter-section"),
    sortSelect: document.getElementById("sort-select"),
    levelPills: document.getElementById("level-pills"),
    toggleMask: document.getElementById("toggle-mask"),
    toggleHideKnown: document.getElementById("toggle-hide-known"),
    matchCount: document.getElementById("match-count"),
    btnResetFilters: document.getElementById("btn-reset-filters"),
    btnEmptyReset: document.getElementById("btn-empty-reset"),
    btnExportCsv: document.getElementById("btn-export-csv"),
    tbody: document.getElementById("vocab-tbody"),
    emptyState: document.getElementById("empty-state"),
    pagination: document.getElementById("pagination"),
    toggleTheme: document.getElementById("toggle-theme"),
    iconMoon: document.getElementById("icon-moon"),
    iconSun: document.getElementById("icon-sun"),
    // Flashcards
    btnFlashcards: document.getElementById("btn-flashcards"),
    fcModal: document.getElementById("flashcard-modal"),
    fcClose: document.getElementById("fc-close"),
    fcCounter: document.getElementById("fc-counter"),
    fcLevelBadge: document.getElementById("fc-level-badge"),
    fcShuffle: document.getElementById("fc-shuffle"),
    fcScene: document.getElementById("fc-scene"),
    fcCard: document.getElementById("fc-card"),
    fcWord: document.getElementById("fc-word"),
    fcPos: document.getElementById("fc-pos"),
    fcSpeak: document.getElementById("fc-speak"),
    fcBackWord: document.getElementById("fc-back-word"),
    fcDef: document.getElementById("fc-def"),
    fcExtra: document.getElementById("fc-extra"),
    fcPrev: document.getElementById("fc-prev"),
    fcNext: document.getElementById("fc-next"),
    fcMarkKnown: document.getElementById("fc-mark-known"),
    fcMarkStar: document.getElementById("fc-mark-star"),
    // Quiz
    btnQuiz: document.getElementById("btn-quiz"),
    quizModal: document.getElementById("quiz-modal"),
    quizClose: document.getElementById("quiz-close"),
    quizBody: document.getElementById("quiz-body"),
    quizFooter: document.getElementById("quiz-footer"),
    quizProgressText: document.getElementById("quiz-progress-text"),
    quizNext: document.getElementById("quiz-next"),
  };

  // ===== Helpers =====
  const fmtNum = (n) => Number(n).toLocaleString("zh-TW");

  const escapeHtml = (str) =>
    String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");

  const speakWord = (word, btnEl = null) => {
    if (!("speechSynthesis" in window)) return;
    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(word);
      utter.lang = "en-US";
      utter.rate = 0.92;
      if (btnEl) {
        btnEl.classList.add("speaking");
        utter.onend = () => btnEl.classList.remove("speaking");
        utter.onerror = () => btnEl.classList.remove("speaking");
      }
      window.speechSynthesis.speak(utter);
    } catch {
      // Ignore speech errors
    }
  };

  // ===== Theme Handling =====
  const applyTheme = (theme) => {
    document.documentElement.setAttribute("data-theme", theme);
    el.iconMoon.style.display = theme === "dark" ? "none" : "block";
    el.iconSun.style.display = theme === "dark" ? "block" : "none";
    try {
      localStorage.setItem(LS_THEME, theme);
    } catch {}
  };

  const initTheme = () => {
    let saved = null;
    try {
      saved = localStorage.getItem(LS_THEME);
    } catch {}
    if (saved === "dark" || saved === "light") {
      applyTheme(saved);
    } else if (window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches) {
      applyTheme("dark");
    } else {
      applyTheme("light");
    }
  };

  // ===== Stats Drawer Rendering =====
  const renderStatsDrawer = () => {
    const levels = ["Level 1", "Level 2", "Level 3", "Level 4", "Level 5", "Level 6", "課外／衍生字"];
    const maxLvl = Math.max(...levels.map((l) => DATA.meta.levelCounts[l] || 0));
    el.statsLevelBars.innerHTML = levels
      .map((lvl) => {
        const cnt = DATA.meta.levelCounts[lvl] || 0;
        const pct = Math.round((cnt / maxLvl) * 100);
        return `<div class="bar-row">
          <span class="bar-label">${lvl}</span>
          <div class="bar-track"><div class="bar-fill" style="width:${pct}%"></div></div>
          <span class="bar-val">${fmtNum(cnt)} 字</span>
        </div>`;
      })
      .join("");

    const maxYr = Math.max(...DATA.meta.yearStats.map((y) => y.core));
    el.statsYearBars.innerHTML = DATA.meta.yearStats
      .map((y) => {
        const pct = Math.round((y.core / maxYr) * 100);
        return `<div class="bar-row">
          <span class="bar-label">${y.yr} 學年度</span>
          <div class="bar-track"><div class="bar-fill teal" style="width:${pct}%"></div></div>
          <span class="bar-val">${fmtNum(y.core)} 字</span>
        </div>`;
      })
      .join("");

    el.statsExcludedProper.textContent = fmtNum(DATA.meta.excludedProperCount);
  };

  // ===== Progress & Counts =====
  const updateCountsAndProgress = () => {
    el.hdrCoreCount.textContent = fmtNum(DATA.meta.coreCount);
    el.totalCoreCount.textContent = fmtNum(DATA.meta.coreCount);
    el.countTabCore.textContent = fmtNum(DATA.meta.coreCount);
    el.countTabVocab.textContent = fmtNum(DATA.meta.vocabOptCount);
    el.countTabFiltered.textContent = fmtNum(DATA.meta.filteredCount);
    el.countTabBookmarks.textContent = fmtNum(starSet.size);

    let knownCore = 0;
    for (const item of DATA.core) {
      if (knownSet.has(item.w)) knownCore++;
    }
    const pct = DATA.meta.coreCount > 0 ? Math.round((knownCore / DATA.meta.coreCount) * 100) : 0;
    el.knownCount.textContent = fmtNum(knownCore);
    el.knownPct.textContent = `${pct}%`;
    el.knownProgressFill.style.width = `${pct}%`;
    el.knownProgressBar.setAttribute("aria-valuenow", String(pct));
  };

  // ===== Filtering & Sorting =====
  const getBasePool = () => {
    if (state.tab === "core") return DATA.core;
    if (state.tab === "vocab") return DATA.core.filter((item) => item.v === 1);
    if (state.tab === "filtered") return DATA.filtered;
    if (state.tab === "bookmarks") {
      const list = [];
      for (const w of starSet) {
        if (allByWord.has(w)) list.push(allByWord.get(w));
      }
      return list;
    }
    return DATA.core;
  };

  const hasActiveFilters = () =>
    state.query.trim() !== "" ||
    state.level !== "all" ||
    state.year !== "all" ||
    state.section !== "all" ||
    state.hideKnown;

  const computeFilteredList = () => {
    const q = state.query.trim().toLowerCase();
    const yrNum = state.year === "all" ? null : Number(state.year);

    let list = getBasePool().filter((item) => {
      if (state.level !== "all" && item.l !== state.level) return false;
      if (yrNum !== null && !item.y.includes(yrNum)) return false;
      if (state.section !== "all" && !item.s.includes(state.section)) return false;
      if (state.hideKnown && knownSet.has(item.w)) return false;
      if (q) {
        const hit =
          item.w.toLowerCase().includes(q) ||
          item.d.toLowerCase().includes(q) ||
          item.p.toLowerCase().includes(q);
        if (!hit) return false;
      }
      return true;
    });

    list = [...list];
    switch (state.sort) {
      case "freq_years":
        list.sort((a, b) => b.yc - a.yc || b.c - a.c || a.w.localeCompare(b.w));
        break;
      case "freq_total":
        list.sort((a, b) => b.c - a.c || b.yc - a.yc || a.w.localeCompare(b.w));
        break;
      case "alpha_asc":
        list.sort((a, b) => a.w.localeCompare(b.w));
        break;
      case "level_asc":
        list.sort((a, b) => a.ln - b.ln || b.yc - a.yc || a.w.localeCompare(b.w));
        break;
      case "level_desc":
        list.sort((a, b) => b.ln - a.ln || b.yc - a.yc || a.w.localeCompare(b.w));
        break;
    }

    state.currentList = list;
  };

  // ===== Render Table =====
  const renderTable = () => {
    computeFilteredList();
    const total = state.currentList.length;
    el.matchCount.textContent = fmtNum(total);
    el.btnResetFilters.style.display = hasActiveFilters() ? "inline-flex" : "none";

    const totalPages = Math.max(1, Math.ceil(total / state.perPage));
    if (state.page > totalPages) state.page = totalPages;

    if (total === 0) {
      el.tbody.innerHTML = "";
      el.emptyState.style.display = "block";
      el.pagination.innerHTML = "";
      return;
    }

    el.emptyState.style.display = "none";
    const startIdx = (state.page - 1) * state.perPage;
    const slice = state.currentList.slice(startIdx, startIdx + state.perPage);

    const rowsHtml = slice
      .map((item, idx) => {
        const rank = startIdx + idx + 1;
        const isKnown = knownSet.has(item.w);
        const isStar = starSet.has(item.w);
        const lvClass = `lv-${item.ln}`;
        const starBadge = item.v === 1 ? `<span class="star-badge" title="歷屆字彙題考點">★ 考點</span>` : "";
        const reasonTag = item.r ? `<div><span class="reason-sub">過濾分類：${escapeHtml(item.r)}</span></div>` : "";
        const maskClass = state.maskDef ? "def-text masked" : "def-text";

        return `<tr class="${isKnown ? "is-known" : ""}" data-word="${escapeHtml(item.w)}">
          <td class="cell-idx">${rank}</td>
          <td class="col-word">
            <div class="word-cell-inner">
              <button class="speak-btn" type="button" data-action="speak" data-word="${escapeHtml(item.w)}" title="點擊聆聽發音" aria-label="朗讀 ${escapeHtml(item.w)}">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/></svg>
              </button>
              <span class="word-text">${escapeHtml(item.w)}</span>
              ${starBadge}
            </div>
          </td>
          <td class="col-pos"><span class="pos-tag">${escapeHtml(item.p)}</span></td>
          <td class="col-def">
            <div class="${maskClass}" data-action="reveal" title="${state.maskDef ? "點擊顯示或隱藏解釋" : ""}">${escapeHtml(item.d)}</div>
            ${reasonTag}
          </td>
          <td class="col-level" style="text-align:center;">
            <span class="level-chip ${lvClass}">${escapeHtml(item.l)}</span>
          </td>
          <td class="col-freq freq-cell">
            <strong>${item.yc} 年</strong>
            <span class="freq-sub">共 ${item.c} 次</span>
          </td>
          <td class="col-years years-cell">
            ${item.yc === 10 ? "106–115（近10年全勤）" : item.y.join(", ")}
            <span class="sections-sub">${escapeHtml(item.s.join("、"))}</span>
          </td>
          <td class="col-act">
            <div class="row-actions">
              <button class="action-circle ${isKnown ? "active-known" : ""}" type="button" data-action="known" data-word="${escapeHtml(item.w)}" title="${isKnown ? "取消已熟記" : "標記為已熟記"}" aria-label="標記 ${escapeHtml(item.w)} 為已熟記">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>
              </button>
              <button class="action-circle ${isStar ? "active-star" : ""}" type="button" data-action="star" data-word="${escapeHtml(item.w)}" title="${isStar ? "移出收藏" : "加入收藏複習"}" aria-label="收藏 ${escapeHtml(item.w)}">
                <svg viewBox="0 0 24 24" fill="${isStar ? "currentColor" : "none"}" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>
              </button>
            </div>
          </td>
        </tr>`;
      })
      .join("");

    el.tbody.innerHTML = rowsHtml;
    renderPagination(total, totalPages, startIdx + 1, Math.min(total, startIdx + state.perPage));
  };

  const renderPagination = (total, totalPages, from, to) => {
    if (totalPages <= 1) {
      el.pagination.innerHTML = `<span class="page-info">顯示第 ${from}–${to} 筆，共 ${fmtNum(total)} 筆</span>`;
      return;
    }

    const pages = [];
    const cur = state.page;
    const addPage = (p) => {
      if (!pages.includes(p) && p >= 1 && p <= totalPages) pages.push(p);
    };

    addPage(1);
    for (let p = cur - 2; p <= cur + 2; p++) addPage(p);
    addPage(totalPages);
    pages.sort((a, b) => a - b);

    let btnsHtml = `<button class="page-btn" type="button" data-page="${cur - 1}" ${cur === 1 ? "disabled" : ""}>上一頁</button>`;
    let prev = 0;
    for (const p of pages) {
      if (prev && p - prev > 1) {
        btnsHtml += `<span style="color:var(--ink-muted); padding:0 4px;">…</span>`;
      }
      btnsHtml += `<button class="page-btn ${p === cur ? "active" : ""}" type="button" data-page="${p}">${p}</button>`;
      prev = p;
    }
    btnsHtml += `<button class="page-btn" type="button" data-page="${cur + 1}" ${cur === totalPages ? "disabled" : ""}>下一頁</button>`;

    el.pagination.innerHTML = `
      <span class="page-info">顯示第 ${fmtNum(from)}–${fmtNum(to)} 筆，共 ${fmtNum(total)} 筆（第 ${cur} / ${totalPages} 頁）</span>
      <div class="page-buttons">${btnsHtml}</div>
    `;
  };

  // ===== CSV Export =====
  const exportCurrentCsv = () => {
    const rows = state.currentList;
    if (!rows.length) return;
    const header = ["編號", "單字", "詞性", "中文解釋", "參考級別", "字彙題考點", "出現年度數", "出現總次數", "出現學年度", "出現大題"];
    const csvEscape = (val) => `"${String(val).replace(/"/g, '""')}"`;
    const lines = [header.map(csvEscape).join(",")];
    rows.forEach((r, idx) => {
      lines.push(
        [
          idx + 1,
          r.w,
          r.p,
          r.d,
          r.l,
          r.v === 1 ? "★" : "",
          r.yc,
          r.c,
          r.y.join(", "),
          r.s.join("、"),
        ]
          .map(csvEscape)
          .join(",")
      );
    });
    const blob = new Blob(["\uFEFF" + lines.join("\r\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `統測英文單字篩選匯出_${rows.length}字.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  // ===== Flashcards Mode =====
  const fc = {
    deck: [],
    idx: 0,
    flipped: false,
  };

  const openFlashcards = () => {
    const source = state.currentList.length > 0 ? state.currentList : DATA.core;
    fc.deck = [...source];
    fc.idx = 0;
    fc.flipped = false;
    el.fcModal.classList.add("open");
    renderFlashcard();
    el.fcScene.focus();
  };

  const closeFlashcards = () => {
    el.fcModal.classList.remove("open");
  };

  const renderFlashcard = () => {
    const item = fc.deck[fc.idx];
    if (!item) return;
    fc.flipped = false;
    el.fcCard.classList.remove("flipped");
    el.fcCounter.textContent = `${fc.idx + 1} / ${fmtNum(fc.deck.length)}`;
    el.fcLevelBadge.textContent = item.l;
    el.fcLevelBadge.className = `level-chip lv-${item.ln}`;
    el.fcWord.textContent = item.w;
    el.fcPos.textContent = item.p;
    el.fcBackWord.textContent = `${item.w}  (${item.p})`;
    el.fcDef.textContent = item.d;
    el.fcExtra.textContent = `出現 ${item.yc} 個學年度（${item.y.join(", ")}）· 共 ${item.c} 次${item.v === 1 ? " · ★ 歷屆字彙題考點" : ""}`;

    const isKnown = knownSet.has(item.w);
    const isStar = starSet.has(item.w);
    el.fcMarkKnown.textContent = isKnown ? "✓ 已熟記" : "標記已熟記 (K)";
    el.fcMarkKnown.className = isKnown ? "btn btn-primary" : "btn";
    el.fcMarkStar.textContent = isStar ? "★ 已收藏" : "☆ 收藏 (B)";
    el.fcMarkStar.className = isStar ? "btn btn-amber" : "btn";
  };

  const flipFlashcard = () => {
    fc.flipped = !fc.flipped;
    el.fcCard.classList.toggle("flipped", fc.flipped);
  };

  // ===== 4-Choice Quiz Mode =====
  const quiz = {
    questions: [],
    idx: 0,
    score: 0,
    answered: false,
    missed: [],
  };

  const shuffleArray = (arr) => {
    const copy = [...arr];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  };

  const startQuiz = () => {
    const source = state.currentList.length >= 4 ? state.currentList : DATA.core;
    const pool = shuffleArray(source);
    const qCount = Math.min(10, pool.length);
    const distractorPool = DATA.core;

    quiz.questions = pool.slice(0, qCount).map((target) => {
      const distractors = [];
      const usedDefs = new Set([target.d]);
      let guard = 0;
      while (distractors.length < 3 && guard < 200) {
        guard++;
        const cand = distractorPool[Math.floor(Math.random() * distractorPool.length)];
        if (cand.w !== target.w && !usedDefs.has(cand.d)) {
          usedDefs.add(cand.d);
          distractors.push(cand);
        }
      }
      const options = shuffleArray([target, ...distractors]);
      return { target, options };
    });

    quiz.idx = 0;
    quiz.score = 0;
    quiz.answered = false;
    quiz.missed = [];
    el.quizFooter.style.display = "flex";
    el.quizModal.classList.add("open");
    renderQuizQuestion();
  };

  const renderQuizQuestion = () => {
    const q = quiz.questions[quiz.idx];
    quiz.answered = false;
    el.quizNext.disabled = true;
    el.quizNext.textContent = quiz.idx === quiz.questions.length - 1 ? "查看成績" : "下一題 →";
    el.quizProgressText.textContent = `第 ${quiz.idx + 1} / ${quiz.questions.length} 題 · 目前答對 ${quiz.score} 題`;

    el.quizBody.innerHTML = `
      <div style="display:flex; justify-content:center; align-items:center; gap:8px;">
        <span class="level-chip lv-${q.target.ln}">${escapeHtml(q.target.l)}</span>
        ${q.target.v === 1 ? '<span class="star-badge">★ 字彙題考點</span>' : ""}
      </div>
      <div class="quiz-question-word">${escapeHtml(q.target.w)}</div>
      <div class="quiz-question-sub">
        <span class="pos-tag">${escapeHtml(q.target.p)}</span>
        <button id="quiz-speak-btn" class="speak-btn" type="button" title="聽發音" style="vertical-align:middle; margin-left:4px;">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/></svg>
        </button>
      </div>
      <div class="quiz-options">
        ${q.options
          .map(
            (opt, i) => `
          <button class="quiz-opt" type="button" data-opt-word="${escapeHtml(opt.w)}">
            <strong>(${String.fromCharCode(65 + i)})</strong> ${escapeHtml(opt.d)}
          </button>`
          )
          .join("")}
      </div>
    `;

    document.getElementById("quiz-speak-btn").addEventListener("click", (ev) => {
      speakWord(q.target.w, ev.currentTarget);
    });

    el.quizBody.querySelectorAll(".quiz-opt").forEach((btn) => {
      btn.addEventListener("click", () => {
        if (quiz.answered) return;
        quiz.answered = true;
        const chosen = btn.dataset.optWord;
        const correct = q.target.w;

        el.quizBody.querySelectorAll(".quiz-opt").forEach((b) => {
          b.disabled = true;
          if (b.dataset.optWord === correct) b.classList.add("correct");
        });

        if (chosen === correct) {
          quiz.score++;
        } else {
          btn.classList.add("wrong");
          quiz.missed.push(q.target);
        }
        el.quizProgressText.textContent = `第 ${quiz.idx + 1} / ${quiz.questions.length} 題 · 目前答對 ${quiz.score} 題`;
        el.quizNext.disabled = false;
      });
    });
  };

  const renderQuizSummary = () => {
    el.quizFooter.style.display = "none";
    const total = quiz.questions.length;
    const pct = Math.round((quiz.score / total) * 100);
    const missedHtml =
      quiz.missed.length === 0
        ? `<p style="color:var(--accent-success); font-weight:600; margin-top:12px;">全部答對，表現太棒了！</p>`
        : `<div class="quiz-missed-list">
            ${quiz.missed
              .map(
                (m) => `<div class="quiz-missed-item">
                <strong>${escapeHtml(m.w)}</strong> <span class="pos-tag">${escapeHtml(m.p)}</span> — ${escapeHtml(m.d)}
              </div>`
              )
              .join("")}
          </div>`;

    el.quizBody.innerHTML = `
      <div class="quiz-result-box">
        <div class="quiz-score-big">${quiz.score} / ${total}</div>
        <p style="margin:6px 0 0; color:var(--ink-secondary);">正確率 ${pct}%</p>
        ${missedHtml}
        <div style="display:flex; justify-content:center; flex-wrap:wrap; gap:10px; margin-top:20px;">
          ${
            quiz.missed.length > 0
              ? `<button id="quiz-star-missed" class="btn btn-amber" type="button">★ 將答錯 ${quiz.missed.length} 字加入收藏</button>`
              : ""
          }
          <button id="quiz-retry" class="btn btn-primary" type="button">再測一次</button>
          <button id="quiz-done" class="btn" type="button">回到單字表</button>
        </div>
      </div>
    `;

    const starMissedBtn = document.getElementById("quiz-star-missed");
    if (starMissedBtn) {
      starMissedBtn.addEventListener("click", () => {
        quiz.missed.forEach((m) => starSet.add(m.w));
        saveSet(LS_STARS, starSet);
        updateCountsAndProgress();
        renderTable();
        starMissedBtn.textContent = "✓ 已全部加入我的收藏";
        starMissedBtn.disabled = true;
      });
    }
    document.getElementById("quiz-retry").addEventListener("click", startQuiz);
    document.getElementById("quiz-done").addEventListener("click", () => {
      el.quizModal.classList.remove("open");
    });
  };

  // ===== Event Bindings =====
  const resetFilters = () => {
    state.query = "";
    state.level = "all";
    state.year = "all";
    state.section = "all";
    state.hideKnown = false;
    state.page = 1;
    el.searchInput.value = "";
    el.filterYear.value = "all";
    el.filterSection.value = "all";
    el.toggleHideKnown.checked = false;
    el.levelPills.querySelectorAll(".pill-btn").forEach((b) => {
      b.classList.toggle("active", b.dataset.level === "all");
    });
    renderTable();
  };

  // Tabs
  document.querySelectorAll(".tab-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.tab = btn.dataset.tab;
      state.page = 1;
      document.querySelectorAll(".tab-btn").forEach((b) => {
        const active = b === btn;
        b.classList.toggle("active", active);
        b.setAttribute("aria-selected", active ? "true" : "false");
      });
      renderTable();
    });
  });

  // Search (debounced slightly for smooth typing)
  let searchTimer = null;
  el.searchInput.addEventListener("input", () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      state.query = el.searchInput.value;
      state.page = 1;
      renderTable();
    }, 90);
  });

  el.filterYear.addEventListener("change", () => {
    state.year = el.filterYear.value;
    state.page = 1;
    renderTable();
  });

  el.filterSection.addEventListener("change", () => {
    state.section = el.filterSection.value;
    state.page = 1;
    renderTable();
  });

  el.sortSelect.addEventListener("change", () => {
    state.sort = el.sortSelect.value;
    state.page = 1;
    renderTable();
  });

  el.levelPills.addEventListener("click", (e) => {
    const btn = e.target.closest(".pill-btn");
    if (!btn) return;
    state.level = btn.dataset.level;
    state.page = 1;
    el.levelPills.querySelectorAll(".pill-btn").forEach((b) => b.classList.toggle("active", b === btn));
    renderTable();
  });

  el.toggleMask.addEventListener("change", () => {
    state.maskDef = el.toggleMask.checked;
    renderTable();
  });

  el.toggleHideKnown.addEventListener("change", () => {
    state.hideKnown = el.toggleHideKnown.checked;
    state.page = 1;
    renderTable();
  });

  el.btnResetFilters.addEventListener("click", resetFilters);
  el.btnEmptyReset.addEventListener("click", resetFilters);
  el.btnExportCsv.addEventListener("click", exportCurrentCsv);

  // Stats Drawer
  el.statsBtn.addEventListener("click", () => {
    const open = el.statsDrawer.classList.toggle("open");
    el.statsBtn.setAttribute("aria-expanded", open ? "true" : "false");
  });

  // Theme Toggle
  el.toggleTheme.addEventListener("click", () => {
    const cur = document.documentElement.getAttribute("data-theme") || "light";
    applyTheme(cur === "dark" ? "light" : "dark");
  });

  // Table Delegated Events
  el.tbody.addEventListener("click", (e) => {
    const target = e.target.closest("[data-action]");
    if (!target) return;
    const action = target.dataset.action;

    if (action === "speak") {
      speakWord(target.dataset.word, target);
    } else if (action === "reveal" && state.maskDef) {
      target.classList.toggle("revealed");
    } else if (action === "known") {
      const w = target.dataset.word;
      if (knownSet.has(w)) knownSet.delete(w);
      else knownSet.add(w);
      saveSet(LS_KNOWN, knownSet);
      updateCountsAndProgress();
      renderTable();
    } else if (action === "star") {
      const w = target.dataset.word;
      if (starSet.has(w)) starSet.delete(w);
      else starSet.add(w);
      saveSet(LS_STARS, starSet);
      updateCountsAndProgress();
      renderTable();
    }
  });

  // Pagination
  el.pagination.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-page]");
    if (!btn || btn.disabled) return;
    state.page = Number(btn.dataset.page);
    renderTable();
    window.scrollTo({ top: 0, behavior: "smooth" });
  });

  // Flashcards Events
  el.btnFlashcards.addEventListener("click", openFlashcards);
  el.fcClose.addEventListener("click", closeFlashcards);
  el.fcModal.addEventListener("click", (e) => {
    if (e.target === el.fcModal) closeFlashcards();
  });
  el.fcScene.addEventListener("click", (e) => {
    if (e.target.closest("#fc-speak")) return;
    flipFlashcard();
  });
  el.fcSpeak.addEventListener("click", (e) => {
    e.stopPropagation();
    const item = fc.deck[fc.idx];
    if (item) speakWord(item.w);
  });
  el.fcPrev.addEventListener("click", () => {
    if (!fc.deck.length) return;
    fc.idx = (fc.idx - 1 + fc.deck.length) % fc.deck.length;
    renderFlashcard();
  });
  el.fcNext.addEventListener("click", () => {
    if (!fc.deck.length) return;
    fc.idx = (fc.idx + 1) % fc.deck.length;
    renderFlashcard();
  });
  el.fcShuffle.addEventListener("click", () => {
    fc.deck = shuffleArray(fc.deck);
    fc.idx = 0;
    renderFlashcard();
  });
  el.fcMarkKnown.addEventListener("click", () => {
    const item = fc.deck[fc.idx];
    if (!item) return;
    if (knownSet.has(item.w)) knownSet.delete(item.w);
    else knownSet.add(item.w);
    saveSet(LS_KNOWN, knownSet);
    updateCountsAndProgress();
    renderTable();
    renderFlashcard();
  });
  el.fcMarkStar.addEventListener("click", () => {
    const item = fc.deck[fc.idx];
    if (!item) return;
    if (starSet.has(item.w)) starSet.delete(item.w);
    else starSet.add(item.w);
    saveSet(LS_STARS, starSet);
    updateCountsAndProgress();
    renderTable();
    renderFlashcard();
  });

  // Quiz Events
  el.btnQuiz.addEventListener("click", startQuiz);
  el.quizClose.addEventListener("click", () => el.quizModal.classList.remove("open"));
  el.quizModal.addEventListener("click", (e) => {
    if (e.target === el.quizModal) el.quizModal.classList.remove("open");
  });
  el.quizNext.addEventListener("click", () => {
    if (quiz.idx < quiz.questions.length - 1) {
      quiz.idx++;
      renderQuizQuestion();
    } else {
      renderQuizSummary();
    }
  });

  // Global Keyboard Shortcuts
  document.addEventListener("keydown", (e) => {
    const fcOpen = el.fcModal.classList.contains("open");
    const quizOpen = el.quizModal.classList.contains("open");

    if (e.key === "Escape") {
      if (fcOpen) closeFlashcards();
      else if (quizOpen) el.quizModal.classList.remove("open");
      else if (document.activeElement === el.searchInput) {
        el.searchInput.blur();
      }
      return;
    }

    if (fcOpen) {
      if (e.code === "Space") {
        e.preventDefault();
        flipFlashcard();
      } else if (e.key === "ArrowRight") {
        el.fcNext.click();
      } else if (e.key === "ArrowLeft") {
        el.fcPrev.click();
      } else if (e.key.toLowerCase() === "s") {
        const item = fc.deck[fc.idx];
        if (item) speakWord(item.w);
      } else if (e.key.toLowerCase() === "k") {
        el.fcMarkKnown.click();
      } else if (e.key.toLowerCase() === "b") {
        el.fcMarkStar.click();
      }
      return;
    }

    if (!quizOpen && e.key === "/" && document.activeElement !== el.searchInput && document.activeElement.tagName !== "INPUT") {
      e.preventDefault();
      el.searchInput.focus();
    }
  });

  // ===== Initialize =====
  initTheme();
  renderStatsDrawer();
  updateCountsAndProgress();
  renderTable();
})();
