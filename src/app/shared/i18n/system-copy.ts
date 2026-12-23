import {uiText} from './ui-locale';

const MODULE_NAMES:Readonly<Record<string,readonly string[]>>={
 SUMMARY:['Resumen'],CHAPTERS:['Capítulos'],SCENES:['Escenas'],ACTS:['Actos'],EPISODES:['Episodios'],SEGMENTS:['Segmentos'],POEMS:['Poemas'],
 CHARACTERS:['Personajes'],LOCATIONS:['Lugares','Ubicaciones'],IDEAS:['Ideas'],PLOT:['Trama','Tramas'],TIMELINE:['Cronología'],RELATIONSHIPS:['Relaciones'],CONNECTIONS:['Conexiones'],CONTINUITY:['Continuidad'],WORLDBUILDING:['Mundo','Construcción de mundo'],GALLERY:['Galería'],MANGA:['Manga'],VERSIONS:['Versiones'],NOTES:['Notas'],OBJECTS:['Objetos'],CULTURES:['Culturas'],DOCUMENTS:['Documentos'],
};
/** Localize a canonical default, never a custom module or a renamed system module. */
export function systemModuleDisplayName(module:{key:string;name:string;isCustom:boolean;templateKey?:string|null}):string{
 if(module.isCustom)return module.name;
 const identity=(module.templateKey||module.key).toUpperCase();
 return MODULE_NAMES[identity]?.includes(module.name)?uiText(module.name):module.name;
}
