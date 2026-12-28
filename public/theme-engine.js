import { DEFAULT_THEMES } from "./firebase-config.js";

/**
 * Devuelve fecha local YYYY-MM-DD.
 */
export function localIsoDate(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/**
 * Evalúa si una regla de programación por fecha aplica para la fecha dada.
 * Soporta rangos anuales recurrentes (incluso si cruzan año nuevo, ej: 12-20 a 01-06).
 */
export function isScheduleMatchingDate(rule, now = new Date()) {
  if (!rule || rule.active === false) return false;
  if (!rule.startDate || !rule.endDate) return false;

  const todayIso = localIsoDate(now);

  if (rule.repeatYearly) {
    const todayMd = todayIso.slice(5); // MM-DD
    const startMd = String(rule.startDate).slice(5);
    const endMd = String(rule.endDate).slice(5);
    if (startMd <= endMd) {
      return todayMd >= startMd && todayMd <= endMd;
    }
    // Cruce de año (ej. 20/12 al 06/01)
    return todayMd >= startMd || todayMd <= endMd;
  }

  return todayIso >= rule.startDate && todayIso <= rule.endDate;
}

/**
 * Combina temas por defecto con temas personalizados de Firestore (override por id).
 */
export function mergeThemes(customThemes = []) {
  const map = new Map();
  for (const t of DEFAULT_THEMES) {
    map.set(t.id, { ...t, isBuiltin: true });
  }
  for (const t of customThemes) {
    if (!t || !t.id) continue;
    const prev = map.get(t.id);
    map.set(t.id, { ...(prev || {}), ...t, isBuiltin: Boolean(prev?.isBuiltin) });
  }
  return Array.from(map.values());
}

/**
 * Resuelve qué tema debe mostrarse hoy:
 * 1) Si existe una regla programada activa para la fecha actual, gana la de mayor prioridad.
 * 2) Si no, usa el tema seleccionado manualmente en site/config.
 */
export function resolveActiveTheme(config, themesList, schedulesList = [], now = new Date()) {
  const themes = mergeThemes(themesList);
  const byId = new Map(themes.map((t) => [t.id, t]));

  const matchingRules = [...(schedulesList || [])]
    .filter((r) => isScheduleMatchingDate(r, now) && byId.has(r.themeId))
    .sort((a, b) => (b.priority ?? 0) - (a.priority ?? 0));

  if (matchingRules.length > 0) {
    const winner = matchingRules[0];
    return {
      theme: byId.get(winner.themeId),
      matchedSchedule: winner
    };
  }

  const manualId = config?.theme || "lavender";
  return {
    theme: byId.get(manualId) || byId.get("lavender") || DEFAULT_THEMES[0],
    matchedSchedule: null
  };
}

/**
 * Evalúa si un botón está visible según su estado activo + programación opcional (Link Scheduling).
 */
export function isLinkVisibleNow(link, now = new Date()) {
  if (!link || link.active === false) return false;
  const nowMs = now.getTime();

  if (link.scheduleStart && String(link.scheduleStart).trim()) {
    const startStr = String(link.scheduleStart).trim();
    const startMs = Date.parse(startStr.length === 10 ? `${startStr}T00:00:00` : startStr);
    if (!Number.isNaN(startMs) && nowMs < startMs) return false;
  }

  if (link.scheduleEnd && String(link.scheduleEnd).trim()) {
    const endStr = String(link.scheduleEnd).trim();
    const endMs = Date.parse(endStr.length === 10 ? `${endStr}T23:59:59` : endStr);
    if (!Number.isNaN(endMs) && nowMs > endMs) return false;
  }

  return true;
}

/**
 * Aplica los colores, modo de logo y efectos ambientales de un tema a la página pública.
 * Se escriben en `document.body.style` para prevalecer siempre sobre `body[data-theme="dark"]`.
 */
export function applyThemeToDocument(theme) {
  if (!theme) return;
  const target = document.body;
  const isDark = Boolean(theme.isDark);
  const border = theme.borderColor || (isDark ? "#c63ff2" : "#1b1362");

  target.dataset.theme = isDark ? "dark" : "lavender";

  target.style.setProperty("--bg-page", `linear-gradient(165deg, ${theme.bgStart} 0%, ${theme.bgEnd} 100%)`);
  target.style.setProperty("--uc-grad", `linear-gradient(100deg, ${theme.btnStart} 0%, ${theme.btnMid || theme.btnStart} 55%, ${theme.btnEnd} 100%)`);
  target.style.setProperty("--text-primary", theme.textColor || (isDark ? "#ffffff" : "#1b1362"));
  target.style.setProperty("--text-secondary", theme.subtextColor || (isDark ? "#d7d4f2" : "#3c3478"));
  target.style.setProperty("--social-color", theme.textColor || (isDark ? "#ffffff" : "#1b1362"));
  target.style.setProperty("--card-border", border);
  target.style.setProperty("--surface-shell", isDark ? "rgba(10, 12, 18, 0.36)" : "rgba(255, 255, 255, 0.42)");
  target.style.setProperty("--surface-shell-border", isDark ? "rgba(255, 255, 255, 0.16)" : "rgba(27, 19, 98, 0.12)");
  target.style.setProperty(
    "--avatar-ring-bg",
    isDark
      ? `radial-gradient(circle at 30% 25%, ${theme.bgStart} 0%, ${theme.bgEnd} 100%)`
      : "radial-gradient(circle at 30% 25%, #ffffff 0%, #e5e8ff 58%, #f2d9ff 100%)"
  );
  target.style.setProperty(
    "--card-shadow",
    isDark
      ? `0 8px 24px rgba(0, 0, 0, 0.36)`
      : `4px 4px 0 ${border}`
  );
  target.style.setProperty(
    "--card-shadow-hover",
    isDark
      ? `0 12px 30px rgba(0, 0, 0, 0.48)`
      : `4px 7px 0 ${border}`
  );
  target.style.setProperty("--orb-1-color", theme.btnStart || "#3e44fb");
  target.style.setProperty("--orb-2-color", theme.btnEnd || "#c63ff2");

  const avatarEl = document.getElementById("profileAvatar");
  const footerLogo = document.getElementById("footerLogo");
  if (avatarEl) {
    avatarEl.src = isDark
      ? "assets/logos/cirulo-logo-02-negativo.png"
      : "assets/logos/cirulo-logo-01.png";
  }
  if (footerLogo) {
    footerLogo.src = isDark
      ? "assets/logos/logo-02-negativo.png"
      : "assets/logos/logo-01.png";
  }

  renderAmbientEffect(theme.effect || "none");
}

/**
 * Renderiza partículas ambientales sutiles (nieve, destellos, noche fantasma) respetando accesibilidad.
 */
export function renderAmbientEffect(effect) {
  const layer = document.getElementById("effectLayer");
  if (!layer) return;
  layer.innerHTML = "";
  layer.dataset.effect = effect || "none";

  if (!effect || effect === "none") return;
  if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

  const glyphs = {
    snow: ["❄", "❅", "•"],
    sparkles: ["✦", "✧", "•"],
    spooky: ["✦", "☾", "•"]
  };
  const pool = glyphs[effect] || ["•"];
  const count = effect === "snow" ? 26 : 18;

  for (let i = 0; i < count; i++) {
    const p = document.createElement("span");
    p.className = `ambient-particle particle-${effect}`;
    p.textContent = pool[i % pool.length];
    p.style.left = `${(i * 37 + 7) % 98}%`;
    p.style.fontSize = `${10 + (i % 4) * 4}px`;
    p.style.animationDuration = `${7 + (i % 6) * 2.2}s`;
    p.style.animationDelay = `-${(i * 1.3) % 10}s`;
    p.style.opacity = `${0.25 + (i % 4) * 0.14}`;
    layer.appendChild(p);
  }
}
