import { useState, useMemo } from 'react';
import { fmt, fmtKg, fmtDate, monthLabel, localesActivos } from '../utils';
import { StatusBadge } from '../components/Badge';
import { Icons } from '../components/Icons';

export function CuentaCorriente({ locales, salidas, pagos, onPago }) {
  const [filtro, setFiltro] = useState('');
  const [mes,    setMes]    = useState('');
  const [modo,   setModo]   = useState('acumulado');

  // 'acumulado' = saldo al cierre del mes elegido (incluye todo lo anterior).
  // 'mes'       = solo lo entregado y cobrado dentro de ese mes.
  // Sin mes elegido no hay distincion posible: siempre es el acumulado total.
  const porMes = modo === 'mes' && !!mes;

  const meses = useMemo(() => {
    const set = new Set([
      ...salidas.map(s => s.fecha.substring(0, 7)),
      ...pagos.map(p => p.fecha.substring(0, 7)),
    ]);
    return [...set].sort().reverse();
  }, [salidas, pagos]);

  function enRango(fecha) {
    if (!mes) return true;
    const m = fecha.substring(0, 7);
    return porMes ? m === mes : m <= mes;
  }

  function getCCFiltered(nombre) {
    const sl = salidas.filter(s => s.local === nombre && enRango(s.fecha));
    const pl = pagos.filter(p => p.local === nombre && enRango(p.fecha));
    const deuda    = sl.reduce((a, s) => a + (s.deuda || 0), 0);
    const pagado   = pl.reduce((a, p) => a + (p.monto || 0), 0);
    const kg       = sl.filter(s => (s.unidad || 'kg') === 'kg').reduce((a, s) => a + (parseFloat(s.kg) || 0), 0);
    const unidades = sl.filter(s => s.unidad === 'unidad').reduce((a, s) => a + (parseFloat(s.kg) || 0), 0);
    // Las fechas son 'YYYY-MM-DD', asi que el orden alfabetico es el cronologico.
    const ultimoPago = pl.reduce((a, p) => (a === null || p.fecha > a ? p.fecha : a), null);
    return { deuda, pagado, saldo: deuda - pagado, kg, unidades, ultimoPago };
  }

  const data = localesActivos(locales)
    .map(l => ({ ...l, cc: getCCFiltered(l.nombre) }))
    .filter(l => {
      // En vista por mes, un local sin movimientos ese mes es solo ruido.
      if (porMes && l.cc.deuda === 0 && l.cc.pagado === 0) return false;
      if (filtro === 'deuda')  return l.cc.saldo > 0;
      if (filtro === 'pagado') return l.cc.deuda > 0 && l.cc.saldo <= 0;
      return true;
    })
    .sort((a, b) => b.cc.saldo - a.cc.saldo);

  const totalDeuda  = data.reduce((a, l) => a + l.cc.deuda, 0);
  const totalPagado = data.reduce((a, l) => a + l.cc.pagado, 0);
  const totalSaldo  = data.reduce((a, l) => a + l.cc.saldo, 0);

  // Meses enteros transcurridos desde una fecha hasta el cierre del periodo
  // mostrado (el mes elegido, o el mes en curso si se ven todos).
  function mesesDesde(fecha) {
    if (!fecha) return null;
    const [ay, am] = fecha.substring(0, 7).split('-').map(Number);
    const ref = mes || new Date().toISOString().substring(0, 7);
    const [by, bm] = ref.split('-').map(Number);
    return (by - ay) * 12 + (bm - am);
  }

  const subLabel = !mes
    ? 'Saldo total acumulado'
    : porMes
      ? `Movimiento de ${monthLabel(mes)} — solo entregas y cobros de ese mes`
      : `Saldo acumulado hasta fin de ${monthLabel(mes)}`;

  return (
    <div>
      <div className="page-header">
        <div className="page-header-left">
          <div className="page-title">Cuenta Corriente</div>
          <div className="page-sub">{subLabel}</div>
        </div>
        <div className="page-header-actions">
          <select value={mes} onChange={e => { setMes(e.target.value); if (!e.target.value) setModo('acumulado'); }}>
            <option value="">Todos los meses</option>
            {meses.map(m => <option key={m} value={m}>{monthLabel(m)}</option>)}
          </select>
          <select value={modo} onChange={e => setModo(e.target.value)} disabled={!mes}
            title={mes ? undefined : 'Elegi un mes para ver su movimiento'}>
            <option value="acumulado">Saldo acumulado</option>
            <option value="mes">Movimiento del mes</option>
          </select>
          <select value={filtro} onChange={e => setFiltro(e.target.value)}>
            <option value="">Todos</option>
            <option value="deuda">Con deuda</option>
            <option value="pagado">Al día</option>
          </select>
        </div>
      </div>

      {data.length === 0 ? (
        <div className="table-wrap">
          <div className="empty-state">
            {Icons.empty}
            <p><strong>Sin resultados</strong><br />No hay locales que coincidan con los filtros.</p>
          </div>
        </div>
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Local</th>
                <th className="right">KG entregados</th>
                <th className="right">{porMes ? 'Entregado' : 'Deuda total'}</th>
                <th className="right">Cobrado</th>
                <th>Último pago</th>
                <th style={{ minWidth: 100 }}>Progreso</th>
                <th className="right">{porMes ? 'Neto del mes' : 'Saldo'}</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {data.map(l => {
                const pct = l.cc.deuda > 0 ? Math.min(100, (l.cc.pagado / l.cc.deuda) * 100) : 0;
                const barColor = pct >= 90 ? 'var(--green)' : pct >= 50 ? 'var(--amber)' : 'var(--red)';
                const saldoColor = l.cc.saldo > 0 ? 'var(--red)' : l.cc.saldo < 0 ? 'var(--green)' : 'var(--text-3)';
                return (
                  <tr key={l.id}>
                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <strong>{l.nombre}</strong>
                        {!porMes && <StatusBadge saldo={l.cc.saldo} deuda={l.cc.deuda} />}
                      </div>
                      {l.cc.unidades > 0 && (
                        <div style={{ fontSize: 11, color: 'var(--text-3)', marginTop: 2 }}>
                          + {Math.round(l.cc.unidades).toLocaleString('es-CL')} u. entregadas
                        </div>
                      )}
                    </td>
                    <td className="mono right">{fmtKg(l.cc.kg)}</td>
                    <td className="mono right">{fmt(l.cc.deuda)}</td>
                    <td className="mono right" style={{ color: 'var(--green)' }}>{fmt(l.cc.pagado)}</td>
                    <td style={{ whiteSpace: 'nowrap' }}>
                      {(() => {
                        const n = mesesDesde(l.cc.ultimoPago);
                        // Sin deuda, que haga rato que no pague es normal: no se alarma.
                        const alerta = l.cc.saldo > 0 && (n === null || n >= 2);
                        const color = alerta ? 'var(--red)' : 'var(--text-2)';
                        return (
                          <div style={{ fontSize: 12, color, fontWeight: alerta ? 600 : 400 }}>
                            {l.cc.ultimoPago ? fmtDate(l.cc.ultimoPago) : 'Nunca'}
                            {n !== null && n >= 1 && (
                              <div style={{ fontSize: 10.5, color: alerta ? 'var(--red)' : 'var(--text-3)', fontWeight: 400 }}>
                                hace {n} {n === 1 ? 'mes' : 'meses'}
                              </div>
                            )}
                          </div>
                        );
                      })()}
                    </td>
                    <td>
                      {l.cc.deuda > 0 ? (
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          <div style={{ flex: 1, height: 6, background: 'var(--border)', borderRadius: 99, overflow: 'hidden', minWidth: 60 }}>
                            <div style={{ height: '100%', width: `${pct}%`, background: barColor, borderRadius: 99, transition: 'width 0.3s' }} />
                          </div>
                          <span style={{ fontSize: 11, color: 'var(--text-3)', whiteSpace: 'nowrap' }}>{Math.round(pct)}%</span>
                        </div>
                      ) : (
                        <span style={{ fontSize: 11, color: 'var(--text-3)' }}>—</span>
                      )}
                    </td>
                    <td className="mono right" style={{ fontWeight: 700, color: saldoColor }}>
                      {fmt(l.cc.saldo)}
                    </td>
                    <td>
                      {!porMes && l.cc.saldo > 0 && (
                        <button className="btn-outline btn-sm" onClick={() => onPago(l.nombre)}>
                          {Icons.plus} Pago
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr>
                <td>{data.length} locales</td>
                <td></td>
                <td className="mono right" style={{ fontWeight: 600 }}>{fmt(totalDeuda)}</td>
                <td className="mono right" style={{ fontWeight: 600, color: 'var(--green)' }}>{fmt(totalPagado)}</td>
                <td></td>
                <td></td>
                <td className="mono right" style={{ fontWeight: 700, color: totalSaldo > 0 ? 'var(--red)' : 'var(--green)' }}>{fmt(totalSaldo)}</td>
                <td></td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </div>
  );
}
