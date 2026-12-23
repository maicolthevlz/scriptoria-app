import { Injectable } from '@angular/core';
import { uiText } from '../../shared/i18n/ui-locale';
import { AppearanceRepository } from '../../data/repositories/appearance.repository';
import { FieldDefinitionRepository } from '../../data/repositories/field-definition.repository';
import { MediaRepository } from '../../data/repositories/media.repository';
import { RelationRepository } from '../../data/repositories/relation.repository';
import { CharacterAppearance } from '../appearances/appearance.models';
import { FieldDefinition, NarrativeEntity } from '../entities/entity.models';
import { MediaAssetWithUrl } from '../media/media.models';
import { EntityRelation } from '../relations/relation.models';
import { CHARACTER_PROFILE_SECTIONS } from './character-profile.catalog';

export interface CharacterExportBundle {
  format: 'scriptoria-character';
  version: 1;
  exportedAt: string;
  character: Record<string, unknown>;
  customFieldDefinitions: FieldDefinition[];
  media: Record<string, unknown>[];
  relations: EntityRelation[];
  appearances: CharacterAppearance[];
}

export function characterExportFileBase(name: string): string {
  return name.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80) || 'personaje';
}

export function characterRecord(entity: NarrativeEntity): Record<string, unknown> {
  return {
    id: entity.id, projectId: entity.projectId, type: entity.typeKey, name: entity.name, role: entity.subtitle,
    summary: entity.summary, status: entity.status, isFavorite: entity.isFavorite, coverMediaId: entity.coverMediaId,
    profile: entity.data, createdAt: entity.createdAt.toISOString(), updatedAt: entity.updatedAt.toISOString(),
  };
}

@Injectable({ providedIn: 'root' })
export class CharacterExportService {
  constructor(
    private readonly mediaRepository: MediaRepository,
    private readonly relationRepository: RelationRepository,
    private readonly appearanceRepository: AppearanceRepository,
    private readonly fieldRepository: FieldDefinitionRepository,
  ) {}

  async downloadJson(entity: NarrativeEntity): Promise<void> {
    const bundle = await this.bundle(entity);
    this.downloadBlob(new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json;charset=utf-8' }), `${characterExportFileBase(entity.name)}.json`);
  }

  async downloadPdf(entity: NarrativeEntity): Promise<void> {
    const bundle = await this.bundle(entity);
    const { jsPDF } = await import('jspdf');
    const document = new jsPDF({ unit: 'mm', format: 'a4' });
    const margin = 18; const width = 210 - margin * 2; let y = 20;
    const ensureSpace = (height: number) => { if (y + height > 280) { document.addPage(); y = 20; } };
    const title = (value: string, level: 1 | 2 = 2) => { ensureSpace(level === 1 ? 18 : 12); document.setFont('helvetica', 'bold'); document.setFontSize(level === 1 ? 22 : 14); document.text(value, margin, y); y += level === 1 ? 10 : 7; };
    const paragraph = (label: string, value: unknown) => {
      const text = this.display(value); if (!text) return; ensureSpace(12); document.setFont('helvetica', 'bold'); document.setFontSize(9); document.text(label, margin, y); y += 4;
      document.setFont('helvetica', 'normal'); document.setFontSize(10); const lines = document.splitTextToSize(text, width) as string[]; for (const line of lines) { ensureSpace(5); document.text(line, margin, y); y += 4.6; } y += 2;
    };

    title(entity.name, 1); paragraph(uiText('Rol'), entity.subtitle); paragraph(uiText('Descripción'), entity.summary);
    for (const section of CHARACTER_PROFILE_SECTIONS) {
      const values = this.objectValue(entity.data[section.key]); const visible = section.fields.filter(field => this.display(values[field.key])); if (!visible.length) continue;
      title(section.title); for (const field of visible) paragraph(field.label, values[field.key]);
    }
    const customValues = this.objectValue(entity.data['customFields']);
    const customFields = bundle.customFieldDefinitions.filter(field => field.isVisible && this.display(customValues[field.fieldKey]));
    if (customFields.length) { title(uiText('Campos personalizados')); for (const field of customFields) paragraph(field.label, customValues[field.fieldKey]); }
    if (bundle.relations.length) {
      title(uiText('Relaciones'));
      for (const relation of bundle.relations) {
        const other = relation.sourceEntityId === entity.id ? relation.targetName : relation.sourceName;
        const from = relation.sourceEntityId === entity.id ? relation.sourceLabel : relation.targetLabel;
        const toward = relation.sourceEntityId === entity.id ? relation.targetLabel : relation.sourceLabel;
        paragraph(`${other} · ${relation.relationType}`, `${entity.name} → ${from || uiText('Sin definir')}\n${other} → ${toward || uiText('Sin definir')}${relation.description ? `\n${relation.description}` : ''}`);
      }
    }
    if (bundle.appearances.length) { title(uiText('Apariciones')); for (const item of bundle.appearances) paragraph(`${item.targetType} · ${item.title}`, item.role); }
    document.setProperties({ title: entity.name, subject: uiText('Ficha de personaje exportada desde Scriptoria'), creator: 'Scriptoria' });
    document.save(`${characterExportFileBase(entity.name)}.pdf`);
  }

  private async bundle(entity: NarrativeEntity): Promise<CharacterExportBundle> {
    const [media, relations, appearances, customFieldDefinitions] = await Promise.all([
      this.mediaRepository.list({ projectId: entity.projectId, entityId: entity.id }),
      this.relationRepository.listForEntity(entity.projectId, entity.id),
      this.appearanceRepository.listForEntity(entity.projectId, entity.id),
      this.fieldRepository.list({ entityTypeId: entity.entityTypeId, includeHidden: true }),
    ]);
    return {
      format: 'scriptoria-character', version: 1, exportedAt: new Date().toISOString(), character: characterRecord(entity), customFieldDefinitions,
      media: media.map(asset => this.exportableMedia(asset)), relations, appearances,
    };
  }

  private exportableMedia(asset: MediaAssetWithUrl): Record<string, unknown> {
    return {
      id: asset.id, category: asset.category, title: asset.title, description: asset.description, altText: asset.altText,
      artistName: asset.artistName, sourceUrl: asset.sourceUrl, copyrightNote: asset.copyrightNote, storyDate: asset.storyDate,
      tags: asset.tags, mimeType: asset.mimeType, sizeBytes: asset.sizeBytes, width: asset.width, height: asset.height,
      storagePath: asset.storagePath, sortOrder: asset.sortOrder, createdAt: asset.createdAt.toISOString(), updatedAt: asset.updatedAt.toISOString(),
    };
  }

  private downloadBlob(blob: Blob, fileName: string): void { const url = URL.createObjectURL(blob); const anchor = document.createElement('a'); anchor.href = url; anchor.download = fileName; anchor.click(); setTimeout(() => URL.revokeObjectURL(url), 1000); }
  private objectValue(value: unknown): Record<string, unknown> { return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {}; }
  private display(value: unknown): string { if (value === null || value === undefined || value === '') return ''; if (Array.isArray(value)) return value.join(', '); if (typeof value === 'object') return JSON.stringify(value); return String(value); }
}
