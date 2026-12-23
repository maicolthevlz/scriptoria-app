import { describe, expect, it } from 'vitest';

import {
  readSpecializedEditorState,
  writeSpecializedEditorState,
} from './specialized-editor-state';

describe('specialized editor state', () => {
  it('keeps supported controls namespaced and maintains the audio URL contract', () => {
    const metadata = writeSpecializedEditorState({ writer: { mode: 'FIRST_DRAFT' } }, {
      pov: 'Primera persona',
      panelSpacing: 'AIRY',
      bpm: 122,
      audioUrl: 'https://cdn.example.test/episode.mp3',
    });

    expect(metadata['writer']).toEqual({ mode: 'FIRST_DRAFT' });
    expect(metadata['audioUrl']).toBe('https://cdn.example.test/episode.mp3');
    expect(readSpecializedEditorState(metadata)).toMatchObject({
      pov: 'Primera persona', panelSpacing: 'AIRY', bpm: 122,
    });
  });

  it('ignores malformed persisted values before they reach a specialized editor', () => {
    expect(readSpecializedEditorState({
      specializedEditor: { bpm: 'fast', selectedPanel: -2, panelSpacing: 'WIDE' },
    })).toEqual({ selectedPanel: 0 });
  });

  it('round-trips ordered panels and cues through document metadata', () => {
    const metadata = writeSpecializedEditorState({}, {
      nextSequence: 4,
      sequenceInitialized: true,
      sequenceItems: [
        { id: 'panel-1', kind: 'PANEL', title: 'Llegada', detail: 'Plano general', timing: '' },
        { id: 'panel-3', kind: 'CLIFFHANGER', title: 'Cierre', detail: 'La puerta se abre', timing: '' },
      ],
    });

    expect(readSpecializedEditorState(metadata)).toMatchObject({
      nextSequence: 4,
      sequenceInitialized: true,
      sequenceItems: [
        { id: 'panel-1', kind: 'PANEL', title: 'Llegada', detail: 'Plano general', timing: '' },
        { id: 'panel-3', kind: 'CLIFFHANGER', title: 'Cierre', detail: 'La puerta se abre', timing: '' },
      ],
    });
  });
});
