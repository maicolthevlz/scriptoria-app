import {uiText} from '../../shared/i18n/ui-locale';
import { FieldType } from '../entities/entity.models';

export type ModuleTemplateKey =
  | 'CHARACTERS'
  | 'CHAPTERS'
  | 'SCENES'
  | 'LOCATIONS'
  | 'IDEAS'
  | 'PLOT'
  | 'TIMELINE'
  | 'OBJECTS'
  | 'POWERS'
  | 'ORGANIZATIONS'
  | 'CULTURES'
  | 'SPECIES'
  | 'RELIGIONS'
  | 'CREATURES'
  | 'GALLERY'
  | 'MANGA'
  | 'SONGS'
  | 'SCREENPLAY'
  | 'NOTES'
  | 'RESEARCH' | 'REFERENCES' | 'AUDIO' | 'PRODUCTION' | 'RELATIONSHIPS'
  | 'CONTINUITY' | 'WORLDBUILDING' | 'ACTS' | 'EPISODES' | 'SEGMENTS' | 'POEMS' | 'VERSIONS'
  | 'CUSTOM_EMPTY';

export type ModuleViewMode = 'GRID' | 'LIST';
export type ModuleCardSize = 'SMALL' | 'MEDIUM' | 'LARGE';
export type ModuleEngine = 'ENTITY' | 'DOCUMENT' | 'IDEA' | 'PLOT' | 'TIMELINE' | 'MEDIA' | 'MANGA' | 'NOTE' | 'CUSTOM_ENTITY' | 'TOOL';

export const MODULE_CATEGORIES = ['Escritura', 'Mundo y continuidad', 'Investigación', 'Producción', 'Personalizado'] as const;
export type ModuleCategory = typeof MODULE_CATEGORIES[number];

export interface ModuleTemplateField {
  key: string;
  label: string;
  fieldType: FieldType;
  description?: string;
  placeholder?: string;
  required?: boolean;
  options?: readonly string[];
  validation?: Readonly<Record<string, unknown>>;
}

export interface ModuleTemplateDefinition {
  key: ModuleTemplateKey;
  name: string;
  singularName: string;
  description: string;
  icon: string;
  color: string;
  engine: ModuleEngine;
  entityTypeKey?: string;
  documentType?: string;
  recommendedView: ModuleViewMode;
  recommendedCardSize: ModuleCardSize;
  initialFields: readonly ModuleTemplateField[];
  category?: ModuleCategory;
}

export interface ModuleTemplateSeed {
  module_key: string;
  display_name: string;
  description: string;
  icon: string;
  color: string;
  position: number;
  template_key: ModuleTemplateKey;
  view_mode: ModuleViewMode;
  card_size: ModuleCardSize;
  is_custom: false;
  config: Readonly<Record<string, unknown>>;
}

const short = (key: string, label: string, placeholder?: string, required = false): ModuleTemplateField =>
  ({ key, label, fieldType: 'SHORT_TEXT', placeholder, required });
const long = (key: string, label: string, placeholder?: string): ModuleTemplateField =>
  ({ key, label, fieldType: 'LONG_TEXT', placeholder });
const select = (key: string, label: string, options: readonly string[]): ModuleTemplateField =>
  ({ key, label, fieldType: 'SINGLE_SELECT', options });
const tags = (key: string, label: string): ModuleTemplateField => ({ key, label, fieldType: 'TAGS' });
const reference = (key: string, label: string, targetType?: string): ModuleTemplateField =>
  ({ key, label, fieldType: 'ENTITY_REFERENCE', validation: targetType ? { targetType } : {} });

export const MODULE_TEMPLATES: readonly ModuleTemplateDefinition[] = [
  {
    key: 'CHARACTERS', name: 'Personajes', singularName: 'Personaje',
    get description(){return uiText("Protagonistas, antagonistas, secundarios y sus arcos personales.");},
    icon: 'UsersRound', color: '#7257B8', engine: 'ENTITY', entityTypeKey: 'CHARACTER',
    recommendedView: 'GRID', recommendedCardSize: 'MEDIUM',
    initialFields: [
      short('ROLE', 'Rol narrativo', 'Protagonista, antagonista…'),
      short('PRONOUNS', 'Pronombres'),
      long('GOAL', 'Objetivo', '¿Qué quiere conseguir?'),
      long('CONFLICT', 'Conflicto', '¿Qué se interpone en su camino?'),
      long('ARC', 'Arco', '¿Cómo cambia a lo largo de la historia?'),
      tags('TRAITS', 'Rasgos'),
      { key: 'PORTRAIT', get label(){return uiText("Retrato");}, fieldType: 'IMAGE' },
    ],
  },
  {
    key: 'CHAPTERS', name: 'Capítulos', singularName: 'Capítulo',
    get description(){return uiText("Estructura el manuscrito en unidades con objetivo, estado y continuidad.");},
    icon: 'BookText', color: '#526CA8', engine: 'DOCUMENT', documentType: 'CHAPTER',
    recommendedView: 'LIST', recommendedCardSize: 'MEDIUM',
    initialFields: [
      short('POV', 'Punto de vista'), long('PURPOSE', 'Propósito narrativo'),
      select('STATUS', 'Estado', ['Idea', 'Borrador', 'Revisión', 'Completo']),
      tags('THREADS', 'Tramas presentes'), long('NOTES', 'Notas de revisión'),
    ],
  },
  {
    key: 'SCENES', name: 'Escenas', singularName: 'Escena',
    get description(){return uiText("Momentos narrativos con lugar, participantes, tensión y resultado.");},
    icon: 'Clapperboard', color: '#A45C67', engine: 'DOCUMENT', documentType: 'SCENE',
    recommendedView: 'LIST', recommendedCardSize: 'SMALL',
    initialFields: [
      reference('LOCATION', 'Lugar', 'PLACE'),
      { key: 'PARTICIPANTS', get label(){return uiText("Participantes");}, fieldType: 'ENTITY_REFERENCE_LIST', validation: { targetType: 'CHARACTER' } },
      long('OBJECTIVE', 'Objetivo de la escena'), long('CONFLICT', 'Conflicto'),
      long('OUTCOME', 'Resultado'), short('STORY_DATE', 'Fecha narrativa'),
    ],
  },
  {
    key: 'LOCATIONS', name: 'Lugares', singularName: 'Lugar',
    get description(){return uiText("Espacios, regiones y mundos con atmósfera y función narrativa.");},
    icon: 'scr-place', color: '#3C7D78', engine: 'ENTITY', entityTypeKey: 'PLACE',
    recommendedView: 'GRID', recommendedCardSize: 'MEDIUM',
    initialFields: [
      select('KIND', 'Tipo', ['País', 'Ciudad', 'Edificio', 'Habitación', 'Región', 'Otro']),
      long('ATMOSPHERE', 'Atmósfera'), long('DESCRIPTION', 'Descripción física'),
      long('HISTORY', 'Historia'), tags('FEATURES', 'Rasgos distintivos'),
      { key: 'MAP', get label(){return uiText("Mapa o referencia");}, fieldType: 'IMAGE' },
    ],
  },
  {
    key: 'IDEAS', name: 'Ideas', singularName: 'Idea',
    get description(){return uiText("Captura chispas narrativas y organízalas sin interrumpir el flujo.");},
    icon: 'Lightbulb', color: '#B37A2B', engine: 'IDEA',
    recommendedView: 'GRID', recommendedCardSize: 'SMALL',
    initialFields: [
      select('IDEA_TYPE', 'Tipo', ['General', 'Personaje', 'Escena', 'Diálogo', 'Lugar', 'Trama', 'Visual']),
      long('CONTENT', 'Contenido'), tags('TAGS', 'Etiquetas'),
      { key: 'RESOLVED', get label(){return uiText("Organizada");}, fieldType: 'BOOLEAN' },
    ],
  },
  {
    key: 'PLOT', name: 'Trama', singularName: 'Hilo narrativo',
    get description(){return uiText("Conflictos, subtramas, misterios y promesas que deben resolverse.");},
    icon: 'GitBranch', color: '#8B5E83', engine: 'PLOT',
    recommendedView: 'LIST', recommendedCardSize: 'MEDIUM',
    initialFields: [
      select('THREAD_TYPE', 'Tipo', ['Trama principal', 'Subtrama', 'Arco de personaje', 'Misterio', 'Conflicto']),
      long('PROMISE', 'Promesa narrativa'), long('RESOLUTION', 'Resolución esperada'),
      { key: 'IMPORTANCE', get label(){return uiText("Importancia");}, fieldType: 'RATING', validation: { min: 1, max: 5 } },
    ],
  },
  {
    key: 'TIMELINE', name: 'Cronología', singularName: 'Evento',
    get description(){return uiText("Ordena eventos y detecta contradicciones de continuidad.");},
    icon: 'Clock', color: '#45739A', engine: 'TIMELINE',
    recommendedView: 'LIST', recommendedCardSize: 'SMALL',
    initialFields: [
      { key: 'DATE', get label(){return uiText("Fecha");}, fieldType: 'FICTIONAL_DATE' },
      { key: 'DURATION', get label(){return uiText("Duración");}, fieldType: 'NUMBER' },
      reference('LOCATION', 'Lugar', 'PLACE'),
      { key: 'PARTICIPANTS', get label(){return uiText("Participantes");}, fieldType: 'ENTITY_REFERENCE_LIST' },
      long('CONSEQUENCES', 'Consecuencias'),
    ],
  },
  {
    key: 'OBJECTS', name: 'Objetos', singularName: 'Objeto',
    get description(){return uiText("Artefactos, armas, pistas y pertenencias con peso en la historia.");},
    icon: 'Gem', color: '#A56D36', engine: 'ENTITY', entityTypeKey: 'OBJECT',
    recommendedView: 'GRID', recommendedCardSize: 'MEDIUM',
    initialFields: [
      short('CATEGORY', 'Categoría'), long('APPEARANCE', 'Apariencia'),
      long('ORIGIN', 'Origen'), reference('OWNER', 'Propietario', 'CHARACTER'),
      long('CAPABILITIES', 'Capacidades'), long('LIMITATIONS', 'Limitaciones'),
    ],
  },
  {
    key: 'POWERS', name: 'Poderes', singularName: 'Poder',
    get description(){return uiText("Habilidades, reglas, costes, límites y evolución de poder.");},
    icon: 'Zap', color: '#A35A74', engine: 'ENTITY', entityTypeKey: 'POWER',
    recommendedView: 'GRID', recommendedCardSize: 'MEDIUM',
    initialFields: [
      short('CATEGORY', 'Categoría'), long('DESCRIPTION', 'Funcionamiento'),
      long('RULES', 'Reglas'), long('COST', 'Coste'), long('LIMITS', 'Límites'),
      { key: 'USERS', get label(){return uiText("Usuarios");}, fieldType: 'ENTITY_REFERENCE_LIST', validation: { targetType: 'CHARACTER' } },
    ],
  },
  {
    key: 'ORGANIZATIONS', name: 'Organizaciones', singularName: 'Organización',
    get description(){return uiText("Facciones, instituciones, familias y grupos con intereses propios.");},
    icon: 'Landmark', color: '#526D78', engine: 'ENTITY', entityTypeKey: 'ORGANIZATION',
    recommendedView: 'GRID', recommendedCardSize: 'MEDIUM',
    initialFields: [
      select('KIND', 'Tipo', ['Gobierno', 'Empresa', 'Gremio', 'Familia', 'Culto', 'Otro']),
      long('PURPOSE', 'Propósito'), long('VALUES', 'Valores'),
      { key: 'MEMBERS', get label(){return uiText("Miembros");}, fieldType: 'ENTITY_REFERENCE_LIST', validation: { targetType: 'CHARACTER' } },
      reference('HEADQUARTERS', 'Sede', 'PLACE'), long('CONFLICTS', 'Conflictos'),
    ],
  },
  {
    key: 'CULTURES', name: 'Culturas', singularName: 'Cultura',
    get description(){return uiText("Costumbres, valores, arte, idioma y vida cotidiana de una sociedad.");},
    icon: 'Palette', color: '#8E674A', engine: 'ENTITY', entityTypeKey: 'CULTURE',
    recommendedView: 'GRID', recommendedCardSize: 'MEDIUM',
    initialFields: [
      long('VALUES', 'Valores'), long('CUSTOMS', 'Costumbres'), long('LANGUAGE', 'Idioma'),
      long('ART', 'Arte y estética'), long('DAILY_LIFE', 'Vida cotidiana'), tags('TABOOS', 'Tabúes'),
    ],
  },
  {
    key: 'SPECIES', name: 'Especies', singularName: 'Especie',
    get description(){return uiText("Biología, hábitat, capacidades y ciclo vital de pueblos o especies.");},
    icon: 'Dna', color: '#4E8063', engine: 'ENTITY', entityTypeKey: 'SPECIES',
    recommendedView: 'GRID', recommendedCardSize: 'MEDIUM',
    initialFields: [
      long('APPEARANCE', 'Apariencia'), long('BIOLOGY', 'Biología'),
      long('HABITAT', 'Hábitat'), tags('ABILITIES', 'Capacidades'),
      tags('LIMITATIONS', 'Limitaciones'), long('LIFE_CYCLE', 'Ciclo vital'),
    ],
  },
  {
    key: 'RELIGIONS', name: 'Religiones', singularName: 'Religión',
    get description(){return uiText("Creencias, mitos, rituales, símbolos y estructuras de culto.");},
    icon: 'Church', color: '#7B6E9B', engine: 'ENTITY', entityTypeKey: 'RELIGION',
    recommendedView: 'GRID', recommendedCardSize: 'MEDIUM',
    initialFields: [
      long('BELIEFS', 'Creencias'), long('MYTHS', 'Mitos'), tags('RITUALS', 'Rituales'),
      tags('SYMBOLS', 'Símbolos'), long('CLERGY', 'Organización'), long('AFTERLIFE', 'Visión de la muerte'),
    ],
  },
  {
    key: 'CREATURES', name: 'Criaturas', singularName: 'Criatura',
    get description(){return uiText("Fauna, monstruos y seres singulares con hábitat y conducta.");},
    icon: 'PawPrint', color: '#497A73', engine: 'ENTITY', entityTypeKey: 'CREATURE',
    recommendedView: 'GRID', recommendedCardSize: 'MEDIUM',
    initialFields: [
      short('CLASSIFICATION', 'Clasificación'), long('APPEARANCE', 'Apariencia'),
      long('HABITAT', 'Hábitat'), long('BEHAVIOR', 'Conducta'),
      tags('ABILITIES', 'Capacidades'), long('DANGERS', 'Peligros'),
    ],
  },
  {
    key: 'GALLERY', name: 'Galería', singularName: 'Imagen',
    get description(){return uiText("Portadas, referencias visuales, mapas, bocetos y arte del proyecto.");},
    icon: 'Images', color: '#8A628B', engine: 'MEDIA',
    recommendedView: 'GRID', recommendedCardSize: 'LARGE',
    initialFields: [
      { key: 'IMAGE', get label(){return uiText("Imagen");}, fieldType: 'IMAGE', required: true },
      short('TITLE', 'Título'), long('CAPTION', 'Descripción'), tags('TAGS', 'Etiquetas'),
      short('CREDIT', 'Crédito'), { key: 'DATE', get label(){return uiText("Fecha");}, fieldType: 'DATE' },
    ],
  },
  {
    key: 'MANGA', name: 'Manga', singularName: 'Página',
    get description(){return uiText("Producción secuencial de volúmenes, capítulos, páginas y paneles.");},
    icon: 'PanelsTopLeft', color: '#5D6479', engine: 'MANGA',
    recommendedView: 'GRID', recommendedCardSize: 'LARGE',
    initialFields: [
      select('FORMAT', 'Formato', ['Manga', 'Cómic occidental', 'Webtoon', 'Tira']),
      select('READING_DIRECTION', 'Dirección de lectura', ['Derecha a izquierda', 'Izquierda a derecha', 'Vertical']),
      short('PAGE_SIZE', 'Tamaño de página'),
      select('STATUS', 'Estado', ['Guion', 'Storyboard', 'Boceto', 'Entintado', 'Final']),
      long('PRODUCTION_NOTES', 'Notas de producción'),
    ],
  },
  {
    key: 'SONGS', name: 'Canciones', singularName: 'Canción',
    get description(){return uiText("Letras con su estructura: estrofas, estribillo, puente y notas musicales.");},
    icon: 'Mic', color: '#8C5A6B', engine: 'ENTITY', entityTypeKey: 'SONG',
    recommendedView: 'LIST', recommendedCardSize: 'MEDIUM',
    initialFields: [
      { key: 'LYRICS', get label(){return uiText("Letra");}, fieldType: 'RICH_TEXT' },
      select('SECTION_ORDER', 'Estructura', ['Verso-Estribillo', 'AABA', 'Verso-Pre-Estribillo', 'Estrofada', 'Libre']),
      short('KEY', 'Tonalidad', 'Do mayor, La menor…'),
      { key: 'BPM', get label(){return uiText("Tempo (BPM)");}, fieldType: 'NUMBER' },
      short('TIME_SIGNATURE', 'Compás', '4/4, 3/4, 6/8…'),
      tags('THEMES', 'Temas'),
      short('MOOD', 'Ánimo'),
      long('HOOK', 'Gancho'),
      long('BRIDGE_NOTES', 'Notas del puente'),
      select('STATUS', 'Estado', ['Idea', 'Borrador', 'Letra cerrada', 'Grabada']),
    ],
  },
  {
    key: 'SCREENPLAY', name: 'Escenas de guion', singularName: 'Escena',
    get description(){return uiText("Escenas con encabezado, acción y diálogo en formato de guion.");},
    icon: 'Film', color: '#4D6675', engine: 'ENTITY', entityTypeKey: 'SCREENPLAY_SCENE',
    recommendedView: 'LIST', recommendedCardSize: 'MEDIUM',
    initialFields: [
      short('SLUGLINE', 'Encabezado', 'INT. COCINA - NOCHE', true),
      select('SETTING', 'Interior o exterior', ['INT.', 'EXT.', 'INT./EXT.']),
      select('TIME_OF_DAY', 'Momento', ['DÍA', 'NOCHE', 'AMANECER', 'ATARDECER', 'CONTINUO']),
      { key: 'CAST', get label(){return uiText("Personajes en escena");}, fieldType: 'ENTITY_REFERENCE_LIST', validation: { targetType: 'CHARACTER' } },
      { key: 'ACTION', get label(){return uiText("Acción");}, fieldType: 'RICH_TEXT' },
      { key: 'DIALOGUE', get label(){return uiText("Diálogo");}, fieldType: 'RICH_TEXT' },
      short('PAGE_COUNT', 'Extensión', '1 y 3/8 de página'),
      long('PURPOSE', 'Función en la historia'),
      select('STATUS', 'Estado', ['Escaleta', 'Borrador', 'Revisada', 'Cerrada']),
    ],
  },
  {
    key: 'NOTES', name: 'Notas', singularName: 'Nota',
    get description(){return uiText("Apuntes libres, investigación y decisiones editoriales del proyecto.");},
    icon: 'NotebookPen', color: '#68758A', engine: 'NOTE',
    recommendedView: 'LIST', recommendedCardSize: 'SMALL',
    initialFields: [
      long('CONTENT', 'Contenido'), tags('TAGS', 'Etiquetas'),
      { key: 'PINNED', get label(){return uiText("Fijada");}, fieldType: 'BOOLEAN' },
      { key: 'REMINDER_DATE', get label(){return uiText("Recordatorio");}, fieldType: 'DATE' },
    ],
  },
  {
    key: 'RESEARCH', name: 'Investigación', singularName: 'Fuente', get description(){return uiText("Fuentes, citas y apuntes verificables; no se convierten automáticamente en canon.");},
    icon: 'Search', color: '#68758A', engine: 'NOTE', category: 'Investigación', recommendedView: 'LIST', recommendedCardSize: 'SMALL',
    initialFields: [short('SOURCE', 'Fuente'), {key:'URL',get label(){return uiText("Enlace");},fieldType:'URL'}, long('CONTENT','Apuntes'), long('CITATION','Cita / crédito')],
  },
  {
    key: 'REFERENCES', name: 'Referencias', singularName: 'Referencia', get description(){return uiText("Enlaces y referencias editoriales. Las imágenes se guardan en Galería.");},
    icon: 'Link2', color: '#68758A', engine: 'NOTE', category: 'Investigación', recommendedView: 'LIST', recommendedCardSize: 'SMALL',
    initialFields: [{key:'URL',get label(){return uiText("Enlace");},fieldType:'URL'},long('CONTENT','Descripción'),short('CREDIT','Crédito')],
  },
  {
    key: 'AUDIO', name: 'Música y sonido', singularName: 'Cue', get description(){return uiText("Cues, enlaces de audio y notas de ambiente. No sube ni reproduce archivos automáticamente.");},
    icon: 'Mic', color: '#8C5A6B', engine: 'NOTE', category: 'Producción', recommendedView: 'LIST', recommendedCardSize: 'SMALL',
    initialFields: [short('TIME','Entrada / duración'),{key:'URL',get label(){return uiText("Referencia de audio");},fieldType:'URL'},long('CONTENT','Música / efectos'),short('CREDIT','Licencia / crédito')],
  },
  {
    key: 'PRODUCTION', name: 'Producción', singularName: 'Tarea', get description(){return uiText("Plan de producción, responsables y seguimiento editorial.");},
    icon: 'Clapperboard', color: '#4D6675', engine: 'NOTE', category: 'Producción', recommendedView: 'LIST', recommendedCardSize: 'SMALL',
    initialFields: [long('CONTENT','Descripción'),short('OWNER','Responsable'),select('STATUS','Estado',['Pendiente','En curso','Hecho']),{key:'DATE',get label(){return uiText("Fecha");},fieldType:'DATE'}],
  },
  ...([
    ['RELATIONSHIPS','Relaciones','Conexiones entre entidades registradas.','GitBranch'],
    ['CONTINUITY','Continuidad','Integridad narrativa mediante el motor existente y su cobertura real.','ScanSearch'],
    ['WORLDBUILDING','Mundo','Entidades, lugares, objetos y reglas documentadas del universo.','Globe'],
    ['VERSIONS','Documentos y versiones','Abre un documento para comparar su historial real y sus alternativas.','History'],
  ] as const).map(([key,name,description,icon]): ModuleTemplateDefinition => ({key,name,singularName:name,description,icon,color:'#526CA8',engine:'TOOL',category:key==='VERSIONS'?'Escritura':'Mundo y continuidad',recommendedView:'LIST',recommendedCardSize:'SMALL',initialFields:[]})),
  ...([
    ['ACTS','Actos','Acto','ACT'], ['EPISODES','Episodios','Episodio','CHAPTER'],
    ['SEGMENTS','Segmentos','Segmento','SCENE'], ['POEMS','Poemas','Poema','NOTE'],
  ] as const).map(([key,name,singularName,documentType]): ModuleTemplateDefinition => ({key,name,singularName,description:`${name} del manuscrito; conserva contenido enriquecido e historial.`,icon:'BookText',color:'#526CA8',engine:'DOCUMENT',documentType,category:'Escritura',recommendedView:'LIST',recommendedCardSize:'SMALL',initialFields:[long('PURPOSE','Intención')]})),
  {
    key: 'CUSTOM_EMPTY', name: 'Módulo personalizado', singularName: 'Elemento',
    get description(){return uiText("Un módulo vacío para definir nombre, campos, icono y comportamiento.");},
    icon: 'Blocks', color: '#6E6384', engine: 'CUSTOM_ENTITY',
    recommendedView: 'GRID', recommendedCardSize: 'MEDIUM', initialFields: [],
  },
] as const;

export const MODULE_TEMPLATE_BY_KEY: Readonly<Record<ModuleTemplateKey, ModuleTemplateDefinition>> =
  Object.fromEntries(MODULE_TEMPLATES.map(template => [template.key, template])) as unknown as Readonly<Record<ModuleTemplateKey, ModuleTemplateDefinition>>;

export function getModuleTemplate(key: ModuleTemplateKey): ModuleTemplateDefinition {
  return MODULE_TEMPLATE_BY_KEY[key];
}

export function moduleTemplateUsesDynamicEntities(
  template: Pick<ModuleTemplateDefinition, 'engine'>,
): boolean {
  return template.engine === 'ENTITY'
    || template.engine === 'NOTE'
    || template.engine === 'CUSTOM_ENTITY';
}

export function moduleTemplateSeed(
  key: ModuleTemplateKey,
  position: number,
  overrides: Partial<Pick<ModuleTemplateSeed, 'module_key' | 'display_name' | 'description' | 'icon' | 'color' | 'view_mode' | 'card_size'>> = {},
): ModuleTemplateSeed {
  const template = getModuleTemplate(key);
  return {
    module_key: overrides.module_key ?? template.key,
    display_name: overrides.display_name ?? template.name,
    description: overrides.description ?? template.description,
    icon: overrides.icon ?? template.icon,
    color: overrides.color ?? template.color,
    position,
    template_key: template.key,
    view_mode: overrides.view_mode ?? template.recommendedView,
    card_size: overrides.card_size ?? template.recommendedCardSize,
    is_custom: false,
    config: {
      engine: template.engine,
      entityTypeKey: template.entityTypeKey ?? null,
      documentType: template.documentType ?? null,
      initialFields: template.initialFields,
      category: template.category ?? moduleCategory(template.key),
      ...(template.engine === 'NOTE' ? { narrativeIntegration: 'MANUAL_REFERENCE' } : {}),
    },
  };
}

export function moduleCategory(key: string): ModuleCategory {
  if (['CHARACTERS','LOCATIONS','PLOT','TIMELINE','OBJECTS','POWERS','ORGANIZATIONS','CULTURES','SPECIES','RELIGIONS','CREATURES','RELATIONSHIPS','CONTINUITY','WORLDBUILDING'].includes(key)) return 'Mundo y continuidad';
  if (['RESEARCH','REFERENCES'].includes(key)) return 'Investigación';
  if (['GALLERY','MANGA','AUDIO','PRODUCTION'].includes(key)) return 'Producción';
  return key === 'CUSTOM_EMPTY' ? 'Personalizado' : 'Escritura';
}
