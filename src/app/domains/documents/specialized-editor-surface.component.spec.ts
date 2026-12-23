import { describe, expect, it } from 'vitest';

import '@angular/compiler';

import { EDITOR_EXPERIENCE_REGISTRY } from '../writing-engine/editor-experience.models';
import { SpecializedEditorSurfaceComponent } from './specialized-editor-surface.component';
import { EDITOR_MARKS } from './specialized-editor-icon.component';

describe('SpecializedEditorSurfaceComponent', () => {
  it('reacts to live text updates rather than keeping an old cached verse count',()=>{
    const surface=new SpecializedEditorSurfaceComponent();surface.experience=EDITOR_EXPERIENCE_REGISTRY.POETRY;
    surface.plainText='Uno';expect(surface.verseCount()).toBe(1);
    surface.plainText='Uno\nDos\nTres';expect(surface.verseCount()).toBe(3);
    surface.plainText='';expect(surface.verseCount()).toBe(0);
  });
  it('changes identity and toolsets from lyrics to novel without carrying the song controls',()=>{
    const surface=new SpecializedEditorSurfaceComponent();surface.experience=EDITOR_EXPERIENCE_REGISTRY.LYRICS;surface.ngOnChanges();
    expect(surface.labels().kicker).toBe('Editor de canción');
    surface.experience=EDITOR_EXPERIENCE_REGISTRY.NOVEL;surface.ngOnChanges();
    expect(surface.labels().kicker).toBe('Editor de novela');expect(surface.tools().map(t=>t.label)).not.toContain('Coro');
  });
  it('provides a distinct vector mark for every registered editor',()=>{
    const keys=Object.keys(EDITOR_EXPERIENCE_REGISTRY) as (keyof typeof EDITOR_MARKS)[];
    expect(new Set(keys.map(k=>EDITOR_MARKS[k])).size).toBe(keys.length);
    for(const key of keys)expect(EDITOR_MARKS[key]).toMatch(/^M.+/);
  });
  it('does not invent timestamps for new audio cues after the first start cue',()=>{
    const surface=new SpecializedEditorSurfaceComponent();expect(surface.audioTimestamp(0)).toBe('00:00');expect(surface.audioTimestamp(4)).toBe('');
  });
  it('uses document content for vertical webtoon panels instead of seeded copy', () => {
    const surface = new SpecializedEditorSurfaceComponent();
    surface.experience = EDITOR_EXPERIENCE_REGISTRY.WEBTOON;
    surface.plainText = 'Primer panel real\nSegundo panel real';
    surface.ngOnChanges();

    expect(surface.sequenceLines()).toEqual(['Primer panel real', 'Segundo panel real']);
    expect(surface.metricPrimary()).toBe('2 paneles');
    expect(surface.labels().kicker).toBe('Editor de webtoon');
  });

  it('classifies screenplay lines into semantic preview blocks', () => {
    const surface = new SpecializedEditorSurfaceComponent();
    surface.experience = EDITOR_EXPERIENCE_REGISTRY.SCREENPLAY;
    surface.plainText = 'INT. CASA - NOCHE\nMARA\n(en voz baja)\nNo puedo seguir.\nCORTE A:';
    surface.ngOnChanges();

    expect(surface.scriptBlocks().map(block => block.kind)).toEqual([
      'heading', 'character', 'parenthetical', 'dialogue', 'transition',
    ]);
  });

  it('measures poetry in verses and stanzas', () => {
    const surface = new SpecializedEditorSurfaceComponent();
    surface.experience = EDITOR_EXPERIENCE_REGISTRY.POETRY;
    surface.plainText = 'Una línea\nOtra línea\n\nUna última línea';
    surface.ngOnChanges();

    expect(surface.metricPrimary()).toBe('3 versos');
    expect(surface.stanzaCount()).toBe(2);
  });

  it('inserts a screenplay block through the real editor integration', () => {
    const surface = new SpecializedEditorSurfaceComponent();
    surface.experience = EDITOR_EXPERIENCE_REGISTRY.SCREENPLAY;
    surface.ngOnChanges();
    let inserted = '';
    surface.insertRequested.subscribe(value => { inserted = value; });

    surface.selectTool({ label: 'Diálogo', detail: '' });

    expect(inserted).toBe('\nPERSONAJE\n\n');
    expect(surface.activeTool()).toBe('Diálogo');
  });

  it('persists a webtoon panel choice and routes Musa to a format action', () => {
    const surface = new SpecializedEditorSurfaceComponent();
    surface.experience = EDITOR_EXPERIENCE_REGISTRY.WEBTOON;
    surface.plainText = 'Uno\nDos';
    surface.ngOnChanges();
    let action = '';
    surface.assistantRequested.subscribe(value => { action = value; });

    surface.selectPanel(1);
    surface.requestAssistant();

    expect(surface.formatState().selectedPanel).toBe(1);
    expect(action).toBe('IDEAS');
  });

  it('creates and reorders persistent webtoon panels', () => {
    const surface = new SpecializedEditorSurfaceComponent();
    surface.experience = EDITOR_EXPERIENCE_REGISTRY.WEBTOON;
    surface.ngOnChanges();

    surface.selectTool(surface.tools().find(tool => tool.label === 'Panel')!);
    surface.selectTool(surface.tools().find(tool => tool.label === 'Cliffhanger')!);
    surface.moveSequenceItem(1, -1);

    expect(surface.webtoonPanels().map(panel => panel.kind)).toEqual(['CLIFFHANGER', 'PANEL']);
    expect(surface.formatState().nextSequence).toBe(3);
  });

  it('builds an editable podcast cue sheet instead of inserting dead labels', () => {
    const surface = new SpecializedEditorSurfaceComponent();
    surface.experience = EDITOR_EXPERIENCE_REGISTRY.AUDIO_FICTION;
    surface.ngOnChanges();
    let inserted = '';
    surface.insertRequested.subscribe(value => { inserted = value; });

    surface.selectTool(surface.tools().find(tool => tool.label === 'Cue de audio')!);
    surface.selectTool(surface.tools().find(tool => tool.label === 'Efecto de sonido')!);

    expect(surface.audioCues().map(cue => cue.kind)).toEqual(['AUDIO_CUE', 'SFX']);
    expect(surface.audioCues()[0].timing).toBe('00:00');
    expect(inserted).toBe('');
  });

  it('exposes the required specialized control set for every acceptance editor', () => {
    const cases = [
      ['NOVEL', 'POV'],
      ['MANGA', 'SFX'],
      ['WEBTOON', 'Cliffhanger'],
      ['COMIC', 'Cartela'],
      ['SCREENPLAY', 'Paréntesis'],
      ['STAGE_PLAY', 'Parlamento'],
      ['AUDIO_FICTION', 'Cue de audio'],
      ['NON_FICTION', 'Referencia'],
      ['MEMOIR', 'Etapa'],
      ['LYRICS', 'Coro'],
    ] as const;

    for (const [key, requiredTool] of cases) {
      const surface = new SpecializedEditorSurfaceComponent();
      surface.experience = EDITOR_EXPERIENCE_REGISTRY[key];
      surface.ngOnChanges();
      expect(surface.labels().kicker).not.toBe('');
      expect(surface.tools().some(tool => `${tool.label} ${tool.detail}`.includes(requiredTool))).toBe(true);
    }
  });

  it('keeps poetry separate from lyric song controls', () => {
    const poetry = new SpecializedEditorSurfaceComponent();
    poetry.experience = EDITOR_EXPERIENCE_REGISTRY.POETRY;
    poetry.ngOnChanges();

    const lyrics = new SpecializedEditorSurfaceComponent();
    lyrics.experience = EDITOR_EXPERIENCE_REGISTRY.LYRICS;
    lyrics.ngOnChanges();

    expect(poetry.tools().map(tool => tool.label)).not.toContain('Coro');
    expect(lyrics.tools().map(tool => tool.label)).toContain('Coro');
  });

  it('exposes complete production toolsets for screenplay, theatre, podcast and research', () => {
    const expected = {
      SCREENPLAY: ['Encabezado', 'Acción', 'Personaje', 'Paréntesis', 'Diálogo', 'Transición', 'Nota'],
      STAGE_PLAY: ['Acto', 'Escena', 'Parlamento', 'Acotación', 'Personaje'],
      AUDIO_FICTION: ['Cue de audio', 'Música', 'Efecto de sonido', 'Nota de producción', 'Transición'],
      NON_FICTION: ['Referencia', 'Cita', 'Nota', 'Idea'],
      LYRICS: ['Verso', 'Coro', 'Puente', 'Estrofa'],
    } as const;

    for (const [key, labels] of Object.entries(expected)) {
      const surface = new SpecializedEditorSurfaceComponent();
      surface.experience = EDITOR_EXPERIENCE_REGISTRY[key as keyof typeof expected];
      surface.ngOnChanges();
      expect(surface.tools().map(tool => tool.label)).toEqual(labels);
    }
  });

  it('keeps an intentionally emptied sequence empty after removing its last panel', () => {
    const surface = new SpecializedEditorSurfaceComponent();
    surface.experience = EDITOR_EXPERIENCE_REGISTRY.WEBTOON;
    surface.plainText = 'Panel heredado';
    surface.ngOnChanges();

    surface.removeSequenceItem(0);

    expect(surface.formatState().sequenceInitialized).toBe(true);
    expect(surface.webtoonPanels()).toEqual([]);
  });
});
