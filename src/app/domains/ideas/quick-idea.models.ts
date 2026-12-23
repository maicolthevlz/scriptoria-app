export type QuickIdeaType='GENERAL'|'CHARACTER'|'SCENE'|'DIALOGUE'|'PLACE'|'OBJECT'|'POWER'|'QUESTION'|'PLOT'|'VISUAL'|'REMINDER';
export type QuickIdeaStatus='UNCLASSIFIED'|'ORGANIZED'|'CONVERTED'|'ARCHIVED'|'TRASHED';
export interface QuickIdea{id:string;projectId:string;title:string|null;content:string;ideaType:QuickIdeaType;status:QuickIdeaStatus;mediaAssetId:string|null;mediaUrl:string|null;convertedEntityId:string|null;convertedDocumentId:string|null;convertedEventId:string|null;createdAt:Date;updatedAt:Date;}
export interface CreateQuickIdeaInput{projectId:string;title?:string;content:string;ideaType:QuickIdeaType;}
export interface QuickIdeaPage{items:QuickIdea[];page:number;pageSize:number;hasMore:boolean;}
