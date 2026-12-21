/**
 * FIS-06: IVA que autoliquida la empresa en una compra a un proveedor de otro país
 * de la UE, en bienes (adquisición intracomunitaria) y en servicios. El proveedor no
 * cobra IVA y la empresa lo declara al tipo elegido (21 % por defecto, 10 % o 4 %),
 * en [10]/[11] y [36]/[37] del 303 en los dos casos. Sin imports, para el test de node.
 */

/** Tipos del selector; el primero es el de por defecto (null en la factura). */
export const TIPOS_IVA_INTRA = [21, 10, 4] as const;

/** Un servicio de un proveedor de la UE no es una adquisición de bienes, aunque se autoliquide igual. */
const esServicio = (tipoGasto: string) => tipoGasto !== 'COMPRA';

/** Rótulo del selector del tipo en el formulario. */
export function rotuloIvaIntra(tipoGasto: string): string {
  return esServicio(tipoGasto) ? 'IVA que autoliquidas' : 'IVA de la adquisición intracomunitaria';
}

/**
 * Aviso debajo del proveedor cuando no es de España. Con uno de la UE la inversión del
 * sujeto pasivo no se ofrece (ya se autoliquida): el aviso manda al selector del tipo.
 */
export function avisoProveedorExtranjero(ue: boolean): string {
  return ue
    ? 'Proveedor de otro país de la UE: la factura va sin IVA español y sin retención. El IVA lo declaras tú, sean bienes o servicios: elige abajo el tipo (el 21 %, o el 10 % o el 4 % si el producto o el servicio lleva un tipo reducido).'
    : 'Proveedor de fuera de España: la factura va sin IVA español y sin retención. Si es un servicio, marca la inversión del sujeto pasivo. Si son bienes importados, el IVA que pagaste en la aduana se registra aparte, como DUA de importación.';
}

/** Línea «IVA» de la ficha de la compra cuando la factura indica el tipo. */
export function textoIvaIntraFicha(tipoGasto: string, tipo: number): string {
  return esServicio(tipoGasto) ? `IVA autoliquidado al ${tipo} % (servicio de un proveedor de la UE)` : `IVA de la adquisición intracomunitaria al ${tipo} %`;
}
