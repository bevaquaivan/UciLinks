/**
 * Configuración de Firebase y datos base de Uciron Links v2 (Pro Suite).
 */

// Lista exacta de correos autorizados para entrar a /admin
// Si querés sumar a alguien de confianza, agregá su Gmail acá y también en firestore.rules
export const ADMIN_EMAILS = [
  "bevaquaivan@gmail.com"
];

export const firebaseConfig = {
  apiKey: "AIzaSyAK85_3rW7oAbA7P2ub5xjoqezrAoUIYig",
  authDomain: "ucilinks-5aacd.firebaseapp.com",
  projectId: "ucilinks-5aacd",
  storageBucket: "ucilinks-5aacd.firebasestorage.app",
  messagingSenderId: "775335659096",
  appId: "1:775335659096:web:40ea3628c3808279072c2d",
  measurementId: "G-4VS4Z7TMJ9"
};

export function isFirebaseConfigured() {
  return Boolean(
    firebaseConfig.apiKey &&
    firebaseConfig.projectId &&
    !firebaseConfig.apiKey.startsWith("PEGA_") &&
    !firebaseConfig.projectId.startsWith("PEGA_")
  );
}

export const RESERVED_SLUGS = [
  "admin",
  "index",
  "assets",
  "favicon",
  "robots",
  "sitemap"
];

/**
 * Perfil y redes por defecto.
 */
export const DEFAULT_SITE_CONFIG = {
  handle: "@Uciron.tcg",
  bio: "Links principales de la tienda Uciron TCG",
  announcement: "",
  theme: "lavender",
  socials: {
    instagram: "https://www.instagram.com/uciron.tcg/",
    tiktok: "",
    whatsapp: ""
  }
};

/**
 * Enlaces oficiales iniciales de Uciron TCG.
 */
export const DEFAULT_LINKS = [
  {
    id: "tienda-online",
    title: "Tienda online de Uciron TCG",
    subtitle: "",
    url: "https://ucirontcg.ar",
    type: "featured",
    image: "assets/banner-tienda.jpg",
    badge: "",
    icon: "uciron",
    animation: "none",
    scheduleStart: "",
    scheduleEnd: "",
    order: 0,
    active: true
  },
  {
    id: "instagram-oficial",
    title: "Instagram Oficial",
    subtitle: "",
    url: "https://www.instagram.com/uciron.tcg.tdf",
    type: "standard",
    image: "",
    badge: "",
    icon: "uciron",
    animation: "none",
    scheduleStart: "",
    scheduleEnd: "",
    order: 1,
    active: true
  },
  {
    id: "comunidad-whatsapp",
    title: "¡Comunidad de WhatsApp!",
    subtitle: "Sumate gratis al grupo de TDF",
    url: "https://chat.whatsapp.com/G71fVSx1A4P0YaRQymDcSY",
    type: "standard",
    image: "",
    badge: "",
    icon: "uciron",
    animation: "none",
    scheduleStart: "",
    scheduleEnd: "",
    order: 2,
    active: true
  },
  {
    id: "web-sorteos",
    title: "Web de Sorteos",
    subtitle: "Sorteos en vivo de Uciron TCG",
    url: "https://sorteos.ucirontcg.ar/",
    type: "standard",
    image: "",
    badge: "",
    icon: "uciron",
    animation: "none",
    scheduleStart: "",
    scheduleEnd: "",
    order: 3,
    active: true
  }
];

/**
 * Temas prediseñados (todos 100% editables desde /admin y programables por fecha).
 */
export const DEFAULT_THEMES = [
  {
    id: "lavender",
    name: "Lavanda Uciron (Principal)",
    bgStart: "#dcd9ff",
    bgEnd: "#f6e7ff",
    btnStart: "#3e44fb",
    btnMid: "#c63ff2",
    btnEnd: "#ff51ff",
    textColor: "#1b1362",
    subtextColor: "#3c3478",
    borderColor: "#1b1362",
    isDark: false,
    effect: "none",
    seasonBanner: ""
  },
  {
    id: "dark",
    name: "Índigo Nocturno (Dark VIP)",
    bgStart: "#1c1452",
    bgEnd: "#0d0c1c",
    btnStart: "#3e44fb",
    btnMid: "#c63ff2",
    btnEnd: "#ff51ff",
    textColor: "#ffffff",
    subtextColor: "#d7d4f2",
    borderColor: "#c63ff2",
    isDark: true,
    effect: "sparkles",
    seasonBanner: ""
  },
  {
    id: "concursos",
    name: "Concursos y Sorteos",
    bgStart: "#180d29",
    bgEnd: "#0f1015",
    btnStart: "#f6be45",
    btnMid: "#ff5d8f",
    btnEnd: "#ff1db9",
    textColor: "#ffffff",
    subtextColor: "#f3e6ff",
    borderColor: "#f6be45",
    isDark: true,
    effect: "sparkles",
    seasonBanner: "Sorteos y eventos en vivo de Uciron TCG"
  },
  {
    id: "navidad",
    name: "Navidad Uciron",
    bgStart: "#14452f",
    bgEnd: "#0c2419",
    btnStart: "#b91c1c",
    btnMid: "#dc2626",
    btnEnd: "#d97706",
    textColor: "#fffdf5",
    subtextColor: "#e6dfd1",
    borderColor: "#f6c954",
    isDark: true,
    effect: "snow",
    seasonBanner: "Felices Fiestas · Temporada Navideña Uciron TCG"
  },
  {
    id: "halloween",
    name: "Noche Fantasma (Halloween)",
    bgStart: "#1a0b2e",
    bgEnd: "#0b0714",
    btnStart: "#7e22ce",
    btnMid: "#c026d3",
    btnEnd: "#f97316",
    textColor: "#ffffff",
    subtextColor: "#e2d5f7",
    borderColor: "#f97316",
    isDark: true,
    effect: "spooky",
    seasonBanner: "Especial Noche Fantasma · Uciron TCG"
  }
];

/**
 * Reglas de programación automática de ejemplo (activables con 1 clic).
 */
export const DEFAULT_THEME_SCHEDULES = [
  {
    id: "temporada-navidad",
    name: "Temporada Navideña",
    themeId: "navidad",
    startDate: "2026-12-01",
    endDate: "2026-12-31",
    repeatYearly: true,
    active: false,
    priority: 10
  }
];

/**
 * Links acortados de ejemplo iniciales.
 */
export const DEFAULT_SHORT_LINKS = [
  {
    id: "tienda",
    title: "Tienda Online Uciron",
    targetUrl: "https://ucirontcg.ar",
    active: true
  },
  {
    id: "wp",
    title: "Comunidad WhatsApp TDF",
    targetUrl: "https://chat.whatsapp.com/G71fVSx1A4P0YaRQymDcSY",
    active: true
  },
  {
    id: "sorteos",
    title: "Web de Sorteos Live",
    targetUrl: "https://sorteos.ucirontcg.ar/",
    active: true
  }
];
