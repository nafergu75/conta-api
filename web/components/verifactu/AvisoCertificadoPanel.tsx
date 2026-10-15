'use client';

import { useRedSeguridad } from '@/lib/verifactu';
import { AvisoCertificadoVerifactu } from './AvisoRedSeguridad';

/**
 * Aviso de caducidad del certificado de VERI*FACTU en el resumen (panel): a 30
 * y a 7 días y cuando ya ha caducado. Va en su propio componente para leer
 * GET /verifactu/red-seguridad solo si el usuario ve las ventas (el panel lo
 * pinta con ventas:read, el permiso que pide esa ruta).
 */
export default function AvisoCertificadoPanel() {
  const estado = useRedSeguridad();
  return estado?.avisoCertificado ? <AvisoCertificadoVerifactu aviso={estado.avisoCertificado} /> : null;
}
