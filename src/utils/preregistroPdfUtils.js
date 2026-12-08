import QRCode from 'qrcode';
import { jsPDF } from 'jspdf';
import { etiquetaSexo } from './sexoUtils';

/** Payload compacto para el QR (útil en taquilla: tipo + org + DPI). */
export function payloadQrPreregistro({ orgSlug, cui, nombre }) {
  return JSON.stringify({
    t: 'preregistro',
    org: String(orgSlug || '').slice(0, 40),
    cui: String(cui || ''),
    n: String(nombre || '').slice(0, 60),
  });
}

function formatearFecha(fecha = new Date()) {
  try {
    return new Intl.DateTimeFormat('es-GT', {
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(fecha instanceof Date ? fecha : new Date(fecha));
  } catch {
    return String(fecha);
  }
}

function enmascararWhatsapp(wa) {
  const d = String(wa || '').replace(/\D/g, '');
  if (d.length < 8) return wa || '—';
  return `+${d.slice(0, 3)} ****${d.slice(-4)}`;
}

export function absolutizarUrlLogo(src) {
  if (!src) return '';
  if (/^(data:|https?:|blob:)/i.test(src)) return src;
  if (typeof window === 'undefined') return src;
  if (src.startsWith('/')) return `${window.location.origin}${src}`;
  return `${window.location.origin}/${src}`;
}

const logoCache = new Map();

function cargarImagen(src, timeoutMs = 4000) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    let done = false;
    const finish = (fn, arg) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      fn(arg);
    };
    const timer = setTimeout(() => finish(reject, new Error('timeout logo')), timeoutMs);
    if (!String(src).startsWith('data:')) {
      img.crossOrigin = 'anonymous';
    }
    img.onload = () => finish(resolve, img);
    img.onerror = () => finish(reject, new Error('No se pudo cargar el logo'));
    img.src = src;
  });
}

/**
 * Logo liviano (JPEG) para no tumbar celulares al generar el PDF.
 */
export async function resolverLogoParaPdf(logoUrl) {
  if (!logoUrl || typeof document === 'undefined') return null;
  const src = absolutizarUrlLogo(logoUrl);
  if (logoCache.has(src)) return logoCache.get(src);

  try {
    const img = await cargarImagen(src);
    const maxW = 640;
    const naturalW = img.naturalWidth || img.width || 1;
    const naturalH = img.naturalHeight || img.height || 1;
    const scale = Math.min(1, maxW / naturalW);
    const w = Math.max(1, Math.round(naturalW * scale));
    const h = Math.max(1, Math.round(naturalH * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);
    // JPEG mucho más liviano que PNG en banners.
    const dataUrl = canvas.toDataURL('image/jpeg', 0.72);
    const resolved = { dataUrl, format: 'JPEG', width: w, height: h };
    logoCache.set(src, resolved);
    return resolved;
  } catch {
    logoCache.set(src, null);
    return null;
  }
}

function dispararDescargaBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener';
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    URL.revokeObjectURL(url);
    a.remove();
  }, 1500);
}

/**
 * Comprobante PDF más ancho, con descarga compatible móvil.
 * Si el logo falla/tarda, igual genera el PDF sin encabezado gráfico.
 */
export async function descargarPdfPreregistro({
  orgNombre,
  orgSlug,
  nombre,
  cui,
  sexo,
  whatsapp,
  correo,
  yaRegistrado = false,
  fecha = new Date(),
  logoUrl = null,
}) {
  const pageW = 120;
  const margen = 10;
  const ancho = pageW - margen * 2;
  const qrSize = 42;
  const pieExtra = 14;
  const margenInferior = 10;

  const logo = await resolverLogoParaPdf(logoUrl);
  let logoW = 0;
  let logoH = 0;
  if (logo) {
    logoW = ancho;
    const ratio = (logo.height || 1) / (logo.width || 1);
    logoH = Math.min(42, Math.max(18, logoW * ratio));
  }

  const probe = new jsPDF({ orientation: 'portrait', unit: 'mm', format: [pageW, 260] });
  probe.setFontSize(10);
  const filas = [
    ['Nombre', String(nombre || '—')],
    ['DPI / CUI', String(cui || '—')],
    ['Sexo', etiquetaSexo(sexo)],
    ['WhatsApp', enmascararWhatsapp(whatsapp)],
    ['Correo', String(correo || '—')],
    ['Fecha', formatearFecha(fecha)],
  ];

  const labelCol = 28;
  const valorAncho = ancho - labelCol - 2;
  let datosH = 0;
  filas.forEach(([, valor]) => {
    const lines = probe.splitTextToSize(valor, valorAncho);
    datosH += Math.max(6, lines.length * 4.2) + 2;
  });

  const orgLines = probe.splitTextToSize(String(orgNombre || 'Organización').slice(0, 80), ancho);
  const mostrarNombreOrg = !logo;
  const headerH =
    (logo ? logoH + 5 : 0) +
    (mostrarNombreOrg ? orgLines.length * 5 + 4 : 0) +
    8 +
    6 +
    8;
  const pageH = Math.ceil(headerH + datosH + 8 + qrSize + pieExtra + margenInferior + 6);

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: [pageW, Math.max(180, pageH)],
  });

  let y = 8;

  if (logo) {
    try {
      doc.addImage(logo.dataUrl, logo.format || 'JPEG', margen, y, logoW, logoH, undefined, 'FAST');
      y += logoH + 5;
    } catch {
      // Continúa sin logo si el dispositivo no aguanta la imagen.
    }
  }

  if (mostrarNombreOrg || !logo) {
    if (mostrarNombreOrg) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(12);
      doc.text(orgLines, pageW / 2, y, { align: 'center' });
      y += orgLines.length * 5 + 3;
    }
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text(yaRegistrado ? 'YA PREINSCRITO' : 'PREINSCRIPCIÓN', pageW / 2, y, {
    align: 'center',
  });
  y += 6;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text('Comprobante de preregistro (no es boleta de turno)', pageW / 2, y, {
    align: 'center',
    maxWidth: ancho,
  });
  y += 6;

  doc.setDrawColor(180);
  doc.line(margen, y, pageW - margen, y);
  y += 6;

  doc.setFontSize(10);
  filas.forEach(([label, valor]) => {
    doc.setFont('helvetica', 'bold');
    doc.text(`${label}:`, margen, y);
    doc.setFont('helvetica', 'normal');
    const lines = doc.splitTextToSize(valor, valorAncho);
    doc.text(lines, margen + labelCol, y);
    y += Math.max(6, lines.length * 4.2) + 2;
  });

  y += 2;
  doc.setDrawColor(180);
  doc.line(margen, y, pageW - margen, y);
  y += 5;

  const qrPayload = payloadQrPreregistro({ orgSlug, cui, nombre });
  const qrDataUrl = await QRCode.toDataURL(qrPayload, {
    width: 280,
    margin: 1,
    errorCorrectionLevel: 'M',
  });
  const qrX = (pageW - qrSize) / 2;
  doc.addImage(qrDataUrl, 'PNG', qrX, y, qrSize, qrSize);
  y += qrSize + 5;

  doc.setFontSize(8);
  doc.text('Presente este comprobante o su DPI en taquilla.', pageW / 2, y, {
    align: 'center',
    maxWidth: ancho,
  });
  y += 4.5;
  doc.text('El QR identifica su preregistro (no reemplaza la compra).', pageW / 2, y, {
    align: 'center',
    maxWidth: ancho,
  });

  const safeCui = String(cui || 'devoto').replace(/\D/g, '') || 'devoto';
  const filename = `preregistro-${safeCui}.pdf`;

  // Blob + <a download> funciona mejor en iOS/Android que doc.save().
  const blob = doc.output('blob');
  dispararDescargaBlob(blob, filename);
}
