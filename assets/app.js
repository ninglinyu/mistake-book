/* =========================================================
 * 学习错题本 · 前端逻辑
 * 数据通过 Supabase 提供的 REST 接口读写（不用额外安装依赖）
 * 功能：录入 / 筛选 / 搜索 / 排序 / 复习记录 / 各科统计 / 导出备份
 * ========================================================= */

const cfg = window.APP_CONFIG;
const API = `${cfg.supabaseUrl}/rest/v1/${cfg.table}`;

const headers = {
  apikey: cfg.supabaseAnonKey,
  Authorization: `Bearer ${cfg.supabaseAnonKey}`,
  "Content-Type": "application/json",
};

const SUBJECTS = ["政治", "数学", "英语", "专业课"];
const REVIEW_GAP = 3;   // 超过几天没复习就算“该复习了”
const DAY = 86400000;

const state = {
  items: [],
  subject: "全部",   // 列表筛选：全部 / 政治 / 数学 / 英语 / 专业课
  status: "全部",    // 列表筛选：全部 / due（该复习） / todo（未掌握） / done（已掌握）
  formSubject: "",   // 表单里选中的科目
  keyword: "",       // 搜索关键词
  sort: "new",       // new / stale / subject
  pendingFiles: [],  // 表单里待上传的图片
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
  statDue: $("statDue"),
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
  searchInput: $("searchInput"),
  sortSelect: $("sortSelect"),
  exportBtn: $("exportBtn"),
  backupBtn: $("backupBtn"),
  chart: $("chart"),
  imageInput: $("imageInput"),
  imageCount: $("imageCount"),
  previews: $("previews"),
  imageHint: $("imageHint"),
  lightbox: $("lightbox"),
  lightboxImg: $("lightboxImg"),
  lightboxClose: $("lightboxClose"),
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

function fmtDateTime(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

function daysSince(iso) {
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return 0;
  return Math.max(0, Math.floor((Date.now() - t) / DAY));
}

/* 没掌握、且从没复习过或距上次复习超过 REVIEW_GAP 天 → 该复习了 */
function isDue(it) {
  if (it.mastered) return false;
  if (!it.last_reviewed_at) return true;
  return daysSince(it.last_reviewed_at) >= REVIEW_GAP;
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
  patch: (id, patch) =>
    request(`?id=eq.${id}`, {
      method: "PATCH",
      headers: { ...headers, Prefer: "return=representation" },
      body: JSON.stringify(patch),
    }),
  setMastered: (id, mastered) => api.patch(id, { mastered }),
  logReview: (id, count) =>
    api.patch(id, { review_count: count, last_reviewed_at: new Date().toISOString() }),
  remove: (id) => request(`?id=eq.${id}`, { method: "DELETE" }),
};

/* ---------------- 图片上传（Supabase Storage） ---------------- */
const BUCKET = "mistake-images";
const MAX_IMAGES = 3;
const MAX_SIZE = 5 * 1024 * 1024;

function storagePath(url) {
  const marker = `/object/public/${BUCKET}/`;
  const i = url.indexOf(marker);
  return i < 0 ? "" : decodeURIComponent(url.slice(i + marker.length));
}

async function uploadImage(file) {
  const ext = (file.name.split(".").pop() || "jpg").toLowerCase().replace(/[^a-z0-9]/g, "") || "jpg";
  const name = `${crypto.randomUUID()}.${ext}`;
  const res = await fetch(`${cfg.supabaseUrl}/storage/v1/object/${BUCKET}/${name}`, {
    method: "POST",
    headers: {
      apikey: cfg.supabaseAnonKey,
      Authorization: `Bearer ${cfg.supabaseAnonKey}`,
      "Content-Type": file.type || "application/octet-stream",
    },
    body: file,
  });
  if (!res.ok) throw new Error(`图片上传失败 ${res.status}`);
  return `${cfg.supabaseUrl}/storage/v1/object/public/${BUCKET}/${name}`;
}

async function removeImage(url) {
  const path = storagePath(url);
  if (!path) return;
  try {
    await fetch(`${cfg.supabaseUrl}/storage/v1/object/${BUCKET}/${path}`, {
      method: "DELETE",
      headers: { apikey: cfg.supabaseAnonKey, Authorization: `Bearer ${cfg.supabaseAnonKey}` },
    });
  } catch (_) { /* 图片删不掉不影响错题删除 */ }
}

/* 表单里待上传的图片：{ file, url } */
function renderPreviews() {
  const files = state.pendingFiles;
  els.previews.hidden = files.length === 0;
  if (els.imageCount) {
    els.imageCount.textContent = files.length
      ? `已选择 ${files.length} 张，还可以加 ${MAX_IMAGES - files.length} 张`
      : "还没有选择图片";
  }
  els.previews.innerHTML = files
    .map(
      (f, i) => `
    <div class="preview">
      <img src="${f.url}" alt="待上传图片 ${i + 1}" />
      <button type="button" class="preview-del" data-img-remove="${i}" aria-label="移除这张图片">×</button>
    </div>`
    )
    .join("");
}

function onPickImages() {
  const picked = Array.from(els.imageInput.files || []);
  for (const file of picked) {
    if (state.pendingFiles.length >= MAX_IMAGES) {
      toast(`最多只能传 ${MAX_IMAGES} 张图片`, "bad");
      break;
    }
    if (!file.type.startsWith("image/")) {
      toast("只能选择图片文件", "bad");
      continue;
    }
    if (file.size > MAX_SIZE) {
      toast(`「${file.name}」超过 5MB，没有加入`, "bad");
      continue;
    }
    state.pendingFiles.push({ file, url: URL.createObjectURL(file) });
  }
  els.imageInput.value = "";
  renderPreviews();
}

function clearPendingFiles() {
  state.pendingFiles.forEach((f) => URL.revokeObjectURL(f.url));
  state.pendingFiles = [];
  els.imageInput.value = "";
  renderPreviews();
}

/* ---------------- 渲染 ---------------- */
function visibleItems() {
  const kw = state.keyword.trim().toLowerCase();
  const rows = state.items.filter((it) => {
    const okSubject = state.subject === "全部" || it.subject === state.subject;
    const okStatus =
      state.status === "全部" ||
      (state.status === "done" ? it.mastered
        : state.status === "due" ? isDue(it)
          : !it.mastered);
    const okKeyword =
      !kw ||
      `${it.question} ${it.reason || ""} ${it.subject}`.toLowerCase().includes(kw);
    return okSubject && okStatus && okKeyword;
  });

  const byTime = (a, b) => new Date(b.created_at) - new Date(a.created_at);
  if (state.sort === "stale") {
    rows.sort((a, b) => {
      if (a.mastered !== b.mastered) return a.mastered ? 1 : -1;
      const ta = a.last_reviewed_at ? new Date(a.last_reviewed_at).getTime() : 0;
      const tb = b.last_reviewed_at ? new Date(b.last_reviewed_at).getTime() : 0;
      return ta === tb ? byTime(a, b) : ta - tb;
    });
  } else if (state.sort === "subject") {
    rows.sort((a, b) => {
      const ia = SUBJECTS.indexOf(a.subject);
      const ib = SUBJECTS.indexOf(b.subject);
      const da = ia < 0 ? 99 : ia;
      const db = ib < 0 ? 99 : ib;
      return da === db ? byTime(a, b) : da - db;
    });
  } else {
    rows.sort(byTime);
  }
  return rows;
}

function renderStats() {
  const total = state.items.length;
  const done = state.items.filter((i) => i.mastered).length;
  const due = state.items.filter(isDue).length;
  const rate = total ? Math.round((done / total) * 100) : 0;
  els.statTotal.textContent = total;
  els.statDue.textContent = due;
  els.statMastered.textContent = done;
  els.statRate.textContent = rate + "%";
}

function renderChart() {
  if (!state.items.length) {
    els.chart.innerHTML = '<p class="chart-empty">还没有数据，录几条错题就能看到各科对比。</p>';
    return;
  }
  const names = SUBJECTS.filter((s) => state.items.some((i) => i.subject === s));
  const other = state.items.filter((i) => !SUBJECTS.includes(i.subject)).map((i) => i.subject);
  const all = names.concat([...new Set(other)]);
  const max = Math.max(
    1,
    ...all.map((s) => state.items.filter((i) => i.subject === s).length)
  );

  els.chart.innerHTML = all
    .map((s) => {
      const rows = state.items.filter((i) => i.subject === s);
      const done = rows.filter((i) => i.mastered).length;
      const todo = rows.length - done;
      const wp = (n) => ((n / max) * 100).toFixed(1);
      return `
      <div class="chart-row">
        <span class="chart-name">${esc(s)}</span>
        <span class="chart-track" title="${esc(s)}：未掌握 ${todo} 条，已掌握 ${done} 条">
          <i class="chart-fill-todo" style="width:${wp(todo)}%"></i>
          <i class="chart-fill-done" style="width:${wp(done)}%"></i>
        </span>
        <span class="chart-num">${done}/${rows.length}</span>
      </div>`;
    })
    .join("");
}

function reviewText(it) {
  const n = it.review_count || 0;
  if (!n) return "还没复习过";
  const d = daysSince(it.last_reviewed_at);
  const when = d === 0 ? "今天" : d === 1 ? "昨天" : `${d} 天前`;
  return `复习 ${n} 次 · 上次 ${when}`;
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
        ${isDue(it) ? '<span class="tag-due">该复习了</span>' : ""}
        <span class="item-date">${fmtDate(it.created_at)}</span>
      </div>
      <p class="item-question">${esc(it.question)}</p>
      ${it.reason ? `<p class="item-reason">错因：${esc(it.reason)}</p>` : `<p class="item-reason"><em>还没有写错误原因</em></p>`}
      ${Array.isArray(it.images) && it.images.length ? `
      <div class="thumbs">
        ${it.images.map((src, i) => `<button type="button" class="thumb" data-full="${esc(src)}" aria-label="查看第 ${i + 1} 张大图"><img src="${esc(src)}" alt="错题图片 ${i + 1}" loading="lazy" /></button>`).join("")}
      </div>` : ""}
      <div class="item-meta"><span>${reviewText(it)}</span></div>
      <div class="item-actions">
        <button class="mini" data-act="review">记录一次复习</button>
        <button class="mini ${it.mastered ? "is-done" : ""}" data-act="mastered">
          ${it.mastered ? "✓ 已掌握" : "标记已掌握"}
        </button>
        <button class="mini is-del" data-act="delete">删除</button>
      </div>
    </li>`
    )
    .join("");

  const filtered =
    state.subject !== "全部" || state.status !== "全部" || state.keyword.trim() !== "";
  if (rows.length === 0) {
    els.empty.hidden = false;
    if (state.keyword.trim()) {
      els.emptyTitle.textContent = "没搜到匹配的错题";
      els.emptySub.textContent = "换个关键词试试，或者清空搜索框。";
    } else if (filtered) {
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
  renderChart();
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
    let imageUrls = [];
    if (state.pendingFiles.length) {
      els.saveBtn.textContent = "正在上传图片…";
      imageUrls = [];
      for (const f of state.pendingFiles) {
        imageUrls.push(await uploadImage(f.file));
      }
    }
    await api.create({ ...row, images: imageUrls });
    els.question.value = "";
    els.reason.value = "";
    resetFormSubject();
    clearPendingFiles();
    updateHint();
    toast(imageUrls.length ? "已保存，图片也一起存好了" : "已保存，去下面看看这条错题", "good");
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

  if (btn.dataset.act === "review") {
    const next = (item.review_count || 0) + 1;
    try {
      await api.logReview(id, next);
      item.review_count = next;
      item.last_reviewed_at = new Date().toISOString();
      renderList();
      toast(`已记下第 ${next} 次复习`, "good");
    } catch (err) {
      toast("记录失败：" + err.message, "bad");
    } finally {
      btn.disabled = false;
    }
    return;
  }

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
      await Promise.all((item.images || []).map(removeImage));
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

/* ---------------- 导出与备份 ---------------- */
function download(name, text, type) {
  const blob = new Blob([text], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function stamp() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}`;
}

function csvCell(v) {
  const s = String(v == null ? "" : v).replace(/"/g, '""');
  return `"${s}"`;
}

function exportCsv() {
  const rows = visibleItems();
  if (!rows.length) {
    toast("当前没有可导出的错题", "bad");
    return;
  }
  const head = ["科目", "题目内容", "错误原因", "是否已掌握", "复习次数", "最后复习时间", "图片链接", "记录时间"];
  const body = rows.map((it) =>
    [
      it.subject,
      it.question,
      it.reason || "",
      it.mastered ? "已掌握" : "未掌握",
      it.review_count || 0,
      it.last_reviewed_at ? fmtDateTime(it.last_reviewed_at) : "",
      Array.isArray(it.images) ? it.images.join(" ") : "",
      fmtDateTime(it.created_at),
    ].map(csvCell).join(",")
  );
  // 加 BOM，Excel 打开中文不乱码
  const text = "\uFEFF" + [head.map(csvCell).join(","), ...body].join("\r\n");
  download(`错题本-${stamp()}.csv`, text, "text/csv;charset=utf-8");
  toast(`已导出 ${rows.length} 条错题`, "good");
}

function backupJson() {
  if (!state.items.length) {
    toast("还没有数据可以备份", "bad");
    return;
  }
  const text = JSON.stringify(
    { exportedAt: new Date().toISOString(), table: cfg.table, rows: state.items },
    null,
    2
  );
  download(`错题本备份-${stamp()}.json`, text, "application/json;charset=utf-8");
  toast(`已备份 ${state.items.length} 条记录`, "good");
}

/* ---------------- 大图查看 ---------------- */
function openLightbox(src) {
  els.lightboxImg.src = src;
  els.lightbox.hidden = false;
  document.body.style.overflow = "hidden";
}
function closeLightbox() {
  els.lightbox.hidden = true;
  els.lightboxImg.src = "";
  document.body.style.overflow = "";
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

  els.searchInput.addEventListener("input", () => {
    state.keyword = els.searchInput.value;
    renderList();
  });

  els.sortSelect.addEventListener("change", () => {
    state.sort = els.sortSelect.value;
    renderList();
  });

  els.exportBtn.addEventListener("click", exportCsv);
  els.backupBtn.addEventListener("click", backupJson);
  els.imageInput.addEventListener("change", onPickImages);

  els.previews.addEventListener("click", (e) => {
    const b = e.target.closest("[data-img-remove]");
    if (!b) return;
    const i = Number(b.dataset.imgRemove);
    const f = state.pendingFiles[i];
    if (f) URL.revokeObjectURL(f.url);
    state.pendingFiles.splice(i, 1);
    renderPreviews();
  });

  els.list.addEventListener("click", (e) => {
    const t = e.target.closest("[data-full]");
    if (t) openLightbox(t.dataset.full);
  });
  els.lightboxClose.addEventListener("click", closeLightbox);
  els.lightbox.addEventListener("click", (e) => {
    if (e.target === els.lightbox) closeLightbox();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !els.lightbox.hidden) closeLightbox();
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
