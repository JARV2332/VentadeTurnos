/**
 * URL pública de la app para enlaces de correo (confirmación, recuperación).
 * En producción: siempre el dominio canónico (evita builds con APP_URL vieja).
 * En local: window.location.origin.
 */
export function getAppUrl() {
  if (process.env.NODE_ENV === 'production') {
    return 'https://www.ventadeturnos.com';
  }
  if (typeof window !== 'undefined' && window.location?.origin) {
    return window.location.origin.replace(/\/$/, '');
  }
  const configured = process.env.REACT_APP_APP_URL?.replace(/\/$/, '');
  if (configured && !configured.includes('localhost')) {
    return configured;
  }
  return 'https://www.ventadeturnos.com';
}

export function authCallbackUrl(path) {
  const base = getAppUrl();
  const p = path.startsWith('/') ? path : `/${path}`;
  return `${base}${p}`;
}
