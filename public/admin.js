import {
  ADMIN_EMAILS,
  firebaseConfig,
  isFirebaseConfigured,
  RESERVED_SLUGS,
  DEFAULT_SITE_CONFIG,
  DEFAULT_LINKS,
  DEFAULT_THEMES,
  DEFAULT_THEME_SCHEDULES,
  DEFAULT_SHORT_LINKS
} from "./firebase-config.js";

import {
  mergeThemes,
  resolveActiveTheme,
  isScheduleMatchingDate
} from "./theme-engine.js";

const LOCAL_EVENTS_KEY = "uciron_links_demo_events_v1";
const LOCAL_CONFIG_KEY = "uciron_links_demo_config_v1";
const LOCAL_LINKS_KEY = "uciron_links_demo_links_v1";
const LOCAL_THEMES_KEY = "uciron_links_demo_themes_v1";
const LOCAL_SCHEDULES_KEY = "uciron_links_demo_schedules_v1";
const LOCAL_SHORTS_KEY = "uciron_links_demo_shorts_v1";

let isDemoMode = false;
let auth = null;
let authMod = null;
let db = null;
let fsMod = null;
let qrFactory = null;

let currentDays = 7;
let cachedEvents = [];
let cachedLinks = [];
let cachedConfig = structuredClone(DEFAULT_SITE_CONFIG);
let cachedThemes = [];
let cachedSchedules = [];
let cachedShorts = [];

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

const ANIM_LABELS = {
  none: "",
  shimmer: "Shimmer",
  pulse: "Pulso",
  bounce: "Rebote",
  wiggle: "Atención"
};

function publicBaseUrl() {
  if (window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1") {
    return "https://links.ucirontcg.ar";
  }
  return window.location.origin;
}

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

function formatDateAr(isoDate, repeatYearly = false) {
  if (!isoDate) return "";
  const [y, m, d] = isoDate.split("-");
  return repeatYearly ? `${d}/${m}` : `${d}/${m}/${y}`;
}

function slugify(str) {
  return String(str || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 50);
}

function readLocalJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    if (raw) return JSON.parse(raw);
  } catch {
    // ignore
  }
  return structuredClone(fallback);
}

function getDemoEvents() {
  const raw = readLocalJson(LOCAL_EVENTS_KEY, []);
  if (raw.length > 0) return raw;
  const samples = [];
  const sources = ["instagram", "instagram", "instagram", "whatsapp", "direct", "tiktok"];
  const devices = ["mobile", "mobile", "mobile", "mobile", "desktop"];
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
    const clicksCount = Math.round(viewsCount * 0.6);
    for (let j = 0; j < clicksCount; j++) {
      const target = DEFAULT_LINKS[j % DEFAULT_LINKS.length];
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

async function loadAllAdminData() {
  if (isDemoMode) {
    cachedConfig = { ...DEFAULT_SITE_CONFIG, ...readLocalJson(LOCAL_CONFIG_KEY, DEFAULT_SITE_CONFIG) };
    cachedLinks = readLocalJson(LOCAL_LINKS_KEY, DEFAULT_LINKS).sort((a, b) => (a.order ?? 99) - (b.order ?? 99));
    cachedThemes = readLocalJson(LOCAL_THEMES_KEY, []);
    cachedSchedules = readLocalJson(LOCAL_SCHEDULES_KEY, DEFAULT_THEME_SCHEDULES);
    cachedShorts = readLocalJson(LOCAL_SHORTS_KEY, DEFAULT_SHORT_LINKS);
    cachedEvents = getDemoEvents();
    renderAllViews();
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

    const [cfgSnap, linksSnap, eventsSnap, themesSnap, schedulesSnap, shortsSnap] = await Promise.all([
      fsMod.getDoc(fsMod.doc(db, "site", "config")),
      fsMod.getDocs(fsMod.query(fsMod.collection(db, "links"), fsMod.orderBy("order", "asc"))),
      fsMod.getDocs(eventsQuery),
      fsMod.getDocs(fsMod.collection(db, "themes")).catch(() => null),
      fsMod.getDocs(fsMod.collection(db, "theme_schedules")).catch(() => null),
      fsMod.getDocs(fsMod.collection(db, "short_links")).catch(() => null)
    ]);

    cachedConfig = cfgSnap.exists()
      ? { ...DEFAULT_SITE_CONFIG, ...cfgSnap.data() }
      : structuredClone(DEFAULT_SITE_CONFIG);

    cachedLinks = linksSnap.empty
      ? []
      : linksSnap.docs.map((d) => ({ id: d.id, ...d.data() }));

    cachedThemes = themesSnap && !themesSnap.empty
      ? themesSnap.docs.map((d) => ({ id: d.id, ...d.data() }))
      : [];

    cachedSchedules = schedulesSnap && !schedulesSnap.empty
      ? schedulesSnap.docs.map((d) => ({ id: d.id, ...d.data() }))
      : [];

    cachedShorts = shortsSnap && !shortsSnap.empty
      ? shortsSnap.docs.map((d) => ({ id: d.id, ...d.data() }))
      : [];

    cachedEvents = eventsSnap.docs.map((d) => {
      const data = d.data();
      const tsMs = data.ts?.toMillis ? data.ts.toMillis() : Date.now();
      return { id: d.id, ...data, tsMs };
    });

    renderAllViews();
  } catch (err) {
    console.error("Error cargando datos admin:", err);
    showToast("Error leyendo Firestore. Si actualizaste recién, publicá las nuevas firestore.rules.");
  }
}

function renderAllViews() {
  renderStats();
  renderAdminLinks();
  renderThemesTab();
  renderShortLinksTab();
  populateQrPresets();
  fillProfileForm();
}

/* =========================================================
   TAB 1: ESTADÍSTICAS
   ========================================================= */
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
    if (ev.type === "link_click" || ev.type === "social_click" || ev.type === "short_click") bucket.clicks++;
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
    } else if (ev.type === "link_click" || ev.type === "social_click" || ev.type === "short_click") {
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

/* =========================================================
   TAB 2: MIS LINKS (CON ANIMACIONES + LINK SCHEDULING)
   ========================================================= */
function renderAdminLinks() {
  const list = document.getElementById("adminLinksList");
  list.innerHTML = "";

  if (cachedLinks.length === 0) {
    list.innerHTML = `<div class="admin-card empty-state">No tenés enlaces cargados todavía en Firestore. Tocá <strong>"Cargar base inicial"</strong> arriba para crear tus 4 links oficiales de Uciron.</div>`;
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
    tag.textContent = link.type === "featured" ? "Destacado" : link.type === "header" ? "Sección" : "Botón";

    const meta = document.createElement("div");
    const title = document.createElement("h3");
    title.className = "admin-link-title";
    title.textContent = link.title;

    const badgesLine = document.createElement("div");
    badgesLine.className = "admin-link-url";
    const extras = [];
    if (link.url) extras.push(link.url);
    if (link.animation && link.animation !== "none") extras.push(`✨ ${ANIM_LABELS[link.animation] || link.animation}`);
    if (link.scheduleStart || link.scheduleEnd) {
      extras.push(`⏰ ${link.scheduleStart || "Ahora"} → ${link.scheduleEnd || "Sin fin"}`);
    }
    badgesLine.textContent = extras.join(" · ") || "Encabezado divisor";

    meta.append(title, badgesLine);
    info.append(tag, meta);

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

function openLinkModal(link = null) {
  document.getElementById("linkModalTitle").textContent = link ? "Editar enlace" : "Nuevo enlace";
  document.getElementById("linkId").value = link?.id || "";
  document.getElementById("linkTitle").value = link?.title || "";
  document.getElementById("linkSubtitle").value = link?.subtitle || "";
  document.getElementById("linkUrl").value = link?.url || "";
  document.getElementById("linkType").value = link?.type || "standard";
  document.getElementById("linkAnimation").value = link?.animation || "none";
  document.getElementById("linkIcon").value = link?.icon || "uciron";
  document.getElementById("linkImage").value = link?.image || "";
  document.getElementById("linkBadge").value = link?.badge || "";
  document.getElementById("linkScheduleStart").value = link?.scheduleStart || "";
  document.getElementById("linkScheduleEnd").value = link?.scheduleEnd || "";
  document.getElementById("linkActive").checked = link ? link.active !== false : true;
  syncLinkTypeFields();
  document.getElementById("linkModal").hidden = false;
}

function syncLinkTypeFields() {
  const isHeader = document.getElementById("linkType").value === "header";
  const urlInput = document.getElementById("linkUrl");
  urlInput.required = !isHeader;
  document.getElementById("linkUrlWrap").style.opacity = isHeader ? "0.5" : "1";
}

async function saveLinkFromModal(e) {
  e.preventDefault();
  const idInput = document.getElementById("linkId").value.trim();
  const existing = cachedLinks.find((l) => l.id === idInput);
  const title = document.getElementById("linkTitle").value.trim();
  const subtitle = document.getElementById("linkSubtitle").value.trim();
  const type = document.getElementById("linkType").value;
  const url = type === "header" ? "" : document.getElementById("linkUrl").value.trim();
  const animation = document.getElementById("linkAnimation").value || "none";
  const icon = document.getElementById("linkIcon").value;
  const image = document.getElementById("linkImage").value.trim();
  const badge = document.getElementById("linkBadge").value.trim();
  const scheduleStart = document.getElementById("linkScheduleStart").value.trim();
  const scheduleEnd = document.getElementById("linkScheduleEnd").value.trim();
  const active = document.getElementById("linkActive").checked;

  if (!title || (type !== "header" && !/^https?:\/\//i.test(url))) {
    showToast("Ingresá un título y una URL válida con https://");
    return;
  }

  const order = existing ? (existing.order ?? 0) : cachedLinks.length;
  const docId = idInput || `link-${Date.now()}`;

  if (isDemoMode) {
    const updated = { id: docId, title, subtitle, url, type, icon, image, badge, animation, scheduleStart, scheduleEnd, order, active };
    if (existing) {
      cachedLinks = cachedLinks.map((l) => (l.id === docId ? updated : l));
    } else {
      cachedLinks.push(updated);
    }
    localStorage.setItem(LOCAL_LINKS_KEY, JSON.stringify(cachedLinks));
    closeModal("linkModal");
    renderAdminLinks();
    populateQrPresets();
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
      animation,
      scheduleStart,
      scheduleEnd,
      order,
      active,
      createdAt: existing?.createdAt || nowTs,
      updatedAt: nowTs
    };
    await fsMod.setDoc(fsMod.doc(db, "links", docId), payload);
    closeModal("linkModal");
    showToast("¡Enlace guardado en vivo!");
    await loadAllAdminData();
  } catch (err) {
    console.error(err);
    showToast("Error al guardar. Verificá haber publicado las nuevas firestore.rules.");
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
    populateQrPresets();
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
    cachedSchedules = structuredClone(DEFAULT_THEME_SCHEDULES);
    cachedShorts = structuredClone(DEFAULT_SHORT_LINKS);
    localStorage.setItem(LOCAL_LINKS_KEY, JSON.stringify(cachedLinks));
    localStorage.setItem(LOCAL_CONFIG_KEY, JSON.stringify(cachedConfig));
    localStorage.setItem(LOCAL_SCHEDULES_KEY, JSON.stringify(cachedSchedules));
    localStorage.setItem(LOCAL_SHORTS_KEY, JSON.stringify(cachedShorts));
    renderAllViews();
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

/* =========================================================
   TAB 3: TEMAS (1-CLIC + EDITABLES + PROGRAMACIÓN POR FECHAS)
   ========================================================= */
function renderThemesTab() {
  const allThemes = mergeThemes(cachedThemes);
  const resolved = resolveActiveTheme(cachedConfig, cachedThemes, cachedSchedules);

  // Banner de estado actual
  const banner = document.getElementById("activeThemeBanner");
  if (resolved.matchedSchedule) {
    const r = resolved.matchedSchedule;
    banner.innerHTML = `
      <div>
        <strong>📅 Cambio automático activo hoy:</strong>
        se está mostrando <strong>${resolved.theme.name}</strong> por la regla <em>"${r.name}"</em>
        (${formatDateAr(r.startDate, r.repeatYearly)} al ${formatDateAr(r.endDate, r.repeatYearly)}).
      </div>
    `;
  } else {
    banner.innerHTML = `
      <div>
        <strong>🎨 Diseño activo ahora:</strong>
        <strong>${resolved.theme.name}</strong> (selección manual · ninguna regla programada coincide con hoy).
      </div>
    `;
  }

  // Grilla de temas con 1 clic
  const grid = document.getElementById("themesGrid");
  grid.innerHTML = "";
  const manualId = cachedConfig.theme || "lavender";

  for (const t of allThemes) {
    const isManualSelected = manualId === t.id;
    const isLiveNow = resolved.theme.id === t.id;
    const card = document.createElement("article");
    card.className = `theme-card${isManualSelected ? " is-selected" : ""}`;

    const swatch = document.createElement("div");
    swatch.className = "theme-swatch";
    swatch.style.background = `linear-gradient(155deg, ${t.bgStart} 0%, ${t.bgEnd} 100%)`;
    swatch.style.color = t.textColor;
    swatch.innerHTML = `
      <span class="swatch-handle" style="color:${t.textColor}">@Uciron.tcg</span>
      <span class="swatch-pill" style="background:linear-gradient(100deg, ${t.btnStart}, ${t.btnMid || t.btnStart}, ${t.btnEnd}); border-color:${t.borderColor};">Tienda Online</span>
      <span class="swatch-pill swatch-pill-sm" style="background:linear-gradient(100deg, ${t.btnStart}, ${t.btnMid || t.btnStart}, ${t.btnEnd}); border-color:${t.borderColor};">Comunidad</span>
    `;

    const body = document.createElement("div");
    body.className = "theme-card-body";

    const titleRow = document.createElement("div");
    titleRow.className = "theme-card-title-row";
    const h3 = document.createElement("h3");
    h3.textContent = t.name;
    titleRow.appendChild(h3);

    if (isLiveNow) {
      const badge = document.createElement("span");
      badge.className = "theme-live-pill";
      badge.textContent = resolved.matchedSchedule ? "AUTO HOY" : "ACTIVO";
      titleRow.appendChild(badge);
    }

    const actions = document.createElement("div");
    actions.className = "theme-card-actions";

    const applyBtn = document.createElement("button");
    applyBtn.type = "button";
    applyBtn.className = isManualSelected ? "btn-outline btn-sm" : "btn-brand btn-sm";
    applyBtn.textContent = isManualSelected ? "✓ Seleccionado" : "Aplicar con 1 clic";
    applyBtn.disabled = isManualSelected;
    applyBtn.addEventListener("click", () => selectManualTheme(t.id, t.name));

    const editBtn = document.createElement("button");
    editBtn.type = "button";
    editBtn.className = "mini-btn";
    editBtn.textContent = "Editar";
    editBtn.addEventListener("click", () => openThemeModal(t));

    actions.append(applyBtn, editBtn);

    if (!t.isBuiltin) {
      const delBtn = document.createElement("button");
      delBtn.type = "button";
      delBtn.className = "mini-btn mini-btn-danger";
      delBtn.textContent = "Eliminar";
      delBtn.addEventListener("click", () => deleteCustomTheme(t));
      actions.appendChild(delBtn);
    }

    body.append(titleRow, actions);
    card.append(swatch, body);
    grid.appendChild(card);
  }

  // Lista de programaciones por fecha
  const schedList = document.getElementById("schedulesList");
  schedList.innerHTML = "";
  const byId = new Map(allThemes.map((t) => [t.id, t]));

  if (cachedSchedules.length === 0) {
    schedList.innerHTML = `<div class="empty-state">Todavía no creaste reglas automáticas. Tocá <strong>"+ Programar fecha"</strong> (ej: del 01/12 al 31/12 → Navidad Uciron).</div>`;
    return;
  }

  const sortedRules = [...cachedSchedules].sort((a, b) => (b.priority ?? 0) - (a.priority ?? 0));
  for (const rule of sortedRules) {
    const themeObj = byId.get(rule.themeId);
    const activeToday = isScheduleMatchingDate(rule);
    const row = document.createElement("article");
    row.className = `admin-link-row${rule.active === false ? " is-inactive" : ""}`;

    const info = document.createElement("div");
    info.className = "admin-link-info";

    const tag = document.createElement("span");
    tag.className = "admin-link-tag";
    tag.textContent = activeToday ? "ACTIVO HOY" : rule.repeatYearly ? "Anual" : "Fecha fija";

    const meta = document.createElement("div");
    const h3 = document.createElement("h3");
    h3.className = "admin-link-title";
    h3.textContent = `${rule.name} → ${themeObj ? themeObj.name : rule.themeId}`;
    const desc = document.createElement("div");
    desc.className = "admin-link-url";
    desc.textContent = `Del ${formatDateAr(rule.startDate, rule.repeatYearly)} al ${formatDateAr(rule.endDate, rule.repeatYearly)} · ${rule.repeatYearly ? "Se repite cada año" : "Solo ese año"} · Prioridad ${rule.priority ?? 10}`;
    meta.append(h3, desc);
    info.append(tag, meta);

    const controls = document.createElement("div");
    controls.className = "admin-link-controls";

    const toggleBtn = document.createElement("button");
    toggleBtn.type = "button";
    toggleBtn.className = "mini-btn";
    toggleBtn.textContent = rule.active === false ? "Activar" : "Pausar";
    toggleBtn.addEventListener("click", () => toggleScheduleRule(rule));

    const editBtn = document.createElement("button");
    editBtn.type = "button";
    editBtn.className = "mini-btn";
    editBtn.textContent = "Editar";
    editBtn.addEventListener("click", () => openScheduleModal(rule));

    const delBtn = document.createElement("button");
    delBtn.type = "button";
    delBtn.className = "mini-btn mini-btn-danger";
    delBtn.textContent = "Eliminar";
    delBtn.addEventListener("click", () => deleteScheduleRule(rule));

    controls.append(toggleBtn, editBtn, delBtn);
    row.append(info, controls);
    schedList.appendChild(row);
  }
}

async function selectManualTheme(themeId, themeName) {
  const payload = {
    handle: cachedConfig.handle || "@Uciron.tcg",
    bio: cachedConfig.bio || "",
    announcement: cachedConfig.announcement || "",
    socials: {
      instagram: cachedConfig.socials?.instagram || "",
      tiktok: cachedConfig.socials?.tiktok || "",
      whatsapp: cachedConfig.socials?.whatsapp || ""
    },
    theme: themeId
  };

  if (isDemoMode) {
    cachedConfig = payload;
    localStorage.setItem(LOCAL_CONFIG_KEY, JSON.stringify(payload));
    renderThemesTab();
    showToast(`Diseño cambiado a "${themeName}"`);
    return;
  }

  try {
    await fsMod.setDoc(fsMod.doc(db, "site", "config"), {
      ...payload,
      updatedAt: fsMod.serverTimestamp()
    });
    cachedConfig = payload;
    renderThemesTab();
    showToast(`¡Diseño cambiado en vivo a "${themeName}"!`);
  } catch (err) {
    console.error(err);
    showToast("Error cambiando tema. Verificá haber publicado firestore.rules.");
  }
}

function updateThemeModalPreview() {
  const box = document.getElementById("themeLivePreview");
  const bg1 = document.getElementById("themeBgStart").value;
  const bg2 = document.getElementById("themeBgEnd").value;
  const b1 = document.getElementById("themeBtnStart").value;
  const b2 = document.getElementById("themeBtnMid").value;
  const b3 = document.getElementById("themeBtnEnd").value;
  const border = document.getElementById("themeBorderColor").value;
  const txt = document.getElementById("themeTextColor").value;

  box.style.background = `linear-gradient(155deg, ${bg1}, ${bg2})`;
  box.querySelector(".preview-handle").style.color = txt;
  const btn = box.querySelector(".preview-btn");
  btn.style.background = `linear-gradient(100deg, ${b1}, ${b2}, ${b3})`;
  btn.style.borderColor = border;
}

function openThemeModal(theme = null) {
  document.getElementById("themeModalTitle").textContent = theme ? `Editar tema: ${theme.name}` : "Crear tema personalizado";
  document.getElementById("themeId").value = theme?.id || "";
  document.getElementById("themeName").value = theme?.name || "";
  document.getElementById("themeBgStart").value = theme?.bgStart || "#dcd9ff";
  document.getElementById("themeBgEnd").value = theme?.bgEnd || "#f6e7ff";
  document.getElementById("themeBtnStart").value = theme?.btnStart || "#3e44fb";
  document.getElementById("themeBtnMid").value = theme?.btnMid || "#c63ff2";
  document.getElementById("themeBtnEnd").value = theme?.btnEnd || "#ff51ff";
  document.getElementById("themeBorderColor").value = theme?.borderColor || "#1b1362";
  document.getElementById("themeTextColor").value = theme?.textColor || "#1b1362";
  document.getElementById("themeSubtextColor").value = theme?.subtextColor || "#3c3478";
  document.getElementById("themeEffect").value = theme?.effect || "none";
  document.getElementById("themeIsDark").checked = Boolean(theme?.isDark);
  document.getElementById("themeSeasonBanner").value = theme?.seasonBanner || "";
  updateThemeModalPreview();
  document.getElementById("themeModal").hidden = false;
}

async function saveThemeFromModal(e) {
  e.preventDefault();
  const existingId = document.getElementById("themeId").value.trim();
  const name = document.getElementById("themeName").value.trim();
  if (!name) return;

  const themeId = existingId || (slugify(name) || `tema-${Date.now()}`);
  const payload = {
    name,
    bgStart: document.getElementById("themeBgStart").value,
    bgEnd: document.getElementById("themeBgEnd").value,
    btnStart: document.getElementById("themeBtnStart").value,
    btnMid: document.getElementById("themeBtnMid").value,
    btnEnd: document.getElementById("themeBtnEnd").value,
    textColor: document.getElementById("themeTextColor").value,
    subtextColor: document.getElementById("themeSubtextColor").value,
    borderColor: document.getElementById("themeBorderColor").value,
    isDark: document.getElementById("themeIsDark").checked,
    effect: document.getElementById("themeEffect").value || "none",
    seasonBanner: document.getElementById("themeSeasonBanner").value.trim()
  };

  if (isDemoMode) {
    const idx = cachedThemes.findIndex((t) => t.id === themeId);
    if (idx >= 0) cachedThemes[idx] = { id: themeId, ...payload };
    else cachedThemes.push({ id: themeId, ...payload });
    localStorage.setItem(LOCAL_THEMES_KEY, JSON.stringify(cachedThemes));
    closeModal("themeModal");
    renderThemesTab();
    showToast(`Tema "${name}" guardado (Modo Demo)`);
    return;
  }

  try {
    await fsMod.setDoc(fsMod.doc(db, "themes", themeId), {
      ...payload,
      updatedAt: fsMod.serverTimestamp()
    });
    closeModal("themeModal");
    showToast(`¡Tema "${name}" guardado!`);
    await loadAllAdminData();
  } catch (err) {
    console.error(err);
    showToast("Error guardando tema. Verificá firestore.rules.");
  }
}

async function deleteCustomTheme(theme) {
  if (!confirm(`¿Eliminar el tema personalizado "${theme.name}"?`)) return;
  if (isDemoMode) {
    cachedThemes = cachedThemes.filter((t) => t.id !== theme.id);
    localStorage.setItem(LOCAL_THEMES_KEY, JSON.stringify(cachedThemes));
    renderThemesTab();
    showToast("Tema eliminado");
    return;
  }
  try {
    await fsMod.deleteDoc(fsMod.doc(db, "themes", theme.id));
    showToast("Tema eliminado");
    await loadAllAdminData();
  } catch (err) {
    console.error(err);
    showToast("Error al eliminar tema.");
  }
}

function openScheduleModal(rule = null) {
  const select = document.getElementById("scheduleThemeId");
  select.innerHTML = "";
  for (const t of mergeThemes(cachedThemes)) {
    const opt = document.createElement("option");
    opt.value = t.id;
    opt.textContent = t.name;
    select.appendChild(opt);
  }

  document.getElementById("scheduleModalTitle").textContent = rule ? "Editar programación de tema" : "Programar cambio automático";
  document.getElementById("scheduleId").value = rule?.id || "";
  document.getElementById("scheduleName").value = rule?.name || "";
  document.getElementById("scheduleThemeId").value = rule?.themeId || "navidad";
  document.getElementById("scheduleStartDate").value = rule?.startDate || `${new Date().getFullYear()}-12-01`;
  document.getElementById("scheduleEndDate").value = rule?.endDate || `${new Date().getFullYear()}-12-31`;
  document.getElementById("schedulePriority").value = rule?.priority ?? 10;
  document.getElementById("scheduleRepeatYearly").checked = rule ? Boolean(rule.repeatYearly) : true;
  document.getElementById("scheduleActive").checked = rule ? rule.active !== false : true;
  document.getElementById("scheduleModal").hidden = false;
}

async function saveScheduleFromModal(e) {
  e.preventDefault();
  const id = document.getElementById("scheduleId").value.trim() || `sched-${Date.now()}`;
  const payload = {
    name: document.getElementById("scheduleName").value.trim(),
    themeId: document.getElementById("scheduleThemeId").value,
    startDate: document.getElementById("scheduleStartDate").value,
    endDate: document.getElementById("scheduleEndDate").value,
    priority: Number(document.getElementById("schedulePriority").value) || 10,
    repeatYearly: document.getElementById("scheduleRepeatYearly").checked,
    active: document.getElementById("scheduleActive").checked
  };

  if (!payload.name || !payload.startDate || !payload.endDate) return;

  if (isDemoMode) {
    const idx = cachedSchedules.findIndex((s) => s.id === id);
    if (idx >= 0) cachedSchedules[idx] = { id, ...payload };
    else cachedSchedules.push({ id, ...payload });
    localStorage.setItem(LOCAL_SCHEDULES_KEY, JSON.stringify(cachedSchedules));
    closeModal("scheduleModal");
    renderThemesTab();
    showToast("Programación guardada (Modo Demo)");
    return;
  }

  try {
    await fsMod.setDoc(fsMod.doc(db, "theme_schedules", id), {
      ...payload,
      updatedAt: fsMod.serverTimestamp()
    });
    closeModal("scheduleModal");
    showToast("¡Programación automática guardada!");
    await loadAllAdminData();
  } catch (err) {
    console.error(err);
    showToast("Error guardando programación. Verificá firestore.rules.");
  }
}

async function toggleScheduleRule(rule) {
  const nextActive = rule.active === false;
  if (isDemoMode) {
    rule.active = nextActive;
    localStorage.setItem(LOCAL_SCHEDULES_KEY, JSON.stringify(cachedSchedules));
    renderThemesTab();
    return;
  }
  try {
    await fsMod.setDoc(fsMod.doc(db, "theme_schedules", rule.id), {
      name: rule.name,
      themeId: rule.themeId,
      startDate: rule.startDate,
      endDate: rule.endDate,
      repeatYearly: Boolean(rule.repeatYearly),
      active: nextActive,
      priority: rule.priority ?? 10,
      updatedAt: fsMod.serverTimestamp()
    });
    rule.active = nextActive;
    renderThemesTab();
    showToast(nextActive ? "Programación activada" : "Programación pausada");
  } catch (err) {
    console.error(err);
    showToast("No se pudo actualizar la regla.");
  }
}

async function deleteScheduleRule(rule) {
  if (!confirm(`¿Eliminar la programación "${rule.name}"?`)) return;
  if (isDemoMode) {
    cachedSchedules = cachedSchedules.filter((s) => s.id !== rule.id);
    localStorage.setItem(LOCAL_SCHEDULES_KEY, JSON.stringify(cachedSchedules));
    renderThemesTab();
    showToast("Programación eliminada");
    return;
  }
  try {
    await fsMod.deleteDoc(fsMod.doc(db, "theme_schedules", rule.id));
    showToast("Programación eliminada");
    await loadAllAdminData();
  } catch (err) {
    console.error(err);
    showToast("Error al eliminar.");
  }
}

/* =========================================================
   TAB 4: ACORTADOR DE LINKS (/slug)
   ========================================================= */
function renderShortLinksTab() {
  const base = publicBaseUrl();
  const hostDisplay = base.replace(/^https?:\/\//, "");
  document.getElementById("shortDomainPreview").textContent = hostDisplay;
  document.getElementById("slugPrefixText").textContent = `${hostDisplay}/`;

  const list = document.getElementById("shortLinksList");
  list.innerHTML = "";

  if (cachedShorts.length === 0) {
    list.innerHTML = `<div class="admin-card empty-state">Todavía no creaste links acortados. Tocá <strong>"+ Nuevo link corto"</strong> para crear por ej. <code>${hostDisplay}/wp</code> o <code>${hostDisplay}/torneo</code>.</div>`;
    return;
  }

  // Contar clics del período actual por short_click
  const clickCounts = {};
  for (const ev of cachedEvents) {
    if (ev.type === "short_click" && ev.linkId) {
      clickCounts[ev.linkId] = (clickCounts[ev.linkId] || 0) + 1;
    }
  }

  for (const s of cachedShorts) {
    const shortFullUrl = `${base}/${s.id}`;
    const clicks = clickCounts[`short-${s.id}`] || 0;

    const row = document.createElement("article");
    row.className = `admin-link-row${s.active === false ? " is-inactive" : ""}`;

    const info = document.createElement("div");
    info.className = "admin-link-info";

    const tag = document.createElement("span");
    tag.className = "admin-link-tag";
    tag.textContent = `${clicks} clics`;

    const meta = document.createElement("div");
    const h3 = document.createElement("h3");
    h3.className = "admin-link-title";
    h3.textContent = `/${s.id} — ${s.title}`;
    const dest = document.createElement("div");
    dest.className = "admin-link-url";
    dest.textContent = `${shortFullUrl}  →  ${s.targetUrl}`;
    meta.append(h3, dest);
    info.append(tag, meta);

    const controls = document.createElement("div");
    controls.className = "admin-link-controls";

    const copyBtn = document.createElement("button");
    copyBtn.type = "button";
    copyBtn.className = "mini-btn";
    copyBtn.textContent = "📋 Copiar";
    copyBtn.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(shortFullUrl);
        showToast(`¡Copiado! ${shortFullUrl}`);
      } catch {
        showToast(shortFullUrl);
      }
    });

    const qrBtn = document.createElement("button");
    qrBtn.type = "button";
    qrBtn.className = "mini-btn";
    qrBtn.textContent = "📱 QR";
    qrBtn.addEventListener("click", () => {
      switchTab("qr");
      document.getElementById("qrUrlInput").value = shortFullUrl;
      const presetSel = document.getElementById("qrPresetSelect");
      if (presetSel && Array.from(presetSel.options).some((o) => o.value === shortFullUrl)) {
        presetSel.value = shortFullUrl;
      }
      renderQrCode();
      showToast(`QR generado para /${s.id}`);
    });

    const editBtn = document.createElement("button");
    editBtn.type = "button";
    editBtn.className = "mini-btn";
    editBtn.textContent = "Editar";
    editBtn.addEventListener("click", () => openShortModal(s));

    const delBtn = document.createElement("button");
    delBtn.type = "button";
    delBtn.className = "mini-btn mini-btn-danger";
    delBtn.textContent = "Eliminar";
    delBtn.addEventListener("click", () => deleteShortLink(s));

    controls.append(copyBtn, qrBtn, editBtn, delBtn);
    row.append(info, controls);
    list.appendChild(row);
  }
}

function openShortModal(item = null) {
  document.getElementById("shortModalTitle").textContent = item ? `Editar /${item.id}` : "Nuevo link acortado";
  document.getElementById("shortIsEdit").value = item ? "1" : "0";
  const slugInput = document.getElementById("shortSlug");
  slugInput.value = item?.id || "";
  slugInput.readOnly = Boolean(item);
  document.getElementById("shortTitle").value = item?.title || "";
  document.getElementById("shortTargetUrl").value = item?.targetUrl || "";
  document.getElementById("shortActive").checked = item ? item.active !== false : true;
  document.getElementById("shortModal").hidden = false;
}

async function saveShortFromModal(e) {
  e.preventDefault();
  const isEdit = document.getElementById("shortIsEdit").value === "1";
  const slug = slugify(document.getElementById("shortSlug").value);
  const title = document.getElementById("shortTitle").value.trim();
  const targetUrl = document.getElementById("shortTargetUrl").value.trim();
  const active = document.getElementById("shortActive").checked;

  if (!slug || RESERVED_SLUGS.includes(slug)) {
    showToast("Elegí un slug válido (no puede ser admin, index ni assets).");
    return;
  }
  if (!title || !/^https?:\/\//i.test(targetUrl)) {
    showToast("Completá el nombre y una URL de destino válida con https://");
    return;
  }

  const existing = cachedShorts.find((s) => s.id === slug);

  if (isDemoMode) {
    const obj = { id: slug, title, targetUrl, active };
    if (existing) cachedShorts = cachedShorts.map((s) => (s.id === slug ? obj : s));
    else cachedShorts.push(obj);
    localStorage.setItem(LOCAL_SHORTS_KEY, JSON.stringify(cachedShorts));
    closeModal("shortModal");
    renderShortLinksTab();
    populateQrPresets();
    showToast(`Link corto /${slug} guardado (Modo Demo)`);
    return;
  }

  try {
    const nowTs = fsMod.serverTimestamp();
    await fsMod.setDoc(fsMod.doc(db, "short_links", slug), {
      title,
      targetUrl,
      active,
      createdAt: (isEdit && existing?.createdAt) ? existing.createdAt : nowTs,
      updatedAt: nowTs
    });
    closeModal("shortModal");
    showToast(`¡Listo! ${publicBaseUrl()}/${slug}`);
    await loadAllAdminData();
  } catch (err) {
    console.error(err);
    showToast("Error guardando link corto. Verificá firestore.rules.");
  }
}

async function deleteShortLink(item) {
  if (!confirm(`¿Eliminar el link corto "/${item.id}"?`)) return;
  if (isDemoMode) {
    cachedShorts = cachedShorts.filter((s) => s.id !== item.id);
    localStorage.setItem(LOCAL_SHORTS_KEY, JSON.stringify(cachedShorts));
    renderShortLinksTab();
    populateQrPresets();
    showToast("Link corto eliminado");
    return;
  }
  try {
    await fsMod.deleteDoc(fsMod.doc(db, "short_links", item.id));
    showToast("Link corto eliminado");
    await loadAllAdminData();
  } catch (err) {
    console.error(err);
    showToast("Error al eliminar link corto.");
  }
}

/* =========================================================
   TAB 5: GENERADOR DE QR CON MARCA UCIRON (PNG + SVG)
   ========================================================= */
async function ensureQrLib() {
  if (qrFactory) return qrFactory;
  try {
    const mod = await import("https://esm.sh/qrcode-generator@1.4.4");
    qrFactory = mod.default || mod;
    return qrFactory;
  } catch {
    const mod = await import("https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/+esm");
    qrFactory = mod.default || mod;
    return qrFactory;
  }
}

function populateQrPresets() {
  const select = document.getElementById("qrPresetSelect");
  if (!select) return;
  const base = publicBaseUrl();
  const prev = select.value;
  select.innerHTML = "";

  const addOpt = (value, label) => {
    const o = document.createElement("option");
    o.value = value;
    o.textContent = label;
    select.appendChild(o);
  };

  addOpt(base, `🌐 Página principal (${base.replace(/^https?:\/\//, "")})`);
  for (const s of cachedShorts) {
    addOpt(`${base}/${s.id}`, `✂️ /${s.id} — ${s.title}`);
  }
  for (const l of cachedLinks) {
    if (l.url) addOpt(l.url, `🔗 ${l.title}`);
  }
  addOpt("__custom__", "✏️ Escribir otra URL personalizada...");

  if (prev && Array.from(select.options).some((o) => o.value === prev)) {
    select.value = prev;
  }
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

async function buildQrMatrix(urlText) {
  const qrcode = await ensureQrLib();
  const qr = qrcode(0, "H"); // Nivel H (30% redundancia) para logo al centro
  qr.addData(urlText || publicBaseUrl());
  qr.make();
  return qr;
}

async function renderQrCode() {
  const urlText = document.getElementById("qrUrlInput").value.trim() || publicBaseUrl();
  const fg = document.getElementById("qrFgColor").value || "#1b1362";
  const bg = document.getElementById("qrBgColor").value || "#ffffff";
  const withLogo = document.getElementById("qrIncludeLogo").checked;
  const canvas = document.getElementById("qrCanvas");
  const ctx = canvas.getContext("2d");

  document.getElementById("qrCaptionUrl").textContent = urlText;

  try {
    const qr = await buildQrMatrix(urlText);
    const count = qr.getModuleCount();
    const size = canvas.width; // 1024
    const quiet = 4;
    const cell = size / (count + quiet * 2);

    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, size, size);

    ctx.fillStyle = fg;
    for (let r = 0; r < count; r++) {
      for (let c = 0; c < count; c++) {
        if (qr.isDark(r, c)) {
          const x = Math.floor((c + quiet) * cell);
          const y = Math.floor((r + quiet) * cell);
          const w = Math.ceil(cell);
          ctx.fillRect(x, y, w, w);
        }
      }
    }

    if (withLogo) {
      const center = size / 2;
      const badgeRadius = size * 0.125;
      ctx.save();
      ctx.beginPath();
      ctx.arc(center, center, badgeRadius, 0, Math.PI * 2);
      ctx.fillStyle = bg;
      ctx.fill();
      ctx.lineWidth = 10;
      ctx.strokeStyle = fg;
      ctx.stroke();
      ctx.restore();

      try {
        const logoImg = await loadImage("assets/favicon.png");
        const logoSize = badgeRadius * 1.48;
        ctx.drawImage(logoImg, center - logoSize / 2, center - logoSize / 2, logoSize, logoSize);
      } catch {
        // continúa sin logo si falla carga
      }
    }
  } catch (err) {
    console.error("Error generando QR:", err);
    showToast("No se pudo generar el QR. Revisá tu conexión a internet.");
  }
}

async function downloadQrPng() {
  await renderQrCode();
  const canvas = document.getElementById("qrCanvas");
  const url = canvas.toDataURL("image/png");
  const a = document.createElement("a");
  const slugHint = slugify(document.getElementById("qrUrlInput").value.replace(/^https?:\/\//, "")) || "uciron-links";
  a.href = url;
  a.download = `qr-${slugHint}.png`;
  a.click();
  showToast("QR PNG 1024px descargado");
}

async function downloadQrSvg() {
  const urlText = document.getElementById("qrUrlInput").value.trim() || publicBaseUrl();
  const fg = document.getElementById("qrFgColor").value || "#1b1362";
  const bg = document.getElementById("qrBgColor").value || "#ffffff";
  try {
    const qr = await buildQrMatrix(urlText);
    const count = qr.getModuleCount();
    const quiet = 4;
    const total = count + quiet * 2;
    const paths = [];
    for (let r = 0; r < count; r++) {
      for (let c = 0; c < count; c++) {
        if (qr.isDark(r, c)) {
          paths.push(`M${c + quiet},${r + quiet}h1v1h-1z`);
        }
      }
    }
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} ${total}" shape-rendering="crispEdges"><rect width="100%" height="100%" fill="${bg}"/><path d="${paths.join("")}" fill="${fg}"/></svg>`;
    const blob = new Blob([svg], { type: "image/svg+xml;charset=utf-8" });
    const blobUrl = URL.createObjectURL(blob);
    const a = document.createElement("a");
    const slugHint = slugify(urlText.replace(/^https?:\/\//, "")) || "uciron-links";
    a.href = blobUrl;
    a.download = `qr-${slugHint}.svg`;
    a.click();
    URL.revokeObjectURL(blobUrl);
    showToast("QR SVG vectorial descargado");
  } catch (err) {
    console.error(err);
    showToast("Error generando SVG.");
  }
}

/* =========================================================
   TAB 6: PERFIL Y REDES
   ========================================================= */
function fillProfileForm() {
  document.getElementById("cfgHandle").value = cachedConfig.handle || "@Uciron.tcg";
  document.getElementById("cfgBio").value = cachedConfig.bio || "";
  document.getElementById("cfgAnnouncement").value = cachedConfig.announcement || "";
  document.getElementById("cfgInstagram").value = cachedConfig.socials?.instagram || "";
  document.getElementById("cfgTiktok").value = cachedConfig.socials?.tiktok || "";
  document.getElementById("cfgWhatsapp").value = cachedConfig.socials?.whatsapp || "";
}

async function saveProfile(e) {
  e.preventDefault();
  const payload = {
    handle: document.getElementById("cfgHandle").value.trim() || "@Uciron.tcg",
    theme: cachedConfig.theme || "lavender",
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

/* =========================================================
   NAVEGACIÓN, MODALES Y BOOT
   ========================================================= */
function closeModal(id) {
  const el = document.getElementById(id);
  if (el) el.hidden = true;
}

function switchTab(tabName) {
  document.querySelectorAll(".admin-tab").forEach((b) => {
    const active = b.dataset.tab === tabName;
    b.classList.toggle("active", active);
    b.setAttribute("aria-selected", active ? "true" : "false");
  });
  document.querySelectorAll(".tab-panel").forEach((p) => { p.hidden = true; });
  const target = document.getElementById(`tab-${tabName}`);
  if (target) target.hidden = false;

  if (tabName === "qr") {
    renderQrCode();
  }
}

function showDashboard(emailLabel, modeLabel) {
  document.getElementById("authGate").hidden = true;
  document.getElementById("adminApp").hidden = false;
  document.getElementById("adminUserEmail").textContent = emailLabel;
  document.getElementById("modeBadge").textContent = modeLabel;
  loadAllAdminData();
}

function onEl(id, evt, fn) {
  const el = document.getElementById(id);
  if (el) el.addEventListener(evt, fn);
}

function bindUiEvents() {
  document.querySelectorAll(".admin-tab").forEach((btn) => {
    btn.addEventListener("click", () => switchTab(btn.dataset.tab));
  });

  document.querySelectorAll("[data-close-modal]").forEach((btn) => {
    btn.addEventListener("click", () => closeModal(btn.dataset.closeModal));
  });

  document.querySelectorAll(".period-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".period-btn").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      currentDays = Number(btn.dataset.days);
      if (isDemoMode) renderStats();
      else loadAllAdminData();
    });
  });

  onEl("refreshStatsBtn", "click", loadAllAdminData);
  onEl("exportCsvBtn", "click", exportStatsCsv);

  // Links
  onEl("addLinkBtn", "click", () => openLinkModal(null));
  onEl("seedDefaultsBtn", "click", seedDefaultData);
  onEl("linkType", "change", syncLinkTypeFields);
  onEl("linkForm", "submit", saveLinkFromModal);

  // Temas & Programación
  onEl("newThemeBtn", "click", () => openThemeModal(null));
  onEl("themeForm", "submit", saveThemeFromModal);
  ["themeBgStart", "themeBgEnd", "themeBtnStart", "themeBtnMid", "themeBtnEnd", "themeBorderColor", "themeTextColor"]
    .forEach((id) => onEl(id, "input", updateThemeModalPreview));

  onEl("newScheduleBtn", "click", () => openScheduleModal(null));
  onEl("scheduleForm", "submit", saveScheduleFromModal);

  // Acortador
  onEl("newShortBtn", "click", () => openShortModal(null));
  onEl("shortForm", "submit", saveShortFromModal);

  // QR
  onEl("qrPresetSelect", "change", (e) => {
    if (e.target.value !== "__custom__") {
      const inp = document.getElementById("qrUrlInput");
      if (inp) inp.value = e.target.value;
      renderQrCode();
    }
  });
  onEl("qrFgPreset", "change", (e) => {
    const inp = document.getElementById("qrFgColor");
    if (inp) inp.value = e.target.value;
    renderQrCode();
  });
  onEl("qrBgPreset", "change", (e) => {
    const inp = document.getElementById("qrBgColor");
    if (inp) inp.value = e.target.value;
    renderQrCode();
  });
  ["qrUrlInput", "qrFgColor", "qrBgColor", "qrIncludeLogo"].forEach((id) => {
    onEl(id, "input", renderQrCode);
    onEl(id, "change", renderQrCode);
  });
  onEl("downloadQrPngBtn", "click", downloadQrPng);
  onEl("downloadQrSvgBtn", "click", downloadQrSvg);

  // Perfil
  onEl("profileForm", "submit", saveProfile);

  onEl("signOutBtn", "click", async () => {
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
  try {
    bindUiEvents();
  } catch (err) {
    console.warn("Aviso al inicializar UI:", err);
  }

  const demoBtn = document.getElementById("enterDemoBtn");
  const googleBtn = document.getElementById("googleSignInBtn");
  const pendingNotice = document.getElementById("firebasePendingNotice");
  const isLocalHost = window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1";

  if (!isFirebaseConfigured() || isLocalHost) {
    if (demoBtn) {
      demoBtn.hidden = false;
      demoBtn.addEventListener("click", () => {
        isDemoMode = true;
        showDashboard("Modo Demo Local", "PRO · DEMO");
      });
    }
  }

  if (!isFirebaseConfigured()) {
    if (pendingNotice) pendingNotice.hidden = false;
    if (googleBtn) {
      googleBtn.disabled = true;
      googleBtn.style.opacity = "0.55";
    }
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

    // Mantener la sesión guardada en el navegador (evita que se cierre sola)
    try {
      await authPkg.setPersistence(auth, authPkg.browserLocalPersistence);
    } catch (persErr) {
      console.warn("Persistencia local no disponible:", persErr?.message || persErr);
    }

    // Procesar retorno de redirect si se usó fallback sin popup
    try {
      await authPkg.getRedirectResult(auth);
    } catch (redirErr) {
      if (redirErr?.code) {
        showAuthError(`Error de acceso (${redirErr.code}): ${redirErr.message}`);
      }
    }

    if (googleBtn) {
      googleBtn.addEventListener("click", async () => {
        const errBox = document.getElementById("authError");
        if (errBox) errBox.hidden = true;
        const originalText = googleBtn.innerHTML;
        googleBtn.disabled = true;
        googleBtn.textContent = "Conectando con Google...";

        try {
          const provider = new authPkg.GoogleAuthProvider();
          provider.setCustomParameters({ prompt: "select_account" });
          await authPkg.signInWithPopup(auth, provider);
        } catch (err) {
          const code = err?.code || "";
          if (code === "auth/popup-blocked") {
            const provider = new authPkg.GoogleAuthProvider();
            await authPkg.signInWithRedirect(auth, provider);
            return;
          }
          if (code === "auth/unauthorized-domain") {
            showAuthError(`El dominio "${window.location.hostname}" todavía no está autorizado en Firebase Console → Authentication → Settings → Authorized domains.`);
          } else if (code !== "auth/popup-closed-by-user") {
            showAuthError(`No se pudo iniciar sesión (${code || "error"}): ${err?.message || err}`);
          }
        } finally {
          googleBtn.disabled = false;
          googleBtn.innerHTML = originalText;
        }
      });
    }

    authPkg.onAuthStateChanged(auth, async (user) => {
      if (isDemoMode) return;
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

      showDashboard(user.email, "PRO · LIVE");
    });
  } catch (err) {
    showAuthError(`No se pudo inicializar Firebase: ${err?.message || err}`);
  }
}

bootAdmin();
