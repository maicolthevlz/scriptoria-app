import {uiText} from '../../shared/i18n/ui-locale';
export type CharacterFieldKind = 'short' | 'long' | 'number' | 'date' | 'tags' | 'color' | 'boolean';
export interface CharacterProfileField { key: string; label: string; kind: CharacterFieldKind; placeholder?: string; }
export interface CharacterProfileSection { key: string; title: string; description: string; fields: readonly CharacterProfileField[]; }

const short = (key: string, label: string, placeholder?: string): CharacterProfileField => ({ key, get label(){return uiText(label);}, kind: 'short', get placeholder(){return placeholder?uiText(placeholder):placeholder;} });
const long = (key: string, label: string): CharacterProfileField => ({ key, get label(){return uiText(label);}, kind: 'long' });
const tags = (key: string, label: string): CharacterProfileField => ({ key, get label(){return uiText(label);}, kind: 'tags', get placeholder(){return uiText("Separa cada elemento con una coma");} });

export const CHARACTER_PROFILE_SECTIONS: readonly CharacterProfileSection[] = [
  { key: 'identity', get title(){return uiText("Identidad");}, get description(){return uiText("Quién es y cómo se presenta.");}, fields: [
    short('fullName','Nombre completo'), tags('nicknames','Apodos'), short('formerName','Nombre anterior'),
    { key:'age',get label(){return uiText("Edad");},kind:'number' }, { key:'birthDate',get label(){return uiText("Fecha de nacimiento");},kind:'date' },
    short('gender','Género'), short('pronouns','Pronombres'), short('species','Especie'), short('nationality','Nacionalidad'),
    short('birthPlace','Lugar de nacimiento'), short('occupation','Ocupación'), short('affiliation','Afiliación'),
    short('lifeStatus','Estado'), short('narrativeRole','Rol narrativo'),
  ]},
  { key: 'appearance', get title(){return uiText("Apariencia");}, get description(){return uiText("Rasgos reconocibles y presencia física.");}, fields: [
    short('height','Altura'), short('build','Complexión'), short('hair','Cabello'), short('eyes','Ojos'), short('skin','Piel'),
    long('face','Rostro'), short('voice','Voz'), short('walk','Forma de caminar'), tags('gestures','Gestos'),
    tags('scars','Cicatrices'), tags('tattoos','Tatuajes'), tags('marks','Marcas'), long('clothing','Vestimenta habitual'),
    tags('accessories','Accesorios'), { key:'colorPalette',get label(){return uiText("Paleta de colores");},kind:'color' }, long('freeDescription','Descripción libre'),
  ]},
  { key: 'personality', get title(){return uiText("Personalidad");}, get description(){return uiText("Cómo siente, decide y se relaciona.");}, fields: [
    tags('virtues','Virtudes'), tags('flaws','Defectos'), short('temperament','Temperamento'), tags('values','Valores'),
    long('moralLimits','Límites morales'), tags('fears','Miedos'), tags('insecurities','Inseguridades'), tags('desires','Deseos'),
    tags('needs','Necesidades'), tags('likes','Gustos'), tags('dislikes','Disgustos'), tags('hobbies','Pasatiempos'),
    tags('habits','Hábitos'), tags('mannerisms','Manías'), short('humor','Sentido del humor'),
    long('underPressure','Reacción bajo presión'), long('showsAffection','Forma de demostrar afecto'), long('handlesConflict','Reacción al conflicto'),
  ]},
  { key: 'psychology', get title(){return uiText("Psicología narrativa");}, get description(){return uiText("El motor interno de su arco.");}, fields: [
    long('externalGoal','Objetivo externo'), long('internalNeed','Necesidad interna'), long('motivation','Motivación'),
    long('internalConflict','Conflicto interno'), long('externalConflict','Conflicto externo'), long('believedLie','Mentira que cree'),
    long('neededTruth','Verdad que debe comprender'), long('greatestFear','Mayor miedo'), long('greatestDesire','Mayor deseo'),
    long('weakPoint','Punto débil'), long('centralContradiction','Contradicción central'), long('secret','Secreto'),
    long('guilt','Culpa'), long('emotionalWound','Herida emocional'),
  ]},
  { key: 'history', get title(){return uiText("Historia");}, get description(){return uiText("Experiencias que explican quién es hoy.");}, fields: [
    long('childhood','Infancia'), long('family','Familia'), long('education','Educación'), long('previousRelationships','Relaciones anteriores'),
    long('definingMoments','Momentos determinantes'), long('traumas','Traumas'), long('achievements','Logros'), long('failures','Fracasos'),
    long('beforeStory','Situación antes de la historia'), long('incitingIncident','Incidente detonante'),
  ]},
  { key: 'voice', get title(){return uiText("Voz y diálogo");}, get description(){return uiText("Cómo suena cuando habla.");}, fields: [
    long('speechStyle','Forma de hablar'), tags('vocabulary','Vocabulario'), tags('frequentExpressions','Expresiones frecuentes'),
    tags('fillerWords','Muletillas'), short('accent','Acento'), tags('avoidedWords','Palabras que evita'),
    long('toneWithFriends','Tono con amigos'), long('toneWithEnemies','Tono con enemigos'),
    long('representativeQuotes','Frases representativas'), long('dialogueExamples','Ejemplos de diálogo'),
  ]},
  { key: 'skills', get title(){return uiText("Habilidades");}, get description(){return uiText("Capacidades, límites y recursos.");}, fields: [
    tags('commonSkills','Habilidades comunes'), tags('powers','Poderes'), tags('techniques','Técnicas'), tags('weaknesses','Debilidades'),
    tags('limitations','Limitaciones'), long('costs','Costos'), short('mastery','Nivel de dominio'), tags('equipment','Equipamiento'),
    long('combatStyle','Estilo de combate'),
  ]},
];
