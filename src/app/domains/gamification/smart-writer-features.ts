/** Optional enrichment only. Manual linking, unlinking, writing, autosave and
 * source navigation remain available irrespective of these entitlements. */
export const SMART_WRITER_FEATURES={
 SMART_LINKS:{level:2,price:90,name:'Enlaces narrativos inteligentes'},
 QUICK_ENTITY_PREVIEW:{level:3,price:110,name:'Vista rápida de entidades'},
 UNIVERSE_AUTOCOMPLETE:{level:4,price:150,name:'Autocompletado del universo'},
} as const;
export type SmartWriterFeature=keyof typeof SMART_WRITER_FEATURES;
