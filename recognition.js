/****************************************************
 * HSE PERFORMANCE DASHBOARD
 * Safety Recognition Module (Admin Only)
 * Version: 1.0.0
 ****************************************************/

function recognitionModule() {
  const H = window.__hse;
  if (!H) {
    console.error("HSE runtime not initialized");
    return;
  }

  const { apiRequest, state, $, escapeHTML, showMessage } = H;
  const L = window.__hseLoader;

  let records = [];
  let editingId = "";
  let pendingPhotoBase64 = "";
  let pendingPhotoMime = "";
  let removeExistingPhoto = false;
  let existingPhotoUrl = "";
  let confirmDeleteId = "";

  function isAdmin() {
    return (state.profile?.role || "").toLowerCase() === "admin";
  }

  function currentMonthISO() {
    const now = new Date();
    const tz = now.toLocaleString("en-US", { timeZone: "Asia/Kolkata" });
    const d = new Date(tz);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
  }

  function activeSiteId() {
    return state.selectedSite || (state.sites[0]?.siteId || state.sites[0]?.Site_ID || "");
  }

  function firstLetter(name) {
    const ch = String(name || "").trim().charAt(0).toUpperCase();
    return /^[A-Z0-9]$/.test(ch) ? ch : "?";
  }

  function setMsg(text, type) {
    const el = $("rec-msg");
    if (!el) return;
    el.textContent = text || "";
    el.className = "message " + (type || "");
  }

  function renderAvatarHTML(photoUrl, name, sizePx) {
    const s = sizePx || 52;
    if (photoUrl) {
      return `<img src="${escapeHTML(photoUrl)}" alt="${escapeHTML(name)}" style="width:${s}px;height:${s}px;border-radius:10px;object-fit:cover;border:1px solid #d6e6f6;background:#fff;">`;
    }
    return `<div style="width:${s}px;height:${s}px;border-radius:10px;display:flex;align-items:center;justify-content:center;background:#12345a;color:#fff;font-weight:800;font-size:${Math.round(s * 0.45)}px;flex-shrink:0;">${escapeHTML(firstLetter(name))}</div>`;
  }

  function updatePreview() {
    const box = $("rec-photo-preview");
    const nameInput = $("rec-name");
    const removeBtn = $("rec-remove-photo");
    if (!box) return;

    const previewName = nameInput ? nameInput.value : "A";
    let src = "";
    if (pendingPhotoBase64 && pendingPhotoMime) {
      src = `data:${pendingPhotoMime};base64,${pendingPhotoBase64}`;
    } else if (!removeExistingPhoto && existingPhotoUrl) {
      src = existingPhotoUrl;
    }

    box.innerHTML = renderAvatarHTML(src, previewName, 64);
    if (removeBtn) {
      removeBtn.classList.toggle("hidden", !src);
    }
  }

  function resetForm() {
    editingId = "";
    pendingPhotoBase64 = "";
    pendingPhotoMime = "";
    removeExistingPhoto = false;
    existingPhotoUrl = "";
    confirmDeleteId = "";

    const form = $("rec-form");
    if (form) form.reset();
    const monthEl = $("rec-month");
    if (monthEl) monthEl.value = currentMonthISO();
    const titleEl = $("rec-form-title");
    if (titleEl) titleEl.textContent = "Add Safety Recognition";
    const submitEl = $("rec-submit-btn");
    if (submitEl) submitEl.textContent = "Save Recognition";
    const cancelEl = $("rec-cancel-edit");
    if (cancelEl) cancelEl.classList.add("hidden");

    setMsg("", "");
    updatePreview();
  }

  function render() {
    const container = $("other-page-content");
    if (!container) return;
    const ph = container.closest(".page-placeholder");
    if (ph) ph.classList.remove("page-placeholder");

    if (!isAdmin()) {
      container.innerHTML = '<p class="message error">Access denied. Admin only.</p>';
      return;
    }

    const siteId = activeSiteId();
    if (siteId && !state.selectedSite) state.selectedSite = siteId;

    const siteOptions = (state.sites || []).map(s => {
      const id = s.siteId || s.Site_ID || s.id || "";
      const name = s.siteName || s.Site_Name || s.name || id;
      return `<option value="${escapeHTML(id)}" ${id === siteId ? "selected" : ""}>${escapeHTML(name)}</option>`;
    }).join("");

    container.innerHTML = `
      <div class="site-mgmt-header">
        <div>
          <h3>Safety Recognition</h3>
          <p>Up to 3 active performers per month per site. Older months' Drive photos auto-clean when a newer month is saved.</p>
        </div>
        <div class="sm-field" style="min-width:210px;">
          <label for="rec-site-select">Project Site</label>
          <select id="rec-site-select">${siteOptions || '<option value="">No sites</option>'}</select>
        </div>
      </div>

      <div class="panel" style="margin-bottom:18px;">
        <h4 id="rec-form-title" style="margin:0 0 12px;color:#12345a;">Add Safety Recognition</h4>
        <form id="rec-form" class="sm-form">
          <div class="de-form-grid">
            <div class="sm-field">
              <label for="rec-month">Month *</label>
              <input type="month" id="rec-month" value="${currentMonthISO()}" required>
            </div>
            <div class="sm-field">
              <label for="rec-name">Employee Name *</label>
              <input type="text" id="rec-name" maxlength="150" placeholder="e.g. Ankit Kumar" required>
            </div>
            <div class="sm-field">
              <label for="rec-designation">Designation</label>
              <input type="text" id="rec-designation" maxlength="150" placeholder="e.g. Safety Steward">
            </div>
            <div class="sm-field">
              <label for="rec-contractor">Contractor</label>
              <input type="text" id="rec-contractor" maxlength="150" placeholder="e.g. ABC Infra">
            </div>
            <div class="sm-field de-field-wide">
              <label for="rec-photo">Performer Photo (JPG / PNG / WebP, max 2.5 MB)</label>
              <div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap;">
                <div id="rec-photo-preview"></div>
                <div style="display:flex;flex-direction:column;gap:6px;flex:1;min-width:200px;">
                  <input type="file" id="rec-photo" accept="image/jpeg,image/png,image/webp">
                  <div>
                    <button type="button" id="rec-remove-photo" class="btn-small btn-deactivate hidden">Remove Photo</button>
                  </div>
                </div>
              </div>
            </div>
            <div class="sm-field de-field-wide">
              <label for="rec-remarks">Remarks</label>
              <textarea id="rec-remarks" rows="2" maxlength="1000" placeholder="Reason for recognition..."></textarea>
            </div>
          </div>
          <div id="rec-msg" class="message"></div>
          <div class="sm-form-actions">
            <button type="button" id="rec-cancel-edit" class="btn-small hidden">Cancel Edit</button>
            <button type="submit" id="rec-submit-btn" class="primary-button" style="width:auto;min-width:170px;margin-top:0;">Save Recognition</button>
          </div>
        </form>
      </div>

      <div class="panel">
        <div class="panel-header" style="margin-bottom:10px;">
          <div>
            <h3>Active Recognitions</h3>
            <p id="rec-list-count">Loading...</p>
          </div>
          <button type="button" id="rec-reload-btn" class="btn-small">Reload List</button>
        </div>
        <div id="rec-list-container"></div>
      </div>
    `;

    bindEvents();
    updatePreview();
    if (siteId) loadList(siteId);
    else renderList([]);
  }

  function bindEvents() {
    $("rec-site-select")?.addEventListener("change", (e) => {
      state.selectedSite = e.target.value;
      const topSel = $("site-selector");
      if (topSel) topSel.value = state.selectedSite;
      resetForm();
      loadList(state.selectedSite);
    });

    $("rec-name")?.addEventListener("input", updatePreview);
    $("rec-cancel-edit")?.addEventListener("click", resetForm);
    $("rec-reload-btn")?.addEventListener("click", () => loadList(activeSiteId()));

    $("rec-remove-photo")?.addEventListener("click", () => {
      pendingPhotoBase64 = "";
      pendingPhotoMime = "";
      removeExistingPhoto = true;
      const fileEl = $("rec-photo");
      if (fileEl) fileEl.value = "";
      updatePreview();
    });

    $("rec-photo")?.addEventListener("change", (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const allowed = ["image/jpeg", "image/png", "image/webp"];
      if (!allowed.includes(file.type)) {
        setMsg("Only JPG, PNG, or WebP images are allowed.", "error");
        e.target.value = "";
        return;
      }
      if (file.size > 2500000) {
        setMsg("Photo must be 2.5 MB or smaller.", "error");
        e.target.value = "";
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        const res = String(reader.result || "");
        const comma = res.indexOf(",");
        pendingPhotoBase64 = comma >= 0 ? res.slice(comma + 1) : res;
        pendingPhotoMime = file.type;
        removeExistingPhoto = false;
        setMsg("", "");
        updatePreview();
      };
      reader.readAsDataURL(file);
    });

    $("rec-form")?.addEventListener("submit", handleSave);
  }

  async function loadList(siteId) {
    if (!siteId) return renderList([]);
    const listEl = $("rec-list-container");
    const countEl = $("rec-list-count");
    if (listEl) listEl.innerHTML = '<p style="color:#667085;padding:8px 0;">Loading recognitions...</p>';
    if (countEl) countEl.textContent = "Loading...";

    try {
      const res = await apiRequest("recognition.list", { siteId });
      records = Array.isArray(res.recognitions) ? res.recognitions : [];
      renderList(records);
    } catch (err) {
      console.error("recognition.list failed:", err);
      if (listEl) listEl.innerHTML = `<p class="message error">Failed to load: ${escapeHTML(err.message || "Error")}</p>`;
      if (countEl) countEl.textContent = "Error loading";
    }
  }

  function renderList(list) {
    const listEl = $("rec-list-container");
    const countEl = $("rec-list-count");
    if (!listEl) return;
    if (countEl) countEl.textContent = `${list.length} active record(s)`;

    if (!list.length) {
      listEl.innerHTML = '<p style="color:#667085;padding:10px 0;">No active safety recognition records for this site.</p>';
      return;
    }

    listEl.innerHTML = `
      <div class="table-container">
        <table>
          <thead>
            <tr>
              <th>Photo</th>
              <th>Month</th>
              <th>Employee</th>
              <th>Designation</th>
              <th>Contractor</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            ${list.map(r => `
              <tr>
                <td>${renderAvatarHTML(r.photoUrl, r.employeeName, 44)}</td>
                <td>${escapeHTML(r.month)}</td>
                <td><strong>${escapeHTML(r.employeeName)}</strong></td>
                <td>${escapeHTML(r.designation || "-")}</td>
                <td>${escapeHTML(r.contractor || "-")}</td>
                <td class="actions-cell">
                  <button type="button" class="btn-small" data-rec-edit="${escapeHTML(r.recognitionId)}">Edit</button>
                  <button type="button" class="btn-small btn-deactivate" data-rec-del="${escapeHTML(r.recognitionId)}">
                    ${confirmDeleteId === r.recognitionId ? "Confirm?" : "Delete"}
                  </button>
                </td>
              </tr>
            `).join("")}
          </tbody>
        </table>
      </div>
    `;

    listEl.querySelectorAll("[data-rec-edit]").forEach(btn => {
      btn.addEventListener("click", () => startEdit(btn.dataset.recEdit));
    });
    listEl.querySelectorAll("[data-rec-del]").forEach(btn => {
      btn.addEventListener("click", () => handleDeleteClick(btn.dataset.recDel));
    });
  }

  function startEdit(id) {
    const rec = records.find(r => r.recognitionId === id);
    if (!rec) return;
    editingId = rec.recognitionId;
    pendingPhotoBase64 = "";
    pendingPhotoMime = "";
    removeExistingPhoto = false;
    existingPhotoUrl = rec.photoUrl || "";
    confirmDeleteId = "";

    $("rec-month").value = rec.month || currentMonthISO();
    $("rec-name").value = rec.employeeName || "";
    $("rec-designation").value = rec.designation || "";
    $("rec-contractor").value = rec.contractor || "";
    $("rec-remarks").value = rec.remarks || "";
    if ($("rec-photo")) $("rec-photo").value = "";

    $("rec-form-title").textContent = "Edit Safety Recognition";
    $("rec-submit-btn").textContent = "Update Recognition";
    $("rec-cancel-edit")?.classList.remove("hidden");
    setMsg("", "");
    updatePreview();
    $("rec-form")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  async function handleSave(e) {
    e.preventDefault();
    const siteId = activeSiteId();
    if (!siteId) return setMsg("Please select a site.", "error");

    const month = ($("rec-month")?.value || "").trim();
    const employeeName = ($("rec-name")?.value || "").trim();
    const designation = ($("rec-designation")?.value || "").trim();
    const contractor = ($("rec-contractor")?.value || "").trim();
    const remarks = ($("rec-remarks")?.value || "").trim();

    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) return setMsg("Select a valid month.", "error");
    if (!employeeName) return setMsg("Employee Name is required.", "error");

    const payload = {
      recognitionId: editingId || undefined,
      month,
      employeeName,
      designation,
      contractor,
      remarks,
      removePhoto: removeExistingPhoto
    };
    if (pendingPhotoBase64 && pendingPhotoMime) {
      payload.photoBase64 = pendingPhotoBase64;
      payload.photoMimeType = pendingPhotoMime;
    }

    const btn = $("rec-submit-btn");
    setMsg("", "");
    if (L) L.show("Saving safety recognition...");
    if (L) L.buttonBusy(btn, true, "Saving...");

    try {
      const res = await apiRequest("recognition.save", { siteId, data: payload });
      showMessage(res.message || "Safety recognition saved.", "success");
      resetForm();
      await loadList(siteId);
    } catch (err) {
      console.error("recognition.save failed:", err);
      setMsg("Save failed: " + (err.message || "Unknown"), "error");
    } finally {
      if (L) L.buttonBusy(btn, false);
      if (L) L.hide();
    }
  }

  async function handleDeleteClick(id) {
    if (confirmDeleteId !== id) {
      confirmDeleteId = id;
      renderList(records);
      return;
    }
    const siteId = activeSiteId();
    if (L) L.show("Removing recognition...");
    try {
      await apiRequest("recognition.delete", { siteId, recognitionId: id });
      showMessage("Safety recognition removed.", "success");
      if (editingId === id) resetForm();
      confirmDeleteId = "";
      await loadList(siteId);
    } catch (err) {
      console.error("recognition.delete failed:", err);
      showMessage("Delete failed: " + (err.message || "Error"), "error");
    } finally {
      if (L) L.hide();
    }
  }

  return { render };
}

window.__hseRecognition = recognitionModule;
