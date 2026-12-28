import {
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
  resolveActiveTheme,
  applyThemeToDocument,
  isLinkVisibleNow
} from "./theme-engine.js";

const LOCAL_EVENTS_KEY = "uciron_links_demo_events_v1";
const LOCAL_CONFIG_KEY = "uciron_links_demo_config_v1";
const LOCAL_LINKS_KEY = "uciron_links_demo_links_v1";
const LOCAL_THEMES_KEY = "uciron_links_demo_themes_v1";
const LOCAL_SCHEDULES_KEY = "uciron_links_demo_schedules_v1";
const LOCAL_SHORTS_KEY = "uciron_links_demo_shorts_v1";

const SOCIAL_SVGS = {
  instagram: `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="2" width="20" height="20" rx="5" ry="5"></rect><path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z"></path><line x1="17.5" y1="6.5" x2="17.51" y2="6.5"></line></svg>`,
  tiktok: `<svg viewBox="0 0 24 24" width="21" height="21" fill="currentColor" aria-hidden="true"><path d="M19.59 6.69a4.83 4.83 0 0 1-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 0 1-5.2 1.74 2.89 2.89 0 0 1 2.31-4.64 2.93 2.93 0 0 1 .88.13V9.4a6.84 6.84 0 0 0-1-.05A6.33 6.33 0 0 0 5 20.1a6.34 6.34 0 0 0 10.86-4.43v-7a8.16 8.16 0 0 0 4.77 1.52v-3.4a4.85 4.85 0 0 1-1-.1z"/></svg>`,
  whatsapp: `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"></path></svg>`
};

const ICON_SVGS = {
  store: `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"></path><line x1="3" y1="6" x2="21" y2="6"></line><path d="M16 10a4 4 0 0 1-8 0"></path></svg>`,
  instagram: SOCIAL_SVGS.instagram,
  whatsapp: SOCIAL_SVGS.whatsapp,
  tiktok: SOCIAL_SVGS.tiktok,
  raffle: `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg>`,
  link: `<svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"></path><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"></path></svg>`
};

const DOTS_SVG = `<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true"><circle cx="12" cy="5" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="12" cy="19" r="1.8"/></svg>`;

let db = null;
let firestoreMod = null;

function todayKey() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function detectDevice() {
  const ua = navigator.userAgent || "";
  if (/iPad|Tablet|PlayBook|Silk/i.test(ua) || (window.innerWidth >= 768 && window.innerWidth <= 1024 && "ontouchstart" in window)) {
    return "tablet";
  }
  if (/Mobi|Android|iPhone|iPod/i.test(ua) || window.innerWidth < 768) {
    return "mobile";
  }
  return "desktop";
}

function detectSource() {
  const params = new URLSearchParams(window.location.search);
  const utm = (params.get("utm_source") || params.get("src") || "").toLowerCase();
  const ref = (document.referrer || "").toLowerCase();
  const combined = `${utm} ${ref}`;

  if (combined.includes("instagram") || combined.includes("l.instagram") || utm === "ig") return "instagram";
  if (combined.includes("tiktok")) return "tiktok";
  if (combined.includes("whatsapp") || combined.includes("wa.me") || utm === "wp" || utm === "wsp") return "whatsapp";
  if (combined.includes("facebook") || combined.includes("fb.com") || combined.includes("l.facebook")) return "facebook";
  if (combined.includes("google.")) return "google";
  if (!ref && !utm) return "direct";
  return "other";
}

function showToast(msg) {
  const el = document.getElementById("toast");
  if (!el) return;
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(showToast._timer);
  showToast._timer = setTimeout(() => { el.hidden = true; }, 2400);
}

function isSafeUrl(url) {
  if (!url || typeof url !== "string") return false;
  return /^https?:\/\//i.test(url.trim());
}

async function trackEvent(type, linkId = "", linkTitle = "") {
  const payload = {
    type,
    linkId: String(linkId || "").slice(0, 80),
    linkTitle: String(linkTitle || "").slice(0, 100),
    source: detectSource(),
    device: detectDevice(),
    day: todayKey()
  };

  if (db && firestoreMod) {
    try {
      await firestoreMod.addDoc(firestoreMod.collection(db, "analytics_events"), {
        ...payload,
        ts: firestoreMod.serverTimestamp()
      });
    } catch (err) {
      console.warn("No se pudo registrar estadística en Firestore:", err?.message || err);
    }
    return;
  }

  try {
    const existing = JSON.parse(localStorage.getItem(LOCAL_EVENTS_KEY) || "[]");
    existing.push({ ...payload, tsMs: Date.now() });
    localStorage.setItem(LOCAL_EVENTS_KEY, JSON.stringify(existing.slice(-500)));
  } catch {
    // ignore storage quota errors
  }
}

async function shareOrCopy(url, title, linkId = "page") {
  trackEvent("share", linkId, title);
  if (navigator.share) {
    try {
      await navigator.share({ title, url });
      return;
    } catch (err) {
      if (err?.name === "AbortError") return;
    }
  }
  try {
    await navigator.clipboard.writeText(url);
    showToast("¡Enlace copiado!");
  } catch {
    showToast(url);
  }
}

function extractShortSlug() {
  const raw = window.location.pathname.replace(/^\/+|\/+$/g, "");
  if (!raw || raw.includes("/") || raw.includes(".")) return null;
  const slug = raw.toLowerCase();
  if (RESERVED_SLUGS.includes(slug)) return null;
  return slug;
}

async function initFirestoreClient() {
  if (!isFirebaseConfigured()) return false;
  try {
    const [{ initializeApp }, fs] = await Promise.all([
      import("https://www.gstatic.com/firebasejs/11.0.2/firebase-app.js"),
      import("https://www.gstatic.com/firebasejs/11.0.2/firebase-firestore.js")
    ]);
    const app = initializeApp(firebaseConfig);
    db = fs.getFirestore(app);
    firestoreMod = fs;
    return true;
  } catch (err) {
    console.warn("Firestore no disponible, usando respaldo local:", err?.message || err);
    return false;
  }
}

async function handleShortLinkRedirect(slug) {
  const overlay = document.getElementById("redirectOverlay");
  const main = document.getElementById("publicMain");
  const titleEl = document.getElementById("redirectTitle");
  const subEl = document.getElementById("redirectSubtitle");
  const btnEl = document.getElementById("redirectFallbackBtn");

  main.hidden = true;
  overlay.hidden = false;

  let shortDoc = null;

  const connected = await initFirestoreClient();
  if (connected && db && firestoreMod) {
    try {
      const snap = await firestoreMod.getDoc(firestoreMod.doc(db, "short_links", slug));
      if (snap.exists()) {
        shortDoc = { id: snap.id, ...snap.data() };
      }
    } catch (err) {
      console.warn("Error leyendo short_links:", err?.message || err);
    }
  }

  if (!shortDoc) {
    try {
      const localShorts = JSON.parse(localStorage.getItem(LOCAL_SHORTS_KEY) || "null") || DEFAULT_SHORT_LINKS;
      shortDoc = localShorts.find((s) => s.id === slug) || null;
    } catch {
      shortDoc = DEFAULT_SHORT_LINKS.find((s) => s.id === slug) || null;
    }
  }

  if (shortDoc && shortDoc.active !== false && isSafeUrl(shortDoc.targetUrl)) {
    titleEl.textContent = shortDoc.title || "Redirigiendo...";
    subEl.textContent = "Abriendo enlace oficial de Uciron TCG...";

    // Registra el clic con tope de espera de 350ms para no frenar la redirección
    await Promise.race([
      trackEvent("short_click", `short-${slug}`, `/${slug} · ${shortDoc.title || shortDoc.targetUrl}`),
      new Promise((res) => setTimeout(res, 350))
    ]);

    window.location.replace(shortDoc.targetUrl.trim());
    return;
  }

  titleEl.textContent = "Enlace no encontrado";
  subEl.textContent = `El link corto "/${slug}" no existe o fue desactivado.`;
  btnEl.hidden = false;
}

function renderProfile(config, activeTheme) {
  applyThemeToDocument(activeTheme);

  document.getElementById("profileHandle").textContent = config.handle || DEFAULT_SITE_CONFIG.handle;
  document.getElementById("profileBio").textContent = config.bio || "";

  const annEl = document.getElementById("announcementPill");
  const bannerText = (config.announcement && config.announcement.trim())
    ? config.announcement.trim()
    : (activeTheme?.seasonBanner && activeTheme.seasonBanner.trim() ? activeTheme.seasonBanner.trim() : "");

  if (bannerText) {
    annEl.textContent = bannerText;
    annEl.hidden = false;
  } else {
    annEl.hidden = true;
  }

  const socialRow = document.getElementById("socialRow");
  socialRow.innerHTML = "";
  const socials = config.socials || {};
  const entries = [
    { key: "instagram", label: "Instagram", url: socials.instagram },
    { key: "tiktok", label: "TikTok", url: socials.tiktok },
    { key: "whatsapp", label: "WhatsApp", url: socials.whatsapp }
  ];

  for (const item of entries) {
    if (!isSafeUrl(item.url)) continue;
    const a = document.createElement("a");
    a.href = item.url.trim();
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    a.className = "social-icon-btn";
    a.title = item.label;
    a.setAttribute("aria-label", item.label);
    a.innerHTML = SOCIAL_SVGS[item.key];
    a.addEventListener("click", () => {
      trackEvent("social_click", `social-${item.key}`, `${item.label} (ícono superior)`);
    });
    socialRow.appendChild(a);
  }
}

function renderThumbContent(iconKey) {
  if (!iconKey || iconKey === "uciron") {
    return `<img src="assets/logos/cirulo-logo-01.png" alt="" loading="lazy" />`;
  }
  return ICON_SVGS[iconKey] || ICON_SVGS.link;
}

function animationClass(anim) {
  if (!anim || anim === "none") return "";
  if (["pulse", "shimmer", "bounce", "wiggle"].includes(anim)) {
    return ` anim-${anim}`;
  }
  return "";
}

function renderLinks(links) {
  const container = document.getElementById("linksContainer");
  container.innerHTML = "";

  const now = new Date();
  const visible = [...links]
    .filter((l) => isLinkVisibleNow(l, now) && (l.type === "header" || isSafeUrl(l.url)))
    .sort((a, b) => (a.order ?? 99) - (b.order ?? 99));

  for (const link of visible) {
    if (link.type === "header") {
      const heading = document.createElement("h2");
      heading.className = "section-divider-title";
      heading.textContent = link.title;
      container.appendChild(heading);
      continue;
    }

    const animCls = animationClass(link.animation);

    if (link.type === "featured" && link.image) {
      const card = document.createElement("article");
      card.className = `featured-card${animCls}`;

      const anchor = document.createElement("a");
      anchor.className = "featured-card-link";
      anchor.href = link.url.trim();
      anchor.target = "_blank";
      anchor.rel = "noopener noreferrer";
      anchor.addEventListener("click", () => {
        trackEvent("link_click", link.id, link.title);
      });

      const mediaWrap = document.createElement("div");
      mediaWrap.className = "featured-media-wrap";

      if (link.badge && link.badge.trim()) {
        const badge = document.createElement("span");
        badge.className = "card-badge";
        badge.textContent = link.badge.trim();
        mediaWrap.appendChild(badge);
      }

      const img = document.createElement("img");
      img.className = "featured-media-img";
      img.src = link.image.trim();
      img.alt = link.title;
      mediaWrap.appendChild(img);

      const footer = document.createElement("div");
      footer.className = "featured-footer";

      const titleWrap = document.createElement("div");
      const titleSpan = document.createElement("span");
      titleSpan.className = "featured-title";
      titleSpan.textContent = link.title;
      titleWrap.appendChild(titleSpan);

      if (link.subtitle && link.subtitle.trim()) {
        const sub = document.createElement("span");
        sub.className = "featured-subtitle";
        sub.textContent = link.subtitle.trim();
        titleWrap.appendChild(sub);
      }

      footer.appendChild(titleWrap);
      anchor.appendChild(mediaWrap);
      anchor.appendChild(footer);

      const shareBtn = document.createElement("button");
      shareBtn.type = "button";
      shareBtn.className = "card-share-btn";
      shareBtn.title = "Compartir o copiar enlace";
      shareBtn.setAttribute("aria-label", `Compartir ${link.title}`);
      shareBtn.innerHTML = DOTS_SVG;
      shareBtn.addEventListener("click", (e) => {
        e.preventDefault();
        e.stopPropagation();
        shareOrCopy(link.url.trim(), link.title, link.id);
      });

      card.appendChild(anchor);
      card.appendChild(shareBtn);
      container.appendChild(card);
    } else {
      const pill = document.createElement("article");
      pill.className = `link-pill${animCls}`;

      const anchor = document.createElement("a");
      anchor.className = "link-pill-anchor";
      anchor.href = link.url.trim();
      anchor.target = "_blank";
      anchor.rel = "noopener noreferrer";
      anchor.addEventListener("click", () => {
        trackEvent("link_click", link.id, link.title);
      });

      const thumb = document.createElement("span");
      thumb.className = "pill-thumb";
      thumb.innerHTML = renderThumbContent(link.icon);

      const textWrap = document.createElement("div");
      textWrap.className = "pill-text";

      const titleRow = document.createElement("div");
      titleRow.className = "pill-title-row";

      const titleSpan = document.createElement("span");
      titleSpan.className = "pill-title";
      titleSpan.textContent = link.title;
      titleRow.appendChild(titleSpan);

      if (link.badge && link.badge.trim()) {
        const badge = document.createElement("span");
        badge.className = "pill-inline-badge";
        badge.textContent = link.badge.trim();
        titleRow.appendChild(badge);
      }

      textWrap.appendChild(titleRow);

      if (link.subtitle && link.subtitle.trim()) {
        const sub = document.createElement("span");
        sub.className = "pill-subtitle";
        sub.textContent = link.subtitle.trim();
        textWrap.appendChild(sub);
      }

      anchor.appendChild(thumb);
      anchor.appendChild(textWrap);

      const shareBtn = document.createElement("button");
      shareBtn.type = "button";
      shareBtn.className = "card-share-btn";
      shareBtn.title = "Compartir o copiar enlace";
      shareBtn.setAttribute("aria-label", `Compartir ${link.title}`);
      shareBtn.innerHTML = DOTS_SVG;
      shareBtn.addEventListener("click", (e) => {
        e.preventDefault();
        e.stopPropagation();
        shareOrCopy(link.url.trim(), link.title, link.id);
      });

      pill.appendChild(anchor);
      pill.appendChild(shareBtn);
      container.appendChild(pill);
    }
  }
}

function loadLocalOverrides() {
  let cfg = DEFAULT_SITE_CONFIG;
  let links = DEFAULT_LINKS;
  let themes = DEFAULT_THEMES;
  let schedules = DEFAULT_THEME_SCHEDULES;
  try {
    const savedCfg = localStorage.getItem(LOCAL_CONFIG_KEY);
    if (savedCfg) cfg = { ...DEFAULT_SITE_CONFIG, ...JSON.parse(savedCfg) };
    const savedLinks = localStorage.getItem(LOCAL_LINKS_KEY);
    if (savedLinks) links = JSON.parse(savedLinks);
    const savedThemes = localStorage.getItem(LOCAL_THEMES_KEY);
    if (savedThemes) themes = JSON.parse(savedThemes);
    const savedSchedules = localStorage.getItem(LOCAL_SCHEDULES_KEY);
    if (savedSchedules) schedules = JSON.parse(savedSchedules);
  } catch {
    // fallback defaults
  }
  return { cfg, links, themes, schedules };
}

function recordSessionView() {
  const sessionKey = `uciron_viewed_${todayKey()}`;
  if (!sessionStorage.getItem(sessionKey)) {
    sessionStorage.setItem(sessionKey, "1");
    trackEvent("page_view", "home", "Visita principal");
  }
}

async function bootPublicPage() {
  // 1. Si el visitante entró por un link acortado (/slug), redirigir directo
  const shortSlug = extractShortSlug();
  if (shortSlug) {
    await handleShortLinkRedirect(shortSlug);
    return;
  }

  // 2. Render instantáneo (cero pantalla blanca)
  const initialResolved = resolveActiveTheme(DEFAULT_SITE_CONFIG, DEFAULT_THEMES, DEFAULT_THEME_SCHEDULES);
  renderProfile(DEFAULT_SITE_CONFIG, initialResolved.theme);
  renderLinks(DEFAULT_LINKS);

  document.getElementById("sharePageBtn")?.addEventListener("click", () => {
    shareOrCopy(window.location.origin, "Uciron TCG — Links Oficiales", "page-share");
  });

  // 3. Hidratación live desde Firestore (o modo local)
  const connected = await initFirestoreClient();
  if (!connected || !db || !firestoreMod) {
    const local = loadLocalOverrides();
    const resolved = resolveActiveTheme(local.cfg, local.themes, local.schedules);
    renderProfile(local.cfg, resolved.theme);
    renderLinks(local.links);
    recordSessionView();
    return;
  }

  try {
    const [cfgSnap, linksSnap, themesSnap, schedulesSnap] = await Promise.all([
      firestoreMod.getDoc(firestoreMod.doc(db, "site", "config")),
      firestoreMod.getDocs(firestoreMod.query(firestoreMod.collection(db, "links"), firestoreMod.orderBy("order", "asc"))),
      firestoreMod.getDocs(firestoreMod.collection(db, "themes")).catch(() => null),
      firestoreMod.getDocs(firestoreMod.collection(db, "theme_schedules")).catch(() => null)
    ]);

    const liveConfig = cfgSnap.exists()
      ? { ...DEFAULT_SITE_CONFIG, ...cfgSnap.data() }
      : DEFAULT_SITE_CONFIG;

    const liveThemes = themesSnap && !themesSnap.empty
      ? themesSnap.docs.map((d) => ({ id: d.id, ...d.data() }))
      : [];

    const liveSchedules = schedulesSnap && !schedulesSnap.empty
      ? schedulesSnap.docs.map((d) => ({ id: d.id, ...d.data() }))
      : [];

    const resolved = resolveActiveTheme(liveConfig, liveThemes, liveSchedules);
    renderProfile(liveConfig, resolved.theme);

    if (!linksSnap.empty) {
      const liveLinks = linksSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
      renderLinks(liveLinks);
    }
  } catch (err) {
    console.warn("Usando contenido por defecto:", err?.message || err);
  }

  recordSessionView();
}

bootPublicPage();
