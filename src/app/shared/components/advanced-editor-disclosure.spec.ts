import '@angular/compiler';
import { Injector, runInInjectionContext, signal } from '@angular/core';
import { describe, expect, it } from 'vitest';
import { ProjectExperienceService } from '../../core/project-experience.service';
import { AdvancedSectionComponent } from './advanced-section.component';

describe('secondary editor controls', () => {
  it('stays collapsed for an advanced project until explicitly opened without changing the project mode', () => {
    const mode=signal('ADVANCED');
    const injector=Injector.create({providers:[{provide:ProjectExperienceService,useValue:{projectId:()=> 'project',ready:()=>true,mode}}]});
    try {
      const section=runInInjectionContext(injector,()=>new AdvancedSectionComponent());
      Object.assign(section,{initiallyCollapsed:signal(true)});
      expect(section.expanded()).toBe(false);
      section.toggled({target:{open:true}} as unknown as Event);
      expect(section.expanded()).toBe(true);
      section.toggled({target:{open:false}} as unknown as Event);
      expect(section.expanded()).toBe(false);
      expect(mode()).toBe('ADVANCED');
      const ordinarySection=runInInjectionContext(injector,()=>new AdvancedSectionComponent());
      expect(ordinarySection.expanded()).toBe(true);
    } finally {injector.destroy();}
  });
});
