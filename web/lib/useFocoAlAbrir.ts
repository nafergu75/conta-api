'use client';

import { useEffect, useRef } from 'react';

/**
 * Da el foco al elemento del ref cuando `abierto` pasa a verdadero (y al montar, si ya lo es).
 * Sustituye a la prop `autoFocus`, que jsx-a11y/no-autofocus no deja usar: el foco inicial de
 * un diálogo o de su primer campo se mantiene, pero lo pone la página y no el navegador.
 * Con `abierto` se cubren los elementos que se pintan solo a veces (un diálogo condicional).
 */
export function useFocoAlAbrir<T extends HTMLElement>(abierto = true) {
  const ref = useRef<T>(null);
  useEffect(() => {
    if (abierto) ref.current?.focus();
  }, [abierto]);
  return ref;
}
