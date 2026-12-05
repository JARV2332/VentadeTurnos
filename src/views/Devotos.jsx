import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import Layout from '../components/Layout';
import Loader from '../components/Loader';
import EditDevotoModal from '../components/EditDevotoModal';
import PreregistroEnlaceAdmin from '../components/PreregistroEnlaceAdmin';
import { useAuth } from '../context/AuthContext';
import {
  getCargadoresByOrg,
  createDevoto,
  updateDevoto,
  deleteDevoto,
  limpiarDevotosSinTurnos,
} from '../services/dataService';
import { TERMINO_DEVOTO } from '../constants/terminologia';
import { etiquetaSexo } from '../utils/sexoUtils';

function normalizarBusqueda(texto) {
  return String(texto || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function formatTelefonoGt(valor) {
  if (!valor) return '—';
  const d = String(valor).replace(/\D/g, '');
  if (d.length === 11 && d.startsWith('502')) {
    return `+502 ${d.slice(3, 7)} ${d.slice(7)}`;
  }
  if (d.length === 8) {
    return `+502 ${d.slice(0, 4)} ${d.slice(4)}`;
  }
  return valor;
}

function formatFechaRegistro(valor) {
  if (!valor) return '—';
  const d = new Date(valor);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('es-GT', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function inicioDelDiaLocal() {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
}

function escaparCsv(valor) {
  const t = String(valor ?? '');
  if (/[",\n\r]/.test(t)) return `"${t.replace(/"/g, '""')}"`;
  return t;
}

function descargarCsvDevotos(lista, orgNombre) {
  const headers = [
    'Nombre',
    'CUI/DPI',
    'Sexo',
    'WhatsApp',
    'Correo',
    'Emergencia',
    'Registrado',
  ];
  const rows = lista.map((d) =>
    [
      d.nombre_completo,
      d.cui_o_identificacion,
      etiquetaSexo(d.sexo),
      d.whatsapp,
      d.correo,
      d.telefono_emergencia,
      d.created_at ? new Date(d.created_at).toISOString() : '',
    ]
      .map(escaparCsv)
      .join(',')
  );
  const bom = '\uFEFF';
  const blob = new Blob([bom + [headers.join(','), ...rows].join('\n')], {
    type: 'text/csv;charset=utf-8;',
  });
  const a = document.createElement('a');
  const stamp = new Date().toISOString().slice(0, 10);
  const safe = String(orgNombre || 'devotos')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 40);
  a.href = URL.createObjectURL(blob);
  a.download = `preregistro-${safe || 'lista'}-${stamp}.csv`;
  a.click();
  URL.revokeObjectURL(a.href);
}

export default function Devotos() {
  const { organizacionId, organizacion } = useAuth();
  const [searchParams] = useSearchParams();
  const [devotos, setDevotos] = useState(null);
  const [busqueda, setBusqueda] = useState('');
  const [modalAbierto, setModalAbierto] = useState(false);
  const [devotoSeleccionado, setDevotoSeleccionado] = useState(null);
  const [guardando, setGuardando] = useState(false);
  const [errorGuardar, setErrorGuardar] = useState('');
  const [okMsg, setOkMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [eliminandoId, setEliminandoId] = useState(null);
  const [refrescando, setRefrescando] = useState(false);
  const [limpiando, setLimpiando] = useState(false);

  const refresh = useCallback(async () => {
    const lista = await getCargadoresByOrg(organizacionId);
    setDevotos(Array.isArray(lista) ? lista : []);
  }, [organizacionId]);

  useEffect(() => {
    refresh();
  }, [organizacionId, refresh]);

  useEffect(() => {
    const q = searchParams.get('buscar');
    if (q?.trim()) setBusqueda(q.trim());
  }, [searchParams]);

  const stats = useMemo(() => {
    const lista = devotos || [];
    const hoy = inicioDelDiaLocal();
    let hoyCount = 0;
    let m = 0;
    let f = 0;
    for (const d of lista) {
      if (d.created_at && new Date(d.created_at) >= hoy) hoyCount += 1;
      if (d.sexo === 'M') m += 1;
      else if (d.sexo === 'F') f += 1;
    }
    return { total: lista.length, hoy: hoyCount, m, f };
  }, [devotos]);

  const devotosFiltrados = useMemo(() => {
    const q = normalizarBusqueda(busqueda);
    const lista = [...(devotos || [])].sort((a, b) => {
      const ta = a.created_at ? new Date(a.created_at).getTime() : 0;
      const tb = b.created_at ? new Date(b.created_at).getTime() : 0;
      if (tb !== ta) return tb - ta;
      return (a.nombre_completo || '').localeCompare(b.nombre_completo || '', 'es');
    });
    if (!q) return lista;
    return lista.filter((d) => {
      const nombre = normalizarBusqueda(d.nombre_completo);
      const cui = normalizarBusqueda(d.cui_o_identificacion);
      const correo = normalizarBusqueda(d.correo);
      const wa = normalizarBusqueda(d.whatsapp);
      return nombre.includes(q) || cui.includes(q) || correo.includes(q) || wa.includes(q);
    });
  }, [devotos, busqueda]);

  const abrirCrear = () => {
    setErrorGuardar('');
    setDevotoSeleccionado(null);
    setModalAbierto(true);
  };

  const abrirEditar = (devoto) => {
    setErrorGuardar('');
    setDevotoSeleccionado(devoto);
    setModalAbierto(true);
  };

  const cerrarModal = () => {
    if (guardando) return;
    setModalAbierto(false);
    setDevotoSeleccionado(null);
    setErrorGuardar('');
  };

  const handleGuardar = async (datos) => {
    setErrorGuardar('');
    setGuardando(true);
    const esEdicion = Boolean(devotoSeleccionado?.id);
    try {
      const res = esEdicion
        ? await updateDevoto(organizacionId, devotoSeleccionado.id, datos)
        : await createDevoto(organizacionId, datos);
      if (res.error) {
        setErrorGuardar(res.error);
        return;
      }
      setModalAbierto(false);
      setDevotoSeleccionado(null);
      setOkMsg(
        esEdicion
          ? `Datos de ${res.data.nombre_completo} actualizados.`
          : `${res.data.nombre_completo} registrado(a).`
      );
      await refresh();
      setTimeout(() => setOkMsg(''), 5000);
    } finally {
      setGuardando(false);
    }
  };

  const handleEliminar = async (devoto) => {
    if (
      !window.confirm(
        `¿Eliminar a ${devoto.nombre_completo}? Solo es posible si no tiene turnos vendidos o apartados.`
      )
    ) {
      return;
    }
    setErrorMsg('');
    setEliminandoId(devoto.id);
    try {
      const res = await deleteDevoto(organizacionId, devoto.id);
      if (res.error) {
        setErrorMsg(res.error);
        return;
      }
      setOkMsg(`${res.nombre || devoto.nombre_completo} eliminado(a).`);
      await refresh();
      setTimeout(() => setOkMsg(''), 5000);
    } finally {
      setEliminandoId(null);
    }
  };

  const handleRefrescar = async () => {
    setRefrescando(true);
    setErrorMsg('');
    try {
      await refresh();
    } catch (e) {
      setErrorMsg(e?.message || 'No se pudo actualizar la lista.');
    } finally {
      setRefrescando(false);
    }
  };

  const handleLimpiarTodos = async () => {
    const total = devotos?.length || 0;
    if (!total) return;
    const ok1 = window.confirm(
      `¿Eliminar el preregistro de ${total} persona(s)?\n\nSe borrarán quienes aún no tengan turnos vendidos o apartados. Quienes ya compraron se conservan.`
    );
    if (!ok1) return;
    const frase = window.prompt(
      'Para confirmar, escriba ELIMINAR (en mayúsculas):'
    );
    if (frase !== 'ELIMINAR') {
      setErrorMsg('Limpieza cancelada. Debe escribir ELIMINAR para confirmar.');
      return;
    }
    setErrorMsg('');
    setLimpiando(true);
    try {
      const res = await limpiarDevotosSinTurnos(organizacionId);
      if (res.error) {
        setErrorMsg(res.error);
        return;
      }
      setOkMsg(
        `Se eliminaron ${res.eliminados || 0} registro(s).` +
          (res.retenidos
            ? ` Se conservaron ${res.retenidos} con turnos asociados.`
            : '')
      );
      await refresh();
      setTimeout(() => setOkMsg(''), 7000);
    } finally {
      setLimpiando(false);
    }
  };

  if (devotos === null) {
    return (
      <Layout title="Devotos" subtitle={`Registro de ${TERMINO_DEVOTO.toLowerCase()}s`}>
        <Loader text="Cargando devotos..." />
      </Layout>
    );
  }

  return (
    <Layout
      title="Devotos"
      subtitle="Personas del preregistro público y registro interno (aparecen en taquilla con el DPI)"
    >
      {okMsg && <div className="alert alert--success">{okMsg}</div>}
      {errorMsg && <div className="alert alert--error">{errorMsg}</div>}

      <PreregistroEnlaceAdmin
        organizacion={organizacion}
        organizacionId={organizacionId}
        className="devotos-preregistro"
        mostrarConfig
      />

      <section className="devotos-stats" aria-label="Resumen de preregistro">
        <div className="devotos-stats__item">
          <span className="devotos-stats__label">Total registrados</span>
          <strong className="devotos-stats__value">{stats.total}</strong>
        </div>
        <div className="devotos-stats__item">
          <span className="devotos-stats__label">Hoy</span>
          <strong className="devotos-stats__value">{stats.hoy}</strong>
        </div>
        <div className="devotos-stats__item">
          <span className="devotos-stats__label">Masculino</span>
          <strong className="devotos-stats__value">{stats.m}</strong>
        </div>
        <div className="devotos-stats__item">
          <span className="devotos-stats__label">Femenino</span>
          <strong className="devotos-stats__value">{stats.f}</strong>
        </div>
      </section>

      <section className="panel devotos-panel">
        <div className="devotos-panel__head">
          <label className="devotos-panel__busqueda">
            Buscar
            <input
              type="search"
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
              placeholder="Nombre, CUI, correo o WhatsApp…"
              autoComplete="off"
            />
          </label>
          <div className="devotos-panel__acciones-head">
            <button
              type="button"
              className="btn btn--ghost"
              onClick={handleRefrescar}
              disabled={refrescando || limpiando}
            >
              {refrescando ? 'Actualizando…' : 'Actualizar'}
            </button>
            <button
              type="button"
              className="btn btn--ghost"
              onClick={() =>
                descargarCsvDevotos(
                  busqueda ? devotosFiltrados : devotos,
                  organizacion?.nombre_oficial || organizacion?.subdominio_slug
                )
              }
              disabled={!devotosFiltrados.length || limpiando}
            >
              Exportar CSV
            </button>
            <button
              type="button"
              className="btn btn--ghost btn--danger-text"
              onClick={handleLimpiarTodos}
              disabled={!devotos.length || limpiando}
              title="Borra preregistros sin turnos; conserva quienes ya compraron"
            >
              {limpiando ? 'Limpiando…' : 'Limpiar todos'}
            </button>
            <button
              type="button"
              className="btn btn--primary"
              onClick={abrirCrear}
              disabled={limpiando}
            >
              Nuevo devoto(a)
            </button>
          </div>
        </div>
        <p className="text-muted config-hint">
          {devotosFiltrados.length} de {devotos.length} registrado(s). Quien llena el formulario
          público aparece aquí al instante; un mismo DPI solo se acepta una vez. Los cambios se
          reflejan en boletas, correos y entrega.{' '}
          <Link to="/consulta-turnos">Consultar turnos asignados →</Link>
        </p>

        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Registrado</th>
                <th>Nombre</th>
                <th>CUI / DPI</th>
                <th>Sexo</th>
                <th>WhatsApp</th>
                <th>Correo</th>
                <th>Emergencia</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {devotosFiltrados.length === 0 ? (
                <tr>
                  <td colSpan={8} className="text-muted">
                    {busqueda
                      ? 'Sin resultados para la búsqueda.'
                      : 'Aún no hay personas preregistradas.'}
                  </td>
                </tr>
              ) : (
                devotosFiltrados.map((d) => (
                  <tr key={d.id}>
                    <td>{formatFechaRegistro(d.created_at)}</td>
                    <td>
                      <strong>{d.nombre_completo}</strong>
                    </td>
                    <td>
                      <code>{d.cui_o_identificacion || '—'}</code>
                    </td>
                    <td>{etiquetaSexo(d.sexo)}</td>
                    <td>{formatTelefonoGt(d.whatsapp)}</td>
                    <td>{d.correo || '—'}</td>
                    <td>{formatTelefonoGt(d.telefono_emergencia)}</td>
                    <td className="devotos-panel__acciones">
                      <button
                        type="button"
                        className="btn btn--ghost btn--sm"
                        onClick={() => abrirEditar(d)}
                      >
                        Editar
                      </button>
                      <button
                        type="button"
                        className="btn btn--ghost btn--sm btn--danger-text"
                        disabled={eliminandoId === d.id}
                        onClick={() => handleEliminar(d)}
                      >
                        {eliminandoId === d.id ? 'Eliminando…' : 'Eliminar'}
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      <EditDevotoModal
        abierto={modalAbierto}
        devoto={devotoSeleccionado}
        guardando={guardando}
        errorGuardar={errorGuardar}
        onGuardar={handleGuardar}
        onCerrar={cerrarModal}
      />
    </Layout>
  );
}
