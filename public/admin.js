import {
  ADMIN_EMAILS,
  firebaseConfig,
  isFirebaseConfigured,
  DEFAULT_SITE_CONFIG,
  DEFAULT_LINKS
} from "./firebase-config.js";

const LOCAL_EVENTS_KEY = "uciron_links_demo_events_v1";
const LOCAL_CONFIG_KEY = "uciron_links_demo_config_v1";
const LOCAL_LINKS_KEY = "uciron_links_demo_links_v1";

let isDemoMode = false;
let auth = null;
let authMod = null;
let db = null;
let fsMod = null;

let currentDays = 7;
let cachedEvents = [];
let cachedLinks = [];
let cachedConfig = structuredClone(DEFAULT_SITE_CONFIG);

const SOURCE_LABELS = {
  instagram: "Instagram",
  tiktok: "TikTok",
  whatsapp: "WhatsApp",
  facebook: "Facebook",
  google: "Google",
  direct: "Directo",
  other: "Otros"
};

const DEVICE_LABELS = {
  mobile: "Celular",
  desktop: "PC / Notebook",
  tablet: "Tablet"
};

function showToast(msg) {
  const el = document.getElementById("toast");
  if (!el) return;
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => { el.hidden = true; }, 2600);
}

function showAuthError(msg) {
  const el = document.getElementById("authError");
  el.textContent = msg;
  el.hidden = false;
}

function dayStringFromDate(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function shortDayLabel(isoDay) {
  const [, m, d] = isoDay.split("-");
  return `${d}/${m}`;
}

function getDemoEvents() {
  try {
    const raw = JSON.parse(localStorage.getItem(LOCAL_EVENTS_KEY) || "[]");
    if (raw.length > 0) return raw;
  } catch {
    // ignore
  }
  // Datos de muestra realistas solo para Modo Demo Local (antes de vincular Firebase)
  const samples = [];
  const sources = ["instagram", "instagram", "instagram", "whatsapp", "direct", "tiktok"];
  const devices = ["mobile", "mobile", "mobile", "mobile", "desktop"];
  const links = DEFAULT_LINKS;
  for (let offset = 6; offset >= 0; offset--) {
    const dt = new Date();
    dt.setDate(dt.getDate() - offset);
    const day = dayStringFromDate(dt);
    const viewsCount = 12 + ((6 - offset) * 3) + (offset % 2 === 0 ? 4 : 0);
    for (let i = 0; i < viewsCount; i++) {
      samples.push({
        type: "page_view",
        linkId: "home",
        linkTitle: "Visita principal",
        source: sources[i % sources.length],
        device: devices[i % devices.length],
        day,
        tsMs: dt.getTime()
      });
    }
    const clicksCount = Math.round(viewsCount * 0.62);
    for (let j = 0; j < clicksCount; j++) {
      const target = links[j % links.length];
      samples.push({
        type: "link_click",
        linkId: target.id,
        linkTitle: target.title,
        source: sources[j % sources.length],
        device: devices[j % devices.length],
        day,
        tsMs: dt.getTime()
      });
    }
  }
  return samples;
}

function getDemoLinks() {
  try {
    const raw = localStorage.getItem(LOCAL_LINKS_KEY);
    if (raw) return JSON.parse(raw);
  } catch {
    // ignore
  }
  return structuredClone(DEFAULT_LINKS);
}

function getDemoConfig() {
  try {
    const raw = localStorage.getItem(LOCAL_CONFIG_KEY);
    if (raw) return { ...DEFAULT_SITE_CONFIG, ...JSON.parse(raw) };
  } catch {
    // ignore
  }
  return structuredClone(DEFAULT_SITE_CONFIG);
}

async function loadAllAdminData() {
  if (isDemoMode) {
    cachedConfig = getDemoConfig();
    cachedLinks = getDemoLinks().sort((a, b) => (a.order ?? 99) - (b.order ?? 99));
    cachedEvents = getDemoEvents();
    renderStats();
    renderAdminLinks();
    fillProfileForm();
    return;
  }

  try {
    const cutoff = new Date();
    cutoff.setDate(cutoff.getDate() - (currentDays === 0 ? 365 : currentDays));
    cutoff.setHours(0, 0, 0, 0);

    const eventsQuery = currentDays === 0
      ? fsMod.query(fsMod.collection(db, "analytics_events"), fsMod.orderBy("ts", "desc"), fsMod.limit(5000))
      : fsMod.query(
          fsMod.collection(db, "analytics_events"),
          fsMod.where("ts", ">=", fsMod.Timestamp.fromDate(cutoff)),
          fsMod.orderBy("ts", "desc"),
          fsMod.limit(5000)
        );

    const [cfgSnap, linksSnap, eventsSnap] = await Promise.all([
      fsMod.getDoc(fsMod.doc(db, "site", "config")),
      fsMod.getDocs(fsMod.query(fsMod.collection(db, "links"), fsMod.orderBy("order", "asc"))),
      fsMod.getDocs(eventsQuery)
    ]);

    cachedConfig = cfgSnap.exists()
      ? { ...DEFAULT_SITE_CONFIG, ...cfgSnap.data() }
      : structuredClone(DEFAULT_SITE_CONFIG);

    cachedLinks = linksSnap.empty
      ? []
      : linksSnap.docs.map((d) => ({ id: d.id, ...d.data() }));

    cachedEvents = eventsSnap.docs.map((d) => {
      const data = d.data();
      const tsMs = data.ts?.toMillis ? data.ts.toMillis() : Date.now();
      return { id: d.id, ...data, tsMs };
    });

    renderStats();
    renderAdminLinks();
    fillProfileForm();
  } catch (err) {
    console.error("Error cargando datos admin:", err);
    showToast("Error leyendo Firestore. Verificá las reglas y tu sesión.");
  }
}

function filterEventsByPeriod(events) {
  if (currentDays === 0) return events;
  const start = new Date();
  start.setDate(start.getDate() - (currentDays - 1));
  start.setHours(0, 0, 0, 0);
  const startKey = dayStringFromDate(start);
  return events.filter((e) => (e.day || "") >= startKey);
}

function renderRanking(containerId, countsMap, total, emptyText) {
  const el = document.getElementById(containerId);
  el.innerHTML = "";
  const entries = Object.entries(countsMap).sort((a, b) => b[1] - a[1]);
  if (entries.length === 0) {
    el.innerHTML = `<div class="empty-state">${emptyText}</div>`;
    return;
  }
  const maxVal = entries[0][1] || 1;
  for (const [label, count] of entries) {
    const pct = total > 0 ? Math.round((count / total) * 100) : 0;
    const widthPct = Math.max(4, Math.round((count / maxVal) * 100));
    const item = document.createElement("div");
    item.className = "rank-item";
    item.innerHTML = `
      <div class="rank-row">
        <span class="rank-label"></span>
        <strong class="rank-val">${count} (${pct}%)</strong>
      </div>
      <div class="rank-track"><div class="rank-fill" style="width:${widthPct}%"></div></div>
    `;
    item.querySelector(".rank-label").textContent = label;
    el.appendChild(item);
  }
}

function renderDailyChart(events) {
  const container = document.getElementById("dailyChart");
  container.innerHTML = "";

  const daysCount = currentDays === 1 ? 1 : currentDays === 30 ? 14 : 7;
  const dayBuckets = [];
  for (let i = daysCount - 1; i >= 0; i--) {
    const dt = new Date();
    dt.setDate(dt.getDate() - i);
    dayBuckets.push({ day: dayStringFromDate(dt), views: 0, clicks: 0 });
  }
  const byDay = Object.fromEntries(dayBuckets.map((b) => [b.day, b]));

  for (const ev of events) {
    const bucket = byDay[ev.day];
    if (!bucket) continue;
    if (ev.type === "page_view") bucket.views++;
    if (ev.type === "link_click" || ev.type === "social_click") bucket.clicks++;
  }

  const maxMetric = Math.max(1, ...dayBuckets.map((b) => Math.max(b.views, b.clicks)));

  for (const b of dayBuckets) {
    const vH = b.views > 0 ? Math.max(6, Math.round((b.views / maxMetric) * 116)) : 3;
    const cH = b.clicks > 0 ? Math.max(6, Math.round((b.clicks / maxMetric) * 116)) : 3;
    const col = document.createElement("div");
    col.className = "chart-col";
    col.innerHTML = `
      <div class="chart-bars" title="${b.day}: ${b.views} visitas · ${b.clicks} clics">
        <div class="bar bar-views" style="height:${vH}px"></div>
        <div class="bar bar-clicks" style="height:${cH}px"></div>
      </div>
      <span class="chart-day">${shortDayLabel(b.day)}</span>
      <span class="chart-counts">${b.views}/${b.clicks}</span>
    `;
    container.appendChild(col);
  }
}

function renderStats() {
  const events = filterEventsByPeriod(cachedEvents);

  let views = 0;
  let clicks = 0;
  let shares = 0;
  const linkCounts = {};
  const sourceCounts = {};
  const deviceCounts = {};

  for (const ev of events) {
    if (ev.type === "page_view") {
      views++;
      const sLabel = SOURCE_LABELS[ev.source] || "Directo";
      sourceCounts[sLabel] = (sourceCounts[sLabel] || 0) + 1;
      const dLabel = DEVICE_LABELS[ev.device] || "Celular";
      deviceCounts[dLabel] = (deviceCounts[dLabel] || 0) + 1;
    } else if (ev.type === "link_click" || ev.type === "social_click") {
      clicks++;
      const title = ev.linkTitle || ev.linkId || "Enlace";
      linkCounts[title] = (linkCounts[title] || 0) + 1;
    } else if (ev.type === "share") {
      shares++;
    }
  }

  const ctr = views > 0 ? ((clicks / views) * 100).toFixed(1) : "0.0";
  document.getElementById("kpiViews").textContent = views.toLocaleString("es-AR");
  document.getElementById("kpiClicks").textContent = clicks.toLocaleString("es-AR");
  document.getElementById("kpiCtr").textContent = `${ctr}%`;
  document.getElementById("kpiShares").textContent = shares.toLocaleString("es-AR");

  renderDailyChart(events);
  renderRanking("linksRanking", linkCounts, clicks, "Todavía no hay clics registrados en este período.");
  renderRanking("sourcesList", sourceCounts, views, "Sin visitas en este período.");
  renderRanking("devicesList", deviceCounts, views, "Sin visitas en este período.");
}

function renderAdminLinks() {
  const list = document.getElementById("adminLinksList");
  list.innerHTML = "";

  if (cachedLinks.length === 0) {
    list.innerHTML = `<div class="admin-card empty-state">No tenés enlaces cargados todavía en Firestore. Tocá <strong>"Cargar base inicial"</strong> arriba para crear tus 4 links de Uciron automáticamente.</div>`;
    return;
  }

  const sorted = [...cachedLinks].sort((a, b) => (a.order ?? 99) - (b.order ?? 99));
  sorted.forEach((link, idx) => {
    const row = document.createElement("article");
    row.className = `admin-link-row${link.active === false ? " is-inactive" : ""}`;

    const info = document.createElement("div");
    info.className = "admin-link-info";

    const tag = document.createElement("span");
    tag.className = "admin-link-tag";
    tag.textContent = link.type === "featured" ? "Destacado" : "Botón";

    const meta = document.createElement("div");
    const title = document.createElement("h3");
    title.className = "admin-link-title";
    title.textContent = link.title;
    const url = document.createElement("div");
    url.className = "admin-link-url";
    url.textContent = link.url;
    meta.appendChild(title);
    meta.appendChild(url);

    info.appendChild(tag);
    info.appendChild(meta);

    const controls = document.createElement("div");
    controls.className = "admin-link-controls";

    const upBtn = document.createElement("button");
    upBtn.type = "button";
    upBtn.className = "mini-btn";
    upBtn.textContent = "↑";
    upBtn.disabled = idx === 0;
    upBtn.addEventListener("click", () => moveLink(idx, -1));

    const downBtn = document.createElement("button");
    downBtn.type = "button";
    downBtn.className = "mini-btn";
    downBtn.textContent = "↓";
    downBtn.disabled = idx === sorted.length - 1;
    downBtn.addEventListener("click", () => moveLink(idx, 1));

    const toggleBtn = document.createElement("button");
    toggleBtn.type = "button";
    toggleBtn.className = "mini-btn";
    toggleBtn.textContent = link.active === false ? "Activar" : "Ocultar";
    toggleBtn.addEventListener("click", () => toggleLinkActive(link));

    const editBtn = document.createElement("button");
    editBtn.type = "button";
    editBtn.className = "mini-btn";
    editBtn.textContent = "Editar";
    editBtn.addEventListener("click", () => openLinkModal(link));

    const delBtn = document.createElement("button");
    delBtn.type = "button";
    delBtn.className = "mini-btn mini-btn-danger";
    delBtn.textContent = "Eliminar";
    delBtn.addEventListener("click", () => deleteLink(link));

    controls.append(upBtn, downBtn, toggleBtn, editBtn, delBtn);
    row.append(info, controls);
    list.appendChild(row);
  });
}

function fillProfileForm() {
  document.getElementById("cfgHandle").value = cachedConfig.handle || "@Uciron.tcg";
  document.getElementById("cfgTheme").value = cachedConfig.theme || "lavender";
  document.getElementById("cfgBio").value = cachedConfig.bio || "";
  document.getElementById("cfgAnnouncement").value = cachedConfig.announcement || "";
  document.getElementById("cfgInstagram").value = cachedConfig.socials?.instagram || "";
  document.getElementById("cfgTiktok").value = cachedConfig.socials?.tiktok || "";
  document.getElementById("cfgWhatsapp").value = cachedConfig.socials?.whatsapp || "";
}

function openLinkModal(link = null) {
  document.getElementById("linkModalTitle").textContent = link ? "Editar enlace" : "Nuevo enlace";
  document.getElementById("linkId").value = link?.id || "";
  document.getElementById("linkTitle").value = link?.title || "";
  document.getElementById("linkSubtitle").value = link?.subtitle || "";
  document.getElementById("linkUrl").value = link?.url || "";
  document.getElementById("linkType").value = link?.type || "standard";
  document.getElementById("linkIcon").value = link?.icon || "uciron";
  document.getElementById("linkImage").value = link?.image || "";
  document.getElementById("linkBadge").value = link?.badge || "";
  document.getElementById("linkActive").checked = link ? link.active !== false : true;
  document.getElementById("linkModal").hidden = false;
}

function closeLinkModal() {
  document.getElementById("linkModal").hidden = true;
}

async function saveLinkFromModal(e) {
  e.preventDefault();
  const idInput = document.getElementById("linkId").value.trim();
  const existing = cachedLinks.find((l) => l.id === idInput);
  const title = document.getElementById("linkTitle").value.trim();
  const subtitle = document.getElementById("linkSubtitle").value.trim();
  const url = document.getElementById("linkUrl").value.trim();
  const type = document.getElementById("linkType").value;
  const icon = document.getElementById("linkIcon").value;
  const image = document.getElementById("linkImage").value.trim();
  const badge = document.getElementById("linkBadge").value.trim();
  const active = document.getElementById("linkActive").checked;

  if (!title || !/^https?:\/\//i.test(url)) {
    showToast("Ingresá un título y una URL válida con https://");
    return;
  }

  const order = existing ? (existing.order ?? 0) : cachedLinks.length;
  const docId = idInput || `link-${Date.now()}`;

  if (isDemoMode) {
    const updated = { id: docId, title, subtitle, url, type, icon, image, badge, order, active };
    if (existing) {
      cachedLinks = cachedLinks.map((l) => (l.id === docId ? updated : l));
    } else {
      cachedLinks.push(updated);
    }
    localStorage.setItem(LOCAL_LINKS_KEY, JSON.stringify(cachedLinks));
    closeLinkModal();
    renderAdminLinks();
    showToast("Enlace guardado (Modo Demo)");
    return;
  }

  try {
    const nowTs = fsMod.serverTimestamp();
    const payload = {
      title,
      subtitle,
      url,
      type,
      image,
      badge,
      icon,
      order,
      active,
      createdAt: existing?.createdAt || nowTs,
      updatedAt: nowTs
    };
    await fsMod.setDoc(fsMod.doc(db, "links", docId), payload);
    closeLinkModal();
    showToast("¡Enlace guardado en vivo!");
    await loadAllAdminData();
  } catch (err) {
    console.error(err);
    showToast("Error al guardar el enlace.");
  }
}

async function moveLink(index, direction) {
  const sorted = [...cachedLinks].sort((a, b) => (a.order ?? 99) - (b.order ?? 99));
  const targetIdx = index + direction;
  if (targetIdx < 0 || targetIdx >= sorted.length) return;

  [sorted[index], sorted[targetIdx]] = [sorted[targetIdx], sorted[index]];
  sorted.forEach((l, i) => { l.order = i; });
  cachedLinks = sorted;

  if (isDemoMode) {
    localStorage.setItem(LOCAL_LINKS_KEY, JSON.stringify(cachedLinks));
    renderAdminLinks();
    showToast("Orden actualizado");
    return;
  }

  try {
    await Promise.all(
      sorted.map((l) =>
        fsMod.updateDoc(fsMod.doc(db, "links", l.id), {
          order: l.order,
          updatedAt: fsMod.serverTimestamp()
        })
      )
    );
    renderAdminLinks();
    showToast("Orden guardado");
  } catch (err) {
    console.error(err);
    showToast("Error al reordenar.");
  }
}

async function toggleLinkActive(link) {
  const nextActive = link.active === false;
  if (isDemoMode) {
    link.active = nextActive;
    localStorage.setItem(LOCAL_LINKS_KEY, JSON.stringify(cachedLinks));
    renderAdminLinks();
    return;
  }
  try {
    await fsMod.updateDoc(fsMod.doc(db, "links", link.id), {
      active: nextActive,
      updatedAt: fsMod.serverTimestamp()
    });
    link.active = nextActive;
    renderAdminLinks();
    showToast(nextActive ? "Enlace visible" : "Enlace oculto");
  } catch (err) {
    console.error(err);
    showToast("No se pudo actualizar.");
  }
}

async function deleteLink(link) {
  if (!confirm(`¿Eliminar el enlace "${link.title}"?`)) return;
  if (isDemoMode) {
    cachedLinks = cachedLinks.filter((l) => l.id !== link.id);
    localStorage.setItem(LOCAL_LINKS_KEY, JSON.stringify(cachedLinks));
    renderAdminLinks();
    showToast("Enlace eliminado");
    return;
  }
  try {
    await fsMod.deleteDoc(fsMod.doc(db, "links", link.id));
    showToast("Enlace eliminado");
    await loadAllAdminData();
  } catch (err) {
    console.error(err);
    showToast("Error al eliminar.");
  }
}

async function seedDefaultData() {
  if (!confirm("¿Cargar/restaurar los 4 links oficiales de Uciron y la configuración base?")) return;
  if (isDemoMode) {
    cachedLinks = structuredClone(DEFAULT_LINKS);
    cachedConfig = structuredClone(DEFAULT_SITE_CONFIG);
    localStorage.setItem(LOCAL_LINKS_KEY, JSON.stringify(cachedLinks));
    localStorage.setItem(LOCAL_CONFIG_KEY, JSON.stringify(cachedConfig));
    renderAdminLinks();
    fillProfileForm();
    showToast("Base inicial restaurada (Modo Demo)");
    return;
  }
  try {
    const nowTs = fsMod.serverTimestamp();
    await fsMod.setDoc(fsMod.doc(db, "site", "config"), {
      ...DEFAULT_SITE_CONFIG,
      updatedAt: nowTs
    });
    await Promise.all(
      DEFAULT_LINKS.map((l) => {
        const { id, ...fields } = l;
        const existing = cachedLinks.find((x) => x.id === id);
        return fsMod.setDoc(fsMod.doc(db, "links", id), {
          ...fields,
          createdAt: existing?.createdAt || nowTs,
          updatedAt: nowTs
        });
      })
    );
    showToast("¡Links iniciales cargados en Firestore!");
    await loadAllAdminData();
  } catch (err) {
    console.error(err);
    showToast("Error cargando base inicial.");
  }
}

async function saveProfile(e) {
  e.preventDefault();
  const payload = {
    handle: document.getElementById("cfgHandle").value.trim() || "@Uciron.tcg",
    theme: document.getElementById("cfgTheme").value === "dark" ? "dark" : "lavender",
    bio: document.getElementById("cfgBio").value.trim(),
    announcement: document.getElementById("cfgAnnouncement").value.trim(),
    socials: {
      instagram: document.getElementById("cfgInstagram").value.trim(),
      tiktok: document.getElementById("cfgTiktok").value.trim(),
      whatsapp: document.getElementById("cfgWhatsapp").value.trim()
    }
  };

  if (isDemoMode) {
    cachedConfig = payload;
    localStorage.setItem(LOCAL_CONFIG_KEY, JSON.stringify(payload));
    showToast("Perfil guardado (Modo Demo)");
    return;
  }

  try {
    await fsMod.setDoc(fsMod.doc(db, "site", "config"), {
      ...payload,
      updatedAt: fsMod.serverTimestamp()
    });
    cachedConfig = payload;
    showToast("¡Perfil actualizado en vivo!");
  } catch (err) {
    console.error(err);
    showToast("Error guardando perfil.");
  }
}

function exportStatsCsv() {
  const events = filterEventsByPeriod(cachedEvents);
  const rows = [["Fecha", "Tipo", "Enlace", "Origen", "Dispositivo"]];
  for (const ev of events) {
    rows.push([
      ev.day || "",
      ev.type || "",
      `"${String(ev.linkTitle || ev.linkId || "").replace(/"/g, '""')}"`,
      ev.source || "",
      ev.device || ""
    ]);
  }
  const csv = rows.map((r) => r.join(",")).join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `uciron-links-stats-${dayStringFromDate(new Date())}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

function showDashboard(emailLabel, modeLabel) {
  document.getElementById("authGate").hidden = true;
  document.getElementById("adminApp").hidden = false;
  document.getElementById("adminUserEmail").textContent = emailLabel;
  document.getElementById("modeBadge").textContent = modeLabel;
  loadAllAdminData();
}

function bindUiEvents() {
  // Tabs
  document.querySelectorAll(".admin-tab").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".admin-tab").forEach((b) => {
        b.classList.remove("active");
        b.setAttribute("aria-selected", "false");
      });
      btn.classList.add("active");
      btn.setAttribute("aria-selected", "true");

      document.querySelectorAll(".tab-panel").forEach((p) => { p.hidden = true; });
      const target = document.getElementById(`tab-${btn.dataset.tab}`);
      if (target) target.hidden = false;
    });
  });

  // Período estadísticas
  document.querySelectorAll(".period-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".period-btn").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      currentDays = Number(btn.dataset.days);
      if (isDemoMode) {
        renderStats();
      } else {
        loadAllAdminData();
      }
    });
  });

  document.getElementById("refreshStatsBtn").addEventListener("click", loadAllAdminData);
  document.getElementById("exportCsvBtn").addEventListener("click", exportStatsCsv);
  document.getElementById("addLinkBtn").addEventListener("click", () => openLinkModal(null));
  document.getElementById("seedDefaultsBtn").addEventListener("click", seedDefaultData);
  document.getElementById("closeModalBtn").addEventListener("click", closeLinkModal);
  document.getElementById("cancelModalBtn").addEventListener("click", closeLinkModal);
  document.getElementById("linkForm").addEventListener("submit", saveLinkFromModal);
  document.getElementById("profileForm").addEventListener("submit", saveProfile);

  document.getElementById("signOutBtn").addEventListener("click", async () => {
    if (isDemoMode) {
      isDemoMode = false;
      document.getElementById("adminApp").hidden = true;
      document.getElementById("authGate").hidden = false;
      return;
    }
    if (auth && authMod) {
      await authMod.signOut(auth);
    }
  });
}

async function bootAdmin() {
  bindUiEvents();

  const demoBtn = document.getElementById("enterDemoBtn");
  const googleBtn = document.getElementById("googleSignInBtn");
  const pendingNotice = document.getElementById("firebasePendingNotice");

  if (!isFirebaseConfigured()) {
    pendingNotice.hidden = false;
    demoBtn.hidden = false;
    googleBtn.disabled = true;
    googleBtn.style.opacity = "0.55";
    googleBtn.title = "Primero pegá firebaseConfig en public/firebase-config.js";

    demoBtn.addEventListener("click", () => {
      isDemoMode = true;
      showDashboard("Modo Demo Local", "DEMO");
    });
    return;
  }

  try {
    const [{ initializeApp }, authPkg, fsPkg] = await Promise.all([
      import("https://www.gstatic.com/firebasejs/11.0.2/firebase-app.js"),
      import("https://www.gstatic.com/firebasejs/11.0.2/firebase-auth.js"),
      import("https://www.gstatic.com/firebasejs/11.0.2/firebase-firestore.js")
    ]);

    const app = initializeApp(firebaseConfig);
    auth = authPkg.getAuth(app);
    authMod = authPkg;
    db = fsPkg.getFirestore(app);
    fsMod = fsPkg;

    googleBtn.addEventListener("click", async () => {
      document.getElementById("authError").hidden = true;
      try {
        const provider = new authPkg.GoogleAuthProvider();
        await authPkg.signInWithPopup(auth, provider);
      } catch (err) {
        showAuthError(`Error al iniciar sesión: ${err?.message || err}`);
      }
    });

    authPkg.onAuthStateChanged(auth, async (user) => {
      if (!user) {
        document.getElementById("adminApp").hidden = true;
        document.getElementById("authGate").hidden = false;
        return;
      }

      const allowed = ADMIN_EMAILS.map((e) => e.toLowerCase());
      if (!user.email || !allowed.includes(user.email.toLowerCase()) || !user.emailVerified) {
        await authPkg.signOut(auth);
        showAuthError(`La cuenta ${user.email || ""} no tiene permisos de administrador para Uciron Links.`);
        return;
      }

      showDashboard(user.email, "LIVE");
    });
  } catch (err) {
    showAuthError(`No se pudo inicializar Firebase: ${err?.message || err}`);
  }
}

bootAdmin();
