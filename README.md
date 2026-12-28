# Uciron TCG — Links Oficiales (`links.ucirontcg.ar`)

Alternativa propia y **100% gratuita** a Linktree con panel privado de **estadísticas en tiempo real** y **editor de enlaces en vivo**, diseñada con la identidad oficial de **Uciron TCG** sobre **Firebase Plan Spark** (sin tarjeta de crédito).

## Qué incluye
- **Página pública (`/`)**: estética lavanda/azul/violeta inspirada en el Linktree original con los colores oficiales de Uciron (`#3e44fb → #c63ff2 → #ff51ff`, `#1b1362`), tipografías `Marcellus` + `Alatsi`, logos oficiales y tarjeta destacada de la tienda online (`assets/banner-tienda.jpg`).
- **Panel privado (`/admin`)** protegido con **Google Sign-In** (solo `bevaquaivan@gmail.com`):
  - **Estadísticas reales:** visitas, clics totales, CTR (%), compartidos, gráfico de evolución diaria, ranking por botón, origen de tráfico (Instagram, TikTok, WhatsApp, Google, Directo), dispositivos (Celular / PC / Tablet) y exportación a CSV.
  - **Editor en vivo:** crear, editar, reordenar, activar/ocultar enlaces y cambiar bio/redes (incluido agregar TikTok cuando quieras) sin volver a tocar código.
  - **Reglas de seguridad endurecidas (`firestore.rules`):** solo el dueño puede leer métricas o editar links; los visitantes solo pueden enviar eventos anónimos validados.

## Puesta en marcha 100% gratis (Firebase Plan Spark + GitHub)

### 1. Crear proyecto en Firebase (Plan Spark gratis)
1. Entrá a [Firebase Console](https://console.firebase.google.com/) y creá un proyecto nuevo (ej. `uciron-links`).
2. **Authentication → Sign-in method:** activá **Google** y en *Settings → Authorized domains* agregá `links.ucirontcg.ar`.
3. **Firestore Database:** creá la base en **Modo Producción** (región recomendada `southamerica-east1` o `us-central1`). En la pestaña **Reglas**, pegá el contenido de `firestore.rules` y tocá **Publicar**.
4. **Configuración del proyecto → Tus apps → Web (`</>`):** copiá el objeto `firebaseConfig` y pegalo en `public/firebase-config.js`.

### 2. Deploy automático desde GitHub (sin instalar Node)
1. En Firebase Console → **Configuración del proyecto → Cuentas de servicio → Generar nueva clave privada** (descarga un `.json`).
2. En tu repositorio de GitHub → **Settings → Secrets and variables → Actions**:
   - **Secret:** `FIREBASE_SERVICE_ACCOUNT` (contenido completo del `.json`).
   - **Variable:** `FIREBASE_PROJECT_ID` (ej. `uciron-links`).
3. Cada `push` a `main` despliega automáticamente a Firebase Hosting.

### 3. Conectar subdominio `links.ucirontcg.ar`
1. En Firebase Console → **Hosting → Agregar dominio personalizado** → escribí `links.ucirontcg.ar`.
2. Agregá el registro **CNAME** (o registros A) que te indique Firebase en tu proveedor de DNS de `ucirontcg.ar` (igual que hiciste con `sorteos.ucirontcg.ar`).
3. Una vez activo, entrá a `https://links.ucirontcg.ar/admin`, iniciá sesión con `bevaquaivan@gmail.com` y tocá **"Cargar base inicial"** en la pestaña *Mis Links*.
