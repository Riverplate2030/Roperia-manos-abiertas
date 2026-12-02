/**
 * Configuración opcional de base de datos gratuita en la nube (Supabase).
 *
 * - Si dejás ambos campos vacíos (""), la aplicación funciona de inmediato
 *   en MODO LOCAL (sin configuración, guarda todo en el dispositivo y permite
 *   exportar/importar respaldos).
 * - Para sincronizar todos los celulares del equipo de Ropería en tiempo real
 *   usando el plan gratuito de Supabase (https://supabase.com):
 *   1. Creá un proyecto gratis en Supabase.
 *   2. Ejecutá el archivo `supabase-schema.sql` en el SQL Editor de Supabase.
 *   3. Pegá acá abajo tu Project URL y tu Publishable/Anon Key (o cargalos desde
 *      la pestaña "Config" dentro de la misma aplicación).
 */
window.ROPERIA_CONFIG = {
  SUPABASE_URL: "https://vfrjdazhfbkjsdeuigtr.supabase.co",
  SUPABASE_ANON_KEY: "sb_publishable_UQICDjZj___xNvHelB7zzw_nJj0vyo4"
};
