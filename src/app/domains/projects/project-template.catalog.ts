import {uiText} from '../../shared/i18n/ui-locale';
import {
  MODULE_TEMPLATE_BY_KEY,
  ModuleTemplateKey,
  ModuleTemplateSeed,
  moduleTemplateSeed,
} from './module-template.catalog';

export type ProjectTemplateKey = 'NOVEL' | 'NOVELETTE' | 'SHORT_STORY' | 'STORY_COLLECTION' | 'FANFICTION' | 'WEBNOVEL' | 'MANGA' | 'COMIC' | 'SCRIPT' | 'STAGE_PLAY' | 'PODCAST' | 'POEM' | 'POETRY_COLLECTION' | 'SONG_LYRICS' | 'CHILDRENS_BOOK' | 'INTERACTIVE_FICTION' | 'NON_FICTION' | 'MEMOIR' | 'ESSAYS' | 'WORLDBUILDING' | 'OC_COLLECTION' | 'CUSTOM_EMPTY';
export type TemplateProjectType = 'BOOK' | 'MANGA' | 'COMIC' | 'SCRIPT' | 'WORLDBUILDING' | 'OC_COLLECTION' | 'CUSTOM';
export type ProjectOnboardingAction = 'CREATE_PROTAGONIST' | 'CREATE_MAIN_PLACE' | 'WRITE_CONFLICT' | 'CREATE_FIRST_SCENE' | 'CHOOSE_MODULE';

export interface ProjectTemplateModule {
  key: ModuleTemplateKey;
  overrides?: Partial<Pick<ModuleTemplateSeed, 'module_key' | 'display_name' | 'description' | 'icon' | 'color' | 'view_mode' | 'card_size'>>;
}

export interface RecommendedProjectField {
  key: string;
  label: string;
  prompt: string;
}

export interface ProjectOnboardingStep {
  action: ProjectOnboardingAction;
  title: string;
  description: string;
  recommendedModule?: ModuleTemplateKey;
}

export interface ProjectTemplateDefinition {
  key: ProjectTemplateKey;
  name: string;
  description: string;
  projectType: TemplateProjectType;
  icon: string;
  suggestedColors: readonly [string, string, string];
  modules: readonly ProjectTemplateModule[];
  recommendedFields: readonly RecommendedProjectField[];
  terminology: Readonly<Record<string, string>>;
  initialFlow: readonly ProjectOnboardingStep[];
}

const mod = (key: ModuleTemplateKey, overrides?: ProjectTemplateModule['overrides']): ProjectTemplateModule => ({ key, overrides });
const field = (key: string, label: string, prompt: string): RecommendedProjectField => ({ key, label, prompt });
const step = (
  action: ProjectOnboardingAction,
  title: string,
  description: string,
  recommendedModule?: ModuleTemplateKey,
): ProjectOnboardingStep => ({ action, title, description, recommendedModule });

const STORY_FLOW: readonly ProjectOnboardingStep[] = [
  step('CREATE_PROTAGONIST', 'Crea a tu protagonista', 'Dale un deseo claro y algo que perder.', 'CHARACTERS'),
  step('CREATE_MAIN_PLACE', 'Define el lugar principal', 'Establece dónde empieza la historia y qué lo hace memorable.', 'LOCATIONS'),
  step('WRITE_CONFLICT', 'Escribe el conflicto central', 'Resume la fuerza que impide alcanzar el objetivo.', 'PLOT'),
  step('CREATE_FIRST_SCENE', 'Crea la primera escena', 'Abre con una decisión, una tensión o una pregunta.', 'SCENES'),
  step('CHOOSE_MODULE', 'Elige por dónde empezar', 'Abre el módulo que mejor represente tu siguiente paso.'),
];

export const PROJECT_TEMPLATES: readonly ProjectTemplateDefinition[] = [
  {
    key: 'NOVEL', name: 'Novela', projectType: 'BOOK', icon: 'BookOpen',
    get description(){return uiText("Un espacio editorial para desarrollar trama, manuscrito, personajes y continuidad.");},
    suggestedColors: ['#7257B8', '#445F82', '#8A5E62'],
    modules: [
      mod('CHAPTERS'), mod('SCENES'), mod('CHARACTERS'), mod('LOCATIONS'), mod('PLOT'),
      mod('TIMELINE'), mod('RELATIONSHIPS'), mod('WORLDBUILDING'), mod('CONTINUITY'), mod('IDEAS'), mod('NOTES'),
    ],
    recommendedFields: [
      field('PREMISE', 'Premisa', 'Resume protagonista, objetivo, obstáculo y riesgo en una frase.'),
      field('POINT_OF_VIEW', 'Punto de vista', 'Define voz, persona y alcance del narrador.'),
      field('TARGET_READER', 'Lector ideal', 'Describe para quién estás escribiendo.'),
      field('TONE', 'Tono', 'Indica la emoción y textura dominantes.'),
    ],
    terminology: {
      project: 'Novela', document: 'Capítulo', documentPlural: 'Capítulos', scene: 'Escena',
      character: 'Personaje', location: 'Lugar', collection: 'Manuscrito',
    },
    initialFlow: STORY_FLOW,
  },
  {
    key: 'MANGA', name: 'Manga', projectType: 'MANGA', icon: 'PanelsTopLeft',
    get description(){return uiText("Planificación narrativa y producción visual de volúmenes, capítulos, páginas y paneles.");},
    suggestedColors: ['#545B72', '#8C4F62', '#3D6D71'],
    modules: [
      mod('MANGA'), mod('CHAPTERS'), mod('SCENES'), mod('CHARACTERS'), mod('LOCATIONS'),
      mod('PLOT'), mod('TIMELINE'), mod('RELATIONSHIPS'), mod('GALLERY'), mod('IDEAS'), mod('NOTES'),
    ],
    recommendedFields: [
      field('DEMOGRAPHIC', 'Público editorial', 'Shōnen, shōjo, seinen, josei u otro enfoque.'),
      field('READING_DIRECTION', 'Dirección de lectura', 'Define derecha a izquierda, izquierda a derecha o vertical.'),
      field('VISUAL_LANGUAGE', 'Lenguaje visual', 'Describe línea, contraste, ritmo y tratamiento de fondos.'),
      field('CHAPTER_LENGTH', 'Extensión de capítulo', 'Establece una meta aproximada de páginas.'),
    ],
    terminology: {
      project: 'Manga', document: 'Capítulo', documentPlural: 'Capítulos', scene: 'Secuencia',
      page: 'Página', panel: 'Viñeta', collection: 'Volumen',
    },
    initialFlow: STORY_FLOW,
  },
  {
    key: 'COMIC', name: 'Cómic', projectType: 'COMIC', icon: 'Images',
    get description(){return uiText("Guion, continuidad y producción de números, páginas, viñetas y arte secuencial.");},
    suggestedColors: ['#4F6685', '#9A5B45', '#657546'],
    modules: [
      mod('MANGA', { display_name: 'Producción de cómic', get description(){return uiText("Números, páginas, viñetas y seguimiento visual.");} }),
      mod('CHAPTERS', { display_name: 'Números' }), mod('SCENES', { display_name: 'Secuencias' }),
      mod('CHARACTERS'), mod('LOCATIONS'), mod('PLOT'), mod('TIMELINE'), mod('RELATIONSHIPS'), mod('GALLERY'), mod('IDEAS'), mod('NOTES'),
    ],
    recommendedFields: [
      field('SERIES_FORMAT', 'Formato de serie', 'Serie regular, miniserie, novela gráfica o webcómic.'),
      field('ISSUE_LENGTH', 'Extensión por número', 'Define la cantidad objetivo de páginas.'),
      field('ART_DIRECTION', 'Dirección de arte', 'Resume línea, color, composición y referencias.'),
      field('CREDITS', 'Equipo creativo', 'Registra guion, dibujo, color, rotulación y edición.'),
    ],
    terminology: {
      project: 'Cómic', document: 'Número', documentPlural: 'Números', scene: 'Secuencia',
      page: 'Página', panel: 'Viñeta', collection: 'Serie',
    },
    initialFlow: STORY_FLOW,
  },
  {
    key: 'SCRIPT', name: 'Guion', projectType: 'SCRIPT', icon: 'Clapperboard',
    get description(){return uiText("Desarrollo de actos, secuencias, escenas, personajes y ritmo audiovisual.");},
    suggestedColors: ['#4D6675', '#75608F', '#8C624C'],
    modules: [
      mod('ACTS'), mod('SCREENPLAY'), mod('CHARACTERS'), mod('LOCATIONS', { display_name: 'Locaciones' }),
      mod('PLOT'), mod('TIMELINE'), mod('CONTINUITY'), mod('IDEAS'), mod('GALLERY', { display_name: 'Referencias' }), mod('NOTES'),
    ],
    recommendedFields: [
      field('LOGLINE', 'Logline', 'Resume protagonista, objetivo, oposición y singularidad audiovisual.'),
      field('FORMAT', 'Formato', 'Largometraje, cortometraje, serie, teatro, audio u otro.'),
      field('DURATION', 'Duración', 'Define la duración objetivo o cantidad de episodios.'),
      field('AUDIENCE', 'Audiencia', 'Describe público y clasificación esperada.'),
    ],
    terminology: {
      project: 'Guion', document: 'Acto', documentPlural: 'Actos', scene: 'Escena',
      character: 'Personaje', location: 'Locación', collection: 'Guion',
    },
    initialFlow: STORY_FLOW,
  },
  {
    key: 'WORLDBUILDING', name: 'Worldbuilding', projectType: 'WORLDBUILDING', icon: 'Globe2',
    get description(){return uiText("Una enciclopedia conectada para construir mundos coherentes, vivos y explorables.");},
    suggestedColors: ['#3E756F', '#526C92', '#80654A'],
    modules: [
      mod('LOCATIONS'), mod('CULTURES'), mod('SPECIES'), mod('ORGANIZATIONS'), mod('RELIGIONS'),
      mod('CREATURES'), mod('OBJECTS'), mod('POWERS'), mod('TIMELINE'), mod('CHARACTERS'),
      mod('GALLERY'), mod('IDEAS'), mod('NOTES'),
    ],
    recommendedFields: [
      field('CORE_CONCEPT', 'Concepto central', 'Explica qué vuelve único a este mundo.'),
      field('RULES', 'Reglas del mundo', 'Define principios físicos, mágicos, sociales o tecnológicos.'),
      field('ERA', 'Era principal', 'Sitúa el periodo histórico donde se concentra el proyecto.'),
      field('CENTRAL_TENSION', 'Tensión central', 'Resume la fuerza que mantiene al mundo en movimiento.'),
    ],
    terminology: {
      project: 'Mundo', document: 'Entrada', documentPlural: 'Entradas', scene: 'Evento',
      character: 'Habitante', location: 'Lugar', collection: 'Enciclopedia',
    },
    initialFlow: [
      step('CREATE_MAIN_PLACE', 'Define el lugar principal', 'Crea el territorio desde el que se entiende el mundo.', 'LOCATIONS'),
      step('WRITE_CONFLICT', 'Escribe la tensión del mundo', 'Registra el conflicto histórico, político o natural que lo transforma.', 'PLOT'),
      step('CREATE_PROTAGONIST', 'Crea un habitante', 'Muestra el mundo a través de alguien que vive sus reglas.', 'CHARACTERS'),
      step('CHOOSE_MODULE', 'Elige un pilar del mundo', 'Continúa con cultura, especie, poder, religión u organización.'),
      step('CREATE_FIRST_SCENE', 'Prueba el mundo en una escena', 'Escribe una situación que obligue a sus reglas a actuar.', 'SCENES'),
    ],
  },
  {
    key: 'OC_COLLECTION', name: 'Personajes originales', projectType: 'OC_COLLECTION', icon: 'UsersRound',
    get description(){return uiText("Perfiles profundos de personajes, poderes, objetos, vínculos y referencias visuales.");},
    suggestedColors: ['#76579A', '#A05C6A', '#3F7772'],
    modules: [
      mod('CHARACTERS'), mod('POWERS'), mod('OBJECTS'), mod('LOCATIONS'),
      mod('TIMELINE'), mod('GALLERY'), mod('IDEAS'), mod('NOTES'),
    ],
    recommendedFields: [
      field('COLLECTION_CONCEPT', 'Concepto de colección', 'Explica qué une a estos personajes.'),
      field('SETTING', 'Ambientación', 'Define si comparten mundo, época o continuidad.'),
      field('VISUAL_RULES', 'Reglas visuales', 'Registra formas, paleta y motivos recurrentes.'),
      field('RELATIONSHIP_FOCUS', 'Enfoque de relaciones', 'Describe los vínculos que quieres explorar.'),
    ],
    terminology: {
      project: 'Colección', document: 'Ficha', documentPlural: 'Fichas', scene: 'Aparición',
      character: 'Personaje original', location: 'Ambientación', collection: 'Elenco',
    },
    initialFlow: STORY_FLOW,
  },
  {
    key: 'CUSTOM_EMPTY', name: 'Proyecto vacío personalizado', projectType: 'CUSTOM', icon: 'Shapes',
    get description(){return uiText("Empieza sin estructura impuesta y añade únicamente los módulos que necesites.");},
    suggestedColors: ['#6E6384', '#4F7375', '#7D6759'],
    modules: [],
    recommendedFields: [
      field('PURPOSE', 'Propósito', 'Describe qué quieres crear o descubrir en este espacio.'),
      field('OUTPUT', 'Resultado esperado', 'Define qué debería existir cuando el proyecto esté avanzado.'),
      field('WORKFLOW', 'Forma de trabajo', 'Indica si prefieres comenzar por texto, fichas, imágenes o conexiones.'),
    ],
    terminology: {
      project: 'Proyecto', document: 'Documento', documentPlural: 'Documentos', scene: 'Escena',
      character: 'Personaje', location: 'Lugar', collection: 'Contenido',
    },
    initialFlow: STORY_FLOW,
  },
  {
    key: 'NOVELETTE', name: 'Novela corta', projectType: 'BOOK', icon: 'BookText',
    get description(){return uiText("Una historia más breve, con capítulos y personajes definidos.");},
    suggestedColors: ['#5D7A9A', '#556F6F', '#8A6E5E'],
    modules: [
      mod('CHAPTERS'), mod('SCENES'), mod('CHARACTERS'), mod('LOCATIONS'), mod('PLOT'),
      mod('IDEAS'), mod('NOTES'),
    ],
    recommendedFields: [
      field('PREMISE', 'Premisa', 'Resume protagonista, objetivo, obstáculo y riesgo en una frase.'),
      field('TARGET_READER', 'Lector ideal', 'Describe para quién estás escribiendo.'),
      field('TONE', 'Tono', 'Indica la emoción y textura dominantes.'),
    ],
    terminology: {
      project: 'Novela corta', document: 'Capítulo', documentPlural: 'Capítulos', scene: 'Escena',
      character: 'Personaje', location: 'Lugar', collection: 'Manuscrito',
    },
    initialFlow: STORY_FLOW,
  },
  {
    key: 'SHORT_STORY', name: 'Cuento', projectType: 'BOOK', icon: 'FileText',
    get description(){return uiText("Un relato autónomo con texto continuo y escenas opcionales.");},
    suggestedColors: ['#6B8C7A', '#5A7B8C', '#8C7A6B'],
    modules: [
      mod('SCENES'), mod('CHARACTERS'), mod('LOCATIONS'), mod('IDEAS'), mod('NOTES'),
    ],
    recommendedFields: [
      field('PREMISE', 'Premisa', '¿De qué trata este cuento?'),
      field('TONE', 'Tono', 'Define la atmósfera emocional del relato.'),
      field('THEME', 'Tema', '¿Qué idea o sentimiento quieres explorar?'),
    ],
    terminology: {
      project: 'Cuento', document: 'Borrador', documentPlural: 'Borradores', scene: 'Secuencia',
      character: 'Personaje', location: 'Lugar', collection: 'Texto',
    },
    initialFlow: [
      step('CREATE_PROTAGONIST', 'Crea a tu protagonista', 'Define quién vive este momento.', 'CHARACTERS'),
      step('WRITE_CONFLICT', 'Define el conflicto', '¿Qué tensión impulsa el relato?', 'PLOT'),
      step('CREATE_FIRST_SCENE', 'Escribe la primera escena', 'Abre con una imagen o una voz.', 'SCENES'),
      step('CHOOSE_MODULE', 'Sigue por donde sientas', 'Explora personajes, escenas o notas.'),
    ],
  },
  {
    key: 'STORY_COLLECTION', name: 'Colección de cuentos', projectType: 'BOOK', icon: 'Layers3',
    get description(){return uiText("Varios cuentos organizados como una antología con secciones.");},
    suggestedColors: ['#7A6B8C', '#5A8C7B', '#8C6B5A'],
    modules: [
      mod('CHAPTERS', { display_name: 'Cuentos' }), mod('CHARACTERS'), mod('LOCATIONS'),
      mod('IDEAS'), mod('NOTES'), mod('GALLERY'),
    ],
    recommendedFields: [
      field('COLLECTION_THEME', 'Tema de la colección', '¿Hay un hilo que une estos cuentos?'),
      field('TONE', 'Tono general', 'Describe el rango emocional de la colección.'),
    ],
    terminology: {
      project: 'Colección', document: 'Cuento', documentPlural: 'Cuentos', scene: 'Escena',
      character: 'Personaje', location: 'Lugar', collection: 'Antología',
    },
    initialFlow: STORY_FLOW,
  },
  {
    key: 'FANFICTION', name: 'Fanfiction', projectType: 'BOOK', icon: 'BookMarked',
    get description(){return uiText("Historias basadas en mundos, personajes y universos existentes con módulos para fandom, canon, etiquetas y advertencias.");},
    suggestedColors: ['#8C5A6B', '#6B7A8C', '#5A8C6B'],
    modules: [
      mod('CHAPTERS'), mod('CHARACTERS'), mod('LOCATIONS'), mod('PLOT'),
      mod('TIMELINE'), mod('IDEAS'), mod('NOTES'),
    ],
    recommendedFields: [
      field('FANDOM', 'Fandom', '¿A qué universo o propiedad pertenece esta historia?'),
      field('CANON', 'Canon de referencia', 'Describe el canon en el que te basas y si te desvías de él.'),
      field('ALTERNATE_UNIVERSE', 'Universo alternativo', 'Si cambias algo del canon original, ¿qué es?'),
      field('CROSSOVER', 'Crossover', 'Si combinas universos, ¿cuáles y cómo se conectan?'),
      field('WARNINGS', 'Advertencias', 'Etiquetas de contenido sensible que aplican a esta historia.'),
    ],
    terminology: {
      project: 'Fanfiction', document: 'Capítulo', documentPlural: 'Capítulos', scene: 'Escena',
      character: 'Personaje', location: 'Lugar', collection: 'Ficción',
    },
    initialFlow: [
      step('CREATE_PROTAGONIST', 'Define al protagonista', '¿Quién lleva esta historia?', 'CHARACTERS'),
      step('WRITE_CONFLICT', 'Establece el conflicto', '¿Qué fuerza mueve la trama?', 'PLOT'),
      step('CREATE_FIRST_SCENE', 'Abre con una escena', 'Empieza con un momento que atrape al lector.', 'SCENES'),
      step('CHOOSE_MODULE', 'Añade lo que necesites', 'Explora personajes, cronología o ideas.'),
    ],
  },
  {
    key: 'WEBNOVEL', name: 'Webnovel o novela por entregas', projectType: 'BOOK', icon: 'Film',
    get description(){return uiText("Publicación seriada con volúmenes, episodios, personajes y planificación de frecuencia.");},
    suggestedColors: ['#5A6B8C', '#8C6B5A', '#6B8C5A'],
    modules: [
      mod('CHAPTERS', { display_name: 'Episodios' }), mod('SCENES'), mod('CHARACTERS'),
      mod('LOCATIONS'), mod('PLOT'), mod('IDEAS'), mod('NOTES'),
    ],
    recommendedFields: [
      field('PREMISE', 'Premisa', '¿Cuál es el gancho que engancha al lector?'),
      field('RELEASE_SCHEDULE', 'Frecuencia de publicación', '¿Diaria, semanal, mensual? Define tu ritmo.'),
      field('PLATFORM', 'Plataforma', '¿Dónde se publica?'),
      field('CHAPTER_LENGTH_GOAL', 'Meta por episodio', 'Define palabras objetivo por entrega.'),
    ],
    terminology: {
      project: 'Webnovel', document: 'Episodio', documentPlural: 'Episodios', scene: 'Escena',
      character: 'Personaje', location: 'Lugar', collection: 'Volumen',
    },
    initialFlow: STORY_FLOW,
  },
  {
    key: 'POEM', name: 'Poema', projectType: 'CUSTOM', icon: 'Feather',
    get description(){return uiText("Una pieza lírica individual con espacio para notas, métrica e intención.");},
    suggestedColors: ['#8C7A6B', '#6B8C7A', '#7A6B8C'],
    modules: [
      mod('POEMS'), mod('NOTES'), mod('IDEAS'),
    ],
    recommendedFields: [
      field('FORM', 'Forma poética', 'Soneto, verso libre, haiku, prosa poética…'),
      field('METER', 'Métrica', 'Describe métrica, rima o estructura rítmica.'),
      field('INTENTION', 'Intención', '¿Qué quieres transmitir con este poema?'),
      field('MOOD', 'Estado de ánimo', 'Define el tono emocional del poema.'),
    ],
    terminology: {
      project: 'Poema', document: 'Borrador', documentPlural: 'Borradores', scene: 'Estrofa',
      character: 'Voz poética', location: 'Espacio lírico', collection: 'Versos',
    },
    initialFlow: [
      step('CHOOSE_MODULE', 'Encuentra tu voz', 'Empieza por notas para capturar la primera chispa.'),
    ],
  },
  {
    key: 'POETRY_COLLECTION', name: 'Poemario', projectType: 'CUSTOM', icon: 'BookMarked',
    get description(){return uiText("Una colección de poemas organizada en secciones con notas y visión de conjunto.");},
    suggestedColors: ['#7A6B8C', '#8C6B7A', '#6B8C7A'],
    modules: [
      mod('POEMS'), mod('CHAPTERS', { display_name: 'Secciones' }), mod('NOTES'), mod('IDEAS'),
    ],
    recommendedFields: [
      field('COLLECTION_THEME', 'Tema del poemario', '¿Hay un motivo central o una emoción que conecta los poemas?'),
      field('VISION', 'Visión artística', 'Describe la experiencia que quieres crear.'),
      field('STRUCTURE', 'Estructura', '¿Secciones temáticas, cronológicas, cíclicas?'),
    ],
    terminology: {
      project: 'Poemario', document: 'Poema', documentPlural: 'Poemas', scene: 'Sección',
      character: 'Voz poética', location: 'Espacio lírico', collection: 'Obra',
    },
    initialFlow: [
      step('CHOOSE_MODULE', 'Organiza tu poemario', 'Empieza creando secciones o escribiendo notas.', 'NOTES'),
    ],
  },
  {
    key: 'SONG_LYRICS', name: 'Letras de canciones', projectType: 'CUSTOM', icon: 'Mic',
    get description(){return uiText("Composición lírica con estructura de canción, estrofas y notas musicales.");},
    suggestedColors: ['#8C5A6B', '#5A7A8C', '#6B8C5A'],
    modules: [
      mod('SONGS'), mod('NOTES'), mod('IDEAS'), mod('REFERENCES'),
    ],
    recommendedFields: [
      field('MUSICAL_FORM', 'Forma musical', 'Canción, rap, balada, himno…'),
      field('STRUCTURE', 'Estructura', 'Estrofas, estribillo, puente, interludio…'),
      field('THEME', 'Tema', '¿De qué habla la canción?'),
      field('MOOD', 'Estado de ánimo', 'Define el tono y la atmósfera musical.'),
    ],
    terminology: {
      project: 'Letras', document: 'Canción', documentPlural: 'Canciones', scene: 'Estrofa',
      character: 'Voz lírica', location: 'Ambientación', collection: 'Cancionero',
    },
    initialFlow: [
      step('CHOOSE_MODULE', 'Captura la idea', 'Empieza con notas para la letra y el concepto.', 'NOTES'),
    ],
  },
  {
    key: 'STAGE_PLAY', name: 'Obra de teatro', projectType: 'SCRIPT', icon: 'Clapperboard',
    get description(){return uiText("Actos, escenas, personajes y acotaciones para la representación escénica.");},
    suggestedColors: ['#6B5A8C', '#8C5A6B', '#5A7A8C'],
    modules: [
      mod('ACTS'), mod('SCREENPLAY', { display_name: 'Escenas' }), mod('CHARACTERS'), mod('LOCATIONS', { display_name: 'Espacios' }),
      mod('TIMELINE'), mod('CONTINUITY'), mod('PLOT'), mod('NOTES'), mod('IDEAS'),
    ],
    recommendedFields: [
      field('LOGLINE', 'Logline', 'Resume la obra en una frase.'),
      field('FORMAT', 'Formato', 'Monólogo, obra corta, obra completa, musical…'),
      field('DURATION', 'Duración estimada', 'Define la duración aproximada de la representación.'),
      field('CAST', 'Elenco', 'Número de actores y personajes.'),
      field('STAGE_NOTES', 'Notas escénicas', 'Requisitos de escenografía, iluminación y sonido.'),
    ],
    terminology: {
      project: 'Obra', document: 'Acto', documentPlural: 'Actos', scene: 'Escena',
      character: 'Personaje', location: 'Espacio', collection: 'Dramaturgia',
    },
    initialFlow: STORY_FLOW,
  },
  {
    key: 'PODCAST', name: 'Podcast narrativo', projectType: 'CUSTOM', icon: 'Film',
    get description(){return uiText("Temporadas, episodios, escenas, personajes y producción de audioficción.");},
    suggestedColors: ['#5A7A8C', '#6B8C5A', '#8C6B5A'],
    modules: [
      mod('EPISODES'), mod('SEGMENTS'), mod('CHARACTERS', { display_name: 'Participantes' }),
      mod('AUDIO'), mod('PRODUCTION'), mod('NOTES'), mod('TIMELINE'), mod('IDEAS'),
    ],
    recommendedFields: [
      field('CONCEPT', 'Concepto', '¿De qué trata el podcast o audioficción?'),
      field('FORMAT', 'Formato', 'Narración, ficción sonora, entrevistas, documental…'),
      field('EPISODE_LENGTH', 'Duración por episodio', 'Duración estimada de cada episodio.'),
      field('RELEASE_SCHEDULE', 'Frecuencia', '¿Semanal, quincenal, por temporadas?'),
      field('SOUND_DESIGN', 'Diseño sonoro', 'Notas sobre ambiente musical y efectos de sonido.'),
    ],
    terminology: {
      project: 'Podcast', document: 'Episodio', documentPlural: 'Episodios', scene: 'Escena',
      character: 'Participante', location: 'Ambientación', collection: 'Temporada',
    },
    initialFlow: [
      step('CREATE_PROTAGONIST', 'Define la voz principal', 'Narrador, presentador o protagonista sonoro.', 'CHARACTERS'),
      step('CREATE_FIRST_SCENE', 'Escribe la apertura', '¿Cómo atrapas al oyente en los primeros segundos?', 'SCENES'),
      step('CHOOSE_MODULE', 'Planifica la producción', 'Organiza episodios o explora ideas y referencias.'),
    ],
  },
  {
    key: 'CHILDRENS_BOOK', name: 'Libro infantil ilustrado', projectType: 'BOOK', icon: 'Sparkles',
    get description(){return uiText("Páginas ilustradas con texto y escenas para el público infantil.");},
    suggestedColors: ['#5A8C7A', '#7A8C5A', '#8C6B5A'],
    modules: [
      mod('SCENES'), mod('CHARACTERS'), mod('LOCATIONS'),
      mod('GALLERY'), mod('NOTES'), mod('IDEAS'),
    ],
    recommendedFields: [
      field('AGE_RANGE', 'Rango de edad', '¿Para qué edades está pensado?'),
      field('THEME', 'Tema', '¿Qué enseñanza o emoción transmite?'),
      field('ILLUSTRATION_NOTES', 'Notas de ilustración', 'Descripción del estilo visual y referencias.'),
      field('TEXT_FORMAT', 'Formato de texto', '¿Texto continuo, por página, rimado?'),
    ],
    terminology: {
      project: 'Libro infantil', document: 'Página', documentPlural: 'Páginas', scene: 'Escena',
      character: 'Personaje', location: 'Lugar', collection: 'Álbum',
    },
    initialFlow: [
      step('CREATE_PROTAGONIST', 'Crea al protagonista', 'Un personaje que conecte con los pequeños lectores.', 'CHARACTERS'),
      step('CREATE_MAIN_PLACE', 'Diseña el escenario', 'Un lugar mágico o cotidiano donde ocurre la historia.', 'LOCATIONS'),
      step('CHOOSE_MODULE', 'Añade ilustraciones', 'Explora la galería para reunir referencias visuales.', 'GALLERY'),
    ],
  },
  {
    key: 'INTERACTIVE_FICTION', name: 'Ficción interactiva', projectType: 'CUSTOM', icon: 'Clapperboard',
    get description(){return uiText("Narrativa ramificada con escenas, elecciones, rutas y personajes.");},
    suggestedColors: ['#5A6B8C', '#8C5A6B', '#6B8C5A'],
    modules: [
      mod('SCENES'), mod('CHARACTERS'), mod('LOCATIONS'),
      mod('NOTES'), mod('IDEAS'), mod('PLOT'),
    ],
    recommendedFields: [
      field('CONCEPT', 'Concepto', 'Describe la premisa de la ficción interactiva.'),
      field('BRANCHING', 'Ramificación', '¿Lineal con elecciones, ramas profundas, malla?'),
      field('ENDINGS', 'Finales', 'Número de finales planeados.'),
      field('PROTAGONIST', 'Protagonista', '¿Personaje fijo, personalizable o múltiples?'),
    ],
    terminology: {
      project: 'Ficción interactiva', document: 'Escena', documentPlural: 'Escenas', scene: 'Nodo',
      character: 'Personaje', location: 'Lugar', collection: 'Historia',
    },
    initialFlow: STORY_FLOW,
  },
  {
    key: 'NON_FICTION', name: 'Libro de no ficción', projectType: 'BOOK', icon: 'BookText',
    get description(){return uiText("Investigación estructurada en capítulos con referencias y fuentes.");},
    suggestedColors: ['#5A6B6B', '#6B5A6B', '#6B6B5A'],
    modules: [
      mod('CHAPTERS'), mod('NOTES'), mod('IDEAS'),
    ],
    recommendedFields: [
      field('THESIS', 'Tesis central', '¿Qué afirmación o idea sostiene el libro?'),
      field('TARGET_READER', 'Lector ideal', '¿A quién va dirigido?'),
      field('RESEARCH_SOURCES', 'Fuentes de investigación', 'Describe las fuentes principales que utilizarás.'),
      field('STRUCTURE', 'Estructura', '¿Cómo se organiza la información? Temática, cronológica…'),
    ],
    terminology: {
      project: 'No ficción', document: 'Capítulo', documentPlural: 'Capítulos', scene: 'Sección',
      character: 'Figura', location: 'Contexto', collection: 'Obra',
    },
    initialFlow: [
      step('CHOOSE_MODULE', 'Organiza la investigación', 'Empieza con notas y estructura de capítulos.', 'NOTES'),
    ],
  },
  {
    key: 'MEMOIR', name: 'Memorias o autobiografía', projectType: 'BOOK', icon: 'UserRound',
    get description(){return uiText("Etapas de vida, eventos, personas y cronología en primera persona.");},
    suggestedColors: ['#6B5A7A', '#5A7A6B', '#7A6B5A'],
    modules: [
      mod('CHAPTERS'), mod('CHARACTERS'), mod('LOCATIONS'),
      mod('TIMELINE'), mod('NOTES'), mod('IDEAS'),
    ],
    recommendedFields: [
      field('PERSPECTIVE', 'Perspectiva', '¿Qué etapa o aspecto de la vida abordas primero?'),
      field('THEME', 'Tema central', '¿Hay un hilo que une toda la historia?'),
      field('VOICE', 'Voz narrativa', 'Describe el tono y estilo de la narración.'),
    ],
    terminology: {
      project: 'Memorias', document: 'Capítulo', documentPlural: 'Capítulos', scene: 'Evento',
      character: 'Persona', location: 'Lugar', collection: 'Vida',
    },
    initialFlow: [
      step('CREATE_MAIN_PLACE', 'Ambienta tu historia', '¿Dónde y cuándo empieza este recorrido?', 'LOCATIONS'),
      step('CHOOSE_MODULE', 'Construye la cronología', 'Ordena los eventos clave con la línea de tiempo.', 'TIMELINE'),
    ],
  },
  {
    key: 'ESSAYS', name: 'Ensayos y artículos', projectType: 'BOOK', icon: 'ScrollText',
    get description(){return uiText("Textos argumentativos organizados en capítulos con ideas y referencias.");},
    suggestedColors: ['#5A6B7A', '#7A5A6B', '#6B7A5A'],
    modules: [
      mod('CHAPTERS'), mod('NOTES'), mod('IDEAS'),
    ],
    recommendedFields: [
      field('MAIN_ARGUMENT', 'Argumento principal', '¿Qué tesis defiendes en este ensayo?'),
      field('STRUCTURE', 'Estructura', '¿Cómo organizas los argumentos?'),
      field('REFERENCES', 'Referencias', 'Fuentes y obras de referencia.'),
    ],
    terminology: {
      project: 'Ensayos', document: 'Capítulo', documentPlural: 'Capítulos', scene: 'Sección',
      character: 'Persona', location: 'Contexto', collection: 'Obra',
    },
    initialFlow: [
      step('CHOOSE_MODULE', 'Estructura tu ensayo', 'Organiza los capítulos y captura ideas.', 'CHAPTERS'),
    ],
  },
] as const;

export const PROJECT_TEMPLATE_BY_KEY: Readonly<Record<ProjectTemplateKey, ProjectTemplateDefinition>> =
  Object.fromEntries(PROJECT_TEMPLATES.map(template => [template.key, template])) as unknown as Readonly<Record<ProjectTemplateKey, ProjectTemplateDefinition>>;

export function getProjectTemplate(key: ProjectTemplateKey): ProjectTemplateDefinition {
  return PROJECT_TEMPLATE_BY_KEY[key];
}

/**
 * Materializes only modules that are missing from the current layout. This is the catalog-level
 * guarantee used when changing templates: existing modules and all their data remain untouched.
 */
export function missingProjectTemplateModules(
  templateKey: ProjectTemplateKey,
  existingModuleKeys: Iterable<string>,
  startPosition = 0,
): ModuleTemplateSeed[] {
  const existing = new Set(Array.from(existingModuleKeys, key => key.trim().toUpperCase()));
  let position = Math.max(0, Math.trunc(startPosition));
  const seeds: ModuleTemplateSeed[] = [];
  for (const module of getProjectTemplate(templateKey).modules) {
    const moduleKey = (module.overrides?.module_key ?? module.key).toUpperCase();
    if (existing.has(moduleKey)) continue;
    seeds.push(moduleTemplateSeed(module.key, position, module.overrides));
    existing.add(moduleKey);
    position += 1;
  }
  return seeds;
}

export function defaultProjectTemplateForType(projectType: TemplateProjectType): ProjectTemplateDefinition {
  if (projectType === 'BOOK') return getProjectTemplate('NOVEL');
  if (projectType === 'CUSTOM') return getProjectTemplate('CUSTOM_EMPTY');
  return PROJECT_TEMPLATES.find(template => template.projectType === projectType) ?? getProjectTemplate('CUSTOM_EMPTY');
}

const FORMAT_TEMPLATE_MAP: Record<string, ProjectTemplateKey> = {
  NOVEL: 'NOVEL', NOVELETTE: 'NOVELETTE', SHORT_STORY: 'SHORT_STORY',
  STORY_COLLECTION: 'STORY_COLLECTION', FANFICTION: 'FANFICTION', WEBNOVEL: 'WEBNOVEL', WEBTOON: 'COMIC',
  MANGA: 'MANGA', COMIC: 'COMIC', SCRIPT: 'SCRIPT', STAGE_PLAY: 'STAGE_PLAY',
  PODCAST: 'PODCAST', POEM: 'POEM', POETRY_COLLECTION: 'POETRY_COLLECTION',
  SONG_LYRICS: 'SONG_LYRICS', CHILDRENS_BOOK: 'CHILDRENS_BOOK',
  INTERACTIVE_FICTION: 'INTERACTIVE_FICTION', NON_FICTION: 'NON_FICTION',
  MEMOIR: 'MEMOIR', ESSAYS: 'ESSAYS', OC_COLLECTION: 'OC_COLLECTION',
  WORLDBUILDING: 'WORLDBUILDING', CUSTOM_EMPTY: 'CUSTOM_EMPTY',
};

export function templateForFormatKey(formatKey: string | null): ProjectTemplateDefinition {
  if (!formatKey) return getProjectTemplate('CUSTOM_EMPTY');
  const mapped = FORMAT_TEMPLATE_MAP[formatKey];
  return mapped ? getProjectTemplate(mapped) : getProjectTemplate('CUSTOM_EMPTY');
}

/** Shared by onboarding and the real creation RPC. Empty is a valid choice. */
export function selectedWorkspaceSeeds(draft: Pick<import('../../shared/models').ProjectDraft,
  'formatKey' | 'projectType' | 'templateMode' | 'selectedOptionalModules' | 'moduleSelectionCustomized'>): ModuleTemplateSeed[] {
  const template = draft.formatKey ? templateForFormatKey(draft.formatKey)
    : defaultProjectTemplateForType(draft.projectType ?? 'CUSTOM');
  const explicit = draft.moduleSelectionCustomized === true || draft.selectedOptionalModules.length > 0;
  if (!explicit && draft.templateMode === 'EMPTY_PROJECT') return [];
  const keys = explicit ? [...new Set(draft.selectedOptionalModules)] : template.modules.map(module => module.key);
  return keys.map((key, position) => {
    if (!Object.hasOwn(MODULE_TEMPLATE_BY_KEY, key) || key === 'CUSTOM_EMPTY') {
      throw new Error(`Sección no disponible: ${key}`);
    }
    const recommendation = template.modules.find(module => module.key === key);
    return moduleTemplateSeed(key as ModuleTemplateKey, position, recommendation?.overrides);
  });
}
