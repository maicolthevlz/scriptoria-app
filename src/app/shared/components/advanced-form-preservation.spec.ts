import '@angular/compiler';
import { Injector, SimpleChange, runInInjectionContext, signal } from '@angular/core';
import { describe, expect, it, vi } from 'vitest';
import { ProjectExperienceService } from '../../core/project-experience.service';
import { CollapsibleCharacterSectionComponent } from './collapsible-character-section.component';
import { CHARACTER_PROFILE_SECTIONS } from '../../domains/characters/character-profile.catalog';
import { ExperienceSwitchComponent } from './experience-switch.component';
import { FormBuilder } from '@angular/forms';
import { WorldbuildingDetailPage } from '../../domains/worldbuilding/worldbuilding-detail.page';
import { NarrativeEntity } from '../../domains/entities/entity.models';

vi.mock('@ionic/angular/standalone', () => ({ IonContent: class {}, IonSpinner: class {} }));

describe('P0: changing disclosure preserves the actual character form', () => {
  it('edits a simple power field without writing nulls or reserializing advanced arrays', async () => {
    const callbacks: (() => void)[] = [];
    const details = { effects: 'Escuchar recuerdos', cost: 'Un recuerdo propio', limits: 'Agua quieta',
      users: ['Ana, la mayor', 'Zoé'], rules: 'Solo recuerdos presenciados', extension: { preserve: ['all'] } };
    const entity = { id: 'power', projectId: 'project', entityTypeId: 'power-type', typeKey: 'POWER', name: 'El agua',
      aliases: [], slug: null, subtitle: null, summary: null, status: 'ACTIVE', coverMediaId: null, sortOrder: 0,
      data: { details }, isFavorite: false, isArchived: false, createdAt: new Date(), updatedAt: new Date() } as NarrativeEntity;
    const patchData = vi.fn(async (_project: string, _id: string, patch: Record<string, unknown>) => ({ ...entity, data: { ...entity.data, ...patch } }));
    type Args = ConstructorParameters<typeof WorldbuildingDetailPage>;
    const component = new WorldbuildingDetailPage(
      { snapshot: { paramMap: { get: (key: string) => key === 'projectId' ? 'project' : 'power' } } } as unknown as Args[0],
      new FormBuilder(), { onDestroy: (callback: () => void) => { callbacks.push(callback); return () => undefined; } } as Args[2],
      { get: async () => entity, patchData } as unknown as Args[3], {} as Args[4], {} as Args[5],
      { refreshActivePage: () => undefined } as unknown as Args[6],
    );
    try {
      await component.ngOnInit();
      component.detailsForm.controls['effects'].setValue('Escuchar y reconocer recuerdos');
      await component.saveDetails();
      expect(patchData).toHaveBeenCalledWith('project', 'power', { details: { ...details, effects: 'Escuchar y reconocer recuerdos' } }, { typeKey: 'POWER' });
      expect(component.entity()?.data['details']).toEqual({ ...details, effects: 'Escuchar y reconocer recuerdos' });
    } finally { callbacks.forEach(callback => callback()); }
  });
  it('restores the confirmed native select value if persistence fails', async () => {
    const change = vi.fn(async () => undefined);
    const injector = Injector.create({ providers: [{ provide: ProjectExperienceService, useValue: { mode: () => 'SIMPLE', change } }] });
    const component = runInInjectionContext(injector, () => new ExperienceSwitchComponent());
    const select = { value: 'ADVANCED', isConnected: true };
    await component.change({ target: select } as unknown as Event);
    expect(change).toHaveBeenCalledWith('ADVANCED');
    expect(select.value).toBe('SIMPLE');
    injector.destroy();
  });
  it('keeps advanced unsaved fields, unknown data and arrays when editing a basic field', () => {
    const advanced = signal(true);
    const injector = Injector.create({ providers: [{ provide: ProjectExperienceService, useValue: { advanced } }] });
    const component = runInInjectionContext(injector, () => new CollapsibleCharacterSectionComponent());
    component.section = CHARACTER_PROFILE_SECTIONS.find(s => s.key === 'personality')!;
    component.values = { temperament: 'Serena', virtues: ['Paciente, incluso al perder', 'Leal'], moralLimits: 'No traicionar', extension: { keep: true } };
    component.ngOnChanges({ section: new SimpleChange(null, component.section, true) });
    const originalForm = component.form;
    component.form.controls['moralLimits'].setValue('Una promesa sin guardar');
    advanced.set(false);
    component.form.controls['temperament'].setValue('Decidida');
    const saved = vi.fn();
    component.saveSection.subscribe(saved);
    component.submit();
    advanced.set(true);
    expect(component.form).toBe(originalForm);
    expect(component.form.controls['moralLimits'].value).toBe('Una promesa sin guardar');
    expect(saved).toHaveBeenCalledWith(expect.objectContaining({ temperament: 'Decidida', virtues: ['Paciente, incluso al perder', 'Leal'], moralLimits: 'Una promesa sin guardar', extension: { keep: true } }));
    component.ngOnDestroy();
    injector.destroy();
  });
});
