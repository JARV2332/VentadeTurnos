/**
 * Cliente Supabase + Realtime
 * En modo MOCK (REACT_APP_MOCK_MODE=true) no se conecta a la red.
 */
import { createClient } from '@supabase/supabase-js';
import { createSupabaseFetch } from './supabaseFetch';

/**
 * Desarrollo: mock si REACT_APP_MOCK_MODE !== 'false'.
 * Producción: SIEMPRE Supabase (ignora REACT_APP_MOCK_MODE=true en Vercel).
 */
export const MOCK_MODE =
  process.env.NODE_ENV === 'production'
    ? false
    : process.env.REACT_APP_MOCK_MODE !== 'false';

/**
 * DB canónica de producción. Se fuerza a lhbalf aunque el proyecto Vercel
 * del dominio tenga REACT_APP_SUPABASE_* apuntando a dblphv/emmkata.
 */
const supabaseUrl = 'https://lhbalfmlctawmfbpccfo.supabase.co';

/** Clave pública (publishable/anon) de lhbalf. */
const supabaseAnonKey = 'sb_publishable_SxcIq1Z0bZg9NX3yr4DDtg_tlSPXPk5';

if (!MOCK_MODE && !supabaseAnonKey) {
  throw new Error(
    'Falta REACT_APP_SUPABASE_ANON_KEY. Configúrala en Vercel o .env.production'
  );
}

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    detectSessionInUrl: true,
    persistSession: true,
    autoRefreshToken: true,
  },
  global: {
    fetch: MOCK_MODE ? undefined : createSupabaseFetch(),
  },
  realtime: {
    params: { eventsPerSecond: 10 },
  },
});

/**
 * Un canal Realtime por organización; varios listeners (Taquilla usa dos effects).
 * No se puede llamar .on() después de .subscribe() en el mismo canal.
 */
const brazosRealtimeHub = new Map();

function getBrazosHub(organizacionId) {
  if (brazosRealtimeHub.has(organizacionId)) {
    return brazosRealtimeHub.get(organizacionId);
  }

  const listeners = new Set();
  const channel = supabase.channel(`brazos:org:${organizacionId}`);

  const notifyListeners = (payload) => {
    listeners.forEach((fn) => {
      try {
        fn(payload);
      } catch (e) {
        console.error('subscribeBrazos listener:', e);
      }
    });
  };

  channel
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'brazos',
        filter: `organizacion_id=eq.${organizacionId}`,
      },
      notifyListeners
    )
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'turnos',
        filter: `organizacion_id=eq.${organizacionId}`,
      },
      notifyListeners
    )
    .subscribe();

  const hub = { channel, listeners };
  brazosRealtimeHub.set(organizacionId, hub);
  return hub;
}

/**
 * Suscripción Realtime filtrada por organización (tabla brazos).
 */
export function subscribeBrazos(organizacionId, onChange) {
  if (MOCK_MODE || !organizacionId) return () => {};

  const hub = getBrazosHub(organizacionId);
  hub.listeners.add(onChange);

  return () => {
    hub.listeners.delete(onChange);
    if (hub.listeners.size === 0) {
      supabase.removeChannel(hub.channel);
      brazosRealtimeHub.delete(organizacionId);
    }
  };
}
export const EMAIL_WEBHOOK_URL =
  process.env.REACT_APP_EMAIL_WEBHOOK_URL || '';
