/* =========================================================
 * 学习错题本 · 前端逻辑
 * 数据通过 Supabase 提供的 REST 接口读写（不用额外安装依赖）
 * ========================================================= */

const cfg = window.APP_CONFIG;
const API = `${cfg.supabaseUrl}/rest/v1/${cfg.table}`;

const headers = {
  apikey: cfg.supabaseAnonKey,
  Authorization: `Bearer ${cfg.supabaseAnonKey}`,
  "Content-Type": "application/json",
};

const state = {
  items: [],
  subject: "全部",   // 列表筛选：全部 / 语文 / 数学 / 英语 / 专业课
  status: "全部",    // 列表筛选：全部 / todo / done
  formSubject: "",   // 表单里选中的科目
  saving: false,
};

/* ---------------- 元素 ---------------- */
const $ = (id) => document.getElementById(id);
const els = {
  list: $("list"),
  empty: $("empty"),
  emptyTitle: $("emptyTitle"),
  emptySub: $("emptySub"),
  loading: $("loading"),
  errorBox: $("errorBox"),
  errorText: $("errorText"),
  retryBtn: $("retryBtn"),
  listCount: $("listCount"),
  statTotal: $("statTotal"),
  statMastered: $("statMastered"),
  statRate: $("statRate"),
  question: $("question"),
  reason: $("reason"),
  questionHint: $("questionHint"),
  saveBtn: $("saveBtn"),
  formTip: $("formTip"),
  subjectPicker: $("subjectPicker"),
  filterSubject: $("filterSubject"),
  filterStatus: $("filterStatus"),
  statusDot: $("statusDot"),
  statusText: $("statusText"),
  toast: $("toast"),
};

/* ---------------- 通用工具 ---------------- */
function toast(msg, type = "") {
  els.toast.textContent = msg;
  els.toast.className = "toast show " + type;
  clearTimeout(toast._t);
  toast._t = setTimeout(() => (els.toast.className = "toast " + type), 2200);
}

function setStatus(kind, text) {
  els.statusDot.className = "dot " + kind;
  els.statusText.textContent = text;
}

function fmtDate(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getMonth() + 1}月${d.getDate()}日 ${p(d.getHours())}:${p(d.getMinutes())}`;
}

function esc(str) {
  return String(str == null ? "" : str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/* ---------------- 接口请求 ---------------- */
async function request(path = "", options = {}) {
  const res = await fetch(API + path, { headers, ...options });
  if (!res.ok) {
    let detail = "";
    try {
      const body = await res.json();
      detail = body.message || body.hint || "";
    } catch (_) { /* 忽略解析失败 */ }
    throw new Error(`${res.status} ${detail}`.trim());
  }
  if (res.status === 204) return null;
  const text = await res.text();
  return text ? JSON.parse(text) : null;
}

const api = {
  list: () => request("?select=*&order=created_at.desc"),
  create: (row) =>
    request("", {
      method: "POST",
      headers: { ...headers, Prefer: "return=representation" },
      body: JSON.stringify(row),
    }),
  setMastered: (id, mastered) =>
    request(`?id=eq.${id}`, {
      method: "PATCH",
      headers: { ...headers, Prefer: "return=representation" },
      body: JSON.stringify({ mastered }),
    }),
  remove: (id) => request(`?id=eq.${id}`, { method: "DELETE" }),
};

/* ---------------- 渲染 ---------------- */
function visibleItems() {
  return state.items.filter((it) => {
    const okSubject = state.subject === "全部" || it.subject === state.subject;
    const okStatus =
      state.status === "全部" ||
      (state.status === "done" ? it.mastered : !it.mastered);
    return okSubject && okStatus;
  });
}

function renderStats() {
  const total = state.items.length;
  const done = state.items.filter((i) => i.mastered).length;
  const rate = total ? Math.round((done / total) * 100) : 0;
  els.statTotal.textContent = total;
  els.statMastered.textContent = done;
  els.statRate.textContent = rate + "%";
}

function renderList() {
  const rows = visibleItems();
  els.listCount.textContent = `${rows.length} 条`;

  els.list.innerHTML = rows
    .map(
      (it) => `
    <li class="item ${it.mastered ? "is-mastered" : ""}" data-id="${it.id}">
      <div class="item-top">
        <span class="badge" data-subject="${esc(it.subject)}">${esc(it.subject)}</span>
        <span class="item-date">${fmtDate(it.created_at)}</span>
      </div>
      <p class="item-question">${esc(it.question)}</p>
      ${it.reason ? `<p class="item-reason">错因：${esc(it.reason)}</p>` : `<p class="item-reason"><em>还没有写错误原因</em></p>`}
      <div class="item-actions">
        <button class="mini ${it.mastered ? "is-done" : ""}" data-act="mastered">
          ${it.mastered ? "✓ 已掌握" : "标记已掌握"}
        </button>
        <button class="mini is-del" data-act="delete">删除</button>
      </div>
    </li>`
    )
    .join("");

  const filtered = state.subject !== "全部" || state.status !== "全部";
  if (rows.length === 0) {
    els.empty.hidden = false;
    if (filtered) {
      els.emptyTitle.textContent = "这个筛选条件下没有错题";
      els.emptySub.textContent = "换一个科目或状态看看，也可以点「全部」恢复。";
    } else {
      els.emptyTitle.textContent = "还没有错题";
      els.emptySub.textContent = "在上面填一道题，点击「保存这道错题」就有了第一条记录。";
    }
  } else {
    els.empty.hidden = true;
  }

  renderStats();
}

/* ---------------- 数据加载 ---------------- */
async function load() {
  els.loading.hidden = false;
  els.errorBox.hidden = true;
  try {
    const rows = await api.list();
    state.items = Array.isArray(rows) ? rows : [];
    setStatus("ok", "已连接云数据库");
    renderList();
  } catch (err) {
    setStatus("bad", "连接失败");
    els.errorBox.hidden = false;
    els.errorText.textContent = "读取错题失败：" + err.message;
    els.listCount.textContent = "—";
  } finally {
    els.loading.hidden = true;
  }
}

/* ---------------- 表单校验与提交 ---------------- */
function validate() {
  const question = els.question.value.trim();
  const reason = els.reason.value.trim();

  if (!state.formSubject) return "请先选择所属科目";
  if (!question) return "题目内容不能为空";
  if (question.length > 2000) return "题目内容太长了，请控制在 2000 字以内";
  if (reason.length > 500) return "错误原因请控制在 500 字以内";
  return "";
}

async function onSubmit() {
  if (state.saving) return;

  const msg = validate();
  els.formTip.textContent = msg;
  if (msg) {
    toast(msg, "bad");
    return;
  }

  const row = {
    subject: state.formSubject,
    question: els.question.value.trim(),
    reason: els.reason.value.trim(),
    mastered: false,
  };

  state.saving = true;
  els.saveBtn.disabled = true;
  els.saveBtn.textContent = "正在保存…";

  try {
    await api.create(row);
    els.question.value = "";
    els.reason.value = "";
    resetFormSubject();
    updateHint();
    toast("已保存，去下面看看这条错题", "good");
    await load();
  } catch (err) {
    els.formTip.textContent = "保存失败：" + err.message;
    toast("保存失败，请检查网络后重试", "bad");
  } finally {
    state.saving = false;
    els.saveBtn.disabled = false;
    els.saveBtn.textContent = "保存这道错题";
  }
}

/* ---------------- 列表操作 ---------------- */
async function onListClick(e) {
  const btn = e.target.closest("[data-act]");
  if (!btn) return;
  const li = btn.closest(".item");
  const id = li && li.dataset.id;
  const item = state.items.find((i) => i.id === id);
  if (!item) return;

  btn.disabled = true;

  if (btn.dataset.act === "mastered") {
    const next = !item.mastered;
    try {
      await api.setMastered(id, next);
      item.mastered = next;
      renderList();
      toast(next ? "已标记为掌握 🎉" : "已取消掌握标记", next ? "good" : "");
    } catch (err) {
      toast("操作失败：" + err.message, "bad");
    } finally {
      btn.disabled = false;
    }
    return;
  }

  if (btn.dataset.act === "delete") {
    if (!window.confirm("删除后不能恢复，确定删除这道错题吗？")) {
      btn.disabled = false;
      return;
    }
    try {
      await api.remove(id);
      state.items = state.items.filter((i) => i.id !== id);
      renderList();
      toast("已删除这道错题", "good");
    } catch (err) {
      toast("删除失败：" + err.message, "bad");
    } finally {
      btn.disabled = false;
    }
  }
}

/* ---------------- 筛选与输入 ---------------- */
function bindFilters() {
  els.subjectPicker.addEventListener("click", (e) => {
    const chip = e.target.closest(".chip");
    if (!chip) return;
    state.formSubject = chip.dataset.subject;
    els.subjectPicker.querySelectorAll(".chip").forEach((c) => {
      const on = c === chip;
      c.classList.toggle("is-on", on);
      c.setAttribute("aria-checked", on ? "true" : "false");
    });
    els.formTip.textContent = "";
  });

  els.filterSubject.addEventListener("click", (e) => {
    const chip = e.target.closest(".chip");
    if (!chip) return;
    state.subject = chip.dataset.filter;
    els.filterSubject.querySelectorAll(".chip").forEach((c) => c.classList.toggle("is-on", c === chip));
    renderList();
  });

  els.filterStatus.addEventListener("click", (e) => {
    const seg = e.target.closest(".seg");
    if (!seg) return;
    state.status = seg.dataset.status;
    els.filterStatus.querySelectorAll(".seg").forEach((s) => s.classList.toggle("is-on", s === seg));
    renderList();
  });
}

function updateHint() {
  const n = els.question.value.length;
  els.questionHint.textContent = `${n} / 2000`;
  els.questionHint.classList.toggle("over", n > 2000);
}

/* 保存成功后清空科目选择，避免下一次误用上一次的科目 */
function resetFormSubject() {
  state.formSubject = "";
  els.subjectPicker.querySelectorAll(".chip").forEach((c) => {
    c.classList.remove("is-on");
    c.setAttribute("aria-checked", "false");
  });
  els.formTip.textContent = "";
}

/* ---------------- 启动 ---------------- */
function init() {
  bindFilters();
  els.saveBtn.addEventListener("click", onSubmit);
  els.list.addEventListener("click", onListClick);
  els.retryBtn.addEventListener("click", load);
  els.question.addEventListener("input", updateHint);
  els.reason.addEventListener("input", () => (els.formTip.textContent = ""));
  updateHint();
  renderList();
  load();
}

init();
