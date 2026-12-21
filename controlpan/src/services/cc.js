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

// ── Imputacion de pagos a entregas ───────────────────────────────────────────
// La base no guarda a que entrega corresponde cada pago, asi que no se puede
// saber con certeza. Lo que si se puede es imputar en orden: el primer peso que
// entra paga la entrega mas vieja. Es el criterio contable habitual (FIFO) y es
// el que usa cualquiera cuando cobra: se arrastra lo viejo primero.
//
// Lo que sale de aca es una estimacion derivada, no un dato: si manana se
// agrega un pago viejo, los estados se recalculan solos.

export const PREFIJO_APERTURA = 'Saldo inicial';

/** Un ajuste de apertura fija el saldo a una fecha de corte. */
export const esAjusteApertura = (a) =>
  (a.comment || '').startsWith(PREFIJO_APERTURA);

/** Fecha del ultimo corte de saldo inicial de un local, o null. */
export function fechaCorte(nombre, ajustes = []) {
  return ajustes
    .filter(a => a.local === nombre && esAjusteApertura(a))
    .reduce((max, a) => (max === null || a.fecha > max ? a.fecha : max), null);
}

const suma = (arr, campo) => arr.reduce((a, x) => a + (Number(x[campo]) || 0), 0);

/**
 * Imputa los pagos de un local a sus entregas, de la mas vieja a la mas nueva.
 *
 * Las entregas anteriores al corte de saldo inicial no se imputan: ese corte
 * existe justamente porque esos datos no son confiables. Entran como un solo
 * monto de apertura, que se cobra antes que cualquier entrega posterior.
 *
 * @returns {{
 *   filas: Array,        entregas posteriores al corte, con cobrado/pendiente/estado
 *   previas: Array,      entregas anteriores al corte (no imputadas)
 *   corte: string|null,
 *   apertura: number,    saldo arrastrado al corte
 *   sinImputar: number,  deuda que no cuelga de ninguna entrega y sigue impaga
 *   saldoAFavor: number, plata cobrada de mas (anticipo)
 * }}
 */
export function imputarPagos(nombre, { salidas = [], pagos = [], ajustes = [] }) {
  const corte = fechaCorte(nombre, ajustes);
  const post  = (fecha) => !corte || fecha > corte;

  const sl = salidas.filter(s => s.local === nombre);
  const pl = pagos.filter(p   => p.local === nombre);
  const al = ajustes.filter(a => a.local === nombre);

  const previas = sl.filter(s => !post(s.fecha));

  // Saldo real arrastrado hasta el corte (incluye el ajuste de apertura).
  const apertura = corte
    ? suma(previas, 'deuda')
      + suma(al.filter(a => !post(a.fecha)), 'monto')
      - suma(pl.filter(p => !post(p.fecha)), 'monto')
    : 0;

  // Un ajuste posterior al corte corrige el saldo sin colgar de una entrega:
  // si es negativo se comporta como plata, si es positivo como deuda suelta.
  const ajustePost = suma(al.filter(a => post(a.fecha)), 'monto');

  let pool = suma(pl.filter(p => post(p.fecha)), 'monto')
           + Math.max(0, -apertura)
           + Math.max(0, -ajustePost);

  // Lo mas viejo se cobra primero, y no hay nada mas viejo que la apertura.
  let sinImputar = Math.max(0, apertura) + Math.max(0, ajustePost);
  const usado = Math.min(pool, sinImputar);
  pool       -= usado;
  sinImputar -= usado;

  const cola = sl
    .filter(s => post(s.fecha))
    .sort((a, b) => a.fecha.localeCompare(b.fecha) || (a.id - b.id));

  const filas = cola.map(s => {
    const total   = Number(s.deuda) || 0;
    const cobrado = Math.max(0, Math.min(total, pool));
    pool -= cobrado;
    // Tolerancia de $1: los montos se redondean al guardar y una diferencia de
    // un peso no es una entrega impaga.
    const estado = total <= 0           ? 'sin-cargo'
                 : cobrado >= total - 1 ? 'pagada'
                 : cobrado > 0          ? 'parcial'
                 :                        'pendiente';
    return { ...s, cobrado, pendiente: total - cobrado, estado };
  });

  return { filas, previas, corte, apertura, sinImputar, saldoAFavor: pool };
}

/** Imputacion de todos los locales, indexada por id de salida. */
export function estadoPorSalida(datos) {
  const porSalida = new Map();
  const locales = [...new Set(datos.salidas.map(s => s.local))];
  for (const nombre of locales) {
    for (const f of imputarPagos(nombre, datos).filas) {
      porSalida.set(f.id, f);
    }
  }
  return porSalida;
}

// ── Riesgo de cobranza ───────────────────────────────────────────────────────
// Ordenar por monto pone siempre arriba al local mas grande, que puede estar
// pagando puntualmente. Lo que marca el riesgo es la antiguedad: hace cuanto
// esta impaga la entrega mas vieja que todavia se debe.

const DIA = 86400000;

/** Dias enteros entre dos fechas 'YYYY-MM-DD'. */
export function diasEntre(desde, hasta) {
  if (!desde || !hasta) return null;
  return Math.round((Date.parse(hasta) - Date.parse(desde)) / DIA);
}

/** Umbrales de atraso, en dias. */
export const DIAS_ATRASADO = 30;
export const DIAS_CRITICO  = 60;

export function nivelRiesgo(saldo, dias) {
  if (saldo <= 0 || dias === null)   return 'al-dia';
  if (dias >= DIAS_CRITICO)          return 'critico';
  if (dias >= DIAS_ATRASADO)         return 'atrasado';
  return 'reciente';
}

const ORDEN_NIVEL = { critico: 0, atrasado: 1, reciente: 2, 'al-dia': 3 };

/**
 * Estado de cobranza de un local: cuanto se le debe, desde cuando, y que
 * entregas lo componen.
 *
 * @param hoy fecha de referencia 'YYYY-MM-DD' (parametro para poder testear)
 */
export function cobranzaLocal(nombre, datos, hoy) {
  const im = imputarPagos(nombre, datos);
  const cc = calcularCC(nombre, datos);

  // Las filas ya vienen de la mas vieja a la mas nueva.
  const impagas = im.filas.filter(f => f.pendiente > 0);

  // La deuda previa al corte es mas vieja que cualquier entrega: si quedo algo
  // sin imputar, eso es lo mas atrasado que tiene el local.
  const desde = im.sinImputar > 0 && im.corte
    ? im.corte
    : impagas[0]?.fecha || null;

  const dias  = desde ? diasEntre(desde, hoy) : null;
  const nivel = nivelRiesgo(cc.saldo, dias);

  const vencido = im.sinImputar
    + impagas
        .filter(f => diasEntre(f.fecha, hoy) >= DIAS_ATRASADO)
        .reduce((a, f) => a + f.pendiente, 0);

  return {
    nombre,
    saldo: cc.saldo,
    ultimoPago: cc.ultimoPago,
    diasSinPagar: cc.ultimoPago ? diasEntre(cc.ultimoPago, hoy) : null,
    impagas,
    sinImputar: im.sinImputar,
    saldoAFavor: im.saldoAFavor,
    corte: im.corte,
    desde, dias, nivel,
    vencido: Math.min(vencido, Math.max(0, cc.saldo)),
  };
}

/** Cobranza de varios locales, de mas urgente a menos. */
export function colaDeCobranza(nombres, datos, hoy) {
  return nombres
    .map(n => cobranzaLocal(n, datos, hoy))
    .sort((a, b) =>
      ORDEN_NIVEL[a.nivel] - ORDEN_NIVEL[b.nivel] ||
      (b.dias || 0) - (a.dias || 0) ||
      b.saldo - a.saldo);
}
