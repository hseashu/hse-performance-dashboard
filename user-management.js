/****************************************************
 * HSE PERFORMANCE DASHBOARD
 * User Management Module (Frontend - Admin Only)
 * Version: 1.0.0
 ****************************************************/

function umModule() {
  const H = window.__hse;
  if (!H) {
    console.error("HSE runtime not initialized");
    return;
  }

  const { apiRequest, state, $, escapeHTML, showMessage } = H;
  const L = window.__hseLoader;

  let cachedSites = [];

  function renderContainer(html) {
    const container = $("other-page-content");
    if (!container) return;
    const ph = container.closest(".page-placeholder");
    if (ph) ph.classList.remove("page-placeholder");
    container.innerHTML = html;
  }

  function renderDenied() {
    renderContainer('<p class="message error">Access denied. Admin only.</p>');
  }

  function setFormMsg(text, type) {
    const el = $("um-form-msg");
    if (!el) return;
    el.textContent = text || "";
    el.className = "message " + (type || "");
  }

  function siteNameFor(siteId) {
    if (!siteId) return "All Sites";
    const found = cachedSites.find(
      (s) => (s.siteId || s.Site_ID || s.id) === siteId
    );
    return found ? (found.siteName || found.Site_Name || found.name || siteId) : siteId;
  }

  async function ensureSites() {
    if (Array.isArray(state.sites) && state.sites.length) {
      cachedSites = state.sites;
      return cachedSites;
    }
    try {
      const res = await apiRequest("sites.list");
      cachedSites = Array.isArray(res.sites) ? res.sites : [];
    } catch (e) {
      cachedSites = [];
    }
    return cachedSites;
  }

  function renderList(users) {
    const myUid = state.profile?.uid || state.user?.uid || "";

    const rows = users.map((u) => {
      const isActive = String(u.status || "").toLowerCase() === "active";
      const isSelf = u.uid === myUid;
      const roleLabel = u.role === "Site_User" ? "Site User" : (u.role || "—");

      return `
        <tr data-uid="${escapeHTML(u.uid)}">
          <td><strong>${escapeHTML(u.name || "—")}</strong><br>
              <small>${escapeHTML(u.email || "")}</small></td>
          <td>${escapeHTML(roleLabel)}</td>
          <td>${escapeHTML(u.role === "Admin" ? "All Sites" : siteNameFor(u.siteId))}</td>
          <td>
            <span class="status-pill ${isActive ? "active" : "inactive"}">
              ${isActive ? "Active" : "Inactive"}
            </span>
          </td>
          <td>${escapeHTML(u.lastLogin || "Never")}</td>
          <td class="actions-cell">
           ${isSelf
              ? '<small style="color:#667085;">Current Admin</small>'
              : `<button class="btn-small btn-edit" data-action="edit">Edit</button>
                 <button class="btn-small" data-action="reset-pw">Reset Password</button>
                 <button class="btn-small ${isActive ? "btn-deactivate" : "btn-activate"}" data-action="toggle">
                   ${isActive ? "Deactivate" : "Activate"}
                 </button>`
            }
          </td>
        </tr>
      `;
    }).join("");

    renderContainer(`
      <div class="site-mgmt-header">
        <div>
          <h3>User Management</h3>
          <p>${users.length} user(s) registered</p>
        </div>
        <button class="primary-button" id="um-add-btn">+ Add New User</button>
      </div>

      <div class="table-container">
        <table>
          <thead>
            <tr>
              <th>User</th>
              <th>Role</th>
              <th>Assigned Site</th>
              <th>Status</th>
              <th>Last Login</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>${rows || '<tr><td colspan="6" style="text-align:center;">No users found.</td></tr>'}</tbody>
        </table>
      </div>
    `);

    bindListEvents(users);
  }

  function renderForm(user) {
    const isEdit = !!user;
    const roleVal = user?.role || "Site_User";
    const siteVal = user?.siteId || "";
    const statusVal = user?.status || "Active";

    const siteOptions = cachedSites.map((s) => {
      const id = s.siteId || s.Site_ID || s.id;
      const name = s.siteName || s.Site_Name || s.name || id;
      return `<option value="${escapeHTML(id)}" ${id === siteVal ? "selected" : ""}>${escapeHTML(name)}</option>`;
    }).join("");

    renderContainer(`
      <div class="site-mgmt-header">
        <div>
          <h3>${isEdit ? "Edit User Access" : "Add New User"}</h3>
          <p>${isEdit ? escapeHTML(user.email) : "Create a Firebase & dashboard user"}</p>
        </div>
        <button class="btn-small" id="um-back-btn">← Back</button>
      </div>

      <form id="um-form" class="sm-form">
        <div class="sm-form-grid">
          ${isEdit ? `
            <div class="sm-field">
              <label>Full Name</label>
              <input type="text" value="${escapeHTML(user.name)}" disabled>
            </div>
            <div class="sm-field">
              <label>Email</label>
              <input type="email" value="${escapeHTML(user.email)}" disabled>
            </div>
          ` : `
            <div class="sm-field">
              <label>Full Name *</label>
              <input type="text" name="fullName" maxlength="150" required>
            </div>
            <div class="sm-field">
              <label>Email Address *</label>
              <input type="email" name="email" maxlength="254" required>
            </div>
            <div class="sm-field">
              <label>Password (8+ chars) *</label>
              <input type="password" name="password" minlength="8" maxlength="128" required>
            </div>
          `}

          <div class="sm-field">
            <label>Role *</label>
            <select name="role" id="um-role-select" required>
              <option value="Site_User" ${roleVal === "Site_User" ? "selected" : ""}>Site User</option>
              <option value="Admin" ${roleVal === "Admin" ? "selected" : ""}>Admin</option>
            </select>
          </div>

          <div class="sm-field" id="um-site-wrap">
            <label>Assigned Site *</label>
            <select name="siteId" id="um-site-select">
              <option value="">— Select active site —</option>
              ${siteOptions}
            </select>
          </div>

          ${isEdit ? `
            <div class="sm-field">
              <label>Status *</label>
              <select name="status" required>
                <option value="Active" ${statusVal === "Active" ? "selected" : ""}>Active</option>
                <option value="Inactive" ${statusVal === "Inactive" ? "selected" : ""}>Inactive</option>
              </select>
            </div>
          ` : ""}
        </div>

        <div id="um-form-msg" class="message"></div>

        <div class="sm-form-actions">
          ${isEdit ? `<button type="button" class="btn-small" id="um-reset-pw-btn">Send Password Reset Email</button>` : ""}
          <button type="button" class="btn-small" id="um-cancel-btn">Cancel</button>
          <button type="submit" class="primary-button" id="um-submit-btn">
            ${isEdit ? "Update User" : "Create User"}
          </button>
        </div>
      </form>
    `);

    const roleSel = $("um-role-select");
    const siteWrap = $("um-site-wrap");
    const siteSel = $("um-site-select");

    const syncRoleUI = () => {
      const isSiteUser = roleSel.value === "Site_User";
      siteWrap.style.display = isSiteUser ? "" : "none";
      siteSel.required = isSiteUser;
      if (!isSiteUser) siteSel.value = "";
    };

    roleSel.addEventListener("change", syncRoleUI);
    syncRoleUI();

    const resetBtn = $("um-reset-pw-btn");
    if (resetBtn && user) {
      resetBtn.addEventListener("click", () => resetUserPassword(user, resetBtn));
    }

    $("um-back-btn").addEventListener("click", () => loadList());
    $("um-cancel-btn").addEventListener("click", () => loadList());
    $("um-form").addEventListener("submit", (e) => {
      e.preventDefault();
      submitForm(user);
    });
  }

  function bindListEvents(users) {
    const addBtn = $("um-add-btn");
    if (addBtn) addBtn.addEventListener("click", () => renderForm(null));

    const tbody = document.querySelector("#other-page-content tbody");
    if (!tbody) return;

    tbody.addEventListener("click", async (event) => {
      const btn = event.target.closest("[data-action]");
      if (!btn) return;
      const uid = btn.closest("tr")?.dataset.uid;
      if (!uid) return;
      const user = users.find((u) => u.uid === uid);
      if (!user) return;

      if (btn.dataset.action === "edit") {
        renderForm(user);
      } else if (btn.dataset.action === "reset-pw") {
        await resetUserPassword(user, btn);
      } else if (btn.dataset.action === "toggle") {
        const isActive = String(user.status || "").toLowerCase() === "active";
        const nextStatus = isActive ? "Inactive" : "Active";
        await toggleUser(user, nextStatus, btn);
      }
    });
  }

  async function resetUserPassword(user, btn) {
    if (L) L.show("Sending password reset email...");
    if (L) L.buttonBusy(btn, true, "Sending...");

    try {
      const res = await apiRequest("users.resetPassword", {
        data: { uid: user.uid }
      });
      const msg = res.message || `Password reset link sent to ${user.email}.`;
      showMessage(msg, "success");
      setFormMsg(msg, "success");
    } catch (error) {
      console.error("users.resetPassword failed:", error);
      const errMsg = "Reset failed: " + (error.message || "Unknown error");
      showMessage(errMsg, "error");
      setFormMsg(errMsg, "error");
    } finally {
      if (L) L.buttonBusy(btn, false);
      if (L) L.hide();
    }
  }

  async function loadList() {
    if (state.profile?.role?.toLowerCase() !== "admin") {
      return renderDenied();
    }

    renderContainer(`
      <div class="site-mgmt-header">
        <div>
          <h3>User Management</h3>
          <p>Loading users...</p>
        </div>
      </div>
      <div class="table-container">
        <table>
          <thead>
            <tr>
              <th>User</th><th>Role</th><th>Assigned Site</th>
              <th>Status</th><th>Last Login</th><th>Actions</th>
            </tr>
          </thead>
          <tbody id="um-skeleton-body"></tbody>
        </table>
      </div>
    `);

    const skel = $("um-skeleton-body");
    if (skel && L) L.skeletonRows(skel, 4, 6);

    try {
      const [, usersRes] = await Promise.all([
        ensureSites(),
        apiRequest("users.list")
      ]);
      const users = Array.isArray(usersRes.users) ? usersRes.users : [];
      renderList(users);
    } catch (error) {
      console.error("users.list failed:", error);
      renderContainer(
        '<p class="message error">Unable to load users. ' +
        escapeHTML(error.message || "") + "</p>"
      );
    }
  }

  async function submitForm(existingUser) {
    const form = $("um-form");
    const btn = $("um-submit-btn");
    if (!form || !btn) return;

    const fd = new FormData(form);
    const role = String(fd.get("role") || "").trim();
    const siteId = role === "Admin" ? "" : String(fd.get("siteId") || "").trim();

    if (role === "Site_User" && !siteId) {
      return setFormMsg("Please select an active site for Site User.", "error");
    }

    if (L) L.show(existingUser ? "Updating user..." : "Creating user...");
    if (L) L.buttonBusy(btn, true, "Saving...");

    try {
      if (existingUser) {
        const status = String(fd.get("status") || "").trim();
        await apiRequest("users.update", {
          data: { uid: existingUser.uid, role, siteId, status }
        });
        showMessage("User updated.", "success");
      } else {
        const fullName = String(fd.get("fullName") || "").trim();
        const email = String(fd.get("email") || "").trim().toLowerCase();
        const password = String(fd.get("password") || "");
        await apiRequest("users.create", {
          data: { fullName, email, password, role, siteId }
        });
        showMessage("User created. Verification email sent.", "success");
      }

      if (L) L.hide();
      await loadList();
    } catch (error) {
      console.error("User save failed:", error);
      setFormMsg("Save failed: " + (error.message || "Unknown error"), "error");
    } finally {
      if (L) L.buttonBusy(btn, false);
      if (L) L.hide();
    }
  }

  async function toggleUser(user, nextStatus, btn) {
    if (L) L.show(nextStatus === "Active" ? "Activating user..." : "Deactivating user...");
    if (L) L.buttonBusy(btn, true, "Saving...");

    try {
      await apiRequest("users.update", {
        data: {
          uid: user.uid,
          role: user.role,
          siteId: user.role === "Admin" ? "" : user.siteId,
          status: nextStatus
        }
      });
      showMessage(`User ${nextStatus.toLowerCase()}.`, "success");
      if (L) L.hide();
      await loadList();
    } catch (error) {
      console.error("users.toggle failed:", error);
      showMessage("Update failed: " + (error.message || "Unknown error"), "error");
      if (L) L.buttonBusy(btn, false);
    } finally {
      if (L) L.hide();
    }
  }

  return { render: loadList };
}

window.__hseUserManagement = umModule;
