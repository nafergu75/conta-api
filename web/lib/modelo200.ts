/**
 * FIS-17: lo que el borrador del modelo 200 calcula y lo que no. Se enseña
 * siempre en la pantalla del 200 (aviso fijo) y está explicado también en
 * backend-aeat/docs/MODELO_200_LIMITACIONES.md. Si cambia el cálculo del
 * backend (src/aeat/oficial/modelo200.ts), hay que revisar estos textos.
 */
export const LIMITACIONES_MODELO_200 = {
  titulo: 'Este borrador no es la declaración completa: revísalo antes de presentarlo',
  calcula: [
    'Parte del resultado de la cuenta de pérdidas y ganancias de la contabilidad [00500] y le suma el gasto por Impuesto sobre Sociedades contabilizado (o le resta el ingreso) [00501].',
    'Compensa las bases negativas de años anteriores que escribas a mano, con el límite del art. 26 LIS [00547].',
    'Aplica el tipo de gravamen según la cifra de negocios del año anterior o el de entidad de nueva creación.',
    'Resta las retenciones y los pagos fraccionados (modelo 202) que escribas a mano.',
  ],
  noCalcula: [
    'Ajustes extracontables (página 13): la base imponible es igual al resultado antes del impuesto. No suma gastos no deducibles (multas, sanciones, donativos, liberalidades...), ni corrige amortizaciones, deterioros, provisiones u otras diferencias entre contabilidad e impuesto.',
    'Detalle de las bases imponibles negativas por año de origen (página 15): solo usa el total pendiente que escribas, sin comprobarlo ni llevar su control de un año a otro.',
    'Deducciones y bonificaciones: la cuota líquida es igual a la cuota íntegra.',
    'Reserva de capitalización y de nivelación (página 20 bis).',
  ],
  cierre: 'Si tu empresa tiene alguno de estos conceptos, añádelos en Sociedades WEB o pide a tu asesor que los revise: la cuota que ves aquí puede no ser la que corresponde.',
} as const;
