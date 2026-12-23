// Exact aliases for old app-owned public catalog copy. Never applied to user content.
export const LEGACY_COPY:Readonly<Record<string,string>> = {
  "Cargandoâ€¦": "Cargando…",
  "Cargar mÃ¡s proyectos": "Cargar más proyectos",
  "Coincidencias literales, mayÃºsculas y reemplazo seguro del editor enriquecido.": "Coincidencias literales, mayúsculas y reemplazo seguro del editor enriquecido.",
  "ColecciÃ³n final por nivel 50. Writer Legendary conserva sus logros adicionales.": "Colección final por nivel 50. Writer Legendary conserva sus logros adicionales.",
  "ColecciÃ³n Supporter": "Colección Supporter",
  "Dictado del dispositivo cuando estÃ© disponible.": "Dictado del dispositivo cuando esté disponible.",
  "DistribuciÃ³n de extensiÃ³n de pÃ¡rrafos, no evaluaciÃ³n de calidad literaria.": "Distribución de extensión de párrafos, no evaluación de calidad literaria.",
  "EdiciÃ³n limitada": "Edición limitada",
  "Nivel mÃ¡ximo y maestrÃ­as de Escritor Legendario; reclamar en TÃ­tulos": "Nivel máximo y maestrías de Escritor Legendario; reclamar en Títulos",
  "Nombres creativos sin conexiÃ³n ni uso de IA.": "Nombres creativos sin conexión ni uso de IA.",
  "Nivel 6 Â· durante el evento": "Nivel 6 · durante el evento",
  "Nivel 10 Â· durante el evento": "Nivel 10 · durante el evento",
  "Nivel 14 Â· durante el evento": "Nivel 14 · durante el evento",
  "Nivel 18 Â· durante el evento": "Nivel 18 · durante el evento",
  "Nivel 22 Â· durante el evento": "Nivel 22 · durante el evento",
  "Nivel 26 Â· durante el evento": "Nivel 26 · durante el evento",
  "Nivel 30 Â· durante el evento": "Nivel 30 · durante el evento",
  "Nivel 34 Â· durante el evento": "Nivel 34 · durante el evento"
};
export function canonicalSystemCopy(source:string):string{return LEGACY_COPY[source]??source;}
