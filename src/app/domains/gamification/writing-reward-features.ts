/** Additive UI tool catalog. Grants/prices live in the existing reward_definitions. */
export const BASE_WRITING_FEATURES = {
  SPRINT_ROOMS: {level:1,name:"Sprint de escritura",price:null},
  FOCUS_MODE: {level:1,name:"Modo enfoque",price:null},
  TYPEWRITER_MODE: {level:1,name:"Typewriter mode",price:null},
  WEEKLY_GOALS: {level:1,name:"Metas semanales",price:null},
  SCENE_CARDS: {level:1,name:"Tarjetas de escena",price:null},
  READER_MODE: {level:1,name:"Lectura limpia",price:null},
  WRITING_RECORDS: {level:1,name:"Récords personales",price:null},
} as const;
export const EXTRA_WRITING_FEATURES = {
  SCOPED_GOALS: {level:3,price:140,name:"Objetivo por capítulo o escena"},
  OFFLINE_PROMPTS: {level:4,price:170,name:"Prompts creativos offline"},
  PLACE_NAMES: {level:6,price:210,name:"Generador de lugares"},
  NICKNAMES: {level:7,price:240,name:"Generador de apodos"},
  ORGANIZATION_NAMES: {level:9,price:300,name:"Generador de organizaciones"},
  TEXT_STATS: {level:11,price:360,name:"Estadísticas del documento"},
  WEEKLY_PLANNER: {level:12,price:420,name:"Planificador semanal"},
  SCENE_TEMPLATES: {level:14,price:520,name:"Plantillas de escena"},
  DIALOGUE_SPARKS: {level:17,price:620,name:"Disparadores de diálogo"},
  SENSORY_PROMPTS: {level:18,price:660,name:"Cartas sensoriales"},
  TITLE_IDEAS: {level:19,price:700,name:"Ideas para títulos"},
  REVISION_CHECKLISTS: {level:21,price:780,name:"Listas de revisión"},
  CHARACTER_SPARKS: {level:22,price:820,name:"Chispas de personaje"},
  CONFLICT_SPARKS: {level:23,price:850,name:"Laboratorio de conflictos"},
  WRITING_SCHEDULE: {level:24,price:900,name:"Plan por fecha objetivo"},
  FOCUS_PRESETS: {level:26,price:1050,name:"Presets del escritorio"},
  BEAT_BUDGET: {level:27,price:1100,name:"Presupuesto por beats"},
  READING_PACE: {level:28,price:1150,name:"Estimador de lectura"},
  TRANSITION_SPARKS: {level:29,price:1200,name:"Transiciones de escena"},
  SESSION_INSIGHTS: {level:31,price:1300,name:"Pulso de la sesión"},
  WEEKLY_REVIEW: {level:32,price:1350,name:"Resumen semanal"},
  FAVORITE_HOUR: {level:33,price:1400,name:"Hora favorita de escritura"},
  COMEBACK_PLAN: {level:34,price:1450,name:"Plan de regreso"},
  CREATIVE_CHALLENGES: {level:36,price:1550,name:"Retos creativos offline"},
  SYNOPSIS_TEMPLATE: {level:37,price:1600,name:"Plantilla de sinopsis"},
  SESSION_RECAP: {level:41,price:1750,name:"Recapitulación de sesión"},
} as const;
export type ExtraWritingFeature = keyof typeof EXTRA_WRITING_FEATURES;
export type BaseWritingFeature = keyof typeof BASE_WRITING_FEATURES;
export function isBaseWritingFeature(value:string): value is BaseWritingFeature {return Object.hasOwn(BASE_WRITING_FEATURES,value);}
export function isExtraWritingFeature(value:string): value is ExtraWritingFeature {return Object.hasOwn(EXTRA_WRITING_FEATURES,value);}

