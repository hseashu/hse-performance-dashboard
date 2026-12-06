/****************************************************
 * HSE PERFORMANCE DASHBOARD
 * Monthly Activity Module (Frontend)
 * Version: 1.0.0
 *
 * Fields (strictly 3):
 *   1. Date (required)
 *   2. Activity Description (required)
 *   3. Remarks (optional)
 *
 * Features:
 *   - Admin & Site User support (site-isolated)
 *   - CSV / XLSX upload with strict validation & duplicate check
 *   - Manual entry form (Add & Edit)
 *   - Month-wise table (current month or last available month fallback)
 *   - Functional Edit (✏️) & Delete (🗑️) with confirmation
 ****************************************************/

function maModule() {
  const H = window.__hse;
  if (!H) {
    console.error("HSE runtime not initialized");
    return;
  }

  const { apiRequest, state, $, escapeHTML, showMessage } = H;
  const L = window.__hseLoader;

  let activeMonth = "";
  let currentServerMonth = "";
  let fallbackUsed = false;
  let availableMonths = [];
  let activities = [];

  let editingRecordId = "";
  let confirmDeleteId = "";

  let pendingFile = null; // { fileName, fileBase64, validCount, preview }

  /* =====================================================
     1. HELPERS
  ===================================================== */

  function isAdmin() {
    return (state.profile?.role || "").toLowerCase() === "admin";
  }

  function todayISO() {
    const now = new Date();
    const tz = now.toLocaleString("en-US", { timeZone: "Asia/Kolkata" });
    const d = new Date(tz);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  }

  function currentMonthISO() {
    return todayISO().slice(0, 7);
  }

  function activeSiteId() {
    if (isAdmin()) {
      return state.selectedSite || (state.sites[0]?.siteId || state.sites[0]?.Site_ID || "");
    }
    return state.profile?.siteId || "";
  }

  function activeSiteName(siteId) {
    const found = (state.sites || []).find(s => (s.siteId || s.Site_ID || s.id) === siteId);
    return found ? (found.siteName || found.Site_Name || found.name || siteId) : siteId;
  }

  function formatDisplayDate(iso) {
    const m = String(iso || "").match(/^(\d{4})-(\d{2})-(\d{2})$/);
    return m ? `${m[3]}-${m[2]}-${m[1]}` : (iso || "");
  }

  function setMsg(id, text, type) {
    const el = $(id);
    if (!el) return;
    el.textContent = text || "";
    el.className = "message " + (type || "");
  }

  function renderContainer(html) {
    const container = $("other-page-content");
    if (!container) return;
    const ph = container.closest(".page-placeholder");
    if (ph) ph.classList.remove("page-placeholder");
    container.innerHTML = html;
  }

  /* =====================================================
     2. SHELL & LAYOUT
  ===================================================== */

  function renderShell() {
    const siteId = activeSiteId();
    if (!siteId) {
      renderContainer(
        '<p class="message error">No site assigned or selected. Please select an active project site.</p>'
      );
      return;
    }

    if (isAdmin() && !state.selectedSite) state.selectedSite = siteId;

    editingRecordId = "";
    confirmDeleteId = "";
    pendingFile = null;
    activeMonth = "";

    const siteControlHTML = isAdmin()
      ? `<select id="ma-site-select" style="min-width:210px;padding:7px 10px;border:1px solid #cfd9e5;border-radius:8px;font-size:13px;font-weight:600;color:#10243a;background:#fff;">
          ${(state.sites || []).map(s => {
            const id = s.siteId || s.Site_ID || s.id || "";
            const name = s.siteName || s.Site_Name || s.name || id;
            return `<option value="${escapeHTML(id)}" ${id === siteId ? "selected" : ""}>${escapeHTML(name)}</option>`;
          }).join("")}
        </select>`
      : `<strong>${escapeHTML(activeSiteName(siteId))} (${escapeHTML(siteId)})</strong>`;

    renderContainer(`
      <div class="site-mgmt-header">
        <div>
          <h3>Monthly Activity Plan</h3>
          <p>Site: ${siteControlHTML}</p>
        </div>
      </div>

      <!-- SECTION A: CSV / XLSX UPLOAD -->
      <div class="panel" style="margin-bottom:18px;">
        <div class="panel-header" style="margin-bottom:12px;flex-wrap:wrap;">
          <div>
            <h3>Upload Monthly Activity Plan (CSV / XLSX)</h3>
            <p>Template columns strictly: <strong>Date</strong>, <strong>Activity Description</strong>, <strong>Remarks</strong></p>
          </div>
          <button type="button" class="btn-small" id="ma-download-template">Download CSV Template</button>
        </div>

        <div class="sm-form">
          <div class="sm-form-grid">
            <div class="sm-field">
              <label for="ma-upload-month">Target Month *</label>
              <input type="month" id="ma-upload-month" value="${currentMonthISO()}">
            </div>
            <div class="sm-field">
              <label for="ma-upload-file">Select .csv or .xlsx File *</label>
              <input type="file" id="ma-upload-file" accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet">
            </div>
          </div>

          <label style="display:flex;align-items:center;gap:8px;font-size:13px;color:#344054;cursor:pointer;">
            <input type="checkbox" id="ma-restrict-month" checked>
            Validate that all uploaded dates belong to the selected Target Month
          </label>

          <div id="ma-upload-preview"></div>
          <div id="ma-upload-msg" class="message"></div>

          <div class="sm-form-actions">
            <button type="button" class="btn-small" id="ma-clear-upload">Clear File</button>
            <button type="button" class="primary-button" id="ma-upload-submit" style="width:auto;min-width:190px;margin-top:0;" disabled>
              Upload Validated Plan
            </button>
          </div>
        </div>
      </div>

      <!-- SECTION B: MANUAL ENTRY / EDIT FORM -->
      <div class="panel" style="margin-bottom:18px;">
        <div class="panel-header" style="margin-bottom:12px;">
          <div>
            <h3 id="ma-form-title">Add Activity Manually</h3>
            <p id="ma-form-subtitle">Enter Date, Activity Description, and optional Remarks</p>
          </div>
        </div>

        <form id="ma-manual-form" class="sm-form">
          <div class="sm-form-grid">
            <div class="sm-field">
              <label for="ma-date">Date *</label>
              <input type="date" id="ma-date" value="${todayISO()}" required>
            </div>
            <div class="sm-field" style="grid-column: span 2;">
              <label for="ma-desc">Activity Description *</label>
              <input type="text" id="ma-desc" maxlength="500" placeholder="e.g. Monthly Fire Extinguisher Inspection" required>
            </div>
            <div class="sm-field de-field-wide">
              <label for="ma-remarks">Remarks (Optional)</label>
              <textarea id="ma-remarks" rows="2" maxlength="1000" placeholder="Optional notes..."></textarea>
            </div>
          </div>

          <div id="ma-manual-msg" class="message"></div>

          <div class="sm-form-actions">
            <button type="button" class="btn-small hidden" id="ma-cancel-edit">Cancel Edit</button>
            <button type="submit" class="primary-button" id="ma-manual-submit" style="width:auto;min-width:170px;margin-top:0;">
              Save Activity
            </button>
          </div>
        </form>
      </div>

      <!-- SECTION C: MONTHLY ACTIVITY TABLE -->
      <div class="panel">
        <div class="panel-header" style="margin-bottom:12px;flex-wrap:wrap;">
          <div>
            <h3>Monthly Activity Schedule</h3>
            <p id="ma-table-subtitle">Loading activities...</p>
          </div>
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
            <label for="ma-month-select" style="font-size:12px;font-weight:600;color:#475467;">Month:</label>
            <input type="month" id="ma-month-select" value="${currentMonthISO()}"
              style="padding:6px 10px;border:1px solid #cfd9e5;border-radius:8px;font-size:13px;">
            <button type="button" class="btn-small" id="ma-reload-btn">Reload</button>
          </div>
        </div>
        <div id="ma-month-chips" style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:10px;"></div>
        <div id="ma-table-wrap"></div>
      </div>
    `);

    bindEvents();
    loadActivities(false);
  }

  /* =====================================================
     3. EVENTS
  ===================================================== */

  function bindEvents() {
    $("ma-site-select")?.addEventListener("change", (e) => {
      state.selectedSite = e.target.value;
      const topSel = $("site-selector");
      if (topSel) topSel.value = state.selectedSite;
      resetManualForm();
      clearUploadState();
      activeMonth = "";
      loadActivities(false);
    });

    $("ma-download-template")?.addEventListener("click", downloadTemplate);
    $("ma-upload-file")?.addEventListener("change", handleFileSelect);
    $("ma-upload-month")?.addEventListener("change", revalidatePendingFile);
    $("ma-restrict-month")?.addEventListener("change", revalidatePendingFile);
    $("ma-clear-upload")?.addEventListener("click", clearUploadState);
    $("ma-upload-submit")?.addEventListener("click", submitUpload);

    $("ma-manual-form")?.addEventListener("submit", submitManualForm);
    $("ma-cancel-edit")?.addEventListener("click", resetManualForm);

    $("ma-month-select")?.addEventListener("change", (e) => {
      activeMonth = e.target.value || currentMonthISO();
      confirmDeleteId = "";
      loadActivities(true);
    });

    $("ma-reload-btn")?.addEventListener("click", () => loadActivities(Boolean(activeMonth)));
  }

  function downloadTemplate() {
    const csv = [
      "Date,Activity Description,Remarks",
      `${todayISO()},Monthly Fire Extinguisher Inspection,Check all zones`,
      `${todayISO()},Electrical Safety Audit,Panel room & DBs`
    ].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "monthly_activity_template.csv";
    a.click();
    URL.revokeObjectURL(url);
  }

  /* =====================================================
     4. CSV / XLSX VALIDATION & UPLOAD
  ===================================================== */

  function clearUploadState() {
    pendingFile = null;
    if ($("ma-upload-file")) $("ma-upload-file").value = "";
    if ($("ma-upload-preview")) $("ma-upload-preview").innerHTML = "";
    if ($("ma-upload-submit")) $("ma-upload-submit").disabled = true;
    setMsg("ma-upload-msg", "", "");
  }

  function handleFileSelect(e) {
    const file = e.target.files?.[0];
    if (!file) {
      clearUploadState();
      return;
    }

    const lower = file.name.toLowerCase();
    if (!lower.endsWith(".csv") && !lower.endsWith(".xlsx")) {
      setMsg("ma-upload-msg", "Only .csv and .xlsx files are supported.", "error");
      e.target.value = "";
      return;
    }

    if (file.size > 2800000) {
      setMsg("ma-upload-msg", "File size must be 2.8 MB or smaller.", "error");
      e.target.value = "";
      return;
    }

    const reader = new FileReader();
    reader.onload = async () => {
      const res = String(reader.result || "");
      const comma = res.indexOf(",");
      pendingFile = {
        fileName: file.name,
        fileBase64: comma >= 0 ? res.slice(comma + 1) : res,
        validCount: 0,
        preview: []
      };
      await revalidatePendingFile();
    };
    reader.readAsDataURL(file);
  }

  async function revalidatePendingFile() {
    if (!pendingFile) return;
    const siteId = activeSiteId();
    const restrict = $("ma-restrict-month")?.checked;
    const month = restrict ? ($("ma-upload-month")?.value || "").trim() : "";
    const prevEl = $("ma-upload-preview");
    const submitBtn = $("ma-upload-submit");

    if (restrict && !/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) {
      setMsg("ma-upload-msg", "Please select a valid Target Month.", "error");
      if (submitBtn) submitBtn.disabled = true;
      return;
    }

    setMsg("ma-upload-msg", "Validating file...", "");
    if (prevEl) prevEl.innerHTML = "";
    if (submitBtn) submitBtn.disabled = true;

    try {
      const res = await apiRequest("monthlyActivity.import", {
        siteId,
        month,
        fileName: pendingFile.fileName,
        fileBase64: pendingFile.fileBase64,
        dryRun: true
      });

      pendingFile.validCount = res.validCount || 0;
      pendingFile.preview = Array.isArray(res.preview) ? res.preview : [];

      setMsg("ma-upload-msg", res.message || `${pendingFile.validCount} row(s) validated.`, "success");
      if (submitBtn) submitBtn.disabled = pendingFile.validCount < 1;

      if (prevEl && pendingFile.preview.length) {
        prevEl.innerHTML = `
          <div class="de-calc-preview" style="margin-bottom:8px;">
            <strong>Validated Preview:</strong> ${pendingFile.validCount} row(s) ready
            <small>(Showing first ${pendingFile.preview.length})</small>
          </div>
          <div class="table-container">
            <table>
              <thead><tr><th>Date</th><th>Activity Description</th><th>Remarks</th></tr></thead>
              <tbody>
                ${pendingFile.preview.map(p => `
                  <tr>
                    <td>${escapeHTML(formatDisplayDate(p.date))}</td>
                    <td>${escapeHTML(p.activityDescription)}</td>
                    <td>${escapeHTML(p.remarks || "—")}</td>
                  </tr>
                `).join("")}
              </tbody>
            </table>
          </div>
        `;
      }
    } catch (err) {
      console.error("monthlyActivity validation failed:", err);
      setMsg("ma-upload-msg", "Validation failed: " + (err.message || "Invalid file"), "error");
      if (submitBtn) submitBtn.disabled = true;
    }
  }

  async function submitUpload() {
    if (!pendingFile) return;
    const siteId = activeSiteId();
    const restrict = $("ma-restrict-month")?.checked;
    const month = restrict ? ($("ma-upload-month")?.value || "").trim() : "";
    const btn = $("ma-upload-submit");

    setMsg("ma-upload-msg", "", "");
    if (L) L.show(`Uploading ${pendingFile.validCount} activity record(s)...`);
    if (L) L.buttonBusy(btn, true, "Uploading...");

    try {
      const res = await apiRequest("monthlyActivity.import", {
        siteId,
        month,
        fileName: pendingFile.fileName,
        fileBase64: pendingFile.fileBase64,
        dryRun: false
      });

      const firstDate = pendingFile.preview[0]?.date || "";
      const jumpMonth = month || (firstDate ? firstDate.slice(0, 7) : activeMonth);
      clearUploadState();
      setMsg("ma-upload-msg", res.message || "Monthly activities uploaded.", "success");
      showMessage(res.message || "Monthly activities uploaded.", "success");

      if (jumpMonth) activeMonth = jumpMonth;
      if (L) L.hide();
      await loadActivities(Boolean(activeMonth));
    } catch (err) {
      console.error("monthlyActivity.import failed:", err);
      setMsg("ma-upload-msg", "Upload failed: " + (err.message || "Error"), "error");
    } finally {
      if (L) L.buttonBusy(btn, false);
      if (L) L.hide();
    }
  }

  /* =====================================================
     5. MANUAL FORM (ADD / EDIT)
  ===================================================== */

  function resetManualForm() {
    editingRecordId = "";
    const form = $("ma-manual-form");
    if (form) form.reset();
    if ($("ma-date")) $("ma-date").value = todayISO();
    if ($("ma-form-title")) $("ma-form-title").textContent = "Add Activity Manually";
    if ($("ma-form-subtitle")) $("ma-form-subtitle").textContent = "Enter Date, Activity Description, and optional Remarks";
    if ($("ma-manual-submit")) $("ma-manual-submit").textContent = "Save Activity";
    $("ma-cancel-edit")?.classList.add("hidden");
    setMsg("ma-manual-msg", "", "");
  }

  function startEdit(rec) {
    editingRecordId = rec.recordId;
    if ($("ma-date")) $("ma-date").value = rec.date || todayISO();
    if ($("ma-desc")) $("ma-desc").value = rec.activityDescription || "";
    if ($("ma-remarks")) $("ma-remarks").value = rec.remarks || "";

    if ($("ma-form-title")) $("ma-form-title").textContent = "Edit Monthly Activity";
    if ($("ma-form-subtitle")) $("ma-form-subtitle").textContent = `Editing record dated ${formatDisplayDate(rec.date)}`;
    if ($("ma-manual-submit")) $("ma-manual-submit").textContent = "Update Activity";
    $("ma-cancel-edit")?.classList.remove("hidden");
    setMsg("ma-manual-msg", "", "");
    $("ma-manual-form")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  async function submitManualForm(e) {
    e.preventDefault();
    const siteId = activeSiteId();
    const date = ($("ma-date")?.value || "").trim();
    const activityDescription = ($("ma-desc")?.value || "").trim();
    const remarks = ($("ma-remarks")?.value || "").trim();

    if (!siteId) return setMsg("ma-manual-msg", "No site selected.", "error");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return setMsg("ma-manual-msg", "Please enter a valid date.", "error");
    if (!activityDescription) return setMsg("ma-manual-msg", "Activity Description is required.", "error");

    const btn = $("ma-manual-submit");
    const isEdit = Boolean(editingRecordId);
    setMsg("ma-manual-msg", "", "");
    if (L) L.show(isEdit ? "Updating activity..." : "Saving activity...");
    if (L) L.buttonBusy(btn, true, isEdit ? "Updating..." : "Saving...");

    try {
      const action = isEdit ? "monthlyActivity.update" : "monthlyActivity.save";
      const payload = {
        siteId,
        recordId: editingRecordId || undefined,
        data: { date, activityDescription, remarks }
      };
      const res = await apiRequest(action, payload);
      showMessage(res.message || "Activity saved.", "success");

      activeMonth = date.slice(0, 7);
      resetManualForm();
      setMsg("ma-manual-msg", res.message || "Activity saved.", "success");
      if (L) L.hide();
      await loadActivities(true);
    } catch (err) {
      console.error("Manual activity save failed:", err);
      setMsg("ma-manual-msg", "Save failed: " + (err.message || "Error"), "error");
    } finally {
      if (L) L.buttonBusy(btn, false);
      if (L) L.hide();
    }
  }

  /* =====================================================
     6. TABLE LIST, MONTH FALLBACK & DELETE
  ===================================================== */

  async function loadActivities(explicitMonth) {
    const siteId = activeSiteId();
    const wrap = $("ma-table-wrap");
    const sub = $("ma-table-subtitle");
    if (!siteId) return;

    if (wrap) wrap.innerHTML = '<p style="color:#667085;padding:10px 0;">Loading monthly activities...</p>';
    if (sub) sub.textContent = "Loading...";

    try {
      const payload = { siteId };
      if (explicitMonth && activeMonth) payload.month = activeMonth;

      const res = await apiRequest("monthlyActivity.list", payload);
      currentServerMonth = res.currentMonth || currentMonthISO();
      activeMonth = res.displayMonth || currentServerMonth;
      fallbackUsed = Boolean(res.fallbackUsed);
      availableMonths = Array.isArray(res.availableMonths) ? res.availableMonths : [];
      activities = Array.isArray(res.activities) ? res.activities : [];

      if ($("ma-month-select")) $("ma-month-select").value = activeMonth;
      renderMonthChips();
      renderTable();
    } catch (err) {
      console.error("monthlyActivity.list failed:", err);
      if (wrap) wrap.innerHTML = `<p class="message error">Failed to load activities: ${escapeHTML(err.message || "Error")}</p>`;
      if (sub) sub.textContent = "Error loading schedule";
    }
  }

  function renderMonthChips() {
    const chipsEl = $("ma-month-chips");
    if (!chipsEl) return;
    if (!availableMonths.length) {
      chipsEl.innerHTML = "";
      return;
    }
    chipsEl.innerHTML = availableMonths.slice(0, 8).map(m => `
      <button type="button" class="btn-small" data-ma-chip="${escapeHTML(m)}"
        style="${m === activeMonth ? "background:#0e5aa7;color:#fff;border-color:#0e5aa7;" : ""}">
        ${escapeHTML(m)}
      </button>
    `).join("");

    chipsEl.querySelectorAll("[data-ma-chip]").forEach(btn => {
      btn.addEventListener("click", () => {
        activeMonth = btn.dataset.maChip;
        confirmDeleteId = "";
        if ($("ma-month-select")) $("ma-month-select").value = activeMonth;
        loadActivities(true);
      });
    });
  }

  function renderTable() {
    const wrap = $("ma-table-wrap");
    const sub = $("ma-table-subtitle");
    if (!wrap) return;

    if (sub) {
      sub.textContent = fallbackUsed
        ? `${activities.length} record(s) — Showing last available month (${activeMonth}); no entries in ${currentServerMonth}`
        : `${activities.length} record(s) for ${activeMonth}`;
    }

    if (!activities.length) {
      wrap.innerHTML = `<p style="color:#667085;padding:10px 0;">No monthly activities found for ${escapeHTML(activeMonth)}.</p>`;
      return;
    }

    wrap.innerHTML = `
      <div class="table-container">
        <table>
          <thead>
            <tr>
              <th>Date</th>
              <th>Activity Description</th>
              <th>Remarks</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            ${activities.map(r => {
              const isConfirming = confirmDeleteId === r.recordId;
              return `
                <tr>
                  <td style="white-space:nowrap;">${escapeHTML(formatDisplayDate(r.date))}</td>
                  <td style="white-space:normal;">${escapeHTML(r.activityDescription)}</td>
                  <td style="white-space:normal;">${escapeHTML(r.remarks || "—")}</td>
                  <td class="actions-cell">
                    <button type="button" class="btn-small" data-ma-edit="${escapeHTML(r.recordId)}" title="Edit activity" aria-label="Edit activity">✏️</button>
                    ${isConfirming
                      ? `<button type="button" class="btn-small btn-deactivate" data-ma-del-confirm="${escapeHTML(r.recordId)}">Confirm Delete</button>
                         <button type="button" class="btn-small" data-ma-del-cancel>Cancel</button>`
                      : `<button type="button" class="btn-small btn-deactivate" data-ma-del="${escapeHTML(r.recordId)}" title="Delete activity" aria-label="Delete activity">🗑️</button>`
                    }
                  </td>
                </tr>
              `;
            }).join("")}
          </tbody>
        </table>
      </div>
    `;

    wrap.querySelectorAll("[data-ma-edit]").forEach(btn => {
      btn.addEventListener("click", () => {
        const rec = activities.find(a => a.recordId === btn.dataset.maEdit);
        if (rec) startEdit(rec);
      });
    });

    wrap.querySelectorAll("[data-ma-del]").forEach(btn => {
      btn.addEventListener("click", () => {
        confirmDeleteId = btn.dataset.maDel;
        renderTable();
      });
    });

    wrap.querySelectorAll("[data-ma-del-cancel]").forEach(btn => {
      btn.addEventListener("click", () => {
        confirmDeleteId = "";
        renderTable();
      });
    });

    wrap.querySelectorAll("[data-ma-del-confirm]").forEach(btn => {
      btn.addEventListener("click", () => deleteActivity(btn.dataset.maDelConfirm));
    });
  }

  async function deleteActivity(recordId) {
    const siteId = activeSiteId();
    if (!siteId || !recordId) return;

    if (L) L.show("Deleting activity...");
    try {
      const res = await apiRequest("monthlyActivity.delete", { siteId, recordId });
      showMessage(res.message || "Activity deleted.", "success");
      confirmDeleteId = "";
      if (editingRecordId === recordId) resetManualForm();
      if (L) L.hide();
      await loadActivities(Boolean(activeMonth));
    } catch (err) {
      console.error("monthlyActivity.delete failed:", err);
      showMessage("Delete failed: " + (err.message || "Error"), "error");
    } finally {
      if (L) L.hide();
    }
  }

  return { render: renderShell };
}

window.__hseMonthlyActivity = maModule;
