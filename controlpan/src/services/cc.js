/**
 * Calculo de cuenta corriente — definicion unica.
 *
 * Antes esta cuenta estaba escrita dos veces (useStore.getCC y
 * CuentaCorriente.getCCFiltered) y las dos copias se fueron separando. Todo lo
 * que sume saldos debe pasar por aca.
 */

/**
 * @param nombre  nombre del local
 * @param datos   { salidas, pagos, ajustes }
 * @param opts    { mes: 'YYYY-MM' | '', porMes: boolean }
 *                mes vacio  => todo el historial
 *                porMes     => solo ese mes; si no, todo hasta el cierre del mes
 */
export function calcularCC(nombre, { salidas = [], pagos = [], ajustes = [] }, opts = {}) {
  const { mes = '', porMes = false } = opts;

  const enRango = (fecha) => {
    if (!mes) return true;
    const m = fecha.substring(0, 7);
    return porMes ? m === mes : m <= mes;
  };

  const sl = salidas.filter(s => s.local === nombre && enRango(s.fecha));
  const pl = pagos.filter(p   => p.local === nombre && enRango(p.fecha));
  const al = ajustes.filter(a => a.local === nombre && enRango(a.fecha));

  const deuda  = sl.reduce((a, s) => a + (Number(s.deuda) || 0), 0);
  const pagado = pl.reduce((a, p) => a + (Number(p.monto) || 0), 0);
  // Un ajuste corrige el saldo sin inventar entregas ni pagos: no entra en
  // "deuda" ni en "cobrado", se suma aparte.
  const ajuste = al.reduce((a, x) => a + (Number(x.monto) || 0), 0);

  const kg       = sl.filter(s => (s.unidad || 'kg') === 'kg')
                     .reduce((a, s) => a + (parseFloat(s.kg) || 0), 0);
  const unidades = sl.filter(s => s.unidad === 'unidad')
                     .reduce((a, s) => a + (parseFloat(s.kg) || 0), 0);

  // Las fechas son 'YYYY-MM-DD', asi que comparar strings es comparar fechas.
  const ultimoPago = pl.reduce((a, p) => (a === null || p.fecha > a ? p.fecha : a), null);

  return {
    deuda, pagado, ajuste,
    saldo: deuda + ajuste - pagado,
    kg, unidades, ultimoPago,
  };
}

/** Totales de una lista de locales ya calculados. */
export function totalesCC(filas) {
  return filas.reduce((t, l) => ({
    deuda:  t.deuda  + l.cc.deuda,
    pagado: t.pagado + l.cc.pagado,
    ajuste: t.ajuste + l.cc.ajuste,
    saldo:  t.saldo  + l.cc.saldo,
  }), { deuda: 0, pagado: 0, ajuste: 0, saldo: 0 });
}
