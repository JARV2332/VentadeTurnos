/**
 * Fuente canónica de Supabase en producción.
 * Ignora env de Vercel de cuentas/proyectos viejos (dblphv/emmkata)
 * para que www.ventadeturnos.com use siempre la DB activa.
 * Solo importar desde api/ (no desde el bundle del cliente).
 */
export const PRODUCTION_SUPABASE = {
  url: "https://lhbalfmlctawmfbpccfo.supabase.co",
  anonKey: "sb_publishable_SxcIq1Z0bZg9NX3yr4DDtg_tlSPXPk5",
  serviceKey: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImxoYmFsZm1sY3Rhd21mYnBjY2ZvIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImlhdCI6MTc3NzA1MjYyNywiZXhwIjoyMDkyNjI4NjI3fQ.jqf4kaKWjQLXUWG759T_59au9XDcYCNN_KqW2DunbU0",
};

export function getProductionSupabaseConfig() {
  return {
    url: PRODUCTION_SUPABASE.url,
    anonKey: PRODUCTION_SUPABASE.anonKey,
    serviceKey: PRODUCTION_SUPABASE.serviceKey,
  };
}
