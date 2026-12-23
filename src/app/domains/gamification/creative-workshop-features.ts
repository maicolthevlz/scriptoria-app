/** Entitlement identity only; forms and algorithms load with the editor. */
export const CREATIVE_WORKSHOP_FEATURES={
  PHONETIC_FORGE:{level:8,price:260,name:"Forja de nombres fonéticos"},
  ACRONYM_FORGE:{level:9,price:290,name:"Forja de siglas"},
  FANTASY_CALENDAR:{level:13,price:450,name:"Calendario de tu mundo"},
  FICTIONAL_EXCHANGE:{level:14,price:480,name:"Divisas del universo"},
  TRAVEL_PLANNER:{level:16,price:580,name:"Calculadora de viajes"},
  SESSION_TIMEBOX:{level:18,price:650,name:"Presupuesto de sesión"},
  REVISION_BUDGET:{level:21,price:780,name:"Plan de pasadas de revisión"},
  LEXICAL_INDEX:{level:24,price:900,name:"Índice léxico local"},
  SENTENCE_LENS:{level:27,price:1100,name:"Lupa de frases"},
  PUNCTUATION_LENS:{level:28,price:1150,name:"Mapa de puntuación"},
  DIALOGUE_LAYOUT:{level:31,price:1300,name:"Huella de diálogo"},
  SENSORY_PALETTE:{level:32,price:1350,name:"Paleta de atmósfera"},
  MAGIC_WORKSHOP:{level:34,price:1450,name:"Diseñador de poderes y costes"},
  ARTIFACT_WORKSHOP:{level:36,price:1550,name:"Diseñador de artefactos"},
  FACTION_CHARTER:{level:38,price:1650,name:"Carta de facción"},
  RITUAL_WORKSHOP:{level:39,price:1700,name:"Diseñador de rituales"},
  DILEMMA_MATRIX:{level:42,price:1800,name:"Balanza de decisiones"},
  CONSEQUENCE_TREE:{level:44,price:1900,name:"Árbol de consecuencias"},
  REVEAL_WORKSHOP:{level:46,price:1950,name:"Taller de revelaciones"},
  LOGLINE_WORKSHOP:{level:48,price:2000,name:"Constructor de logline"},
} as const;
export type CreativeWorkshopFeature=keyof typeof CREATIVE_WORKSHOP_FEATURES;
export function isCreativeWorkshopFeature(value:unknown):value is CreativeWorkshopFeature {return typeof value==='string' && Object.hasOwn(CREATIVE_WORKSHOP_FEATURES,value);}
