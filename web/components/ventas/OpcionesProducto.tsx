import { memo } from 'react';

interface ProductoOpcion {
  id: string;
  referencia: string;
  descripcion: string;
  bloqueado: boolean;
}

/**
 * Las opciones del desplegable de producto de una línea de factura: los que no están de baja y el
 * que ya tiene la línea. Con memo: hay un desplegable por línea y el catálogo puede tener miles de
 * productos, así que no se vuelven a pintar con cada tecla del formulario.
 */
export default memo(function OpcionesProducto({ productos, elegido }: { productos: ProductoOpcion[]; elegido: string }) {
  return (
    <>
      <option value="">Libre</option>
      {productos
        .filter((p) => !p.bloqueado || p.id === elegido)
        .map((p) => (
          <option key={p.id} value={p.id}>
            {`${p.referencia} — ${p.descripcion}${p.bloqueado ? ' (de baja)' : ''}`}
          </option>
        ))}
    </>
  );
});
