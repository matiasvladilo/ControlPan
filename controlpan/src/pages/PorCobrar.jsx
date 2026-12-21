import { useState, useMemo } from 'react';
import { fmt, fmtCantidad, fmtDate, today, localesActivos } from '../utils';
import {
  colaDeCobranza, diasEntre, DIAS_ATRASADO, DIAS_CRITICO,
} from '../services/cc';
import { Badge } from '../components/Badge';
import { Icons } from '../components/Icons';

// Como se lee cada nivel, en un solo lugar.
const NIVELES = {
  critico:  { label: 'Crítico',  variant: 'red',   orden: 0 },
  atrasado: { label: 'Atrasado', variant: 'amber', orden: 1 },
  reciente: { label: 'Reciente', variant: 'blue',  orden: 2 },
  'al-dia': { label: 'Al día',   variant: 'green', orden: 3 },
};

function diasLabel(d) {
  if (d === null)  return '—';
  if (d === 0)     return 'hoy';
  if (d === 1)     return 'ayer';
  if (d < 31)      return `hace ${d} días`;
  const meses = Math.floor(d / 30);
  return `hace ${meses} ${meses === 1 ? 'mes' : 'meses'}`;
}

function Kpi({ label, valor, detalle, destacado }) {
  return (
    <div style={{
      flex: 1, minWidth: 170,
      background: destacado ? 'var(--brand-navy)' : 'var(--surface)',
      border: destacado ? 'none' : '1px solid var(--border)',
      borderRadius: 'var(--r-lg)', padding: '16px 20px',
      display: 'flex', flexDirection: 'column', gap: 4,
    }}>
      <span style={{
        fontSize: 11, fontWeight: 500, textTransform: 'uppercase', letterSpacing: '0.05em',
        color: destacado ? 'rgba(255,255,255,0.6)' : 'var(--text-3)',
      }}>{label}</span>
      <span style={{
        fontFamily: 'var(--mono)', fontSize: 26, fontWeight: 700, letterSpacing: '-0.02em',
        color: destacado ? '#fff' : 'var(--text)',
      }}>{valor}</span>
      {detalle && (
        <span style={{ fontSize: 12, color: destacado ? 'rgba(255,255,255,0.5)' : 'var(--text-3)' }}>
          {detalle}
        </span>
      )}
    </div>
  );
}

// Detalle de un local: las entregas que componen su deuda, de la mas vieja a
// la mas nueva. Es exactamente lo que hay que ir a cobrar.
function DetalleLocal({ c, hoy }) {
  const visibles = c.impagas.slice(0, 12);
  const resto    = c.impagas.length - visibles.length;

  return (
    <tr>
      <td colSpan={7} style={{ background: 'var(--bg)', padding: '14px 18px' }}>
        {c.sinImputar > 0 && (
          <div style={{
            fontSize: 12, color: 'var(--text-2)', marginBottom: 10,
            padding: '8px 12px', background: 'var(--surface)',
            border: '1px solid var(--border-strong)', borderRadius: 'var(--r-sm)',
          }}>
            <strong>{fmt(c.sinImputar)}</strong> vienen del saldo inicial al {fmtDate(c.corte)}.
            No cuelgan de ninguna entrega: es lo que ya se arrastraba antes del corte.
          </div>
        )}

        {c.impagas.length === 0 ? (
          <div style={{ fontSize: 12, color: 'var(--text-3)' }}>
            Sin entregas pendientes.
          </div>
        ) : (
          <>
            <div style={{
              fontSize: 11, fontWeight: 600, textTransform: 'uppercase',
              letterSpacing: '0.05em', color: 'var(--text-3)', marginBottom: 8,
            }}>
              Entregas por cobrar — de la más vieja a la más nueva
            </div>
            <table style={{ width: '100%' }}>
              <tbody>
                {visibles.map(f => {
                  const d = diasEntre(f.fecha, hoy);
                  return (
                    <tr key={f.id}>
                      <td className="muted" style={{ width: 110 }}>{fmtDate(f.fecha)}</td>
                      <td className="muted" style={{ width: 120, fontSize: 12 }}>{diasLabel(d)}</td>
                      <td>{f.producto || 'Pan'}</td>
                      <td className="mono right" style={{ width: 110 }}>
                        {fmtCantidad(f.kg, f.unidad || 'kg')}
                      </td>
                      <td className="mono right" style={{ width: 110 }}>{fmt(f.deuda)}</td>
                      <td style={{ width: 100 }}>
                        {f.estado === 'parcial' && <Badge variant="amber">Parcial</Badge>}
                      </td>
                      <td className="mono right" style={{ width: 120, color: 'var(--red)', fontWeight: 600 }}>
                        {fmt(f.pendiente)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {resto > 0 && (
              <div style={{ fontSize: 12, color: 'var(--text-3)', marginTop: 8 }}>
                y {resto} entregas más. Están todas en Salidas, filtrando por este local
                y por “Solo pendientes”.
              </div>
            )}
          </>
        )}
      </td>
    </tr>
  );
}

export function PorCobrar({ locales, salidas, pagos, ajustes = [], onPago }) {
  const [abierto, setAbierto] = useState(null);
  const [filtro,  setFiltro]  = useState('pendientes');

  const hoy = today();

  const cola = useMemo(() => {
    const nombres = localesActivos(locales).map(l => l.nombre);
    return colaDeCobranza(nombres, { salidas, pagos, ajustes }, hoy);
  }, [locales, salidas, pagos, ajustes, hoy]);

  const visibles = filtro === 'pendientes'
    ? cola.filter(c => c.saldo > 0)
    : filtro === 'vencidos'
      ? cola.filter(c => c.vencido > 0)
      : cola;

  const totalPorCobrar = cola.reduce((a, c) => a + Math.max(0, c.saldo), 0);
  const totalVencido   = cola.reduce((a, c) => a + c.vencido, 0);
  const criticos       = cola.filter(c => c.nivel === 'critico');
  const conDeuda       = cola.filter(c => c.saldo > 0);

  return (
    <div>
      <div className="page-header">
        <div className="page-header-left">
          <div className="page-title">Por cobrar</div>
          <div className="page-sub">
            Ordenado por atraso: primero el que hace más tiempo que debe
          </div>
        </div>
      </div>

      <div style={{ display: 'flex', gap: 12, marginBottom: 16, flexWrap: 'wrap' }}>
        <Kpi
          destacado
          label="Total por cobrar"
          valor={fmt(totalPorCobrar)}
          detalle={`${conDeuda.length} ${conDeuda.length === 1 ? 'local' : 'locales'} con saldo`}
        />
        <Kpi
          label={`Vencido (+${DIAS_ATRASADO} días)`}
          valor={fmt(totalVencido)}
          detalle={totalPorCobrar > 0
            ? `${Math.round((totalVencido / totalPorCobrar) * 100)}% del total`
            : '—'}
        />
        <Kpi
          label="En estado crítico"
          valor={String(criticos.length)}
          detalle={criticos.length > 0
            ? `deben hace más de ${DIAS_CRITICO} días`
            : 'ninguno supera los ' + DIAS_CRITICO + ' días'}
        />
      </div>

      <div className="filter-row">
        <select value={filtro} onChange={e => setFiltro(e.target.value)}>
          <option value="pendientes">Locales con saldo</option>
          <option value="vencidos">Solo vencidos</option>
          <option value="todos">Todos los locales</option>
        </select>
      </div>

      {visibles.length === 0 ? (
        <div className="table-wrap">
          <div className="empty-state">
            {Icons.check}
            <p><strong>Nada por cobrar</strong><br />
              Ningún local activo tiene saldo pendiente.</p>
          </div>
        </div>
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Local</th>
                <th>Estado</th>
                <th>Debe desde</th>
                <th className="right">Vencido</th>
                <th className="right">Saldo</th>
                <th>Último pago</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {visibles.map(c => {
                const n = NIVELES[c.nivel];
                const open = abierto === c.nombre;
                return [
                  <tr
                    key={c.nombre}
                    onClick={() => setAbierto(open ? null : c.nombre)}
                    style={{ cursor: 'pointer', background: open ? 'var(--bg)' : undefined }}
                  >
                    <td>
                      <strong>{c.nombre}</strong>
                      <div style={{ fontSize: 11, color: 'var(--text-3)', marginTop: 2 }}>
                        {c.impagas.length > 0
                          ? `${c.impagas.length} ${c.impagas.length === 1 ? 'entrega' : 'entregas'} sin cobrar`
                          : c.saldo > 0 ? 'saldo arrastrado' : 'sin pendientes'}
                      </div>
                    </td>
                    <td><Badge variant={n.variant}>{n.label}</Badge></td>
                    <td className="muted">
                      {c.desde ? <>{fmtDate(c.desde)}<br />
                        <span style={{ fontSize: 11 }}>{diasLabel(c.dias)}</span></> : '—'}
                    </td>
                    <td className="mono right" style={{ color: c.vencido > 0 ? 'var(--red)' : 'var(--text-3)' }}>
                      {c.vencido > 0 ? fmt(c.vencido) : '—'}
                    </td>
                    <td className="mono right" style={{ fontWeight: 600 }}>
                      {c.saldo > 0
                        ? fmt(c.saldo)
                        : <span style={{ color: 'var(--green)' }}>{fmt(c.saldo)}</span>}
                    </td>
                    <td className="muted">
                      {c.ultimoPago
                        ? <>{fmtDate(c.ultimoPago)}<br />
                            <span style={{ fontSize: 11 }}>{diasLabel(c.diasSinPagar)}</span></>
                        : 'nunca'}
                    </td>
                    <td onClick={e => e.stopPropagation()}>
                      <button
                        className="btn-outline btn-sm"
                        style={{ whiteSpace: 'nowrap' }}
                        onClick={() => onPago(c.nombre)}
                      >
                        Registrar pago
                      </button>
                    </td>
                  </tr>,
                  open && <DetalleLocal key={c.nombre + '-detalle'} c={c} hoy={hoy} />,
                ];
              })}
            </tbody>
          </table>
        </div>
      )}

      <p style={{ fontSize: 12, color: 'var(--text-3)', marginTop: 12, maxWidth: 680 }}>
        La base no guarda a qué entrega corresponde cada pago. Las entregas por cobrar
        salen de imputar los pagos de cada local de la más vieja a la más nueva, que es
        como se cobra en la práctica. Si se carga un pago con fecha atrasada, todo se
        recalcula solo.
      </p>
    </div>
  );
}
