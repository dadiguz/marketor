/** Un valor en localStorage que los componentes leen con useSyncExternalStore. Sin almacenamiento, vale null. */
export function guardado(clave: string) {
  return {
    read: () => {
      try {
        return localStorage.getItem(clave);
      } catch {
        return null;
      }
    },
    subscribe: (cb: () => void) => {
      window.addEventListener(clave, cb);
      return () => window.removeEventListener(clave, cb);
    },
    write: (valor: string | null) => {
      try {
        if (localStorage.getItem(clave) === valor) return;
        if (valor == null) localStorage.removeItem(clave);
        else localStorage.setItem(clave, valor);
        window.dispatchEvent(new Event(clave));
      } catch {
        /* sin almacenamiento */
      }
    },
  };
}

/** El filtro por persona elegido ("Míos", una persona o "nadie"): el menú lateral lo lleva a cada sección como ?de=. */
export const FILTRO_PERSONAS = guardado("filtro-personas");
