/** Lo cobrado, pagado o devuelto en la app antes de traer la contabilidad, para la lista de pendientes (corto) y su detalle (largo). */
export function yaMovido(p: { tipo: 'COBRO' | 'PAGO'; enFactura?: number }, eur: (n: number) => string): { corto: string; largo: string } | null {
  if (!p.enFactura) return null;
  const x = eur(Math.abs(p.enFactura));
  const venta = p.tipo === 'COBRO';
  const donde = venta ? 'Ventas' : 'Compras';
  if (p.enFactura < 0) {
    return {
      corto: `${x} ya devueltos ${venta ? 'al cliente' : 'por el proveedor'}`,
      largo: `${x} ya ${venta ? 'se devolvieron al cliente' : 'los devolvió el proveedor'} antes de traer la contabilidad. La devolución se ve y se anula en ${donde}, en la ficha del abono.`,
    };
  }
  return {
    corto: `${x} ya ${venta ? 'cobrados' : 'pagados'} en la app`,
    largo: `${x} ya se ${venta ? 'cobraron' : 'pagaron'} en la app antes de traer la contabilidad. Se ven y se anulan en ${donde}, en la ficha de la factura o en la de su rectificativa.`,
  };
}
