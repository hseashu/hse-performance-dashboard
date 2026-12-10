/****************************************************
 * HSE PERFORMANCE DASHBOARD
 * Daily Data Entry Module (Frontend)
 * Version: 2.1.0
 *
 * Tabs:
 *   1. Daily HSE Data  -> daily.save / daily.delete
 *   2. Activities      -> activities.saveMulti / activities.update / activities.delete
 *   3. Compliance      -> compliance.save / compliance.delete
 * Date-wise list + Edit/Delete enabled for Admin & Site User.
 ****************************************************/

function deModule() {
  const H = window.__hse;
  if (!H) {
    console.error("HSE runtime not initialized");
    return;
  }

  const { apiRequest, state, $, escapeHTML, showMessage } = H;
  const L = window.__hseLoader;

  const ACT_FIELD_MAP = {
    "Toolbox Talks Conducted": "tbt",
    "Safety Trainings": "trainings",
    "Safety Inspections": "inspections",
    "Safety Audits": "audits",
    "Emergency Drills": "drills"
  };

  let activeTab = "daily";
  let trainingTopicsCache = null;
  let trainingTopicsPromise = null;

  let entryCache = { siteId: "", daily: [], activities: [], compliance: [], loading: false, error: "" };
  let entryLoadSeq = 0;
  let monthFilter = "";

  let editingDailyRecordId = "";
  let editingAct = null;
  let editingCompId = "";
  let confirmDeleteKey = "";

  function preloadTrainingTopics() {
    if (trainingTopicsCache !== null) return Promise.resolve(trainingTopicsCache);
    if (trainingTopicsPromise) return trainingTopicsPromise;

    trainingTopicsPromise = apiRequest("trainingTopics.list")
      .then((res) => {
        trainingTopicsCache = Array.isArray(res.topics) ? res.topics : [];
        return trainingTopicsCache;
      })
      .catch((error) => {
        console.warn("trainingTopics.list failed:", error);
        trainingTopicsCache = [];
        return trainingTopicsCache;
      })
      .finally(() => {
        trainingTopicsPromise = null;
      });

    return trainingTopicsPromise;
  }

  /* =====================================================
     1. HELPERS
  ===================================================== */

  function todayISO() {
    const now = new Date();
    const tz = now.toLocaleString("en-US", { timeZone: "Asia/Kolkata" });
    const d = new Date(tz);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  }

  function isAdmin() {
    return (state.profile?.role || "").toLowerCase() === "admin";
  }

  function currentSiteId() {
    if (isAdmin()) {
      return state.selectedSite || (state.sites[0]?.siteId || state.sites[0]?.Site_ID || "");
    }
    return state.profile?.siteId || "";
  }

  function setMsg(id, text, type) {
    const el = $(id);
    if (!el) return;
    el.textContent = text || "";
    el.className = "message " + (type || "");
  }

  function numberOrZero(v) {
    const n = Number(v);
    return Number.isFinite(n) && n >= 0 ? n : 0;
  }

  function renderContainer(html) {
    const container = $("other-page-content");
    if (!container) return;
    const ph = container.closest(".page-placeholder");
    if (ph) ph.classList.remove("page-placeholder");
    container.innerHTML = html;
  }

  function animateTabSwap(el) {
    if (el && typeof el.animate === "function") {
      el.animate(
        [
          { opacity: 0.35, transform: "translateY(4px)" },
          { opacity: 1, transform: "translateY(0)" }
        ],
        { duration: 160, easing: "ease-out" }
      );
    }
  }

  function resetEditModes() {
    editingDailyRecordId = "";
    editingAct = null;
    editingCompId = "";
    confirmDeleteKey = "";
  }

  function filterByMonth(list) {
    if (!monthFilter) return list;
    return list.filter(item => String(item.date || "").startsWith(monthFilter));
  }

  function filterControlsHTML(prefix) {
    return `
      <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
        <input type="month" id="${prefix}-month-filter" value="${escapeHTML(monthFilter)}"
          style="padding:5px 8px;border:1px solid #cfd9e5;border-radius:6px;font-size:12px;">
        ${monthFilter ? `<button type="button" class="btn-small" id="${prefix}-clear-filter">All Dates</button>` : ""}
        <button type="button" class="btn-small" id="${prefix}-reload-list">Reload</button>
      </div>
    `;
  }

  function bindFilterControls(prefix, redrawFn) {
    const siteId = currentSiteId();
    $(`${prefix}-month-filter`)?.addEventListener("change", (e) => {
      monthFilter = e.target.value || "";
      confirmDeleteKey = "";
      redrawFn();
    });
    $(`${prefix}-clear-filter`)?.addEventListener("click", () => {
      monthFilter = "";
      confirmDeleteKey = "";
      redrawFn();
    });
    $(`${prefix}-reload-list`)?.addEventListener("click", () => loadEntryLists(siteId));
  }

  async function loadEntryLists(siteId) {
    if (!siteId) return;
    const seq = ++entryLoadSeq;
    entryCache = { ...entryCache, siteId, loading: true, error: "" };
    refreshActiveListOnly();

    try {
      const res = await apiRequest("dataEntry.list", { siteId });
      if (seq !== entryLoadSeq || currentSiteId() !== siteId) return;
      entryCache = {
        siteId,
        daily: Array.isArray(res.daily) ? res.daily : [],
        activities: Array.isArray(res.activities) ? res.activities : [],
        compliance: Array.isArray(res.compliance) ? res.compliance : [],
        loading: false,
        error: ""
      };
    } catch (err) {
      if (seq !== entryLoadSeq) return;
      console.error("dataEntry.list failed:", err);
      entryCache = {
        ...entryCache,
        siteId,
        loading: false,
        error: err.message || "Failed to load records"
      };
    }
    refreshActiveListOnly();
  }

  function refreshActiveListOnly() {
    if (activeTab === "daily" && $("de-daily-list-wrap")) renderDailyList();
    if (activeTab === "activities" && $("de-act-list-wrap")) renderActivitiesList();
    if (activeTab === "compliance" && $("de-comp-list-wrap")) renderComplianceList();
  }

  /* =====================================================
     2. SHELL + TABS
  ===================================================== */

  function renderShell() {
    const siteId = currentSiteId();
    if (!siteId) {
      renderContainer(
        '<p class="message error">No site selected. Please select a project site from the top bar.</p>'
      );
      return;
    }
    if (isAdmin() && !state.selectedSite) state.selectedSite = siteId;

    const siteSelectorHTML = isAdmin()
      ? `<select id="de-site-select" style="padding:5px 10px;border:1px solid #cfd9e5;border-radius:8px;font-size:13px;font-weight:600;color:#10243a;background:#fff;">
          ${(state.sites || []).map(s => {
            const id = s.siteId || s.Site_ID || s.id || "";
            const name = s.siteName || s.Site_Name || s.name || id;
            return `<option value="${escapeHTML(id)}" ${id === siteId ? "selected" : ""}>${escapeHTML(name)}</option>`;
          }).join("")}
        </select>`
      : `<strong>${escapeHTML(siteId)}</strong>`;

    if (activeTab === "bulk" && !isAdmin()) activeTab = "daily";
    resetEditModes();

    renderContainer(`
      <div class="de-header">
        <div>
          <h3>Daily Data Entry</h3>
          <p style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">Site: ${siteSelectorHTML}</p>
        </div>
        <div class="de-tabs">
          <button class="de-tab ${activeTab === "daily" ? "active" : ""}" data-tab="daily">Daily HSE</button>
          <button class="de-tab ${activeTab === "activities" ? "active" : ""}" data-tab="activities">Activities</button>
          <button class="de-tab ${activeTab === "compliance" ? "active" : ""}" data-tab="compliance">Compliance</button>
          ${isAdmin() ? `<button class="de-tab ${activeTab === "bulk" ? "active" : ""}" data-tab="bulk">Bulk Import</button>` : ""}
        </div>
      </div>
      <div id="de-tab-content"></div>
    `);

    $("de-site-select")?.addEventListener("change", (e) => {
      state.selectedSite = e.target.value;
      const topSel = $("site-selector");
      if (topSel) topSel.value = state.selectedSite;
      resetEditModes();
      renderTabContent();
      loadEntryLists(state.selectedSite);
    });

    document.querySelectorAll(".de-tab").forEach(btn => {
      btn.addEventListener("click", () => {
        if (activeTab === btn.dataset.tab) return;
        activeTab = btn.dataset.tab;
        confirmDeleteKey = "";
        document.querySelectorAll(".de-tab").forEach(b =>
          b.classList.toggle("active", b.dataset.tab === activeTab)
        );
        renderTabContent();
      });
    });

    renderTabContent();
    preloadTrainingTopics();
    loadEntryLists(siteId);
  }

  function renderTabContent() {
    if (activeTab === "daily") return renderDailyTab();
    if (activeTab === "activities") return renderActivitiesTab();
    if (activeTab === "compliance") return renderComplianceTab();
    if (activeTab === "bulk" && isAdmin()) return renderBulkTab();
  }

  /* =====================================================
     3. TAB 1 — DAILY HSE
  ===================================================== */

  function renderDailyTab() {
    const c = $("de-tab-content");
    if (!c) return;

    c.innerHTML = `
      <form id="de-daily-form" class="de-form">
        <div id="de-daily-edit-banner" class="de-hint hidden" style="display:flex;justify-content:space-between;align-items:center;gap:10px;">
          <span id="de-daily-edit-text"></span>
          <button type="button" class="btn-small" id="de-daily-cancel-edit">Cancel Edit</button>
        </div>
        <div class="de-form-grid">
          <div class="sm-field"><label>Date *</label>
            <input type="date" name="date" value="${todayISO()}" required></div>
          <div class="sm-field"><label>Fatality</label>
            <input type="number" name="Fatality" min="0" value="0"></div>
          <div class="sm-field"><label>LTI</label>
            <input type="number" name="LTI" min="0" value="0"></div>
          <div class="sm-field"><label>MTC</label>
            <input type="number" name="MTC" min="0" value="0"></div>
          <div class="sm-field"><label>FAC</label>
            <input type="number" name="FAC" min="0" value="0"></div>
          <div class="sm-field"><label>Near Miss</label>
            <input type="number" name="Near_Miss" min="0" value="0"></div>
          <div class="sm-field"><label>Unsafe Acts</label>
            <input type="number" name="Unsafe_Acts" min="0" value="0"></div>
          <div class="sm-field"><label>Unsafe Conditions</label>
            <input type="number" name="Unsafe_Conditions" min="0" value="0"></div>
          <div class="sm-field"><label>Manpower</label>
            <input type="number" name="Manpower" min="0" value="0"></div>
          <div class="sm-field"><label>Working Hours (per person)</label>
            <input type="number" name="Working_Hours" min="0" max="24" step="any" value="8"></div>
          <div class="sm-field de-field-wide"><label>Remarks</label>
            <textarea name="Remarks" rows="2" maxlength="1000" placeholder="e.g. General Shift 8h / Security 13h"></textarea></div>
        </div>
        <div id="de-daily-msg" class="message"></div>
        <div class="sm-form-actions">
          <button type="submit" class="primary-button" id="de-daily-submit">Save Daily Record</button>
        </div>
      </form>
      <div class="de-calc-preview">
        <strong>Daily Manhours:</strong> <span id="de-manhours">0</span>
        <small>(Decimals allowed; same date par alag shift/hours ki nayi entry separate save hogi)</small>
      </div>
      <div id="de-daily-list-wrap" style="margin-top:20px;"></div>
    `;

    animateTabSwap(c);

    const form = $("de-daily-form");
    const preview = $("de-manhours");
    const updatePreview = () => {
      const fd = new FormData(form);
      const m = numberOrZero(fd.get("Manpower"));
      const h = numberOrZero(fd.get("Working_Hours"));
      const rounded = Math.round((m * h) * 100) / 100;
      if (preview) preview.textContent = rounded.toLocaleString(undefined, { maximumFractionDigits: 2 });
    };
    form.addEventListener("input", updatePreview);
    updatePreview();
    form.addEventListener("submit", submitDaily);

    $("de-daily-cancel-edit")?.addEventListener("click", clearDailyEdit);
    renderDailyList();
  }

  function clearDailyEdit() {
    editingDailyRecordId = "";
    const form = $("de-daily-form");
    if (form) {
      form.reset();
      const d = form.querySelector('input[name="date"]');
      if (d) d.value = todayISO();
      const wh = form.querySelector('input[name="Working_Hours"]');
      if (wh) wh.value = "8";
      form.dispatchEvent(new Event("input"));
    }
    const banner = $("de-daily-edit-banner");
    if (banner) banner.classList.add("hidden");
    const btn = $("de-daily-submit");
    if (btn) btn.textContent = "Save Daily Record";
  }

  function renderDailyList() {
    const wrap = $("de-daily-list-wrap");
    if (!wrap) return;
    if (entryCache.loading) {
      wrap.innerHTML = `<div class="panel"><p style="color:#667085;">Loading daily records...</p></div>`;
      return;
    }
    if (entryCache.error) {
      wrap.innerHTML = `<div class="panel"><p class="message error">${escapeHTML(entryCache.error)}</p></div>`;
      return;
    }

    const list = filterByMonth(entryCache.daily || []);
    wrap.innerHTML = `
      <div class="panel">
        <div class="panel-header" style="margin-bottom:10px;flex-wrap:wrap;">
          <div>
            <h3>Daily HSE Entries (Date-wise)</h3>
            <p>${list.length} record(s)</p>
          </div>
          ${filterControlsHTML("de-daily")}
        </div>
        ${list.length ? `
          <div class="table-container">
            <table>
              <thead>
                <tr>
                  <th>Date</th><th>Fat.</th><th>LTI</th><th>MTC</th><th>FAC</th>
                  <th>NM</th><th>UA/UC</th><th>Manpower</th><th>Manhours</th><th>Remarks</th><th>Actions</th>
                </tr>
              </thead>
              <tbody>
                ${list.map(r => {
                  const delKey = "daily:" + r.recordId;
                  return `
                    <tr>
                      <td>${escapeHTML(r.date)}</td>
                      <td>${r.Fatality}</td>
                      <td>${r.LTI}</td>
                      <td>${r.MTC}</td>
                      <td>${r.FAC}</td>
                      <td>${r.Near_Miss}</td>
                      <td>${r.Unsafe_Acts + r.Unsafe_Conditions}</td>
                      <td>${r.Manpower} (${r.Working_Hours}h)</td>
                      <td>${Number(r.Daily_Manhours || 0).toLocaleString()}</td>
                      <td style="max-width:180px;white-space:normal;">${escapeHTML(r.Remarks || "—")}</td>
                      <td class="actions-cell">
                        <button type="button" class="btn-small" data-d-edit="${escapeHTML(r.recordId)}">Edit</button>
                        <button type="button" class="btn-small btn-deactivate" data-d-del="${escapeHTML(r.recordId)}">
                          ${confirmDeleteKey === delKey ? "Confirm?" : "Delete"}
                        </button>
                      </td>
                    </tr>
                  `;
                }).join("")}
              </tbody>
            </table>
          </div>
        ` : '<p style="color:#667085;padding:8px 0;">No daily HSE entries found.</p>'}
      </div>
    `;

    bindFilterControls("de-daily", renderDailyList);

    wrap.querySelectorAll("[data-d-edit]").forEach(btn => {
      btn.addEventListener("click", () => {
        const rec = (entryCache.daily || []).find(x => x.recordId === btn.dataset.dEdit);
        const form = $("de-daily-form");
        if (!rec || !form) return;
        editingDailyRecordId = rec.recordId;
        form.querySelector('input[name="date"]').value = rec.date;
        ["Fatality", "LTI", "MTC", "FAC", "Near_Miss", "Unsafe_Acts", "Unsafe_Conditions", "Manpower", "Working_Hours"].forEach(k => {
          const el = form.querySelector(`input[name="${k}"]`);
          if (el) el.value = rec[k] ?? 0;
        });
        const rem = form.querySelector('textarea[name="Remarks"]');
        if (rem) rem.value = rec.Remarks || "";
        form.dispatchEvent(new Event("input"));

        const banner = $("de-daily-edit-banner");
        const txt = $("de-daily-edit-text");
        if (banner && txt) {
          txt.textContent = `Editing Daily HSE record for ${rec.date} (${rec.Working_Hours}h)`;
          banner.classList.remove("hidden");
        }
        const sub = $("de-daily-submit");
        if (sub) sub.textContent = "Update Daily Record";
        setMsg("de-daily-msg", "", "");
        form.scrollIntoView({ behavior: "smooth", block: "start" });
      });
    });

    wrap.querySelectorAll("[data-d-del]").forEach(btn => {
      btn.addEventListener("click", async () => {
        const id = btn.dataset.dDel;
        const key = "daily:" + id;
        if (confirmDeleteKey !== key) {
          confirmDeleteKey = key;
          renderDailyList();
          return;
        }
        const siteId = currentSiteId();
        if (L) L.show("Deleting daily record...");
        try {
          await apiRequest("daily.delete", { siteId, recordId: id });
          confirmDeleteKey = "";
          showMessage("Daily record deleted.", "success");
          if (editingDailyRecordId === id) clearDailyEdit();
          await loadEntryLists(siteId);
        } catch (err) {
          showMessage("Delete failed: " + (err.message || "Error"), "error");
        } finally {
          if (L) L.hide();
        }
      });
    });
  }

  async function submitDaily(event) {
    event.preventDefault();
    const form = $("de-daily-form");
    const btn = $("de-daily-submit");
    const siteId = currentSiteId();
    if (!siteId) return setMsg("de-daily-msg", "No site selected.", "error");

    const fd = new FormData(form);
    const date = String(fd.get("date") || "").trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      return setMsg("de-daily-msg", "Please select a valid date.", "error");
    }

    const data = {
      Fatality: numberOrZero(fd.get("Fatality")),
      LTI: numberOrZero(fd.get("LTI")),
      MTC: numberOrZero(fd.get("MTC")),
      FAC: numberOrZero(fd.get("FAC")),
      Near_Miss: numberOrZero(fd.get("Near_Miss")),
      Unsafe_Acts: numberOrZero(fd.get("Unsafe_Acts")),
      Unsafe_Conditions: numberOrZero(fd.get("Unsafe_Conditions")),
      Manpower: numberOrZero(fd.get("Manpower")),
      Working_Hours: numberOrZero(fd.get("Working_Hours")),
      Remarks: String(fd.get("Remarks") || "").trim()
    };

    if (data.Working_Hours > 24) {
      return setMsg("de-daily-msg", "Working Hours cannot exceed 24.", "error");
    }

    setMsg("de-daily-msg", "", "");
    if (L) L.show("Saving daily record...");
    if (L) L.buttonBusy(btn, true, "Saving...");

    try {
      const res = await apiRequest("daily.save", {
        siteId,
        recordId: editingDailyRecordId || undefined,
        date,
        data
      });
      setMsg("de-daily-msg", res.message || "Daily record saved successfully.", "success");
      showMessage(res.message || "Daily record saved.", "success");
      clearDailyEdit();
      if (L) L.hide();
      await loadEntryLists(siteId);
    } catch (error) {
      console.error("daily.save failed:", error);
      setMsg("de-daily-msg", "Save failed: " + (error.message || "Unknown"), "error");
    } finally {
      if (L) L.buttonBusy(btn, false);
      if (L) L.hide();
    }
  }

  /* =====================================================
     4. TAB 2 — ACTIVITIES (5 counts + training detail)
  ===================================================== */

  function buildTopicOptionsHTML(topics) {
    if (!Array.isArray(topics)) return '<option value="">Loading training topics...</option>';
    if (!topics.length) return '<option value="">No active training topics found</option>';
    return [
      '<option value="">-- Select Training Topic --</option>',
      ...topics.map(t => {
        const id = t.topicId || t.id || t.Topic_ID || "";
        const name = t.topicName || t.name || t.Topic_Name || id;
        return `<option value="${escapeHTML(id)}">${escapeHTML(name)}</option>`;
      })
    ].join("");
  }

  function parseTrainingRemarks(raw) {
    const text = String(raw || "");
    const m = text.match(/^Topic:\s*(.*?)\s*\|\s*Sessions:\s*(\d+)\s*\|\s*Participants:\s*(\d+)\s*\|\s*Duration:\s*(\d+(?:\.\d+)?)\s*min(?:\s*\|\s*([\s\S]*))?$/i);
    if (!m) return { topicName: "", sessions: 1, participants: 1, durationMinutes: 60, remarks: text };
    return {
      topicName: m[1].trim(),
      sessions: Number(m[2]) || 1,
      participants: Number(m[3]) || 1,
      durationMinutes: Number(m[4]) || 60,
      remarks: (m[5] || "").trim()
    };
  }

  function renderActivitiesTab() {
    const c = $("de-tab-content");
    if (!c) return;

    c.innerHTML = `
      <form id="de-act-form" class="de-form">
        <div id="de-act-edit-banner" class="de-hint hidden" style="display:flex;justify-content:space-between;align-items:center;gap:10px;">
          <span id="de-act-edit-text"></span>
          <button type="button" class="btn-small" id="de-act-cancel-edit">Cancel Edit</button>
        </div>
        <div class="de-form-grid">
          <div class="sm-field"><label>Date *</label>
            <input type="date" name="date" value="${todayISO()}" required></div>
          <div class="sm-field"><label>Toolbox Talks (TBT)</label>
            <input type="number" name="tbt" min="0" value="0"></div>
          <div class="sm-field"><label>Safety Trainings</label>
            <input type="number" name="trainings" id="de-act-trainings" min="0" value="0"></div>
          <div class="sm-field"><label>Safety Inspections</label>
            <input type="number" name="inspections" min="0" value="0"></div>
          <div class="sm-field"><label>Safety Audits</label>
            <input type="number" name="audits" min="0" value="0"></div>
          <div class="sm-field"><label>Emergency Drills</label>
            <input type="number" name="drills" min="0" value="0"></div>
        </div>

        <div id="de-training-section" class="de-training-section hidden">
          <div class="de-section-title">Training Details</div>
          <div class="de-form-grid">
            <div class="sm-field de-field-wide">
              <label>Training Topic *</label>
              <select name="topicId" id="de-act-topic">
                ${buildTopicOptionsHTML(trainingTopicsCache)}
              </select>
            </div>
            <div class="sm-field"><label>Sessions *</label>
              <input type="number" name="sessions" min="1" value="1"></div>
            <div class="sm-field"><label>Participants *</label>
              <input type="number" name="participants" min="1" value="1"></div>
            <div class="sm-field"><label>Duration (minutes) *</label>
              <input type="number" name="durationMinutes" min="1" value="60"></div>
          </div>
          <div class="de-calc-preview">
            <strong>Training Hours:</strong> <span id="de-training-hours">1.00</span> hrs
            <small>(Sessions × Participants × Duration ÷ 60)</small>
          </div>
        </div>

        <div class="de-form-grid">
          <div class="sm-field de-field-wide"><label>Remarks</label>
            <textarea name="remarks" rows="2" maxlength="1000"></textarea></div>
        </div>

        <div id="de-act-msg" class="message"></div>
        <div class="sm-form-actions">
          <button type="submit" class="primary-button" id="de-act-submit">Save Activities</button>
        </div>
      </form>
      <div id="de-act-list-wrap" style="margin-top:20px;"></div>
    `;

    animateTabSwap(c);

    const form = $("de-act-form");
    const trainingSection = $("de-training-section");
    const hoursEl = $("de-training-hours");

    const syncTrainingUI = () => {
      const fd = new FormData(form);
      const tInput = form.querySelector('input[name="trainings"]');
      const trainingsCount = tInput && tInput.disabled ? 0 : numberOrZero(fd.get("trainings"));
      if (trainingSection) trainingSection.classList.toggle("hidden", trainingsCount <= 0);
      const sessions = numberOrZero(fd.get("sessions"));
      const participants = numberOrZero(fd.get("participants"));
      const duration = numberOrZero(fd.get("durationMinutes"));
      if (hoursEl) hoursEl.textContent = ((sessions * participants * duration) / 60).toFixed(2);
    };

    form.addEventListener("input", syncTrainingUI);
    syncTrainingUI();
    form.addEventListener("submit", submitActivities);
    $("de-act-cancel-edit")?.addEventListener("click", clearActivitiesEdit);

    if (trainingTopicsCache === null) {
      preloadTrainingTopics().then((topics) => {
        const select = $("de-act-topic");
        if (!select) return;
        const prev = select.value;
        select.innerHTML = buildTopicOptionsHTML(topics);
        if (prev) select.value = prev;
      });
    }

    renderActivitiesList();
  }

  function clearActivitiesEdit() {
    editingAct = null;
    const form = $("de-act-form");
    if (form) {
      ["tbt", "trainings", "inspections", "audits", "drills"].forEach(name => {
        const el = form.querySelector(`input[name="${name}"]`);
        if (el) el.disabled = false;
      });
      form.reset();
      const d = form.querySelector('input[name="date"]');
      if (d) d.value = todayISO();
      form.dispatchEvent(new Event("input"));
    }
    $("de-act-edit-banner")?.classList.add("hidden");
    const btn = $("de-act-submit");
    if (btn) btn.textContent = "Save Activities";
  }

  function renderActivitiesList() {
    const wrap = $("de-act-list-wrap");
    if (!wrap) return;
    if (entryCache.loading) {
      wrap.innerHTML = `<div class="panel"><p style="color:#667085;">Loading activity records...</p></div>`;
      return;
    }
    if (entryCache.error) {
      wrap.innerHTML = `<div class="panel"><p class="message error">${escapeHTML(entryCache.error)}</p></div>`;
      return;
    }

    const list = filterByMonth(entryCache.activities || []);
    wrap.innerHTML = `
      <div class="panel">
        <div class="panel-header" style="margin-bottom:10px;flex-wrap:wrap;">
          <div>
            <h3>Activity Entries (Date-wise)</h3>
            <p>${list.length} record(s)</p>
          </div>
          ${filterControlsHTML("de-act")}
        </div>
        ${list.length ? `
          <div class="table-container">
            <table>
              <thead>
                <tr>
                  <th>Date</th><th>Activity Type</th><th>Count</th><th>Training Hrs</th><th>Remarks</th><th>Actions</th>
                </tr>
              </thead>
              <tbody>
                ${list.map(r => {
                  const delKey = "act:" + r.recordId;
                  return `
                    <tr>
                      <td>${escapeHTML(r.date)}</td>
                      <td>${escapeHTML(r.activityType)}</td>
                      <td>${r.count}</td>
                      <td>${r.trainingHours ? r.trainingHours : "—"}</td>
                      <td style="max-width:240px;white-space:normal;">${escapeHTML(r.remarks || "—")}</td>
                      <td class="actions-cell">
                        <button type="button" class="btn-small" data-a-edit="${escapeHTML(r.recordId)}">Edit</button>
                        <button type="button" class="btn-small btn-deactivate" data-a-del="${escapeHTML(r.recordId)}">
                          ${confirmDeleteKey === delKey ? "Confirm?" : "Delete"}
                        </button>
                      </td>
                    </tr>
                  `;
                }).join("")}
              </tbody>
            </table>
          </div>
        ` : '<p style="color:#667085;padding:8px 0;">No activity entries found.</p>'}
      </div>
    `;

    bindFilterControls("de-act", renderActivitiesList);

    wrap.querySelectorAll("[data-a-edit]").forEach(btn => {
      btn.addEventListener("click", async () => {
        const rec = (entryCache.activities || []).find(x => x.recordId === btn.dataset.aEdit);
        const form = $("de-act-form");
        if (!rec || !form) return;
        const fieldName = ACT_FIELD_MAP[rec.activityType];
        if (!fieldName) return showMessage("Unsupported activity type.", "error");

        editingAct = { recordId: rec.recordId, activityType: rec.activityType };
        form.querySelector('input[name="date"]').value = rec.date;

        Object.values(ACT_FIELD_MAP).forEach(fname => {
          const el = form.querySelector(`input[name="${fname}"]`);
          if (!el) return;
          el.value = fname === fieldName ? rec.count : 0;
          el.disabled = fname !== fieldName;
        });

        const remEl = form.querySelector('textarea[name="remarks"]');
        if (rec.activityType === "Safety Trainings") {
          const parsed = parseTrainingRemarks(rec.remarks);
          form.querySelector('input[name="sessions"]').value = parsed.sessions;
          form.querySelector('input[name="participants"]').value = parsed.participants;
          form.querySelector('input[name="durationMinutes"]').value = parsed.durationMinutes;
          if (remEl) remEl.value = parsed.remarks;

          const topics = trainingTopicsCache || await preloadTrainingTopics();
          const select = $("de-act-topic");
          if (select) {
            select.innerHTML = buildTopicOptionsHTML(topics);
            const matched = topics.find(t =>
              String(t.topicName || t.name || t.Topic_Name || "").trim().toLowerCase() === parsed.topicName.toLowerCase()
            );
            if (matched) select.value = matched.topicId || matched.id || matched.Topic_ID || "";
          }
        } else if (remEl) {
          remEl.value = rec.remarks || "";
        }

        form.dispatchEvent(new Event("input"));
        const banner = $("de-act-edit-banner");
        const txt = $("de-act-edit-text");
        if (banner && txt) {
          txt.textContent = `Editing ${rec.activityType} (${rec.date})`;
          banner.classList.remove("hidden");
        }
        const sub = $("de-act-submit");
        if (sub) sub.textContent = "Update Activity";
        setMsg("de-act-msg", "", "");
        form.scrollIntoView({ behavior: "smooth", block: "start" });
      });
    });

    wrap.querySelectorAll("[data-a-del]").forEach(btn => {
      btn.addEventListener("click", async () => {
        const id = btn.dataset.aDel;
        const key = "act:" + id;
        if (confirmDeleteKey !== key) {
          confirmDeleteKey = key;
          renderActivitiesList();
          return;
        }
        const siteId = currentSiteId();
        if (L) L.show("Deleting activity...");
        try {
          await apiRequest("activities.delete", { siteId, recordId: id });
          confirmDeleteKey = "";
          showMessage("Activity deleted.", "success");
          if (editingAct && editingAct.recordId === id) clearActivitiesEdit();
          await loadEntryLists(siteId);
        } catch (err) {
          showMessage("Delete failed: " + (err.message || "Error"), "error");
        } finally {
          if (L) L.hide();
        }
      });
    });
  }

  async function submitActivities(event) {
    event.preventDefault();
    const form = $("de-act-form");
    const btn = $("de-act-submit");
    const siteId = currentSiteId();
    if (!siteId) return setMsg("de-act-msg", "No site selected.", "error");

    const fd = new FormData(form);
    const date = String(fd.get("date") || "").trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      return setMsg("de-act-msg", "Please select a valid date.", "error");
    }

    const remarks = String(fd.get("remarks") || "").trim();

    if (editingAct) {
      const fieldName = ACT_FIELD_MAP[editingAct.activityType];
      const count = numberOrZero(form.querySelector(`input[name="${fieldName}"]`)?.value);
      if (count < 1) return setMsg("de-act-msg", "Count must be at least 1.", "error");

      const updateData = { activityType: editingAct.activityType, count, remarks };
      if (editingAct.activityType === "Safety Trainings") {
        const topicId = String(fd.get("topicId") || "").trim();
        const sessions = numberOrZero(fd.get("sessions"));
        const participants = numberOrZero(fd.get("participants"));
        const durationMinutes = numberOrZero(fd.get("durationMinutes"));
        if (!topicId) return setMsg("de-act-msg", "Training Topic is required.", "error");
        if (sessions < 1) return setMsg("de-act-msg", "Sessions must be at least 1.", "error");
        if (participants < 1) return setMsg("de-act-msg", "Participants must be at least 1.", "error");
        if (durationMinutes < 1) return setMsg("de-act-msg", "Duration must be at least 1 minute.", "error");
        updateData.trainingDetail = { topicId, sessions, participants, durationMinutes };
      }

      setMsg("de-act-msg", "", "");
      if (L) L.show("Updating activity...");
      if (L) L.buttonBusy(btn, true, "Updating...");
      try {
        await apiRequest("activities.update", { siteId, recordId: editingAct.recordId, date, data: updateData });
        setMsg("de-act-msg", "Activity updated successfully.", "success");
        showMessage("Activity updated.", "success");
        clearActivitiesEdit();
        if (L) L.hide();
        await loadEntryLists(siteId);
      } catch (error) {
        setMsg("de-act-msg", "Update failed: " + (error.message || "Unknown"), "error");
      } finally {
        if (L) L.buttonBusy(btn, false);
        if (L) L.hide();
      }
      return;
    }

    const data = {
      tbt: numberOrZero(fd.get("tbt")),
      trainings: numberOrZero(fd.get("trainings")),
      inspections: numberOrZero(fd.get("inspections")),
      audits: numberOrZero(fd.get("audits")),
      drills: numberOrZero(fd.get("drills")),
      remarks
    };

    if (data.tbt + data.trainings + data.inspections + data.audits + data.drills === 0) {
      return setMsg("de-act-msg", "Enter at least one activity count greater than 0.", "error");
    }

    if (data.trainings > 0) {
      const topicId = String(fd.get("topicId") || "").trim();
      const sessions = numberOrZero(fd.get("sessions"));
      const participants = numberOrZero(fd.get("participants"));
      const durationMinutes = numberOrZero(fd.get("durationMinutes"));

      if (!topicId) return setMsg("de-act-msg", "Training Topic is required.", "error");
      if (sessions < 1) return setMsg("de-act-msg", "Sessions must be at least 1.", "error");
      if (participants < 1) return setMsg("de-act-msg", "Participants must be at least 1.", "error");
      if (durationMinutes < 1) return setMsg("de-act-msg", "Duration must be at least 1 minute.", "error");

      data.trainingDetail = { topicId, sessions, participants, durationMinutes };
    }

    setMsg("de-act-msg", "", "");
    if (L) L.show("Saving activities...");
    if (L) L.buttonBusy(btn, true, "Saving...");

    try {
      const result = await apiRequest("activities.saveMulti", { siteId, date, data });
      const hoursText = result.trainingHours ? ` Training: ${result.trainingHours} hrs.` : "";
      setMsg("de-act-msg", "Activities saved." + hoursText, "success");
      showMessage("Activities saved.", "success");

      clearActivitiesEdit();
      if (L) L.hide();
      await loadEntryLists(siteId);
    } catch (error) {
      console.error("activities.saveMulti failed:", error);
      setMsg("de-act-msg", "Save failed: " + (error.message || "Unknown"), "error");
    } finally {
      if (L) L.buttonBusy(btn, false);
      if (L) L.hide();
    }
  }

  /* =====================================================
     5. TAB 3 — COMPLIANCE
  ===================================================== */

  function renderComplianceTab() {
    const c = $("de-tab-content");
    if (!c) return;

    c.innerHTML = `
      <form id="de-comp-form" class="de-form">
        <div id="de-comp-edit-banner" class="de-hint hidden" style="display:flex;justify-content:space-between;align-items:center;gap:10px;">
          <span id="de-comp-edit-text"></span>
          <button type="button" class="btn-small" id="de-comp-cancel-edit">Cancel Edit</button>
        </div>
        <div class="de-form-grid">
          <div class="sm-field"><label>Date *</label>
            <input type="date" name="date" value="${todayISO()}" required></div>
          <div class="sm-field"><label>Observations Closed *</label>
            <input type="number" name="observationsClosed" min="0" value="0" required></div>
          <div class="sm-field de-field-wide"><label>Remarks</label>
            <textarea name="remarks" rows="2" maxlength="1000"></textarea></div>
        </div>
        <p class="de-hint">
          Observations Raised is calculated automatically from Unsafe Acts + Unsafe Conditions in the Daily Log.
        </p>
        <div id="de-comp-msg" class="message"></div>
        <div class="sm-form-actions">
          <button type="submit" class="primary-button" id="de-comp-submit">
            Save Compliance Record
          </button>
        </div>
      </form>
      <div id="de-comp-list-wrap" style="margin-top:20px;"></div>
    `;

    animateTabSwap(c);
    $("de-comp-form").addEventListener("submit", submitCompliance);
    $("de-comp-cancel-edit")?.addEventListener("click", clearComplianceEdit);
    renderComplianceList();
  }

  function clearComplianceEdit() {
    editingCompId = "";
    const form = $("de-comp-form");
    if (form) {
      form.reset();
      const d = form.querySelector('input[name="date"]');
      if (d) d.value = todayISO();
    }
    $("de-comp-edit-banner")?.classList.add("hidden");
    const btn = $("de-comp-submit");
    if (btn) btn.textContent = "Save Compliance Record";
  }

  function renderComplianceList() {
    const wrap = $("de-comp-list-wrap");
    if (!wrap) return;
    if (entryCache.loading) {
      wrap.innerHTML = `<div class="panel"><p style="color:#667085;">Loading compliance records...</p></div>`;
      return;
    }
    if (entryCache.error) {
      wrap.innerHTML = `<div class="panel"><p class="message error">${escapeHTML(entryCache.error)}</p></div>`;
      return;
    }

    const list = filterByMonth(entryCache.compliance || []);
    wrap.innerHTML = `
      <div class="panel">
        <div class="panel-header" style="margin-bottom:10px;flex-wrap:wrap;">
          <div>
            <h3>Compliance Entries (Date-wise)</h3>
            <p>${list.length} record(s)</p>
          </div>
          ${filterControlsHTML("de-comp")}
        </div>
        ${list.length ? `
          <div class="table-container">
            <table>
              <thead>
                <tr>
                  <th>Date</th><th>Observations Closed</th><th>Remarks</th><th>Actions</th>
                </tr>
              </thead>
              <tbody>
                ${list.map(r => {
                  const delKey = "comp:" + r.recordId;
                  return `
                    <tr>
                      <td>${escapeHTML(r.date)}</td>
                      <td>${r.observationsClosed}</td>
                      <td style="max-width:260px;white-space:normal;">${escapeHTML(r.remarks || "—")}</td>
                      <td class="actions-cell">
                        <button type="button" class="btn-small" data-c-edit="${escapeHTML(r.recordId)}">Edit</button>
                        <button type="button" class="btn-small btn-deactivate" data-c-del="${escapeHTML(r.recordId)}">
                          ${confirmDeleteKey === delKey ? "Confirm?" : "Delete"}
                        </button>
                      </td>
                    </tr>
                  `;
                }).join("")}
              </tbody>
            </table>
          </div>
        ` : '<p style="color:#667085;padding:8px 0;">No compliance entries found.</p>'}
      </div>
    `;

    bindFilterControls("de-comp", renderComplianceList);

    wrap.querySelectorAll("[data-c-edit]").forEach(btn => {
      btn.addEventListener("click", () => {
        const rec = (entryCache.compliance || []).find(x => x.recordId === btn.dataset.cEdit);
        const form = $("de-comp-form");
        if (!rec || !form) return;
        editingCompId = rec.recordId;
        form.querySelector('input[name="date"]').value = rec.date;
        form.querySelector('input[name="observationsClosed"]').value = rec.observationsClosed ?? 0;
        form.querySelector('textarea[name="remarks"]').value = rec.remarks || "";

        const banner = $("de-comp-edit-banner");
        const txt = $("de-comp-edit-text");
        if (banner && txt) {
          txt.textContent = `Editing Compliance record (${rec.date})`;
          banner.classList.remove("hidden");
        }
        const sub = $("de-comp-submit");
        if (sub) sub.textContent = "Update Compliance Record";
        setMsg("de-comp-msg", "", "");
        form.scrollIntoView({ behavior: "smooth", block: "start" });
      });
    });

    wrap.querySelectorAll("[data-c-del]").forEach(btn => {
      btn.addEventListener("click", async () => {
        const id = btn.dataset.cDel;
        const key = "comp:" + id;
        if (confirmDeleteKey !== key) {
          confirmDeleteKey = key;
          renderComplianceList();
          return;
        }
        const siteId = currentSiteId();
        if (L) L.show("Deleting compliance record...");
        try {
          await apiRequest("compliance.delete", { siteId, recordId: id });
          confirmDeleteKey = "";
          showMessage("Compliance record deleted.", "success");
          if (editingCompId === id) clearComplianceEdit();
          await loadEntryLists(siteId);
        } catch (err) {
          showMessage("Delete failed: " + (err.message || "Error"), "error");
        } finally {
          if (L) L.hide();
        }
      });
    });
  }

  async function submitCompliance(event) {
    event.preventDefault();
    const form = $("de-comp-form");
    const btn = $("de-comp-submit");
    const siteId = currentSiteId();
    if (!siteId) return setMsg("de-comp-msg", "No site selected.", "error");

    const fd = new FormData(form);
    const date = String(fd.get("date") || "").trim();
    const observationsClosed = numberOrZero(fd.get("observationsClosed"));
    const remarks = String(fd.get("remarks") || "").trim();

    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      return setMsg("de-comp-msg", "Please select a valid date.", "error");
    }

    setMsg("de-comp-msg", "", "");
    if (L) L.show("Saving compliance record...");
    if (L) L.buttonBusy(btn, true, "Saving...");

    try {
      const res = await apiRequest("compliance.save", {
        siteId,
        recordId: editingCompId || undefined,
        date,
        data: { observationsClosed, remarks }
      });
      setMsg("de-comp-msg", res.message || "Compliance record saved successfully.", "success");
      showMessage(res.message || "Compliance record saved.", "success");
      clearComplianceEdit();
      if (L) L.hide();
      await loadEntryLists(siteId);
    } catch (error) {
      console.error("compliance.save failed:", error);
      setMsg("de-comp-msg", "Save failed: " + (error.message || "Unknown"), "error");
    } finally {
      if (L) L.buttonBusy(btn, false);
      if (L) L.hide();
    }
  }

  /* =====================================================
     6. TAB 4 — BULK IMPORT (ADMIN ONLY)
  ===================================================== */

  const BULK_TEMPLATES = {
    daily: {
      filename: "daily_hse_template.csv",
      csv: "Date,Fatality,LTI,MTC,FAC,Near_Miss,Unsafe_Acts,Unsafe_Conditions,Manpower,Working_Hours,Remarks\n2026-10-01,0,0,0,0,1,2,1,45,8,Routine shift"
    },
    activities: {
      filename: "activities_template.csv",
      csv: "Date,Activity_Type,Count,Topic,Sessions,Participants,Duration_Minutes,Remarks\n2026-10-01,Toolbox Talks Conducted,2,,,,,Morning TBT\n2026-10-01,Safety Trainings,1,Work at Height,1,15,60,Harness check"
    },
    compliance: {
      filename: "compliance_template.csv",
      csv: "Date,Observations_Closed,Remarks\n2026-10-01,3,Closed site observations"
    }
  };

  const BULK_HEADER_MAP = {
    date: "date", siteid: "siteId", fatality: "Fatality", lti: "LTI", mtc: "MTC", fac: "FAC",
    nearmiss: "Near_Miss", unsafeacts: "Unsafe_Acts", unsafeconditions: "Unsafe_Conditions",
    manpower: "Manpower", workinghours: "Working_Hours", remarks: "Remarks",
    activitytype: "activityType", count: "count", topic: "topicName", topicname: "topicName",
    sessions: "sessions", participants: "participants", durationminutes: "durationMinutes",
    duration: "durationMinutes", traininghours: "trainingHours",
    observationsclosed: "observationsClosed", obsclosed: "observationsClosed"
  };

  const BULK_MONTHS = {
    jan: "01", feb: "02", mar: "03", apr: "04", may: "05", jun: "06",
    jul: "07", aug: "08", sep: "09", oct: "10", nov: "11", dec: "12"
  };

  function isValidISODate(iso) {
    const m = String(iso || "").match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!m) return false;
    const y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
    const dt = new Date(y, mo - 1, d);
    return dt.getFullYear() === y && dt.getMonth() === mo - 1 && dt.getDate() === d;
  }

  function normalizeBulkDate(raw) {
    const t = String(raw || "").trim().split(/[T\s]/)[0];
    const pad = (n) => String(Number(n)).padStart(2, "0");

    let m = t.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);
    if (m) return `${m[1]}-${pad(m[2])}-${pad(m[3])}`;

    m = t.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{2}|\d{4})$/);
    if (m) {
      const a = Number(m[1]), b = Number(m[2]);
      const y = m[3].length === 2 ? String(2000 + Number(m[3])) : m[3];
      if (b > 12 && a >= 1 && a <= 12) return `${y}-${pad(a)}-${pad(b)}`;
      return `${y}-${pad(b)}-${pad(a)}`;
    }

    m = String(raw || "").trim().match(/^(\d{1,2})[-/\s]([A-Za-z]{3,9})[-/\s,](\d{2}|\d{4})$/);
    if (m) {
      const mo = BULK_MONTHS[m[2].slice(0, 3).toLowerCase()];
      const y = m[3].length === 2 ? String(2000 + Number(m[3])) : m[3];
      if (mo) return `${y}-${mo}-${pad(m[1])}`;
    }

    return t;
  }

  function splitDelimitedLine(line, delim) {
    if (delim === "\t") return line.split("\t").map(v => v.trim());
    const out = [];
    let cur = "", inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') { cur += '"'; i++; }
        else inQuotes = !inQuotes;
      } else if (ch === "," && !inQuotes) {
        out.push(cur.trim());
        cur = "";
      } else {
        cur += ch;
      }
    }
    out.push(cur.trim());
    return out;
  }

  function parseBulkText(rawText) {
    const lines = String(rawText || "").replace(/\r\n/g, "\n").replace(/\r/g, "\n")
      .split("\n").map(l => l.trim()).filter(Boolean);
    if (lines.length < 2) return { rows: [], headers: [], error: "Paste at least 1 header row and 1 data row." };

    const delim = lines[0].includes("\t") ? "\t" : ",";
    const rawHeaders = splitDelimitedLine(lines[0], delim);
    const mappedHeaders = rawHeaders.map(h => BULK_HEADER_MAP[h.toLowerCase().replace(/[^a-z0-9]/g, "")] || "");

    if (!mappedHeaders.includes("date")) {
      return { rows: [], headers: rawHeaders, error: 'Missing "Date" column in first row.' };
    }

    const rows = [];
    for (let i = 1; i < lines.length; i++) {
      const cells = splitDelimitedLine(lines[i], delim);
      if (cells.every(c => c === "")) continue;
      const obj = {};
      mappedHeaders.forEach((key, idx) => {
        if (!key) return;
        const val = cells[idx] ?? "";
        obj[key] = key === "date" ? normalizeBulkDate(val) : val;
      });
      if (!isValidISODate(obj.date)) {
        return {
          rows: [],
          headers: rawHeaders,
          error: `Row ${rows.length + 1}: Invalid Date "${obj.date || ""}"`
        };
      }
      rows.push(obj);
    }
    return { rows, headers: rawHeaders, error: "" };
  }

  function renderBulkTab() {
    const c = $("de-tab-content");
    if (!c) return;

    c.innerHTML = `
      <div class="de-form">
        <div class="de-form-grid">
          <div class="sm-field">
            <label for="de-bulk-type">Import Data Type *</label>
            <select id="de-bulk-type">
              <option value="daily">Daily HSE (Daily_Log)</option>
              <option value="activities">Activities (Activities_Log)</option>
              <option value="compliance">Compliance (Compliance_Log)</option>
            </select>
          </div>
          <div class="sm-field">
            <label for="de-bulk-file">Upload CSV File (Optional)</label>
            <input type="file" id="de-bulk-file" accept=".csv,text/csv,text/plain">
          </div>
        </div>

        <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;">
          <button type="button" class="btn-small" id="de-bulk-sample">Download Sample CSV Template</button>
          <label id="de-bulk-dup-wrap" style="display:flex;align-items:center;gap:6px;font-size:13px;color:#344054;cursor:pointer;">
            <input type="checkbox" id="de-bulk-overwrite"> Overwrite existing Daily HSE dates if already saved
          </label>
        </div>

        <p class="de-hint">
          Excel ya Google Sheet se header row samet rows copy karke niche paste karein, ya CSV file upload karein.
          (Optional <code>Site_ID</code> column na ho to data selected site <strong>${escapeHTML(currentSiteId())}</strong> me save hoga.)
        </p>

        <div class="sm-field">
          <label for="de-bulk-text">Paste Excel / CSV Data *</label>
          <textarea id="de-bulk-text" rows="7" placeholder="Date,Fatality,LTI,..."></textarea>
        </div>

        <div id="de-bulk-preview"></div>
        <div id="de-bulk-msg" class="message"></div>

        <div class="sm-form-actions">
          <button type="button" class="primary-button" id="de-bulk-submit" style="width:auto;min-width:170px;margin-top:0;">
            Import Rows
          </button>
        </div>
      </div>
    `;

    animateTabSwap(c);

    let parsedState = { rows: [], error: "" };

    const updatePreview = () => {
      const raw = $("de-bulk-text")?.value || "";
      const prevEl = $("de-bulk-preview");
      if (!raw.trim()) {
        parsedState = { rows: [], error: "" };
        if (prevEl) prevEl.innerHTML = "";
        return;
      }
      parsedState = parseBulkText(raw);
      if (parsedState.error) {
        if (prevEl) prevEl.innerHTML = `<p class="message error">${escapeHTML(parsedState.error)}</p>`;
        return;
      }
      const sample = parsedState.rows.slice(0, 5);
      const keys = Object.keys(sample[0] || {});
      if (prevEl) {
        prevEl.innerHTML = `
          <div class="de-calc-preview" style="margin-bottom:8px;">
            <strong>Ready to import:</strong> ${parsedState.rows.length} row(s)
            <small>(Showing first ${sample.length})</small>
          </div>
          <div class="table-container">
            <table>
              <thead><tr>${keys.map(k => `<th>${escapeHTML(k)}</th>`).join("")}</tr></thead>
              <tbody>${sample.map(r => `<tr>${keys.map(k => `<td>${escapeHTML(r[k] ?? "")}</td>`).join("")}</tr>`).join("")}</tbody>
            </table>
          </div>
        `;
      }
    };

    $("de-bulk-type")?.addEventListener("change", (e) => {
      const dupWrap = $("de-bulk-dup-wrap");
      if (dupWrap) dupWrap.style.display = e.target.value === "daily" ? "flex" : "none";
    });

    $("de-bulk-sample")?.addEventListener("click", () => {
      const t = BULK_TEMPLATES[$("de-bulk-type")?.value || "daily"];
      const blob = new Blob([t.csv], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = t.filename;
      a.click();
      URL.revokeObjectURL(url);
    });

    $("de-bulk-file")?.addEventListener("change", (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        if ($("de-bulk-text")) $("de-bulk-text").value = String(reader.result || "");
        updatePreview();
      };
      reader.readAsText(file);
    });

    $("de-bulk-text")?.addEventListener("input", updatePreview);

    $("de-bulk-submit")?.addEventListener("click", async () => {
      updatePreview();
      if (parsedState.error) return setMsg("de-bulk-msg", parsedState.error, "error");
      if (!parsedState.rows.length) return setMsg("de-bulk-msg", "Please paste or upload CSV data first.", "error");

      const siteId = currentSiteId();
      const importType = $("de-bulk-type")?.value || "daily";
      const duplicateMode = $("de-bulk-overwrite")?.checked ? "overwrite" : "skip";
      const btn = $("de-bulk-submit");

      setMsg("de-bulk-msg", "", "");
      if (L) L.show(`Importing ${parsedState.rows.length} row(s)...`);
      if (L) L.buttonBusy(btn, true, "Importing...");

      try {
        let totalIns = 0, totalUpd = 0, totalSkip = 0;
        const CHUNK = 400;
        for (let i = 0; i < parsedState.rows.length; i += CHUNK) {
          const batch = parsedState.rows.slice(i, i + CHUNK);
          const res = await apiRequest("dataEntry.bulkImport", {
            siteId, importType, duplicateMode, rows: batch
          });
          totalIns += res.inserted || 0;
          totalUpd += res.updated || 0;
          totalSkip += res.skipped || 0;
        }
        const summary = `Imported ${totalIns} new, updated ${totalUpd}, skipped ${totalSkip}.`;
        setMsg("de-bulk-msg", summary, "success");
        showMessage(summary, "success");
        if ($("de-bulk-text")) $("de-bulk-text").value = "";
        if ($("de-bulk-file")) $("de-bulk-file").value = "";
        updatePreview();
        await loadEntryLists(siteId);
      } catch (err) {
        console.error("dataEntry.bulkImport failed:", err);
        setMsg("de-bulk-msg", "Import failed: " + (err.message || "Error"), "error");
      } finally {
        if (L) L.buttonBusy(btn, false);
        if (L) L.hide();
      }
    });
  }

  return { render: renderShell };
}

window.__hseDailyEntry = deModule;
