/****************************************************
 * HSE PERFORMANCE DASHBOARD
 * Full-Screen Board Renderer (Frontend)
 * Version: 4.0.0
 ****************************************************/

function dashModule() {
  const H = window.__hse;
  if (!H) return;
  const { apiRequest, state, $, escapeHTML, showMessage } = H;
  const L = window.__hseLoader;

  const fmt = (n) => Number(n || 0).toLocaleString();
  const getV = (obj, keys, def = 0) => {
    if (!obj) return def;
    for (const k of keys) {
      if (obj[k] !== undefined && obj[k] !== null) return obj[k];
    }
    return def;
  };

let dashSettings = {};
  let brandLogos = { left: null, right: null };
  let assetHashes = { left: "", right: "", key_message: "", kmItems: {} };
  let recPhotoCache = {};
  let tvMsgIndex = -1;
  let currentMsgItems = [];
  let renderMsgFaceFn = null;
  let assetsLoaded = false;
  let assetsPromise = null;
 let isRefreshing = false;
 let fsListenerBound = false;
  let planFlipTimer = null;
  let recFlipTimer = null;
  let msgFlipTimer = null;
  let mhFlipTimer = null;
  let tvSlideTimer = null;
  let tvClockTimer = null;
  let tvSlideIndex = 0;
  let tvPaused = false;
  const TV_SLIDE_MS = 15000;

  function clearPlanFlipTimer() {
    if (planFlipTimer) {
      clearInterval(planFlipTimer);
      planFlipTimer = null;
    }
  }

  function clearRecFlipTimer() {
    if (recFlipTimer) {
      clearInterval(recFlipTimer);
      recFlipTimer = null;
    }
  }

  function clearMsgFlipTimer() {
    if (msgFlipTimer) {
      clearInterval(msgFlipTimer);
      msgFlipTimer = null;
    }
  }

  function clearMhFlipTimer() {
    if (mhFlipTimer) {
      clearInterval(mhFlipTimer);
      mhFlipTimer = null;
    }
  }

  function formatTvDateTime(now) {
    const d = now || new Date();
    const dd = String(d.getDate()).padStart(2, "0");
    const mm = String(d.getMonth() + 1).padStart(2, "0");
    const yyyy = d.getFullYear();
    const days = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
    let hrs = d.getHours();
    const ampm = hrs >= 12 ? "PM" : "AM";
    hrs = hrs % 12;
    if (hrs === 0) hrs = 12;
    return {
      dateStr: `${dd}-${mm}-${yyyy} (${days[d.getDay()]})`,
      timeStr: `${String(hrs).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}:${String(d.getSeconds()).padStart(2, "0")} ${ampm}`
    };
  }

  function updateTvClockDom() {
    const dEl = $("hb-tv-date");
    const tEl = $("hb-tv-clock");
    const tdEl = $("hb-tv-top-date");
    const ttEl = $("hb-tv-top-clock");
    if (!dEl && !tEl && !tdEl && !ttEl) return false;
    const { dateStr, timeStr } = formatTvDateTime(new Date());
    if (dEl) dEl.textContent = dateStr;
    if (tEl) tEl.textContent = timeStr;
    if (tdEl) tdEl.textContent = dateStr;
    if (ttEl) ttEl.textContent = timeStr;
    return true;
  }

  function clearTvTimers() {
    if (tvSlideTimer) {
      clearInterval(tvSlideTimer);
      tvSlideTimer = null;
    }
    if (tvClockTimer) {
      clearInterval(tvClockTimer);
      tvClockTimer = null;
    }
  }

  function restartTvProgressBar() {
    const bar = $("hb-tv-progress-fill");
    if (!bar) return;
    bar.classList.remove("is-running", "is-paused");
    void bar.offsetWidth;
    if (!tvPaused) {
      bar.classList.add("is-running");
    } else {
      bar.classList.add("is-paused");
    }
  }

  function applyTvSlide(index, resetTimer) {
    const boardRoot = document.querySelector(".hse-board");
    const slides = document.querySelectorAll(".hb-tv-slide");
    const dots = document.querySelectorAll(".hb-tv-dot");
    const totalSlides = 1 + slides.length;
    if (!boardRoot || !dots.length) return;

    const prevSlideIndex = tvSlideIndex;
    tvSlideIndex = ((index % totalSlides) + totalSlides) % totalSlides;
    boardRoot.classList.toggle("tv-slide-0", tvSlideIndex === 0);

    if (tvSlideIndex === 5 && typeof renderMsgFaceFn === "function") {
      const stage = $("hb-tv-msg-stage");
      if (stage) {
        if (currentMsgItems.length) {
          if (prevSlideIndex !== 5 || tvMsgIndex < 0) {
            tvMsgIndex = (tvMsgIndex + 1) % currentMsgItems.length;
          } else {
            tvMsgIndex = tvMsgIndex % currentMsgItems.length;
          }
          stage.innerHTML = `<div class="hb-msg-static">${renderMsgFaceFn(currentMsgItems[tvMsgIndex], tvMsgIndex, currentMsgItems.length)}</div>`;
        } else {
          stage.innerHTML = `<div class="hb-msg-static">${renderMsgFaceFn(null, 0, 0)}</div>`;
        }
      }
    }

    slides.forEach((s, i) => {
      s.classList.toggle("is-active", i + 1 === tvSlideIndex);
    });
    dots.forEach((d, i) => {
      d.classList.toggle("is-active", i === tvSlideIndex);
    });

    const titleEl = $("hb-tv-slide-title");
    if (titleEl) {
      if (tvSlideIndex === 0) {
        titleEl.textContent = `1 / ${totalSlides}  •  FULL DASHBOARD OVERVIEW`;
      } else {
        const activeSlide = slides[tvSlideIndex - 1];
        titleEl.textContent = `${tvSlideIndex + 1} / ${totalSlides}  •  ${activeSlide?.dataset.title || ""}`;
      }
    }

    restartTvProgressBar();

    if (resetTimer && !tvPaused) {
      if (tvSlideTimer) clearInterval(tvSlideTimer);
      tvSlideTimer = setInterval(() => {
        if (!document.body.classList.contains("is-fullscreen") || !$("hb-tv-topbar")) {
          clearTvTimers();
          return;
        }
        applyTvSlide(tvSlideIndex + 1, false);
      }, TV_SLIDE_MS);
    }
  }

  function startTvMode(resetToFirst) {
    clearTvTimers();
    if (!$("hb-tv-topbar")) return;
    if (resetToFirst) {
      tvSlideIndex = 0;
      tvMsgIndex = -1;
      tvPaused = false;
    }
    updateTvClockDom();
    tvClockTimer = setInterval(() => {
      if (!document.body.classList.contains("is-fullscreen") || !updateTvClockDom()) {
        clearTvTimers();
      }
    }, 1000);

    const pauseBtn = $("hb-tv-pause");
    if (pauseBtn) {
      pauseBtn.textContent = tvPaused ? "▶" : "⏸";
      pauseBtn.title = tvPaused ? "Resume auto-slide" : "Pause auto-slide";
    }

    applyTvSlide(tvSlideIndex, true);
  }

  function stopTvMode() {
    clearTvTimers();
    tvPaused = false;
    const boardRoot = document.querySelector(".hse-board");
    if (boardRoot) boardRoot.classList.add("tv-slide-0");
  }

  function ensureFullscreenListener() {
    if (fsListenerBound) return;
    fsListenerBound = true;
    document.addEventListener("fullscreenchange", () => {
      const isFs = !!document.fullscreenElement;
      document.body.classList.toggle("is-fullscreen", isFs);
      if (isFs) {
        startTvMode(true);
      } else {
        stopTvMode();
      }
    });
  }
  ensureFullscreenListener();

  async function toggleFullscreen() {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      } else {
        if (document.exitFullscreen) await document.exitFullscreen();
      }
    } catch (err) {
      console.warn("Fullscreen failed:", err);
    }
  }

  function currentUid(explicitUid) {
    return explicitUid || state.profile?.uid || state.user?.uid || "";
  }

  async function loadAssetsFromCache(uid) {
    const C = window.__hseCache;
    if (!C || !uid) return false;

    const [cachedSet, leftImg, rightImg, legacyKmImg] = await Promise.all([
      C.getSettings(uid),
      C.getImage(uid, "left"),
      C.getImage(uid, "right"),
      C.getImage(uid, "key_message")
    ]);

    if (!cachedSet || !cachedSet.settings) return false;

    const cloned = JSON.parse(JSON.stringify(cachedSet.settings));
    const kmMetaList = Array.isArray(cloned.key_message?.items) ? cloned.key_message.items : [];
    const nextKmHashes = {};

    if (kmMetaList.length) {
      const kmImgs = await Promise.all(kmMetaList.map(m => C.getImage(uid, "km_" + m.id)));
      const hydrated = [];
      kmMetaList.forEach((m, i) => {
        const imgObj = kmImgs[i];
        if (imgObj && imgObj.dataUrl) {
          const h = imgObj.hash || m.hash || "";
          if (h) nextKmHashes[m.id] = h;
          hydrated.push({ ...m, image: imgObj.dataUrl });
        }
      });
      cloned.key_message = cloned.key_message || {};
      cloned.key_message.items = hydrated;
    } else if (legacyKmImg && legacyKmImg.dataUrl) {
      const h = legacyKmImg.hash || cloned.key_message?.imageHash || "";
      if (h) nextKmHashes.legacy = h;
      cloned.key_message = cloned.key_message || {};
      cloned.key_message.items = [{ id: "legacy", image: legacyKmImg.dataUrl, hash: h }];
    }

    assetHashes.kmItems = nextKmHashes;
    assetHashes.key_message = nextKmHashes.legacy || "";

    dashSettings = cloned;
    brandLogos = {
      left: leftImg && leftImg.dataUrl ? leftImg : null,
      right: rightImg && rightImg.dataUrl ? rightImg : null
    };
    assetHashes.left = leftImg?.hash || "";
    assetHashes.right = rightImg?.hash || "";
    assetsLoaded = true;
    return true;
  }

  async function refreshAssets(explicitUid) {
    const uid = currentUid(explicitUid);
    const C = window.__hseCache;

    if (C && uid && !assetsLoaded) {
      await loadAssetsFromCache(uid);
    }

    if (assetsPromise) return assetsPromise;

    assetsPromise = (async () => {
      const settingsPayload = {};
      if (assetHashes.kmItems && Object.keys(assetHashes.kmItems).length) {
        settingsPayload.knownKmHashes = { ...assetHashes.kmItems };
      } else if (assetHashes.key_message) {
        settingsPayload.knownHashes = { key_message: assetHashes.key_message };
      }

      const brandingPayload = (assetHashes.left || assetHashes.right)
        ? { knownHashes: { left: assetHashes.left, right: assetHashes.right } }
        : {};

      const [settingsRes, brandingRes] = await Promise.allSettled([
        apiRequest("settings.get", settingsPayload),
        apiRequest("branding.get", brandingPayload)
      ]);

      let anyOk = false;

      if (settingsRes.status === "fulfilled") {
        anyOk = true;
        const incoming = settingsRes.value?.settings || {};
        const prevItems = Array.isArray(dashSettings.key_message?.items) ? dashSettings.key_message.items : [];
        const prevById = {};
        prevItems.forEach(it => { if (it && it.id) prevById[it.id] = it; });

        const nextKm = incoming.key_message || {};
        const serverItems = Array.isArray(nextKm.items)
          ? nextKm.items
          : (nextKm.image ? [{ id: "legacy", image: nextKm.image, hash: nextKm.imageHash || "" }] : []);

        const finalItems = [];
        const nextKmHashes = {};
        const activeIds = new Set();

        for (const srv of serverItems) {
          if (!srv || !srv.id) continue;
          activeIds.add(srv.id);

          if (srv.unchanged && prevById[srv.id]?.image) {
            const h = srv.hash || assetHashes.kmItems[srv.id] || "";
            if (h) nextKmHashes[srv.id] = h;
            finalItems.push({ ...srv, image: prevById[srv.id].image, unchanged: false });
          } else if (srv.image) {
            const h = srv.hash || "";
            if (h) nextKmHashes[srv.id] = h;
            if (C && uid) {
              await C.setImage(uid, "km_" + srv.id, {
                dataUrl: srv.image,
                hash: h,
                mimeType: srv.mimeType || "",
                fileName: srv.fileName || ""
              });
            }
            finalItems.push(srv);
          }
        }

        if (C && uid) {
          for (const oldIt of prevItems) {
            if (oldIt?.id && !activeIds.has(oldIt.id)) {
              await C.deleteImage(uid, "km_" + oldIt.id);
            }
          }
          await C.deleteImage(uid, "key_message");
        }

        assetHashes.kmItems = nextKmHashes;
        assetHashes.key_message = "";
        incoming.key_message = {
          ...nextKm,
          items: finalItems,
          total: finalItems.length
        };
        dashSettings = incoming;

        if (C && uid) {
          const toStore = JSON.parse(JSON.stringify(incoming));
          if (toStore.key_message && Array.isArray(toStore.key_message.items)) {
            toStore.key_message.items = finalItems.map(({ image, ...meta }) => meta);
            delete toStore.key_message.image;
          }
          await C.setSettings(uid, toStore);
        }
      } else {
        console.warn("Settings load failed", settingsRes.reason);
      }
      if (brandingRes.status === "fulfilled") {
        anyOk = true;
        const bData = brandingRes.value?.data || { left: null, right: null };

        for (const pos of ["left", "right"]) {
          const item = bData[pos];
          if (!item) {
            brandLogos[pos] = null;
            assetHashes[pos] = "";
            if (C && uid) await C.deleteImage(uid, pos);
          } else if (item.unchanged) {
            assetHashes[pos] = item.hash || assetHashes[pos];
          } else if (item.dataUrl) {
            brandLogos[pos] = item;
            assetHashes[pos] = item.hash || "";
            if (C && uid) {
              await C.setImage(uid, pos, item);
            }
          }
        }
      } else {
        console.warn("Branding load failed", brandingRes.reason);
      }

      if (anyOk) assetsLoaded = true;
    })();

    try {
      await assetsPromise;
    } finally {
      assetsPromise = null;
    }
  }

  async function ensureAssetsReady(uid) {
    if (assetsLoaded) return;
    const hit = await loadAssetsFromCache(uid);
    if (hit) return;
    await refreshAssets(uid);
  }

async function render(data, options = {}) {
    if (!data) return renderEmpty();

    const uid = currentUid(options.uid);
    await ensureAssetsReady(uid);

    const m = data.monthly || {};
    const o = data.overall || {};
    const mStats = m.statistics || {};
    const oStats = o.statistics || {};
    const mAct = m.activities || {};
    const oAct = o.activities || {};
    const mTrain = m.training || { sessions: 0, participants: 0, hours: 0 };
    const oTrain = o.training || { sessions: 0, participants: 0, hours: 0 };

    const mManhours = getV(mStats, ['Daily_Manhours', 'Manhours']) || 0;
    const oManhours = getV(oStats, ['Daily_Manhours', 'Manhours']) || 0;
    const mMandays = getV(mStats, ['Manpower', 'Mandays']) || 0;
    const oMandays = getV(oStats, ['Manpower', 'Mandays']) || 0;
    const siteName = data.site?.siteName || state.selectedSite || "Project Site";
    const monthStr = data.period?.currentMonth || "";

    const mRaised = m.observationsRaised || 0;
    const mClosed = m.observationsClosed || 0;
    const mClosurePct = mRaised > 0 ? Math.min(100, Math.round((mClosed / mRaised) * 100)) : 0;
    const oRaised = o.observationsRaised || 0;
    const oClosed = o.observationsClosed || 0;
    const oClosurePct = oRaised > 0 ? Math.min(100, Math.round((oClosed / oRaised) * 100)) : 0;

    const board = $("dashboard-page");
    if (!board) return;

    // A Message For Every Life (Part 2: static if <= 1, 5s 3D flip if >= 2)
    const rawKeyMsg = dashSettings.key_message;
    let rawMsgList = [];
    if (Array.isArray(rawKeyMsg)) {
      rawMsgList = rawKeyMsg;
    } else if (rawKeyMsg && typeof rawKeyMsg === "object") {
      if (Array.isArray(rawKeyMsg.items)) rawMsgList = rawKeyMsg.items;
      else if (Array.isArray(rawKeyMsg.list)) rawMsgList = rawKeyMsg.list;
      else if (Array.isArray(rawKeyMsg.messages)) rawMsgList = rawKeyMsg.messages;
      else if (Array.isArray(rawKeyMsg.images)) rawMsgList = rawKeyMsg.images;
      else if (rawKeyMsg.image || rawKeyMsg.value) rawMsgList = [rawKeyMsg];
    } else if (typeof rawKeyMsg === "string" && rawKeyMsg.trim()) {
      rawMsgList = [rawKeyMsg.trim()];
    }

    const msgItems = rawMsgList.map(entry => {
      if (typeof entry === "string") {
        const s = entry.trim();
        const isImg = s.startsWith("data:image/") || s.startsWith("http://") || s.startsWith("https://") || s.startsWith("/");
        return isImg ? { image: s, text: "" } : { image: "", text: s };
      }
      if (entry && typeof entry === "object") {
        return {
          image: String(entry.image || entry.src || entry.url || entry.dataUrl || "").trim(),
          text: String(entry.value || entry.text || entry.message || entry.caption || "").trim()
        };
      }
      return null;
    }).filter(item => item && (item.image || item.text));

    const buildMsgFaceHTML = (item, idx, total) => {
      const target = item || { image: "", text: "Work Safe, Go Home Safe" };
      const badgeHTML = total >= 2 ? `<span class="hb-msg-badge">${idx + 1}/${total}</span>` : "";
      if (target.image) {
        return `
          <div class="hb-msg-face-content">
            ${badgeHTML}
            <img src="${target.image}" alt="Safety message" />
            ${target.text ? `<div class="hb-msg-overlay">${escapeHTML(target.text)}</div>` : ""}
          </div>
        `;
      }
      return `
        <div class="hb-msg-face-content">
          ${badgeHTML}
          <div class="hb-msg-text">${escapeHTML(target.text || "Work Safe, Go Home Safe")}</div>
        </div>
      `;
    };

    const initialMsgHTML = msgItems.length >= 2
      ? `
        <div class="hb-msg-flip-inner" id="hb-msg-flip-inner">
          <div class="hb-msg-face hb-msg-face-front">${buildMsgFaceHTML(msgItems[0], 0, msgItems.length)}</div>
          <div class="hb-msg-face hb-msg-face-back">${buildMsgFaceHTML(msgItems[1], 1, msgItems.length)}</div>
        </div>
      `
      : `<div class="hb-msg-static">${buildMsgFaceHTML(msgItems[0] || null, 0, msgItems.length)}</div>`;

    // Emergency Info (Dynamic from settings or default)
    const emgList = dashSettings.emergency_info?.value || [
      { label: "Ambulance", value: data.emergency?.Ambulance_Number || "—" },
      { label: "Fire", value: data.emergency?.Fire_Number || "—" }
    ];
    const emgHTML = emgList.map(e => `<div><strong>${escapeHTML(e.label)}:</strong> ${escapeHTML(e.value)}</div>`).join("");

    clearPlanFlipTimer();
    clearRecFlipTimer();
    clearMsgFlipTimer();

    // Safety Recognition Cards (static if <= 1, 5s flip if > 1 — logic preserved)
    let recItems = [];
    if (Array.isArray(data.recognition?.list)) recItems = data.recognition.list;
    else if (data.recognition && data.recognition.Employee_Name) recItems = [data.recognition];
    recItems = recItems.filter(Boolean).slice(0, 3);

    const buildRecCardHTML = (r, idx, total) => {
      if (!r) {
        return `
          <div class="hb-rec-empty">
            <div class="hb-rec-empty-icon">★</div>
            <div class="hb-rec-empty-text">To be announced</div>
          </div>
        `;
      }
      const photo = r.Photo_URL || r.photoUrl || "";
      const name = String(r.Employee_Name || r.employeeName || r.name || "").trim() || "To be announced";
      const designation = String(r.Designation || r.designation || "").trim();
      const contractor = String(r.Contractor || r.contractor || "").trim();
      const firstCh = name.charAt(0).toUpperCase();
      const letter = /^[A-Z0-9]$/.test(firstCh) ? firstCh : "★";

      const avatarHTML = photo
        ? `<img src="${escapeHTML(photo)}" alt="${escapeHTML(name)}" class="hb-rec-avatar" />`
        : `<div class="hb-rec-avatar hb-rec-avatar-letter">${escapeHTML(letter)}</div>`;

      return `
        <div class="hb-rec-card">
          ${total > 1 ? `<span class="hb-rec-badge">★ ${idx + 1}/${total}</span>` : ""}
          ${avatarHTML}
          <div class="hb-rec-meta">
            <div class="hb-rec-name">${escapeHTML(name)}</div>
            ${designation ? `<div class="hb-rec-desig">${escapeHTML(designation)}</div>` : ""}
            ${contractor ? `<div class="hb-rec-dept">${escapeHTML(contractor)}</div>` : ""}
          </div>
        </div>
      `;
    };

    const initialRecHTML = recItems.length
      ? buildRecCardHTML(recItems[0], 0, recItems.length)
      : buildRecCardHTML(null, 0, 0);

    // HSE Activity Plan Cards (Today <-> Tomorrow 5s flip, no remarks)
    const plan = data.activityPlan || {};
    const fmtPlanDate = (iso) => {
      const m = String(iso || "").match(/^(\d{4})-(\d{2})-(\d{2})$/);
      return m ? `${m[3]}-${m[2]}-${m[1]}` : (iso || "");
    };
    const todayDateLabel = plan.todayDate ? fmtPlanDate(plan.todayDate) : "Today";
    const tomorrowDateLabel = plan.tomorrowDate ? fmtPlanDate(plan.tomorrowDate) : "Tomorrow";
    const todayPlan = Array.isArray(plan.today) ? plan.today : [];
    const tomorrowPlan = Array.isArray(plan.tomorrow) ? plan.tomorrow : [];

    const buildPlanCardsHTML = (label, dateStr, items, emptyMsg, isTomorrow) => {
      const themeClass = isTomorrow ? "is-tomorrow" : "is-today";
      if (!items.length) {
        return `
          <div class="hb-plan-cards count-1">
            <div class="hb-plan-card empty ${themeClass}">
              <div class="hb-plan-card-badge">${label}<span> • ${escapeHTML(dateStr)}</span></div>
              <div class="hb-plan-card-text is-empty">${escapeHTML(emptyMsg)}</div>
            </div>
          </div>
        `;
      }

      const count = items.length;
      const countClass = count === 1 ? "count-1" : (count === 2 ? "count-2" : "count-multi");

      return `
        <div class="hb-plan-cards ${countClass}">
          ${items.map(item => {
            const desc = String(item.activityDescription || "").trim();
            const len = desc.length;
            let fontPx;
            if (count === 1) {
              fontPx = len <= 28 ? 17 : (len <= 55 ? 14.5 : (len <= 95 ? 12.5 : 11));
            } else {
              fontPx = len <= 22 ? 14 : (len <= 45 ? 12.5 : (len <= 80 ? 11 : 10));
            }
            return `
              <div class="hb-plan-card ${themeClass}">
                <div class="hb-plan-card-badge">${label}<span> • ${escapeHTML(dateStr)}</span></div>
                <div class="hb-plan-card-text" style="font-size:${fontPx}px;">${escapeHTML(desc)}</div>
              </div>
            `;
          }).join("")}
        </div>
      `;
    };

    const todayCardsHTML = buildPlanCardsHTML("TODAY", todayDateLabel, todayPlan, "No activity planned for today.", false);
    const tomorrowCardsHTML = buildPlanCardsHTML("TOMORROW", tomorrowDateLabel, tomorrowPlan, "No activity planned for tomorrow.", true);

    // Icons mapping
    const icons = {
      fatality: "💀", lti: "🚑", mtc: "🏥", fac: "➕", near_miss: "⚠️", unsafe: "🛑",
      tbt: "🧰", training: "👨‍🏫", inspection: "📋", audit: "📑", drill: "🚨"
    };

    // TV Fullscreen 3D Card Slide Builders
    const buildTvStatCard = (icon, label, totalVal, monthVal, tone) => `
      <div class="hb-tv-card3d tone-${tone}">
        <div class="hb-tv-card-head">
          <span class="hb-tv-card-icon">${icon}</span>
          <span class="hb-tv-card-label">${escapeHTML(label)}</span>
        </div>
        <div class="hb-tv-card-metrics">
          <div class="hb-tv-metric-box">
            <span class="hb-tv-metric-cap">Entire Project</span>
            <span class="hb-tv-metric-num">${fmt(totalVal)}</span>
          </div>
          <div class="hb-tv-metric-box is-month">
            <span class="hb-tv-metric-cap">Current Month</span>
            <span class="hb-tv-metric-num">${fmt(monthVal)}</span>
          </div>
        </div>
      </div>
    `;

    const buildTvPlanSide = (label, dateStr, items, emptyMsg, isTomorrow) => {
      const theme = isTomorrow ? "is-tomorrow" : "is-today";
      const bodyHTML = items.length
        ? `<div class="hb-tv-plan-list">${items.map(it => `<div class="hb-tv-plan-item">${escapeHTML(String(it.activityDescription || "").trim())}</div>`).join("")}</div>`
        : `<div class="hb-tv-plan-empty">${escapeHTML(emptyMsg)}</div>`;
      return `
        <div class="hb-tv-card3d hb-tv-plan-card ${theme}">
          <div class="hb-tv-plan-head">
            <span class="hb-tv-plan-pill">${label}</span>
            <span class="hb-tv-plan-date">${escapeHTML(dateStr)}</span>
          </div>
          ${bodyHTML}
        </div>
      `;
    };

    const tvRecCardsHTML = recItems.length
      ? recItems.map((r, idx) => {
          const photo = r.Photo_URL || r.photoUrl || "";
          const name = String(r.Employee_Name || r.employeeName || r.name || "").trim() || "To be announced";
          const designation = String(r.Designation || r.designation || "").trim();
          const contractor = String(r.Contractor || r.contractor || "").trim();
          const remarks = String(r.Remarks || r.remarks || "").trim();
          const firstCh = name.charAt(0).toUpperCase();
          const letter = /^[A-Z0-9]$/.test(firstCh) ? firstCh : "★";
          const avHTML = photo
            ? `<img src="${escapeHTML(photo)}" alt="${escapeHTML(name)}" class="hb-tv-rec-avatar" />`
            : `<div class="hb-tv-rec-avatar hb-tv-rec-letter">${escapeHTML(letter)}</div>`;
          return `
            <div class="hb-tv-card3d hb-tv-rec-card">
              ${recItems.length > 1 ? `<span class="hb-tv-rec-badge">★ ${idx + 1}/${recItems.length}</span>` : ""}
              ${avHTML}
              <div class="hb-tv-rec-name">${escapeHTML(name)}</div>
              ${designation ? `<div class="hb-tv-rec-desig">${escapeHTML(designation)}</div>` : ""}
              ${contractor ? `<div class="hb-tv-rec-dept">${escapeHTML(contractor)}</div>` : ""}
              ${remarks ? `<div class="hb-tv-rec-note">“${escapeHTML(remarks)}”</div>` : ""}
            </div>
          `;
        }).join("")
      : `
        <div class="hb-tv-card3d hb-tv-rec-card is-empty">
          <div class="hb-tv-rec-empty-star">★</div>
          <div class="hb-tv-rec-name">Safety Recognition</div>
          <div class="hb-tv-rec-desig">To be announced</div>
        </div>
      `;

    currentMsgItems = msgItems;
    renderMsgFaceFn = buildMsgFaceHTML;

    const initTvMsgIdx = msgItems.length ? (Math.max(0, tvMsgIndex) % msgItems.length) : 0;
    const tvMsgInitialHTML = `<div class="hb-msg-static">${buildMsgFaceHTML(msgItems[initTvMsgIdx] || null, initTvMsgIdx, msgItems.length)}</div>`;

    const tvEmgPillsHTML = emgList.map(e => `
      <div class="hb-tv-emg-pill">
        <span class="hb-tv-emg-lbl">${escapeHTML(e.label)}:</span>
        <span class="hb-tv-emg-val">${escapeHTML(e.value)}</span>
      </div>
    `).join("");

    const oFat = getV(oStats, ['Fatality']);
    const mFat = getV(mStats, ['Fatality']);
    const oLti = getV(oStats, ['LTI']);
    const mLti = getV(mStats, ['LTI']);
    const oMtc = getV(oStats, ['MTC']);
    const mMtc = getV(mStats, ['MTC']);
    const oFac = getV(oStats, ['FAC']);
    const mFac = getV(mStats, ['FAC']);
    const oNm = getV(oStats, ['Near_Miss']);
    const mNm = getV(mStats, ['Near_Miss']);
    const oUa = getV(oStats, ['Unsafe_Acts']) + getV(oStats, ['Unsafe_Conditions']);
    const mUa = getV(mStats, ['Unsafe_Acts']) + getV(mStats, ['Unsafe_Conditions']);
    const nowDt = formatTvDateTime(new Date());

    const tvTopbarHTML = `
      <div class="hb-tv-topbar" id="hb-tv-topbar">
        <div class="hb-tv-slide-title" id="hb-tv-slide-title">1 / 6  •  FULL DASHBOARD OVERVIEW</div>
        <div class="hb-tv-top-dt" id="hb-tv-top-dt">
          <span id="hb-tv-top-date">${escapeHTML(nowDt.dateStr)}</span>
          <span class="hb-tv-top-sep">•</span>
          <span id="hb-tv-top-clock">${escapeHTML(nowDt.timeStr)}</span>
        </div>
        <div class="hb-tv-controls">
          <div class="hb-tv-dots">
            <button type="button" class="hb-tv-dot is-active" data-slide="0">Overview</button>
            <button type="button" class="hb-tv-dot" data-slide="1">Stats</button>
            <button type="button" class="hb-tv-dot" data-slide="2">Training &amp; Plan</button>
            <button type="button" class="hb-tv-dot" data-slide="3">Activities &amp; Compliance</button>
            <button type="button" class="hb-tv-dot" data-slide="4">Recognition</button>
            <button type="button" class="hb-tv-dot" data-slide="5">Message</button>
          </div>
          <div class="hb-tv-nav-btns">
            <button type="button" class="hb-tv-btn" id="hb-tv-prev" title="Previous slide">‹</button>
            <button type="button" class="hb-tv-btn" id="hb-tv-pause" title="Pause auto-slide">⏸</button>
            <button type="button" class="hb-tv-btn" id="hb-tv-next" title="Next slide">›</button>
          </div>
        </div>
        <div class="hb-tv-progress"><div class="hb-tv-progress-fill" id="hb-tv-progress-fill"></div></div>
      </div>
    `;

    const tvStageAndFooterHTML = `
      <div class="hb-tv-stage" id="hb-tv-stage">
        <!-- SLIDE 2: SAFE MANHOURS/MANDAYS + HSE STATISTICS -->
        <section class="hb-tv-slide" data-title="SAFE MANHOURS &amp; HSE STATISTICS">
          <div class="hb-tv-mh-row">
            <div class="hb-mh-flip-card hb-tv-mh-card-wrap">
              <div class="hb-mh-flip-inner" id="hb-tv-mh-month-inner">
                <div class="hb-mh-card hb-mh-face hb-mh-face-front hb-tv-mh-hero">
                  <svg class="hb-mh-shield" viewBox="0 0 64 72">
                    <path d="M32 3 L57 13 V33 Q55 53 32 68 Q9 53 7 33 V13 Z" fill="#12345A" stroke="#12345A" stroke-width="2"/>
                    <path d="M32 11 L50 18 V33 Q48 48 32 59 Q16 48 14 33 V18 Z" fill="#EAF4FF"/>
                    <circle cx="43" cy="48" r="12" fill="#16A34A"/>
                    <path d="M36 48 L41 53 L50 43" fill="none" stroke="#FFFFFF" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/>
                  </svg>
                  <div class="hb-tv-mh-text">
                    <div class="hb-mh-title">Safe Manhours</div>
                    <div class="hb-mh-val">${fmt(mManhours)}</div>
                    <div class="hb-mh-sub">This Month</div>
                  </div>
                </div>
                <div class="hb-mh-card hb-mh-face hb-mh-face-back hb-tv-mh-hero">
                  <svg class="hb-mh-shield" viewBox="0 0 64 72">
                    <circle cx="32" cy="22" r="10" fill="#12345A"/>
                    <path d="M14 54 Q14 37 32 37 Q50 37 50 54 Z" fill="#12345A"/>
                    <circle cx="15" cy="27" r="6.5" fill="#12345A" opacity="0.6"/>
                    <path d="M5 54 Q5 41 17 41" fill="none" stroke="#12345A" stroke-width="4" stroke-linecap="round" opacity="0.6"/>
                    <circle cx="49" cy="27" r="6.5" fill="#12345A" opacity="0.6"/>
                    <path d="M59 54 Q59 41 47 41" fill="none" stroke="#12345A" stroke-width="4" stroke-linecap="round" opacity="0.6"/>
                  </svg>
                  <div class="hb-tv-mh-text">
                    <div class="hb-mh-title">Mandays</div>
                    <div class="hb-mh-val">${fmt(mMandays)}</div>
                    <div class="hb-mh-sub">This Month</div>
                  </div>
                </div>
              </div>
            </div>

            <div class="hb-mh-flip-card hb-tv-mh-card-wrap">
              <div class="hb-mh-flip-inner" id="hb-tv-mh-overall-inner">
                <div class="hb-mh-card blue hb-mh-face hb-mh-face-front hb-tv-mh-hero">
                  <svg class="hb-mh-shield" viewBox="0 0 64 72">
                    <path d="M32 3 L57 13 V33 Q55 53 32 68 Q9 53 7 33 V13 Z" fill="none" stroke="#FFFFFF" stroke-width="3"/>
                    <path d="M32 11 L50 18 V33 Q48 48 32 59 Q16 48 14 33 V18 Z" fill="#FFFFFF" opacity="0.18"/>
                    <circle cx="43" cy="48" r="12" fill="#16A34A"/>
                    <path d="M36 48 L41 53 L50 43" fill="none" stroke="#FFFFFF" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/>
                  </svg>
                  <div class="hb-tv-mh-text">
                    <div class="hb-mh-title">Safe Manhours</div>
                    <div class="hb-mh-val">${fmt(oManhours)}</div>
                    <div class="hb-mh-sub">Entire Project</div>
                  </div>
                </div>
                <div class="hb-mh-card blue hb-mh-face hb-mh-face-back hb-tv-mh-hero">
                  <svg class="hb-mh-shield" viewBox="0 0 64 72">
                    <circle cx="32" cy="22" r="10" fill="none" stroke="#FFFFFF" stroke-width="3"/>
                    <circle cx="32" cy="22" r="10" fill="#FFFFFF" opacity="0.18"/>
                    <path d="M14 54 Q14 37 32 37 Q50 37 50 54 Z" fill="#FFFFFF" opacity="0.22" stroke="#FFFFFF" stroke-width="3" stroke-linejoin="round"/>
                    <circle cx="15" cy="27" r="6" fill="none" stroke="#FFFFFF" stroke-width="2.5" opacity="0.85"/>
                    <circle cx="49" cy="27" r="6" fill="none" stroke="#FFFFFF" stroke-width="2.5" opacity="0.85"/>
                  </svg>
                  <div class="hb-tv-mh-text">
                    <div class="hb-mh-title">Mandays</div>
                    <div class="hb-mh-val">${fmt(oMandays)}</div>
                    <div class="hb-mh-sub">Entire Project</div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div class="hb-tv-grid-3x2">
            ${buildTvStatCard(icons.fatality, "Fatality", oFat, mFat, (oFat + mFat) > 0 ? "bad" : "ok")}
            ${buildTvStatCard(icons.lti, "Lost Time Injury (LTI)", oLti, mLti, (oLti + mLti) > 0 ? "bad" : "ok")}
            ${buildTvStatCard(icons.mtc, "Medical Treatment Case", oMtc, mMtc, (oMtc + mMtc) > 0 ? "bad" : "ok")}
            ${buildTvStatCard(icons.fac, "First Aid Case", oFac, mFac, (oFac + mFac) > 0 ? "warn" : "ok")}
            ${buildTvStatCard(icons.near_miss, "Near Miss", oNm, mNm, "warn")}
            ${buildTvStatCard(icons.unsafe, "Unsafe Acts / Cond.", oUa, mUa, "bad")}
          </div>
        </section>

        <!-- SLIDE 3: TRAINING VIEW + HSE ACTIVITY PLAN -->
        <section class="hb-tv-slide" data-title="TRAINING VIEW &amp; HSE ACTIVITY PLAN">
          <div class="hb-tv-grid-3">
            ${buildTvStatCard(icons.training, "Training Sessions", oTrain.sessions, mTrain.sessions, "info")}
            ${buildTvStatCard("👥", "Participants Trained", oTrain.participants, mTrain.participants, "info")}
            ${buildTvStatCard("⏱️", "Training Hours", oTrain.hours, mTrain.hours, "info")}
          </div>
          <div class="hb-tv-plan-grid">
            ${buildTvPlanSide("TODAY'S PLAN", todayDateLabel, todayPlan, "No activity planned for today.", false)}
            ${buildTvPlanSide("TOMORROW'S PLAN", tomorrowDateLabel, tomorrowPlan, "No activity planned for tomorrow.", true)}
          </div>
        </section>

        <!-- SLIDE 4: HSE ACTIVITIES + COMPLIANCE -->
        <section class="hb-tv-slide" data-title="HSE ACTIVITIES &amp; COMPLIANCE">
          <div class="hb-tv-grid-5">
            ${buildTvStatCard(icons.tbt, "Toolbox Talks", getV(oAct, ['Toolbox Talks Conducted']), getV(mAct, ['Toolbox Talks Conducted']), "info")}
            ${buildTvStatCard(icons.training, "Safety Trainings", getV(oAct, ['Safety Trainings']), getV(mAct, ['Safety Trainings']), "info")}
            ${buildTvStatCard(icons.inspection, "Inspections", getV(oAct, ['Safety Inspections']), getV(mAct, ['Safety Inspections']), "info")}
            ${buildTvStatCard(icons.audit, "Audits", getV(oAct, ['Safety Audits']), getV(mAct, ['Safety Audits']), "info")}
            ${buildTvStatCard(icons.drill, "Emergency Drills", getV(oAct, ['Emergency Drills']), getV(mAct, ['Emergency Drills']), "info")}
          </div>
          <div class="hb-tv-grid-3 hb-tv-comp-row">
            ${buildTvStatCard("📌", "Observations Raised", oRaised, mRaised, "bad")}
            ${buildTvStatCard("✅", "Observations Closed", oClosed, mClosed, "ok")}
            <div class="hb-tv-card3d tone-ok">
              <div class="hb-tv-card-head">
                <span class="hb-tv-card-icon">📊</span>
                <span class="hb-tv-card-label">Observation Closure %</span>
              </div>
              <div class="hb-tv-card-metrics">
                <div class="hb-tv-metric-box">
                  <span class="hb-tv-metric-cap">Entire Project</span>
                  <span class="hb-tv-metric-num">${oClosurePct}%</span>
                </div>
                <div class="hb-tv-metric-box is-month">
                  <span class="hb-tv-metric-cap">Current Month</span>
                  <span class="hb-tv-metric-num">${mClosurePct}%</span>
                </div>
              </div>
              <div class="hb-tv-comp-bar-wrap">
                <div class="hb-tv-comp-bar"><div class="fill" style="width:${mClosurePct}%"></div></div>
              </div>
            </div>
          </div>
        </section>

        <!-- SLIDE 5: SAFETY RECOGNITION -->
        <section class="hb-tv-slide" data-title="SAFETY RECOGNITION">
          <div class="hb-tv-rec-grid count-${Math.max(1, recItems.length)}">
            ${tvRecCardsHTML}
          </div>
        </section>

        <!-- SLIDE 6: A MESSAGE FOR EVERY LIFE -->
        <section class="hb-tv-slide" data-title="A MESSAGE FOR EVERY LIFE">
          <div class="hb-tv-card3d hb-tv-msg-card">
            <div class="hb-tv-msg-stage" id="hb-tv-msg-stage">
              ${tvMsgInitialHTML}
            </div>
          </div>
        </section>
      </div>

      <div class="hb-tv-footer" id="hb-tv-footer">
        <div class="hb-tv-datetime">
          <div class="hb-tv-dt-chip">
            <span class="hb-tv-dt-lbl">DATE</span>
            <span class="hb-tv-dt-val" id="hb-tv-date">${escapeHTML(nowDt.dateStr)}</span>
          </div>
          <div class="hb-tv-dt-chip is-time">
            <span class="hb-tv-dt-lbl">TIME</span>
            <span class="hb-tv-dt-val" id="hb-tv-clock">${escapeHTML(nowDt.timeStr)}</span>
          </div>
        </div>
        <div class="hb-tv-emg-strip">
          <span class="hb-tv-emg-title">🚨 EMERGENCY:</span>
          <div class="hb-tv-emg-pills">${tvEmgPillsHTML}</div>
        </div>
      </div>
    `;

    board.innerHTML = `
      <div class="hse-board tv-slide-0">
        
                <header class="hb-header">
          <div class="hb-header-side left-side">
            ${brandLogos.left ? `<img src="${brandLogos.left.dataUrl}" class="hb-logo" onload="this.classList.add(this.naturalWidth > this.naturalHeight ? 'landscape' : 'portrait')" />` : ''}
          </div>
          
          <div class="hb-header-text">
            <h1>SITE HSE PERFORMANCE BOARD</h1>
            <p>Project: ${escapeHTML(siteName)} | Month: ${escapeHTML(monthStr)}</p>
          </div>

         <div class="hb-header-side right-side">
            <div style="display:flex; align-items:center; gap:8px; margin-right:10px;">
              <span class="hb-date" style="font-size:12px; font-weight:700; opacity:0.9;" title="${options.fromCache ? 'Showing saved snapshot. Click Refresh for latest data.' : 'Latest refreshed data'}">${options.fromCache ? 'Last ' : ''}Updated: ${escapeHTML(data.latestDataDateDisplay || "No data available")}</span>
              <button type="button" class="hb-refresh-btn" id="hb-refresh-btn" title="Refresh dashboard data" aria-label="Refresh dashboard">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a9 9 0 1 1-2.64-6.36"/><polyline points="21 3 21 9 15 9"/></svg>
              </button>
              <button type="button" class="hb-fs-btn" id="hb-fullscreen-btn" title="Toggle fullscreen" aria-label="Toggle fullscreen">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M8 3H5a2 2 0 0 0-2 2v3m18 0V5a2 2 0 0 0-2-2h-3m0 18h3a2 2 0 0 0 2-2v-3M3 16v3a2 2 0 0 0 2 2h3"/></svg>
              </button>
            </div>
            ${brandLogos.right ? `<img src="${brandLogos.right.dataUrl}" class="hb-logo" onload="this.classList.add(this.naturalWidth > this.naturalHeight ? 'landscape' : 'portrait')" />` : ''}
          </div>
        </header>

        <div class="hb-subheader">ZERO HARM – ZERO COMPROMISE</div>

        ${tvTopbarHTML}

        <div class="hb-grid">
          <!-- COLUMN 1 -->
          <div class="hb-col">
 <div class="hb-manhours-wrap">

  <!-- THIS MONTH CARD (SAFE MANHOURS <-> MANDAYS) -->
  <div class="hb-mh-flip-card">
    <div class="hb-mh-flip-inner" id="hb-mh-month-inner">
      <div class="hb-mh-card hb-mh-face hb-mh-face-front">
        <svg class="hb-mh-shield" viewBox="0 0 64 72">
          <path d="M32 3 L57 13 V33 Q55 53 32 68 Q9 53 7 33 V13 Z"
            fill="#12345A" stroke="#12345A" stroke-width="2"/>
          <path d="M32 11 L50 18 V33 Q48 48 32 59 Q16 48 14 33 V18 Z"
            fill="#EAF4FF"/>
          <circle cx="43" cy="48" r="12" fill="#16A34A"/>
          <path d="M36 48 L41 53 L50 43"
            fill="none" stroke="#FFFFFF" stroke-width="3.5"
            stroke-linecap="round" stroke-linejoin="round"/>
        </svg>
        <div class="hb-mh-title">Safe Manhours</div>
        <div class="hb-mh-val">${fmt(mManhours)}</div>
        <div class="hb-mh-sub">This Month</div>
      </div>

      <div class="hb-mh-card hb-mh-face hb-mh-face-back">
        <svg class="hb-mh-shield" viewBox="0 0 64 72">
          <circle cx="32" cy="22" r="10" fill="#12345A"/>
          <path d="M14 54 Q14 37 32 37 Q50 37 50 54 Z" fill="#12345A"/>
          <circle cx="15" cy="27" r="6.5" fill="#12345A" opacity="0.6"/>
          <path d="M5 54 Q5 41 17 41" fill="none" stroke="#12345A" stroke-width="4" stroke-linecap="round" opacity="0.6"/>
          <circle cx="49" cy="27" r="6.5" fill="#12345A" opacity="0.6"/>
          <path d="M59 54 Q59 41 47 41" fill="none" stroke="#12345A" stroke-width="4" stroke-linecap="round" opacity="0.6"/>
        </svg>
        <div class="hb-mh-title">Mandays</div>
        <div class="hb-mh-val">${fmt(mMandays)}</div>
        <div class="hb-mh-sub">This Month</div>
      </div>
    </div>
  </div>

  <!-- ENTIRE PROJECT CARD (SAFE MANHOURS <-> MANDAYS) -->
  <div class="hb-mh-flip-card">
    <div class="hb-mh-flip-inner" id="hb-mh-overall-inner">
      <div class="hb-mh-card blue hb-mh-face hb-mh-face-front">
        <svg class="hb-mh-shield" viewBox="0 0 64 72">
          <path d="M32 3 L57 13 V33 Q55 53 32 68 Q9 53 7 33 V13 Z"
            fill="none" stroke="#FFFFFF" stroke-width="3"/>
          <path d="M32 11 L50 18 V33 Q48 48 32 59 Q16 48 14 33 V18 Z"
            fill="#FFFFFF" opacity="0.18"/>
          <circle cx="43" cy="48" r="12" fill="#16A34A"/>
          <path d="M36 48 L41 53 L50 43"
            fill="none" stroke="#FFFFFF" stroke-width="3.5"
            stroke-linecap="round" stroke-linejoin="round"/>
        </svg>
        <div class="hb-mh-title">Safe Manhours</div>
        <div class="hb-mh-val">${fmt(oManhours)}</div>
        <div class="hb-mh-sub">Entire Project</div>
      </div>

      <div class="hb-mh-card blue hb-mh-face hb-mh-face-back">
        <svg class="hb-mh-shield" viewBox="0 0 64 72">
          <circle cx="32" cy="22" r="10" fill="none" stroke="#FFFFFF" stroke-width="3"/>
          <circle cx="32" cy="22" r="10" fill="#FFFFFF" opacity="0.18"/>
          <path d="M14 54 Q14 37 32 37 Q50 37 50 54 Z" fill="#FFFFFF" opacity="0.22" stroke="#FFFFFF" stroke-width="3" stroke-linejoin="round"/>
          <circle cx="15" cy="27" r="6" fill="none" stroke="#FFFFFF" stroke-width="2.5" opacity="0.85"/>
          <circle cx="49" cy="27" r="6" fill="none" stroke="#FFFFFF" stroke-width="2.5" opacity="0.85"/>
        </svg>
        <div class="hb-mh-title">Mandays</div>
        <div class="hb-mh-val">${fmt(oMandays)}</div>
        <div class="hb-mh-sub">Entire Project</div>
      </div>
    </div>
  </div>

</div>

            <div class="hb-panel hb-stats-panel">
              <div class="hb-panel-title">HSE Statistics</div>
              <table class="hb-table">
                <thead><tr><th>Particulars</th><th>Entire Project</th><th>Current Month</th></tr></thead>
                <tbody>
                  <tr><td>${icons.fatality} Fatality</td><td class="val"><span class="hb-num hb-num-ok">${fmt(getV(oStats, ['Fatality']))}</span></td><td class="val"><span class="hb-num hb-num-ok">${fmt(getV(mStats, ['Fatality']))}</span></td></tr>
                  <tr><td>${icons.lti} Lost Time Injury (LTI)</td><td class="val"><span class="hb-num hb-num-ok">${fmt(getV(oStats, ['LTI']))}</span></td><td class="val"><span class="hb-num hb-num-ok">${fmt(getV(mStats, ['LTI']))}</span></td></tr>
                  <tr><td>${icons.mtc} Medical Treatment Case</td><td class="val"><span class="hb-num hb-num-ok">${fmt(getV(oStats, ['MTC']))}</span></td><td class="val"><span class="hb-num hb-num-ok">${fmt(getV(mStats, ['MTC']))}</span></td></tr>
                  <tr><td>${icons.fac} First Aid Case</td><td class="val"><span class="hb-num hb-num-ok">${fmt(getV(oStats, ['FAC']))}</span></td><td class="val"><span class="hb-num hb-num-ok">${fmt(getV(mStats, ['FAC']))}</span></td></tr>
                  <tr><td>${icons.near_miss} Near Miss</td><td class="val"><span class="hb-num hb-num-warn">${fmt(getV(oStats, ['Near_Miss']))}</span></td><td class="val"><span class="hb-num hb-num-warn">${fmt(getV(mStats, ['Near_Miss']))}</span></td></tr>
                  <tr><td>${icons.unsafe} Unsafe Acts / Cond.</td><td class="val"><span class="hb-num hb-num-bad">${fmt(getV(oStats, ['Unsafe_Acts']) + getV(oStats, ['Unsafe_Conditions']))}</span></td><td class="val"><span class="hb-num hb-num-bad">${fmt(getV(mStats, ['Unsafe_Acts']) + getV(mStats, ['Unsafe_Conditions']))}</span></td></tr>
                </tbody>
              </table>
            </div>

            <div class="hb-panel hb-training-panel">
              <div class="hb-panel-title">Training View</div>
              <table class="hb-table">
                <thead><tr><th>Particulars</th><th>Entire Project</th><th>Current Month</th></tr></thead>
                <tbody>
                  <tr><td>${icons.training} Sessions</td><td class="val"><span class="hb-num hb-num-info">${fmt(oTrain.sessions)}</span></td><td class="val"><span class="hb-num hb-num-info">${fmt(mTrain.sessions)}</span></td></tr>
                  <tr><td>Participants</td><td class="val"><span class="hb-num hb-num-info">${fmt(oTrain.participants)}</span></td><td class="val"><span class="hb-num hb-num-info">${fmt(mTrain.participants)}</span></td></tr>
                  <tr><td>Hours</td><td class="val"><span class="hb-num hb-num-info">${fmt(oTrain.hours)}</span></td><td class="val"><span class="hb-num hb-num-info">${fmt(mTrain.hours)}</span></td></tr>
                </tbody>
              </table>
            </div>
          </div>

          <!-- COLUMN 2 -->
          <div class="hb-col">
            <div class="hb-panel hb-act-panel">
              <div class="hb-panel-title">HSE Activities</div>
              <table class="hb-table">
                <thead><tr><th>Activity</th><th>Entire Project</th><th>Current Month</th></tr></thead>
                <tbody>
                  <tr><td>${icons.tbt} Toolbox Talks</td><td class="val"><span class="hb-num hb-num-info">${fmt(getV(oAct, ['Toolbox Talks Conducted']))}</span></td><td class="val"><span class="hb-num hb-num-info">${fmt(getV(mAct, ['Toolbox Talks Conducted']))}</span></td></tr>
                  <tr><td>${icons.training} Safety Trainings</td><td class="val"><span class="hb-num hb-num-info">${fmt(getV(oAct, ['Safety Trainings']))}</span></td><td class="val"><span class="hb-num hb-num-info">${fmt(getV(mAct, ['Safety Trainings']))}</span></td></tr>
                  <tr><td>${icons.inspection} Inspections</td><td class="val"><span class="hb-num hb-num-info">${fmt(getV(oAct, ['Safety Inspections']))}</span></td><td class="val"><span class="hb-num hb-num-info">${fmt(getV(mAct, ['Safety Inspections']))}</span></td></tr>
                  <tr><td>${icons.audit} Audits</td><td class="val"><span class="hb-num hb-num-info">${fmt(getV(oAct, ['Safety Audits']))}</span></td><td class="val"><span class="hb-num hb-num-info">${fmt(getV(mAct, ['Safety Audits']))}</span></td></tr>
                  <tr><td>${icons.drill} Emergency Drills</td><td class="val"><span class="hb-num hb-num-info">${fmt(getV(oAct, ['Emergency Drills']))}</span></td><td class="val"><span class="hb-num hb-num-info">${fmt(getV(mAct, ['Emergency Drills']))}</span></td></tr>
                </tbody>
              </table>
            </div>

            <div class="hb-panel hb-comp-panel">
              <div class="hb-panel-title">OBSERVATION VIEW</div>
              <table class="hb-table">
                <thead><tr><th>Metric</th><th>Entire Project</th><th>Current Month</th></tr></thead>
                <tbody>
                  <tr><td>Obs. Raised</td><td class="val"><span class="hb-num hb-num-bad">${fmt(oRaised)}</span></td><td class="val"><span class="hb-num hb-num-bad">${fmt(mRaised)}</span></td></tr>
                  <tr><td>Obs. Closed</td><td class="val"><span class="hb-num hb-num-ok">${fmt(oClosed)}</span></td><td class="val"><span class="hb-num hb-num-ok">${fmt(mClosed)}</span></td></tr>
                  <tr>
                    <td>Closure %</td>
                    <td class="val"><span class="hb-num hb-num-ok">${oClosurePct}%</span></td>
                    <td class="val"><span class="hb-num hb-num-ok">${mClosurePct}%</span></td>
                  </tr>
                </tbody>
              </table>
              <div class="hb-bar-wrap" style="padding: 8px;">
                <div class="hb-bar-head"><span>Current Month Progress</span><span>${mClosurePct}%</span></div>
                <div class="hb-bar"><div class="fill" style="width:${mClosurePct}%"></div></div>
              </div>
            </div>

            <div class="hb-panel hb-plan-panel">
              <div class="hb-panel-title">HSE Activity Plan</div>
              <div class="hb-plan-stage" id="hb-plan-stage">
                ${todayCardsHTML}
              </div>
            </div>
          </div>

          <!-- COLUMN 3 -->
          <div class="hb-col">
            <div class="hb-panel hb-recognition-panel">
              <div class="hb-panel-title">Safety Recognition</div>
              <div class="hb-rec-box hb-rec-stage" id="hb-rec-stage" style="justify-content: center; align-items: center; padding: 8px; overflow: hidden;">
                ${initialRecHTML}
              </div>
            </div>

            <div class="hb-panel hb-emergency-panel">
              <div class="hb-panel-title">Emergency Contacts Information</div>
              <div class="hb-emg-grid">
                ${emgHTML}
              </div>
            </div>

            <div class="hb-panel hb-msg-panel">
              <div class="hb-panel-title">A Message For Every Life</div>
              <div class="hb-msg-stage" id="hb-msg-stage">
                ${initialMsgHTML}
              </div>
            </div>
          </div>
        </div>

        ${tvStageAndFooterHTML}

        <footer class="hb-footer">
          <span>Updated: ${escapeHTML(data.latestDataDateDisplay || "No data available")}</span>
        </footer>
      </div>
    `;

    const fsBtn = $("hb-fullscreen-btn");
    if (fsBtn) fsBtn.addEventListener("click", toggleFullscreen);

    const refreshBtn = $("hb-refresh-btn");
    if (refreshBtn) {
      refreshBtn.addEventListener("click", async () => {
        if (isRefreshing) return;
        isRefreshing = true;
        refreshBtn.disabled = true;
        refreshBtn.classList.add("is-spinning");

        try {
          if (typeof window.__hseReloadDashboard === "function") {
            const res = await window.__hseReloadDashboard({ forceRefresh: true });
            if (res && res.ok) {
              showMessage("Dashboard refreshed.", "success");
            }
          }
        } finally {
          isRefreshing = false;
          const currentBtn = $("hb-refresh-btn");
          if (currentBtn) {
            currentBtn.disabled = false;
            currentBtn.classList.remove("is-spinning");
          }
        }
      });
    }

    if ($("hb-plan-stage")) {
      let showingTomorrow = false;
      planFlipTimer = setInterval(() => {
        const el = $("hb-plan-stage");
        if (!el || !document.body.contains(el)) {
          clearPlanFlipTimer();
          return;
        }
        el.classList.add("is-flipping");
        setTimeout(() => {
          const stage = $("hb-plan-stage");
          if (!stage) return;
          showingTomorrow = !showingTomorrow;
          stage.innerHTML = showingTomorrow ? tomorrowCardsHTML : todayCardsHTML;
          stage.classList.remove("is-flipping");
        }, 220);
      }, 5000);
    }

    if (recItems.length > 1 && $("hb-rec-stage")) {
      let recIdx = 0;
      recFlipTimer = setInterval(() => {
        const el = $("hb-rec-stage");
        if (!el || !document.body.contains(el)) {
          clearRecFlipTimer();
          return;
        }
        el.classList.add("is-flipping");
        setTimeout(() => {
          const stage = $("hb-rec-stage");
          if (!stage) return;
          recIdx = (recIdx + 1) % recItems.length;
          stage.innerHTML = buildRecCardHTML(recItems[recIdx], recIdx, recItems.length);
          stage.classList.remove("is-flipping");
        }, 220);
      }, 5000);
    }

    if (msgItems.length >= 2 && ($("hb-msg-flip-inner") || $("hb-tv-msg-flip-inner"))) {
      let msgIdx = 0;
      let msgDeg = 0;
      msgFlipTimer = setInterval(() => {
        const inner = $("hb-msg-flip-inner");
        const tvInner = $("hb-tv-msg-flip-inner");
        if ((!inner && !tvInner) || (inner && !document.body.contains(inner))) {
          clearMsgFlipTimer();
          return;
        }
        const nextIdx = (msgIdx + 1) % msgItems.length;
        const nextShowFront = ((msgDeg / 180) % 2) !== 0;
        const faceSel = nextShowFront ? ".hb-msg-face-front" : ".hb-msg-face-back";
        const faceHtml = buildMsgFaceHTML(msgItems[nextIdx], nextIdx, msgItems.length);
        if (inner) {
          const targetFace = inner.querySelector(faceSel);
          if (targetFace) targetFace.innerHTML = faceHtml;
        }
        if (tvInner) {
          const tvTarget = tvInner.querySelector(faceSel);
          if (tvTarget) tvTarget.innerHTML = faceHtml;
        }
        msgIdx = nextIdx;
        msgDeg += 180;
        if (inner) inner.style.transform = `rotateY(${msgDeg}deg)`;
        if (tvInner) tvInner.style.transform = `rotateY(${msgDeg}deg)`;
      }, 5000);
    }

    clearMhFlipTimer();
    if ($("hb-mh-month-inner") && $("hb-mh-overall-inner")) {
      let mhDeg = 0;
      mhFlipTimer = setInterval(() => {
        const mInner = $("hb-mh-month-inner");
        const oInner = $("hb-mh-overall-inner");
        const tvMInner = $("hb-tv-mh-month-inner");
        const tvOInner = $("hb-tv-mh-overall-inner");
        if (!mInner || !oInner || !document.body.contains(mInner)) {
          clearMhFlipTimer();
          return;
        }
        mhDeg += 180;
        mInner.style.transform = `rotateY(${mhDeg}deg)`;
        oInner.style.transform = `rotateY(${mhDeg}deg)`;
        if (tvMInner) tvMInner.style.transform = `rotateY(${mhDeg}deg)`;
        if (tvOInner) tvOInner.style.transform = `rotateY(${mhDeg}deg)`;
      }, 5000);
    }

    // Bind TV slide controls
    document.querySelectorAll(".hb-tv-dot").forEach(dot => {
      dot.addEventListener("click", () => {
        applyTvSlide(Number(dot.dataset.slide || 0), true);
      });
    });

    const prevBtn = $("hb-tv-prev");
    if (prevBtn) prevBtn.addEventListener("click", () => applyTvSlide(tvSlideIndex - 1, true));

    const nextBtn = $("hb-tv-next");
    if (nextBtn) nextBtn.addEventListener("click", () => applyTvSlide(tvSlideIndex + 1, true));

    const pauseBtn = $("hb-tv-pause");
    if (pauseBtn) {
      pauseBtn.addEventListener("click", () => {
        tvPaused = !tvPaused;
        pauseBtn.textContent = tvPaused ? "▶" : "⏸";
        pauseBtn.title = tvPaused ? "Resume auto-slide" : "Pause auto-slide";
        if (tvPaused) {
          if (tvSlideTimer) {
            clearInterval(tvSlideTimer);
            tvSlideTimer = null;
          }
          restartTvProgressBar();
        } else {
          applyTvSlide(tvSlideIndex, true);
        }
      });
    }

    if (document.body.classList.contains("is-fullscreen") || document.fullscreenElement) {
      startTvMode(false);
    } else {
      stopTvMode();
    }
  }
function renderEmpty() {
    clearPlanFlipTimer();
    clearRecFlipTimer();
    clearMsgFlipTimer();
    clearMhFlipTimer();
    stopTvMode();
    const board = $("dashboard-page");
    if (board) board.innerHTML = `<p style="padding:20px;text-align:center;">No dashboard data available. Please select a site.</p>`;
  }

function reset() {
    clearPlanFlipTimer();
    clearRecFlipTimer();
    clearMsgFlipTimer();
    clearMhFlipTimer();
    stopTvMode();
    dashSettings = {};
    brandLogos = { left: null, right: null };
    assetHashes = { left: "", right: "", key_message: "" };
    recPhotoCache = {};
    assetsLoaded = false;
    assetsPromise = null;
    isRefreshing = false;
  }

  return { render, renderEmpty, refreshAssets, reset };
}

window.__hseDashboard = dashModule;
