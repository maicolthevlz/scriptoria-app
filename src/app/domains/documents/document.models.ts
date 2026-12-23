export type DocumentType = 'SERIES'|'BOOK'|'PART'|'ARC'|'VOLUME'|'CHAPTER'|'SCENE'|'PAGE'|'PANEL'|'ACT'|'SEQUENCE'|'NOTE';
export type DocumentStatus = 'IDEA'|'PLANNED'|'DRAFT'|'REVISION'|'COMPLETE'|'ARCHIVED'|'TRASHED';
export type WritingStatus = 'NOT_STARTED'|'DRAFT'|'INCOMPLETE'|'NEEDS_WORK'|'IN_REVIEW'|'COMPLETE';
export type StructuredContent = Record<string, unknown>;

export interface NarrativeDocument { id:string;projectId:string;parentId:string|null;documentType:DocumentType;title:string;summary:string|null;contentJson:StructuredContent;plainText:string;status:DocumentStatus;writingStatus:WritingStatus;position:number;wordCount:number;estimatedReadingMinutes:number;metadata:Record<string,unknown>;version:number;createdAt:Date;updatedAt:Date; /** Client-only revision actually read from the durable draft. */ localRevision?:string; }
export interface DocumentVersion { id:string;projectId:string;documentId:string;version:number;title:string;summary:string|null;contentJson:StructuredContent;plainText:string;status:DocumentStatus;writingStatus:WritingStatus;metadata:Record<string,unknown>;wordCount:number;createdAt:Date; }
export interface DocumentEntityLink { id:string;entityId:string;entityName:string;entityType:string;role:string; }
export interface CreateDocumentInput { id?:string;projectId:string;parentId?:string|null;documentType:DocumentType;title:string;summary?:string;metadata?:Record<string,unknown>; }
export interface SaveDocumentInput { projectId:string;documentId:string;expectedVersion:number;title:string;summary:string;contentJson:StructuredContent;plainText:string;writingLocale?:WritingLocale;status:DocumentStatus;writingStatus:WritingStatus;metadata:Record<string,unknown>; /** Client-only base observed by this editor; never a remote overwrite permission. */ observedLocalRevision?:string; }
export interface DocumentPage { items:NarrativeDocument[];page:number;pageSize:number;hasMore:boolean; }

/**
 * Counts words with the browser's Unicode segmenter instead of whitespace.
 * This keeps Japanese, Chinese, Thai and other scripts useful while retaining
 * a deterministic Unicode fallback for older WebViews.
 */
export function countWords(plainText: string, locale = 'es-CO'): number {
  const text = plainText.trim();
  if (!text) return 0;
  const Segmenter = (Intl as typeof Intl & {
    Segmenter?: new (locales?: string | readonly string[], options?: { granularity: 'word' }) => {
      segment(input: string): Iterable<{ segment: string; isWordLike?: boolean }>;
    };
  }).Segmenter;
  if (Segmenter) {
    try {
      let words = 0;
      const segmenter = new Segmenter(locale, { granularity: 'word' });
      // Hard line breaks are Unicode word boundaries. Keep ICU's language
      // rules, but avoid its expensive iteration over a whole long manuscript.
      for (const line of text.split(/[\r\n\u2028\u2029]+/u)) {
        for (const segment of segmenter.segment(line)) {
          if (segment.isWordLike) words++;
        }
      }
      return words;
    } catch {
      // Invalid legacy locale tags should not make editor metrics unavailable.
    }
  }
  const cjk = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/gu;
  const ideographs = text.match(cjk) ?? [];
  const remaining = text.replace(cjk, ' ');
  const alphabeticWords = remaining.match(/[\p{L}\p{M}\p{N}]+(?:['’\-][\p{L}\p{M}\p{N}]+)*/gu) ?? [];
  return ideographs.length + alphabeticWords.length;
}

export function documentMetrics(plainText:string, locale = 'es-CO'):{wordCount:number;estimatedReadingMinutes:number}{const words=countWords(plainText,locale);return{wordCount:words,estimatedReadingMinutes:words?Math.max(1,Math.ceil(words/220)):0};}
export function legacyWritingStatus(status:DocumentStatus):WritingStatus {
  if(status==='COMPLETE')return'COMPLETE';
  if(status==='REVISION')return'IN_REVIEW';
  if(status==='DRAFT')return'DRAFT';
  return'NOT_STARTED';
}
export function documentStatusForWriting(status:WritingStatus):DocumentStatus {
  if(status==='COMPLETE')return'COMPLETE';
  if(status==='IN_REVIEW'||status==='NEEDS_WORK')return'REVISION';
  if(status==='NOT_STARTED')return'IDEA';
  return'DRAFT';
}
export const EMPTY_STRUCTURED_DOCUMENT:StructuredContent={type:'doc',content:[{type:'paragraph'}]};
import type { WritingLocale } from '../../shared/i18n/scriptoria-i18n.models';
