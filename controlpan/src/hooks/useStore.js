import { useState, useEffect, useCallback } from 'react';
import * as db from '../services/db';
import { calcularCC } from '../services/cc';

export function useStore() {
  const [locales,   setLocales]   = useState([]);
  const [salidas,   setSalidas]   = useState([]);
  const [pagos,     setPagos]     = useState([]);
  const [productos, setProductos] = useState([]);
  const [ajustes,   setAjustes]   = useState([]);
  const [loading,   setLoading]   = useState(true);
  const [error,     setError]     = useState(null);

  useEffect(() => {
    Promise.all([db.getLocales(), db.getSalidas(), db.getPagos(), db.getProductos(), db.getAjustes()])
      .then(([l, s, p, pr, aj]) => {
        setLocales(l);
        setSalidas(s);
        setPagos(p);
        setProductos(pr);
        setAjustes(aj);
      })
      .catch(e => setError(e.message))
      .finally(() => setLoading(false));
  }, []);

  // ── Locales ────────────────────────────────────────────────────────────────
  const saveLocal = useCallback(async (data) => {
    const updated = await db.saveLocal(data);
    setLocales(await db.getLocales());
    return updated;
  }, []);

  const removeLocal = useCallback(async (id) => {
    await db.deleteLocal(id);
    setLocales(prev => prev.filter(l => l.id !== id));
  }, []);

  // ── Productos ──────────────────────────────────────────────────────────────
  const saveProducto = useCallback(async (data) => {
    const saved = await db.saveProducto(data);
    setProductos(await db.getProductos());
    return saved;
  }, []);

  const removeProducto = useCallback(async (id) => {
    await db.deleteProducto(id);
    setProductos(prev => prev.filter(p => p.id !== id));
  }, []);

  // ── Salidas ────────────────────────────────────────────────────────────────
  const addSalida = useCallback(async (data) => {
    const nueva = await db.saveSalida(data);
    setSalidas(prev => [nueva, ...prev]);
    return nueva;
  }, []);

  const removeSalida = useCallback(async (id) => {
    await db.deleteSalida(id);
    setSalidas(prev => prev.filter(s => s.id !== id));
  }, []);

  // ── Pagos ──────────────────────────────────────────────────────────────────
  const addPago = useCallback(async (data) => {
    const nuevo = await db.savePago(data);
    setPagos(prev => [nuevo, ...prev]);
    return nuevo;
  }, []);

  const removePago = useCallback(async (id) => {
    await db.deletePago(id);
    setPagos(prev => prev.filter(p => p.id !== id));
  }, []);

  // ── Ajustes ────────────────────────────────────────────────────────────────
  const saveAjuste = useCallback(async (data) => {
    const saved = await db.saveAjuste(data);
    setAjustes(await db.getAjustes());
    return saved;
  }, []);

  const removeAjuste = useCallback(async (id) => {
    await db.deleteAjuste(id);
    setAjustes(prev => prev.filter(a => a.id !== id));
  }, []);

  // ── CC helper ──────────────────────────────────────────────────────────────
  // Delega en el calculo unico de services/cc.js.
  const getCC = useCallback(
    (nombre) => calcularCC(nombre, { salidas, pagos, ajustes }),
    [salidas, pagos, ajustes],
  );

  return {
    locales, salidas, pagos, productos, ajustes,
    loading, error,
    saveLocal, removeLocal,
    saveProducto, removeProducto,
    addSalida, removeSalida,
    addPago, removePago,
    saveAjuste, removeAjuste,
    getCC,
  };
}
