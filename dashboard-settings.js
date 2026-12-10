/****************************************************
 * HSE PERFORMANCE DASHBOARD
 * Admin Dashboard Settings (Frontend)
 * Version: 1.0.0
 ****************************************************/

function dsModule() {
  const H = window.__hse;
  if (!H) return;
  const { apiRequest, state, $, escapeHTML, showMessage } = H;
  const L = window.__hseLoader;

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

  /* =====================================================
     LOAD & RENDER SETTINGS
  ===================================================== */

  async function loadAndRender() {
    if (state.profile?.role?.toLowerCase() !== "admin") {
      return renderDenied();
    }

    renderContainer('<p>Loading settings...</p>');
    if (L) L.show("Loading settings...");

    try {
      const C = window.__hseCache;
      const uid = state.profile?.uid || state.user?.uid || "";
      const knownKmHashes = {};
      const cachedImgById = {};
      let cachedKmMeta = [];

      if (C && uid) {
        try {
          const cachedSet = await C.getSettings(uid);
          cachedKmMeta = Array.isArray(cachedSet?.settings?.key_message?.items)
            ? cachedSet.settings.key_message.items
            : [];
          const imgs = await Promise.all(
            cachedKmMeta.map(m => C.getImage(uid, "km_" + m.id))
          );
          cachedKmMeta.forEach((m, i) => {
            const imgObj = imgs[i];
            if (imgObj && imgObj.dataUrl && (imgObj.hash || m.hash)) {
              const h = imgObj.hash || m.hash;
              knownKmHashes[m.id] = h;
              cachedImgById[m.id] = imgObj.dataUrl;
            }
          });
        } catch (cacheErr) {
          console.warn("Settings cache read failed:", cacheErr);
        }
      }

      const res = await apiRequest(
        "settings.get",
        Object.keys(knownKmHashes).length ? { knownKmHashes } : {}
      );
      const settings = res.settings || {};
      const rawKm = settings.key_message || {};
      const serverItems = Array.isArray(rawKm.items)
        ? rawKm.items
        : (rawKm.image ? [{ id: "legacy", image: rawKm.image, hash: rawKm.imageHash || "", fileName: "key-message" }] : []);

      const kmItems = [];
      const activeIds = new Set();

      for (const item of serverItems) {
        activeIds.add(item.id);
        let dataUrl = "";
        if (item.unchanged && cachedImgById[item.id]) {
          dataUrl = cachedImgById[item.id];
        } else if (item.image) {
          dataUrl = item.image;
          if (C && uid) {
            await C.setImage(uid, "km_" + item.id, {
              dataUrl,
              hash: item.hash || "",
              mimeType: item.mimeType || "",
              fileName: item.fileName || ""
            });
          }
        }
        if (dataUrl) {
          kmItems.push({ ...item, image: dataUrl, unchanged: false });
        }
      }

      if (C && uid) {
        for (const oldM of cachedKmMeta) {
          if (!activeIds.has(oldM.id)) {
            await C.deleteImage(uid, "km_" + oldM.id);
          }
        }
        const toStore = JSON.parse(JSON.stringify(settings));
        if (toStore.key_message && Array.isArray(toStore.key_message.items)) {
          toStore.key_message.items = kmItems.map(({ image, ...meta }) => meta);
          delete toStore.key_message.image;
        }
        await C.setSettings(uid, toStore);
      }

      const keyMsg = { ...rawKm, items: kmItems };
      const emgList = settings.emergency_info?.value || [
        { label: "Ambulance", value: "" },
        { label: "Fire", value: "" }
      ];

      renderContainer(`
        <div class="site-mgmt-header">
          <div>
            <h3>Dashboard Settings</h3>
            <p>Configure Key Message image and Emergency Contacts.</p>
          </div>
          <button class="btn-small" id="ds-back-btn">← Back</button>
        </div>

        <div class="ds-grid">
          <!-- BRANDING LOGO -->
          <div class="panel">
            <div class="panel-header">
              <h3>Branding Logos</h3>
              <p>Upload left and right dashboard logos (Max 1MB).</p>
            </div>
            <div class="ds-logo-uploader">
              <div class="ds-logo-box">
                <span>Left Logo</span>
                <div class="ds-preview" id="ds-logo-left-preview" style="height:80px;"></div>
                <input type="file" id="ds-logo-left-file" accept="image/png, image/jpeg, image/webp" style="display:none;" />
                <button class="btn-small" id="ds-logo-left-btn">Upload Left</button>
              </div>
              <div class="ds-logo-box">
                <span>Right Logo</span>
                <div class="ds-preview" id="ds-logo-right-preview" style="height:80px;"></div>
                <input type="file" id="ds-logo-right-file" accept="image/png, image/jpeg, image/webp" style="display:none;" />
                <button class="btn-small" id="ds-logo-right-btn">Upload Right</button>
              </div>
            </div>
          </div>

          <!-- KEY MESSAGE IMAGES (UNLIMITED) -->
          <div class="panel">
            <div class="panel-header">
              <div>
                <h3>A Message For Every Life</h3>
                <p>Add unlimited banner images (Max 1MB each, PNG/JPG/WebP • Best: 1470×700 px).</p>
              </div>
              <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
                <span id="ds-msg-count" style="font-size:12px; font-weight:700; color:#475467;">${kmItems.length} image(s)</span>
                <button class="btn-small" id="ds-msg-add-btn">+ Add Image(s)</button>
              </div>
            </div>
            <input type="file" id="ds-msg-file" accept="image/png, image/jpeg, image/webp" multiple style="display:none;" />
            <input type="file" id="ds-msg-replace-file" accept="image/png, image/jpeg, image/webp" style="display:none;" />
            <div id="ds-msg-gallery" style="display:grid; grid-template-columns:repeat(auto-fill, minmax(175px, 1fr)); gap:12px;"></div>
          </div>

          <!-- EMERGENCY INFO -->
          <div class="panel">
            <div class="panel-header">
              <h3>Emergency Information</h3>
              <p>Add custom labels and values.</p>
            </div>
            <div id="ds-emg-list" class="ds-emg-list"></div>
            <button class="btn-small" id="ds-emg-add-btn" style="margin-top:10px;">+ Add Contact</button>
            <div style="margin-top:15px; text-align:right;">
              <button class="primary-button" id="ds-emg-save-btn">Save Emergency Info</button>
            </div>
          </div>
        </div>
      `);

      if (L) L.hide();
      bindEvents(keyMsg, emgList);

    } catch (error) {
      if (L) L.hide();
      console.error(error);
      renderContainer('<p class="message error">Error loading settings.</p>');
    }
  }

  /* =====================================================
     EVENTS
  ===================================================== */

    function bindEvents(keyMsg, emgList) {
    let kmChanged = false;
    // Back
    $("ds-back-btn").addEventListener("click", () => {
      navigateTo("dashboard");
      if (kmChanged && typeof window.__hseReloadDashboard === "function") {
        window.__hseReloadDashboard();
      }
    });

    // --- LOGO UPLOAD LOGIC ---
    async function loadLogos() {
      try {
        const res = await apiRequest("branding.get");
        const logos = res.data || {};
        if (logos.left) $("ds-logo-left-preview").innerHTML = `<img src="${logos.left.dataUrl}" style="max-height:100%; max-width:100%; object-fit:contain;" />`;
        if (logos.right) $("ds-logo-right-preview").innerHTML = `<img src="${logos.right.dataUrl}" style="max-height:100%; max-width:100%; object-fit:contain;" />`;
      } catch(e) {}
    }
    loadLogos();

    function setupLogoUploader(pos) {
      const fileInp = $(`ds-logo-${pos}-file`);
      const btn = $(`ds-logo-${pos}-btn`);
      const preview = $(`ds-logo-${pos}-preview`);

      btn.addEventListener("click", () => fileInp.click());
      fileInp.addEventListener("change", async (e) => {
        const file = e.target.files[0];
        if (!file) return;
        if (file.size > 1024 * 1024) return showMessage("File too large (max 1MB).", "error");

        const reader = new FileReader();
        reader.onload = async (ev) => {
          const base64 = ev.target.result;
          if (L) L.show("Uploading logo...");
          try {
            await apiRequest("branding.upload", {
              position: pos,
              base64Data: base64.split(",")[1],
              mimeType: file.type
            });
            showMessage("Logo uploaded.", "success");
            if (L) L.hide();
            preview.innerHTML = `<img src="${base64}" style="max-height:100%; max-width:100%; object-fit:contain;" />`;
          } catch (err) {
            if (L) L.hide();
            showMessage("Upload failed: " + err.message, "error");
          }
        };
        reader.readAsDataURL(file);
      });
    }
    setupLogoUploader("left");
    setupLogoUploader("right");
    // --------------------------

  
   // KEY MESSAGE IMAGES (UNLIMITED MULTI-IMAGE + CACHE SYNC)
    const C = window.__hseCache;
    const uid = state.profile?.uid || state.user?.uid || "";
    const kmItems = Array.isArray(keyMsg.items) ? keyMsg.items.slice() : [];
    const fileInp = $("ds-msg-file");
    const replaceInp = $("ds-msg-replace-file");
    const addBtn = $("ds-msg-add-btn");
    const gallery = $("ds-msg-gallery");
    const countEl = $("ds-msg-count");
    let pendingReplaceId = "";

    function readFileAsDataUrl(file) {
      return new Promise((resolve, reject) => {
        const r = new FileReader();
        r.onload = (ev) => resolve(ev.target.result);
        r.onerror = () => reject(new Error("Unable to read selected image."));
        r.readAsDataURL(file);
      });
    }

    async function syncKmCache() {
      if (!C || !uid) return;
      try {
        const cachedSet = await C.getSettings(uid);
        const setObj = cachedSet?.settings ? JSON.parse(JSON.stringify(cachedSet.settings)) : {};
        setObj.key_message = {
          value: "",
          items: kmItems.map(({ image, ...meta }) => meta),
          total: kmItems.length
        };
        await C.setSettings(uid, setObj);
      } catch (e) {
        console.warn("Cache metadata sync failed:", e);
      }
    }

    function renderMsgGallery() {
      if (countEl) countEl.textContent = `${kmItems.length} image(s)`;
      if (!kmItems.length) {
        gallery.innerHTML = `<div class="ds-preview" style="grid-column:1/-1; min-height:110px;"><span>No images uploaded yet</span></div>`;
        return;
      }

      gallery.innerHTML = kmItems.map((item, idx) => `
        <div style="border:1px solid #d7e3f1; border-radius:10px; padding:8px; background:#f8fbff; display:flex; flex-direction:column; gap:8px;">
          <div style="position:relative; height:110px; background:#fff; border:1px solid #e5eaf1; border-radius:8px; display:flex; align-items:center; justify-content:center; overflow:hidden;">
            <span style="position:absolute; top:5px; left:6px; background:#10243a; color:#fff; font-size:10px; font-weight:800; padding:2px 6px; border-radius:6px;">#${idx + 1}</span>
            <img src="${item.image}" alt="Message ${idx + 1}" style="max-width:100%; max-height:100%; object-fit:contain;" />
          </div>
          <div style="font-size:11px; color:#475467; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;" title="${escapeHTML(item.fileName || "")}">
            ${escapeHTML(item.fileName || `Message ${idx + 1}`)}
          </div>
          <div style="display:flex; gap:6px; justify-content:space-between;">
            <button type="button" class="btn-small" data-km-replace="${escapeHTML(item.id)}" style="flex:1; margin:0;">Replace</button>
            <button type="button" class="btn-small btn-deactivate" data-km-del="${escapeHTML(item.id)}" style="margin:0;">✕</button>
          </div>
        </div>
      `).join("");

      gallery.querySelectorAll("[data-km-replace]").forEach(btn => {
        btn.addEventListener("click", () => {
          pendingReplaceId = btn.dataset.kmReplace;
          replaceInp.value = "";
          replaceInp.click();
        });
      });

      gallery.querySelectorAll("[data-km-del]").forEach(btn => {
        btn.addEventListener("click", async () => {
          const itemId = btn.dataset.kmDel;
          if (!confirm("Delete this key message image?")) return;
          if (L) L.show("Deleting image...");
          try {
            await apiRequest("settings.image.delete", {
              data: { key: "key_message", itemId }
            });
            const idx = kmItems.findIndex(x => x.id === itemId);
            if (idx >= 0) kmItems.splice(idx, 1);
            if (C && uid) await C.deleteImage(uid, "km_" + itemId);
            await syncKmCache();
            kmChanged = true;
            renderMsgGallery();
            showMessage("Image deleted.", "success");
          } catch (err) {
            showMessage("Delete failed: " + err.message, "error");
          } finally {
            if (L) L.hide();
          }
        });
      });
    }

    renderMsgGallery();
    addBtn.addEventListener("click", () => {
      fileInp.value = "";
      fileInp.click();
    });

    fileInp.addEventListener("change", async (e) => {
      const files = Array.from(e.target.files || []);
      if (!files.length) return;

      let uploaded = 0;
      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        if (file.size > 1024 * 1024) {
          showMessage(`${file.name}: File too large (max 1MB).`, "error");
          continue;
        }
        if (L) L.show(`Uploading image ${i + 1} of ${files.length}...`);
        try {
          const base64 = await readFileAsDataUrl(file);
          const upRes = await apiRequest("settings.image.upload", {
            data: {
              key: "key_message",
              fileName: file.name,
              base64Data: base64.split(",")[1],
              mimeType: file.type
            }
          });
          const newItem = upRes.data?.item || {
            id: "km_" + Date.now() + "_" + i,
            fileName: file.name,
            mimeType: file.type,
            hash: ""
          };
          kmItems.push({ ...newItem, image: base64 });
          if (C && uid) {
            await C.setImage(uid, "km_" + newItem.id, {
              dataUrl: base64,
              hash: newItem.hash || "",
              mimeType: newItem.mimeType || file.type,
              fileName: newItem.fileName || file.name
            });
          }
          uploaded++;
          kmChanged = true;
          renderMsgGallery();
        } catch (err) {
          showMessage(`Upload failed (${file.name}): ${err.message}`, "error");
        }
      }

      await syncKmCache();
      if (L) L.hide();
      fileInp.value = "";
      if (uploaded > 0) showMessage(`${uploaded} image(s) uploaded.`, "success");
    });

    replaceInp.addEventListener("change", async (e) => {
      const file = e.target.files?.[0];
      const itemId = pendingReplaceId;
      pendingReplaceId = "";
      if (!file || !itemId) return;

      if (file.size > 1024 * 1024) {
        showMessage("File too large (max 1MB).", "error");
        replaceInp.value = "";
        return;
      }

      if (L) L.show("Replacing image...");
      try {
        const base64 = await readFileAsDataUrl(file);
        const upRes = await apiRequest("settings.image.upload", {
          data: {
            key: "key_message",
            itemId,
            fileName: file.name,
            base64Data: base64.split(",")[1],
            mimeType: file.type
          }
        });
        const updatedItem = upRes.data?.item || {
          id: itemId,
          fileName: file.name,
          mimeType: file.type,
          hash: ""
        };
        const idx = kmItems.findIndex(x => x.id === itemId);
        if (idx >= 0) kmItems[idx] = { ...updatedItem, image: base64 };
        else kmItems.push({ ...updatedItem, image: base64 });

        if (C && uid) {
          await C.setImage(uid, "km_" + updatedItem.id, {
            dataUrl: base64,
            hash: updatedItem.hash || "",
            mimeType: updatedItem.mimeType || file.type,
            fileName: updatedItem.fileName || file.name
          });
        }
        await syncKmCache();
        kmChanged = true;
        renderMsgGallery();
        showMessage("Image replaced successfully.", "success");
      } catch (err) {
        showMessage("Replace failed: " + err.message, "error");
      } finally {
        if (L) L.hide();
        replaceInp.value = "";
      }
    });

    // Emergency List
    const emgContainer = $("ds-emg-list");
    
    function renderEmgRows() {
      emgContainer.innerHTML = emgList.map((item, index) => `
        <div class="ds-emg-row" data-index="${index}">
          <input type="text" placeholder="Label (e.g. Fire)" value="${escapeHTML(item.label)}" class="emg-label" />
          <input type="text" placeholder="Value (e.g. 101)" value="${escapeHTML(item.value)}" class="emg-value" />
          <button class="btn-small btn-deactivate emg-del">✕</button>
        </div>
      `).join("");

      emgContainer.querySelectorAll(".emg-del").forEach(btn => {
        btn.addEventListener("click", (e) => {
          const idx = Number(e.target.closest(".ds-emg-row").dataset.index);
          emgList.splice(idx, 1);
          renderEmgRows();
        });
      });
    }
    renderEmgRows();

    $("ds-emg-add-btn").addEventListener("click", () => {
      emgList.push({ label: "", value: "" });
      renderEmgRows();
    });

    $("ds-emg-save-btn").addEventListener("click", async () => {
      const rows = emgContainer.querySelectorAll(".ds-emg-row");
      const newList = [];
      rows.forEach(r => {
        const label = r.querySelector(".emg-label").value.trim();
        const value = r.querySelector(".emg-value").value.trim();
        if (label || value) newList.push({ label, value });
      });

      if (L) L.show("Saving contacts...");
      try {
        await apiRequest("settings.save", {
          data: { key: "emergency_info", value: newList }
        });
        showMessage("Emergency info saved.", "success");
        if (L) L.hide();
      } catch (err) {
        if (L) L.hide();
        showMessage("Save failed.", "error");
      }
    });
  }

  return { render: loadAndRender };
}

window.__hseDashboardSettings = dsModule;
