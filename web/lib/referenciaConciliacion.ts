/** Con qué está conciliado un movimiento, según la referencia que guarda el servidor. */
export interface ConQueSeConcilio {
  texto: string;
  /** Se deshace desde Tesorería. Un cobro o un pago se anula en su documento. */
  sePuedeDeshacer: boolean;
}

export function conQueSeConcilio(referencia: string | null | undefined): ConQueSeConcilio {
  const r = referencia ?? '';
  if (r.startsWith('asiento:')) return { texto: 'Con un asiento', sePuedeDeshacer: true };
  if (r.startsWith('subcuenta:')) return { texto: `Cuenta ${r.slice('subcuenta:'.length)}`, sePuedeDeshacer: true };
  if (/^(cobro|factura|partida):/.test(r)) return { texto: 'Con una factura', sePuedeDeshacer: false };
  if (r.startsWith('nominas-pago:')) return { texto: 'Pago de nóminas', sePuedeDeshacer: false };
  if (r.startsWith('ss-pago:')) return { texto: 'Seguridad Social', sePuedeDeshacer: false };
  if (r.startsWith('modelo111-pago:')) return { texto: 'Pago del 111', sePuedeDeshacer: false };
  return { texto: '', sePuedeDeshacer: false };
}
