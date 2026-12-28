/**
 * Configuración de Firebase y contenido base de Uciron Links.
 *
 * Para activar el backend gratuito (Firestore + Auth + Estadísticas):
 * 1. Creá tu proyecto gratis (Plan Spark) en https://console.firebase.google.com/
 * 2. Agregá una App Web (</>) y pegá acá los valores de firebaseConfig.
 * 3. Activá Authentication -> Google y Cloud Firestore (modo producción) + pegá firestore.rules.
 */

export const ADMIN_EMAIL = "bevaquaivan@gmail.com";

export const firebaseConfig = {
  apiKey: "PEGA_TU_API_KEY",
  authDomain: "PEGA_TU_PROJECT_ID.firebaseapp.com",
  projectId: "PEGA_TU_PROJECT_ID",
  storageBucket: "PEGA_TU_PROJECT_ID.firebasestorage.app",
  messagingSenderId: "PEGA_TU_SENDER_ID",
  appId: "PEGA_TU_APP_ID"
};

export function isFirebaseConfigured() {
  return Boolean(
    firebaseConfig.apiKey &&
    firebaseConfig.projectId &&
    !firebaseConfig.apiKey.startsWith("PEGA_") &&
    !firebaseConfig.projectId.startsWith("PEGA_")
  );
}

/**
 * Perfil y redes por defecto (se cargan al instante y sirven de semilla inicial en Firestore).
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
    order: 3,
    active: true
  }
];
