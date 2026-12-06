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
  let assetHashes = { left: "", right: "", key_message: "" };
  let recPhotoCache = {};
  let assetsLoaded = false;
  let assetsPromise = null;
 let isRefreshing = false;
  let fsListenerBound = false;
  let planFlipTimer = null;

  function clearPlanFlipTimer() {
    if (planFlipTimer) {
      clearInterval(planFlipTimer);
      planFlipTimer = null;
    }
  }

  function ensureFullscreenListener() {
    if (fsListenerBound) return;
    fsListenerBound = true;
    document.addEventListener("fullscreenchange", () => {
      document.body.classList.toggle("is-fullscreen", !!document.fullscreenElement);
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

    const [cachedSet, leftImg, rightImg, kmImg] = await Promise.all([
      C.getSettings(uid),
      C.getImage(uid, "left"),
      C.getImage(uid, "right"),
      C.getImage(uid, "key_message")
    ]);

    if (!cachedSet || !cachedSet.settings) return false;

    const cloned = JSON.parse(JSON.stringify(cachedSet.settings));
    if (kmImg && kmImg.dataUrl) {
      cloned.key_message = cloned.key_message || {};
      cloned.key_message.image = kmImg.dataUrl;
      assetHashes.key_message = kmImg.hash || cloned.key_message.imageHash || "";
    } else {
      assetHashes.key_message = "";
    }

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
      const settingsPayload = assetHashes.key_message
        ? { knownHashes: { key_message: assetHashes.key_message } }
        : {};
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
        const prevKmImg = dashSettings.key_message?.image || "";
        const nextKm = incoming.key_message || {};

        if (nextKm.imageUnchanged && prevKmImg) {
          nextKm.image = prevKmImg;
          assetHashes.key_message = nextKm.imageHash || assetHashes.key_message;
        } else if (nextKm.image) {
          assetHashes.key_message = nextKm.imageHash || "";
          if (C && uid) {
            await C.setImage(uid, "key_message", {
              dataUrl: nextKm.image,
              hash: assetHashes.key_message
            });
          }
        } else {
          assetHashes.key_message = "";
          if (C && uid) await C.deleteImage(uid, "key_message");
        }

        incoming.key_message = nextKm;
        dashSettings = incoming;

        if (C && uid) {
          const toStore = JSON.parse(JSON.stringify(incoming));
          if (toStore.key_message) delete toStore.key_message.image;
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

    // Key Safety Message (Image or Text)
    const keyMsg = dashSettings.key_message || {};
      const keyMsgHTML = keyMsg.image 
      ? `<img src="${keyMsg.image}" />`
      : `<div class="hb-msg-text">${escapeHTML(keyMsg.value || "Work Safe, Go Home Safe")}</div>`;

    // Emergency Info (Dynamic from settings or default)
    const emgList = dashSettings.emergency_info?.value || [
      { label: "Ambulance", value: data.emergency?.Ambulance_Number || "—" },
      { label: "Fire", value: data.emergency?.Fire_Number || "—" }
    ];
    const emgHTML = emgList.map(e => `<div><strong>${escapeHTML(e.label)}:</strong> ${escapeHTML(e.value)}</div>`).join("");

    clearPlanFlipTimer();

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

    board.innerHTML = `
      <div class="hse-board">
        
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
              <span class="hb-date" style="font-size:12px; font-weight:700; opacity:0.9;" title="${options.fromCache ? 'Showing saved snapshot. Click Refresh for latest data.' : 'Latest refreshed data'}">${options.fromCache ? 'Last •' : ''}Updated: ${escapeHTML(data.latestDataDateDisplay || "No data available")}</span>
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

        <div class="hb-grid">
          <!-- COLUMN 1 -->
          <div class="hb-col">
 <div class="hb-manhours-wrap">

  <!-- THIS MONTH CARD -->
  <div class="hb-mh-card">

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

  <!-- ENTIRE PROJECT CARD -->
  <div class="hb-mh-card blue">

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

</div>

            <div class="hb-panel hb-stats-panel">
              <div class="hb-panel-title">HSE Statistics</div>
              <table class="hb-table">
                <thead><tr><th>Particulars</th><th>Entire Project</th><th>Current Month</th></tr></thead>
                <tbody>
                  <tr><td>${icons.fatality} Fatality</td><td class="val">${fmt(getV(oStats, ['Fatality']))}</td><td class="val">${fmt(getV(mStats, ['Fatality']))}</td></tr>
                  <tr><td>${icons.lti} Lost Time Injury (LTI)</td><td class="val">${fmt(getV(oStats, ['LTI']))}</td><td class="val">${fmt(getV(mStats, ['LTI']))}</td></tr>
                  <tr><td>${icons.mtc} Medical Treatment Case</td><td class="val">${fmt(getV(oStats, ['MTC']))}</td><td class="val">${fmt(getV(mStats, ['MTC']))}</td></tr>
                  <tr><td>${icons.fac} First Aid Case</td><td class="val">${fmt(getV(oStats, ['FAC']))}</td><td class="val">${fmt(getV(mStats, ['FAC']))}</td></tr>
                  <tr><td>${icons.near_miss} Near Miss</td><td class="val">${fmt(getV(oStats, ['Near_Miss']))}</td><td class="val">${fmt(getV(mStats, ['Near_Miss']))}</td></tr>
                  <tr><td>${icons.unsafe} Unsafe Acts / Cond.</td><td class="val">${fmt(getV(oStats, ['Unsafe_Acts']) + getV(oStats, ['Unsafe_Conditions']))}</td><td class="val">${fmt(getV(mStats, ['Unsafe_Acts']) + getV(mStats, ['Unsafe_Conditions']))}</td></tr>
                </tbody>
              </table>
            </div>

            <div class="hb-panel hb-training-panel">
              <div class="hb-panel-title">Training View</div>
              <table class="hb-table">
                <thead><tr><th>Particulars</th><th>Entire Project</th><th>Current Month</th></tr></thead>
                <tbody>
                  <tr><td>${icons.training} Sessions</td><td class="val">${fmt(oTrain.sessions)}</td><td class="val">${fmt(mTrain.sessions)}</td></tr>
                  <tr><td>Participants</td><td class="val">${fmt(oTrain.participants)}</td><td class="val">${fmt(mTrain.participants)}</td></tr>
                  <tr><td>Hours</td><td class="val">${fmt(oTrain.hours)}</td><td class="val">${fmt(mTrain.hours)}</td></tr>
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
                  <tr><td>${icons.tbt} Toolbox Talks</td><td class="val">${fmt(getV(oAct, ['Toolbox Talks Conducted']))}</td><td class="val">${fmt(getV(mAct, ['Toolbox Talks Conducted']))}</td></tr>
                  <tr><td>${icons.training} Safety Trainings</td><td class="val">${fmt(getV(oAct, ['Safety Trainings']))}</td><td class="val">${fmt(getV(mAct, ['Safety Trainings']))}</td></tr>
                  <tr><td>${icons.inspection} Inspections</td><td class="val">${fmt(getV(oAct, ['Safety Inspections']))}</td><td class="val">${fmt(getV(mAct, ['Safety Inspections']))}</td></tr>
                  <tr><td>${icons.audit} Audits</td><td class="val">${fmt(getV(oAct, ['Safety Audits']))}</td><td class="val">${fmt(getV(mAct, ['Safety Audits']))}</td></tr>
                  <tr><td>${icons.drill} Emergency Drills</td><td class="val">${fmt(getV(oAct, ['Emergency Drills']))}</td><td class="val">${fmt(getV(mAct, ['Emergency Drills']))}</td></tr>
                </tbody>
              </table>
            </div>

            <div class="hb-panel hb-comp-panel">
              <div class="hb-panel-title">OBSERVATION VIEW</div>
              <table class="hb-table">
                <thead><tr><th>Metric</th><th>Entire Project</th><th>Current Month</th></tr></thead>
                <tbody>
                  <tr><td>Obs. Raised</td><td class="val">${fmt(oRaised)}</td><td class="val">${fmt(mRaised)}</td></tr>
                  <tr><td>Obs. Closed</td><td class="val">${fmt(oClosed)}</td><td class="val">${fmt(mClosed)}</td></tr>
                  <tr>
                    <td>Closure %</td>
                    <td class="val" style="color:#1e7a3d">${oClosurePct}%</td>
                    <td class="val" style="color:#1e7a3d">${mClosurePct}%</td>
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
              <div class="hb-rec-box" style="justify-content: center; align-items: center; gap: 10px; padding: 8px; overflow: hidden;">
                ${(() => {
                  let recList = [];
                  if (Array.isArray(data.recognition?.list)) recList = data.recognition.list;
                  else if (data.recognition && data.recognition.Employee_Name) recList = [data.recognition];

                  recList = recList.filter(Boolean).slice(0, 3);

                  if (recList.length === 0) {
                    return `
                      <div style="text-align:center;">
                        <div style="width:58px; height:58px; border-radius:50%; background:#e2ecf7; margin:0 auto; display:flex; align-items:center; justify-content:center; font-size:24px; color:#0e5aa7;">★</div>
                        <div style="font-size:12px; font-weight:700; margin-top:6px; color:#475467;">To be announced</div>
                      </div>
                    `;
                  }

                  const count = recList.length;
                  const avatarSize = count === 1 ? 64 : (count === 2 ? 54 : 46);

                  return recList.map(r => {
                    const photo = r.Photo_URL || r.photoUrl || "";
                    const name = String(r.Employee_Name || r.employeeName || r.name || "").trim() || "To be announced";
                    const designation = String(r.Designation || r.designation || "").trim();
                    const contractor = String(r.Contractor || r.contractor || "").trim();
                    const firstCh = name.charAt(0).toUpperCase();
                    const letter = /^[A-Z0-9]$/.test(firstCh) ? firstCh : "★";

                    const avatarHTML = photo
                      ? `<img src="${escapeHTML(photo)}" alt="${escapeHTML(name)}" style="width:${avatarSize}px; height:${avatarSize}px; border-radius:50%; object-fit:cover; border:2px solid #d4af37; flex-shrink:0;" />`
                      : `<div style="width:${avatarSize}px; height:${avatarSize}px; border-radius:50%; background:#12345a; color:#ffffff; ${count === 1 ? "" : "margin:0 auto;"} display:flex; align-items:center; justify-content:center; font-weight:800; font-size:${Math.round(avatarSize * 0.44)}px; border:2px solid #d4af37; flex-shrink:0;">${escapeHTML(letter)}</div>`;

                    if (count === 1) {
                      return `
                        <div style="display:flex; align-items:center; justify-content:center; gap:14px; width:100%; max-width:340px; padding:8px 12px; background:#f8fbff; border:1px solid #dce9f8; border-radius:10px;">
                          ${avatarHTML}
                          <div style="text-align:left; min-width:0;">
                            <div style="font-size:13px; font-weight:800; color:#10243a; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${escapeHTML(name)}</div>
                            ${designation ? `<div style="font-size:11px; font-weight:600; color:#1e7a3d; margin-top:2px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${escapeHTML(designation)}</div>` : ""}
                            ${contractor ? `<div style="font-size:10px; color:#475467; margin-top:1px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${escapeHTML(contractor)}</div>` : ""}
                          </div>
                        </div>
                      `;
                    }

                    return `
                      <div style="flex:1 1 0; min-width:0; text-align:center; padding:6px 4px; background:#f8fbff; border:1px solid #dce9f8; border-radius:10px; display:flex; flex-direction:column; align-items:center; justify-content:center;">
                        ${avatarHTML}
                        <div style="width:100%; font-size:${count === 2 ? 12 : 11}px; font-weight:800; margin-top:5px; color:#10243a; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${escapeHTML(name)}</div>
                        ${designation ? `<div style="width:100%; font-size:10px; font-weight:600; color:#1e7a3d; margin-top:1px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${escapeHTML(designation)}</div>` : ""}
                        ${contractor ? `<div style="width:100%; font-size:9px; color:#475467; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${escapeHTML(contractor)}</div>` : ""}
                      </div>
                    `;
                  }).join("");
                })()}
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
              <div style="height:100%; display:flex; align-items:center; justify-content:center; padding:10px;">
                ${keyMsgHTML}
              </div>
            </div>
          </div>
        </div>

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
  }

  function renderEmpty() {
    clearPlanFlipTimer();
    const board = $("dashboard-page");
    if (board) board.innerHTML = `<p style="padding:20px;text-align:center;">No dashboard data available. Please select a site.</p>`;
  }

function reset() {
    clearPlanFlipTimer();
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
