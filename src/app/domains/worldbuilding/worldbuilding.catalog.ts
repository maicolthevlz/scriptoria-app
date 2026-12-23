import {uiText} from '../../shared/i18n/ui-locale';
export type WorldFieldKind = 'short' | 'long' | 'tags' | 'select' | 'place';
export interface WorldField { key: string; label: string; kind: WorldFieldKind; placeholder?: string; options?: readonly string[]; }
export interface WorldSection { key: string; title: string; description: string; fields: readonly WorldField[]; }
export interface WorldTypeCatalog { typeKey: string; plural: string; singular: string; description: string; sections: readonly WorldSection[]; }

const short = (key: string, label: string, placeholder = ''): WorldField => ({ key, label, kind: 'short', placeholder });
const long = (key: string, label: string): WorldField => ({ key, label, kind: 'long' });
const tags = (key: string, label: string): WorldField => ({ key, label, kind: 'tags', get placeholder(){return uiText("Separa cada elemento con una coma");} });
const select = (key: string, label: string, options: readonly string[]): WorldField => ({ key, label, kind: 'select', options });
const place = (key: string, label: string): WorldField => ({ key, label, kind: 'place' });
const section = (key: string, title: string, description: string, fields: readonly WorldField[]): WorldSection => ({ key, title, description, fields });

export const WORLD_TYPES: readonly WorldTypeCatalog[] = [
  {
    typeKey: 'PLACE', plural: 'Lugares', singular: 'Lugar', get description(){return uiText("Mundos, regiones y espacios conectados.");}, sections: [
      section('identity', 'Identidad y jerarquía', 'Dónde está y qué clase de espacio es.', [
        select('placeKind', 'Nivel', ['Mundo', 'Continente', 'Reino', 'Región', 'Ciudad', 'Pueblo', 'Edificio', 'Habitación', 'Otro']),
        place('parentId', 'Pertenece a'), tags('aliases', 'Otros nombres'), short('scale', 'Escala o tamaño'),
      ]),
      section('environment', 'Entorno', 'Las condiciones físicas que moldean el lugar.', [long('climate', 'Clima'), long('terrain', 'Terreno'), long('floraFauna', 'Flora y fauna'), long('resources', 'Recursos naturales'), long('hazards', 'Peligros')]),
      section('society', 'Sociedad', 'Cómo vive y se organiza su población.', [long('architecture', 'Arquitectura'), long('culture', 'Cultura'), long('government', 'Gobierno'), long('economy', 'Economía'), long('laws', 'Leyes'), tags('languages', 'Idiomas'), long('conflicts', 'Conflictos')]),
      section('story', 'Función narrativa', 'Cómo afecta a los personajes y a la trama.', [long('atmosphere', 'Atmósfera'), long('history', 'Historia'), long('secrets', 'Secretos'), long('storyRole', 'Papel en la historia')]),
    ],
  },
  { typeKey: 'OBJECT', plural: 'Objetos', singular: 'Objeto', get description(){return uiText("Artefactos, herramientas y pertenencias significativas.");}, sections: [section('details', 'Objeto', 'Origen, aspecto y función.', [short('category','Categoría'),long('appearance','Apariencia'),long('origin','Origen'),short('owner','Propietario actual'),long('capabilities','Capacidades'),long('limitations','Limitaciones'),long('history','Historia'),long('storyRole','Importancia narrativa')])]},
  { typeKey: 'POWER', plural: 'Poderes', singular: 'Poder', get description(){return uiText("Habilidades y sistemas con reglas y costes.");}, sections: [section('details','Sistema de poder','Qué permite y qué exige.',[short('system','Sistema'),long('source','Fuente'),long('rules','Reglas'),long('cost','Coste'),long('limits','Límites'),tags('users','Usuarios'),long('effects','Efectos'),long('countermeasures','Contramedidas')])]},
  { typeKey: 'ORGANIZATION', plural: 'Organizaciones', singular: 'Organización', get description(){return uiText("Facciones, gobiernos, gremios y grupos.");}, sections: [section('details','Organización','Estructura, intereses y conexiones.',[short('organizationType','Tipo'),short('leader','Liderazgo'),long('goals','Objetivos'),long('structure','Estructura'),long('resources','Recursos'),tags('allies','Aliados'),tags('enemies','Enemigos'),long('history','Historia')])]},
  { typeKey: 'CULTURE', plural: 'Culturas', singular: 'Cultura', get description(){return uiText("Valores, costumbres y vida cotidiana.");}, sections: [section('details','Cultura','La forma de vivir y entender el mundo.',[short('region','Región'),tags('values','Valores'),long('customs','Costumbres'),tags('languages','Idiomas'),long('clothing','Vestimenta'),long('food','Alimentación'),long('arts','Arte'),long('conflicts','Conflictos internos')])]},
  { typeKey: 'SPECIES', plural: 'Especies', singular: 'Especie', get description(){return uiText("Pueblos, linajes y biologías.");}, sections: [section('details','Especie','Biología, hábitat y sociedad.',[long('appearance','Apariencia'),long('biology','Biología'),long('habitat','Hábitat'),long('culture','Cultura'),tags('abilities','Capacidades'),tags('limitations','Limitaciones'),long('lifeCycle','Ciclo vital')])]},
  { typeKey: 'RELIGION', plural: 'Religiones', singular: 'Religión', get description(){return uiText("Creencias, dioses, ritos y tabúes.");}, sections: [section('details','Religión','Cosmovisión y práctica.',[tags('deities','Deidades'),long('beliefs','Creencias'),long('rituals','Rituales'),long('organization','Organización'),tags('taboos','Tabúes'),long('afterlife','Vida después de la muerte'),long('conflicts','Conflictos')])]},
  { typeKey: 'CREATURE', plural: 'Criaturas', singular: 'Criatura', get description(){return uiText("Fauna, monstruos y seres singulares.");}, sections: [section('details','Criatura','Hábitat, conducta y peligros.',[short('species','Clasificación'),long('appearance','Apariencia'),long('habitat','Hábitat'),long('behavior','Conducta'),short('diet','Dieta'),tags('abilities','Capacidades'),long('dangers','Peligros'),long('uses','Relación con la sociedad')])]},
];

export function worldType(typeKey: string): WorldTypeCatalog | undefined { return WORLD_TYPES.find(type => type.typeKey === typeKey); }
