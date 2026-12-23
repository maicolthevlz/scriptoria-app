import { Injectable } from '@angular/core';
import { ProjectRepository } from '../../core/services';
import { EntityRepository } from '../../data/repositories/entity.repository';
import { FieldDefinitionRepository } from '../../data/repositories/field-definition.repository';
import { ProjectModuleDataRepository } from '../../data/repositories/project-module-data.repository';
import { ProjectWorkspaceStateService } from '../../shared/layout/project-workspace-state.service';
import { FieldType } from '../entities/entity.models';
import {
  MODULE_TEMPLATE_BY_KEY,
  ModuleCardSize,
  ModuleTemplateDefinition,
  ModuleTemplateField,
  ModuleTemplateKey,
  ModuleViewMode,
  getModuleTemplate,
  moduleTemplateSeed,
  moduleTemplateUsesDynamicEntities,
  ModuleCategory,
  moduleCategory,
} from './module-template.catalog';
import {
  PROJECT_TEMPLATES,
  ProjectTemplateDefinition,
  ProjectTemplateKey,
  defaultProjectTemplateForType,
  getProjectTemplate,
  missingProjectTemplateModules,
} from './project-template.catalog';
import { Project, ProjectModule } from '../../shared/models';
import { resolveEditorExperience } from '../writing-engine/editor-experience.models';

export interface CustomModuleFieldDraft {
  label: string;
  fieldType: FieldType;
  description?: string;
  placeholder?: string;
  required?: boolean;
  options?: readonly string[];
  validation?: Readonly<Record<string, unknown>>;
  visible?: boolean;
}

export interface CustomModuleDraft {
  name: string;
  singularName: string;
  description: string;
  icon: string;
  color: string;
  viewMode: ModuleViewMode;
  cardSize: ModuleCardSize;
  fields: readonly CustomModuleFieldDraft[];
  templateKey?: ModuleTemplateKey;
  category?: ModuleCategory;
}

@Injectable({ providedIn: 'root' })
export class ProjectModuleService {
  constructor(
    private readonly projects: ProjectRepository,
    private readonly entities: EntityRepository,
    private readonly fields: FieldDefinitionRepository,
    private readonly moduleData: ProjectModuleDataRepository,
    private readonly workspaceState: ProjectWorkspaceStateService,
  ) {}

  async addFromLibrary(projectId: string, templateKey: ModuleTemplateKey): Promise<ProjectModule> {
    const template = getModuleTemplate(templateKey);
    if (template.engine === 'CUSTOM_ENTITY' || templateKey === 'CUSTOM_EMPTY') {
      throw new Error('El módulo personalizado necesita un nombre antes de crearse.');
    }
    const workspace = await this.projects.get(projectId);
    if (workspace.modules.some(module => module.key === template.key || module.templateKey === template.key)) {
      throw new Error(`El módulo ${template.name} ya forma parte del proyecto.`);
    }

    if (template.engine === 'NOTE') {
      return this.createFromEditableTemplate(projectId, templateKey);
    }

    let entityTypeId: string | null = null;
    if (template.engine === 'ENTITY' && template.entityTypeKey) {
      const entityType = await this.entities.ensureSystemType(projectId, template.entityTypeKey);
      entityTypeId = entityType.id;
      await this.ensureTemplateFields(entityType.id, template.initialFields);
    }
    const seed = moduleTemplateSeed(templateKey, 0);
    const id = await this.moduleData.appendModule(projectId, { ...seed, entity_type_id: entityTypeId });
    this.workspaceState.notifyModulesChanged();
    const refreshed = await this.projects.get(projectId, {fresh:true});
    const created = refreshed.modules.find(module => module.id === id);
    if (!created) throw new Error('El módulo se creó, pero no pudo volver a cargarse.');
    return created;
  }

  async createCustom(projectId: string, draft: CustomModuleDraft): Promise<ProjectModule> {
    const fields = draft.fields.map((field, position) => this.fieldPayload(field, position));
    const moduleKey = this.uniqueKey(draft.name);
    const id = await this.moduleData.createCustomModule(projectId,
      {
        module_key: moduleKey,
        type_key: `CUSTOM_${moduleKey}`,
        display_name: draft.name.trim(),
        singular_name: draft.singularName.trim(),
        description: draft.description.trim() || null,
        icon: draft.icon,
        color: draft.color,
        view_mode: draft.viewMode,
        card_size: draft.cardSize,
        template_key: draft.templateKey ?? 'CUSTOM_EMPTY',
        config: {
          engine: 'CUSTOM_ENTITY',
          sourceTemplateKey: draft.templateKey ?? null,
          category: draft.category ?? moduleCategory(draft.templateKey ?? 'CUSTOM_EMPTY'),
          narrativeIntegration: 'UNINTEGRATED',
        },
      }, fields);
    this.workspaceState.notifyModulesChanged();
    const workspace = await this.projects.get(projectId);
    const created = workspace.modules.find(module => module.id === id) ?? workspace.modules.find(module => module.key === moduleKey);
    if (!created) throw new Error('El módulo se creó, pero no pudo volver a cargarse.');
    return created;
  }

  async createFromEditableTemplate(projectId: string, templateKey: ModuleTemplateKey): Promise<ProjectModule> {
    const template = getModuleTemplate(templateKey);
    return this.createCustom(projectId, {
      name: template.name,
      singularName: template.singularName,
      description: template.description,
      icon: template.icon,
      color: template.color,
      viewMode: template.recommendedView,
      cardSize: template.recommendedCardSize,
      templateKey,
      category: template.category ?? moduleCategory(templateKey),
      fields: template.initialFields.map(field => ({
        label: field.label,
        fieldType: field.fieldType,
        description: field.description,
        placeholder: field.placeholder,
        required: field.required,
        options: field.options,
        validation: field.validation,
      })),
    });
  }

  /**
   * Repairs legacy project-template modules that predate their dynamic entity binding.
   * This is intentionally idempotent: modules with an existing entity type are never rewritten.
   */
  async ensureRuntimeModules(
    projectId: string,
    modules: readonly ProjectModule[],
  ): Promise<ProjectModule[]> {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return [...modules];
    const pending = modules.filter(module => {
      if (module.entityTypeId) return false;
      const template = this.templateForModule(module);
      return Boolean(template && moduleTemplateUsesDynamicEntities(template));
    });
    if (!pending.length) return [...modules];

    let changed = false;
    const needsNoteTypes = pending.some(module => this.templateForModule(module)?.engine === 'NOTE');
    let enabledTypes = needsNoteTypes ? await this.entities.listTypes(projectId) : [];

    for (const module of pending) {
      const template = this.templateForModule(module);
      if (!template || !moduleTemplateUsesDynamicEntities(template)) continue;

      if (template.engine === 'ENTITY' && template.entityTypeKey) {
        const entityType = await this.entities.ensureSystemType(projectId, template.entityTypeKey);
        await this.ensureTemplateFields(entityType.id, template.initialFields);
        await this.bindEntityType(projectId, module, entityType.id, {
          ...module.config,
          engine: template.engine,
          entityTypeKey: template.entityTypeKey,
        });
        changed = true;
        continue;
      }

      if (template.engine !== 'NOTE') continue;
      if (module.isCustom && module.config['sharedContent'] !== true) continue;

      const typeKey = `MODULE_${template.key}`;
      let entityType = enabledTypes.find(type => type.typeKey === typeKey);
      if (!entityType) {
        try {
          entityType = await this.entities.createType({
            projectId,
            typeKey,
            displayName: template.name,
            singularName: template.singularName,
            description: template.description,
            icon: template.icon,
            colorToken: template.color,
            config: { engine: 'CUSTOM_ENTITY', sourceTemplateKey: template.key },
          });
          enabledTypes = [...enabledTypes, entityType];
        } catch (error) {
          enabledTypes = await this.entities.listTypes(projectId);
          entityType = enabledTypes.find(type => type.typeKey === typeKey);
          if (!entityType) throw error;
        }
      }

      await this.ensureTemplateFields(entityType.id, template.initialFields);
      await this.bindEntityType(projectId, module, entityType.id, {
        ...module.config,
        engine: 'CUSTOM_ENTITY',
        sourceEngine: template.engine,
        sourceTemplateKey: template.key,
      });
      changed = true;
    }

    if (!changed) return [...modules];
    this.workspaceState.notifyModulesChanged();
    return (await this.projects.get(projectId)).modules;
  }

  async duplicate(projectId: string, module: ProjectModule): Promise<ProjectModule> {
    let template = this.templateForModule(module);
    if (!module.entityTypeId && template && template.engine !== 'CUSTOM_ENTITY') {
      return this.duplicateSpecializedView(projectId, module);
    }
    let initialFields: readonly (ModuleTemplateField & {visible?:boolean})[] = template?.initialFields ?? [];
    let singularName = template?.singularName ?? 'Elemento';
    if (module.entityTypeId) {
      singularName = await this.moduleData.getEntityTypeSingularName(projectId, module.entityTypeId) ?? singularName;
      const definitions = await this.fields.list({entityTypeId:module.entityTypeId,includeHidden:true});
      initialFields = definitions.map(field => ({
        key: field.fieldKey,
        label: field.label,
        fieldType: field.fieldType,
        description: field.description ?? undefined,
        placeholder: field.placeholder ?? undefined,
        required: field.isRequired,
        options: field.options.map(value=>String(value)),
        validation: field.validation,
        visible: field.isVisible,
      }));
    }
    template ??= getModuleTemplate('CUSTOM_EMPTY');
    return this.createCustom(projectId, {
      name: `Copia de ${module.name}`.slice(0,80),
      singularName,
      description: module.description ?? template.description,
      icon: module.icon,
      color: module.color,
      viewMode: module.viewMode,
      cardSize: module.cardSize,
      category: module.config['category'] as ModuleCategory | undefined,
      templateKey: module.templateKey && module.templateKey in MODULE_TEMPLATE_BY_KEY ? module.templateKey as ModuleTemplateKey : undefined,
      fields: initialFields.map(field=>({label:field.label,fieldType:field.fieldType,description:field.description,placeholder:field.placeholder,required:field.required,options:field.options,validation:field.validation,visible:field.visible})),
    });
  }

  async applyTemplate(project: Project, modules: readonly ProjectModule[], templateKey: ProjectTemplateKey): Promise<ProjectModule[]> {
    const template = getProjectTemplate(templateKey);
    // The existing RPC changes template_id. Pin legacy format/editor first.
    if (!project.formatKey || !project.editorExperience) {
      await this.projects.update(project.id, {
        formatKey: project.formatKey ?? (this.asTemplateKey(project.templateId) ?? defaultProjectTemplateForType(project.projectType).key),
        editorExperience: resolveEditorExperience(project).key,
      });
    }
    const nextPosition = modules.reduce((max, module) => Math.max(max, module.position), -1) + 1;
    const moduleIdentities = modules.flatMap(module => [
      module.key,
      ...(module.templateKey ? [module.templateKey] : []),
    ]);
    const seeds = missingProjectTemplateModules(templateKey, moduleIdentities, nextPosition);
    if (seeds.length) {
      await this.moduleData.applyProjectTemplate(project.id, template.key, seeds);
      this.workspaceState.notifyModulesChanged();
    } else {
      await this.projects.update(project.id, {templateId:template.key});
    }
    const currentModules = (await this.projects.get(project.id)).modules;
    await this.ensureRuntimeModules(project.id, currentModules);
    await this.persistTemplateConfig(project.id, template);
    // Recommendations do not change the format or override the chosen editor.
    const refreshed = (await this.projects.get(project.id)).modules;
    return refreshed;
  }

  async restoreDefault(project: Project, modules: readonly ProjectModule[]): Promise<ProjectModule[]> {
    const requested = this.asTemplateKey(project.formatKey ?? project.templateId) ?? defaultProjectTemplateForType(project.projectType).key;
    let current = await this.applyTemplate(project, modules, requested);
    const template = getProjectTemplate(requested);
    const ordered: ProjectModule[] = [];
    for (const definition of template.modules) {
      const key = (definition.overrides?.module_key ?? definition.key).toUpperCase();
      const module = current.find(item => item.key === key)
        ?? current.find(item => item.templateKey === definition.key);
      if (!module) continue;
      const seed = moduleTemplateSeed(definition.key,ordered.length,definition.overrides);
      const updated = await this.projects.updateModule(project.id,module.id,{
        name:seed.display_name,description:seed.description,icon:seed.icon,color:seed.color,
        viewMode:seed.view_mode,cardSize:seed.card_size,isHidden:false,isFavorite:false,
      });
      ordered.push(updated);
    }
    ordered.push(...current.filter(item => !ordered.some(orderedModule => orderedModule.id === item.id)));
    current=await this.projects.reorderModules(project.id,ordered.map(module=>module.id));
    this.workspaceState.notifyModulesChanged();
    return current;
  }

  async deleteCustom(projectId:string,moduleId:string):Promise<void>{
    const workspace=await this.projects.get(projectId);
    const module=workspace.modules.find(item=>item.id===moduleId);
    const media=module?.entityTypeId?await this.mediaForEntityType(projectId,module.entityTypeId):[];
    await this.moduleData.deleteCustomModule(projectId, moduleId);
    if(media.length){
      const warnings = await this.moduleData.cleanupModuleMedia(projectId, media);
      for (const warning of warnings) console.warn('El módulo fue eliminado, pero quedó una limpieza de medios pendiente.', warning);
    }
    this.workspaceState.notifyModulesChanged();
  }

  private async persistTemplateConfig(projectId:string,template:ProjectTemplateDefinition):Promise<void>{
    await this.moduleData.updateTemplateConfig(projectId, {
      recommendedFields: template.recommendedFields,
      terminology: template.terminology,
      initialFlow: template.initialFlow,
    });
  }

  private async ensureTemplateFields(entityTypeId:string,definitions:readonly ModuleTemplateField[]):Promise<void>{
    if(!definitions.length)return;
    const existing=await this.fields.list({entityTypeId,includeHidden:true});
    const keys=new Set(existing.map(field=>field.fieldKey));
    let position=existing.reduce((max,field)=>Math.max(max,field.position),-1)+1;
    for(const field of definitions){
      if(keys.has(field.key))continue;
      await this.fields.create({entityTypeId,sectionKey:'PROFILE',fieldKey:field.key,label:field.label,description:field.description,fieldType:field.fieldType,placeholder:field.placeholder,isRequired:field.required??false,isSystem:false,isVisible:true,position,options:[...(field.options??[])],validation:{...(field.validation??{})}});
      keys.add(field.key);position++;
    }
  }

  private async bindEntityType(
    projectId: string,
    module: ProjectModule,
    entityTypeId: string,
    config: Record<string, unknown>,
  ): Promise<void> {
    await this.moduleData.bindEntityType(projectId, module.id, entityTypeId, config);
  }

  private templateForModule(module: ProjectModule): ModuleTemplateDefinition | undefined {
    const identities = [module.templateKey, module.key]
      .filter((value): value is string => Boolean(value))
      .map(value => value.toUpperCase());
    const key = identities.find(value => value in MODULE_TEMPLATE_BY_KEY) as ModuleTemplateKey | undefined;
    return key ? MODULE_TEMPLATE_BY_KEY[key] : undefined;
  }

  private fieldPayload(field:CustomModuleFieldDraft,position:number):Record<string,unknown>{
    return{section_key:'CUSTOM',field_key:`FIELD_${position+1}`,label:field.label.trim(),description:field.description?.trim()||null,field_type:field.fieldType,placeholder:field.placeholder?.trim()||null,is_required:field.required??false,is_visible:field.visible??true,position,options:[...(field.options??[])],validation:{...(field.validation??{})}};
  }
  private async duplicateSpecializedView(projectId:string,module:ProjectModule):Promise<ProjectModule>{
    const id = await this.moduleData.appendModule(projectId, {
      module_key:this.uniqueKey(`${module.key}_COPY`),display_name:`Copia de ${module.name}`.slice(0,80),
      description:module.description,icon:module.icon,color:module.color,template_key:module.templateKey,
      entity_type_id:null,view_mode:module.viewMode,card_size:module.cardSize,is_hidden:false,is_favorite:false,
      is_custom:true,is_enabled:true,config:{...module.config,duplicateOf:module.id,sharedContent:true},
    });
    this.workspaceState.notifyModulesChanged();
    const refreshed=await this.projects.get(projectId);
    const created=refreshed.modules.find(item=>item.id===id);
    if(!created)throw new Error('La copia del módulo no pudo volver a cargarse.');
    return created;
  }
  private async mediaForEntityType(projectId:string,entityTypeId:string){return this.moduleData.listMediaForEntityType(projectId,entityTypeId);}
  private uniqueKey(name:string):string{const normalized=name.normalize('NFD').replace(/[\u0300-\u036f]/gu,'').toUpperCase().replace(/[^A-Z0-9]+/gu,'_').replace(/^_+|_+$/gu,'').slice(0,36)||'MODULE';return`${normalized}_${crypto.randomUUID().slice(0,8).toUpperCase()}`;}
  private asTemplateKey(value:string|null):ProjectTemplateKey|null{return value && PROJECT_TEMPLATES.some(template => template.key === value) ? value as ProjectTemplateKey : null;}
}
