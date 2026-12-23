import { describe, expect, it } from 'vitest';

import { detectSuggestion } from './suggestion.plugin';

/**
 * A minimal stand-in for the ProseMirror state `detectSuggestion` reads.
 *
 * Building a real editor would drag a DOM into a Node test suite for no extra
 * confidence: the function only ever touches the selection, the parent block
 * and `textBetween`.
 */
function stateFor(text: string, options: { code?: boolean; blockOffset?: number } = {}) {
  const blockStart = options.blockOffset ?? 1;
  const cursor = blockStart + text.length;
  return {
    selection: {
      empty: true,
      $from: {
        pos: cursor,
        start: () => blockStart,
        parent: { type: { spec: { code: options.code ?? false } } },
      },
    },
    doc: {
      textBetween: (from: number, to: number) =>
        text.slice(Math.max(0, from - blockStart), Math.max(0, to - blockStart)),
    },
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
  } as any;
}

const detect = (text: string, options?: { code?: boolean }) =>
  detectSuggestion(stateFor(text, options));
describe('opt-in plain universe completion',()=>{
 it('requires the feature flag and two letters',()=>{expect(detectSuggestion(stateFor('Ki'))).toBeNull();expect(detectSuggestion(stateFor('Ki'),true)).toMatchObject({trigger:'word',query:'Ki',from:1,to:3});expect(detectSuggestion(stateFor('K'),true)).toBeNull();});
 it('uses actual prefix offsets after prose, not a world-time cursor inference',()=>expect(detectSuggestion(stateFor('Llegó Ki'),true)).toMatchObject({trigger:'word',query:'Ki',from:7,to:9}));
 it('excludes code and punctuation boundaries',()=>{expect(detectSuggestion(stateFor('Ki',{code:true}),true)).toBeNull();expect(detectSuggestion(stateFor('Kiba.'),true)).toBeNull();});
 it('preserves explicit sigil precedence',()=>expect(detectSuggestion(stateFor('@Ki'),true)).toMatchObject({trigger:'@',query:'Ki'}));
});

describe('trigger detection', () => {
  it('opens the reference menu on a bare @', () => {
    expect(detect('@')).toMatchObject({ trigger: '@', query: '' });
  });

  it('carries the query typed after the sigil', () => {
    expect(detect('@Mar')).toMatchObject({ trigger: '@', query: 'Mar' });
    expect(detect('Hola @Mar')).toMatchObject({ trigger: '@', query: 'Mar' });
  });

  it('reports a range that covers the sigil and the query', () => {
    // The range is what gets replaced by the reference node, so an off-by-one
    // would leave a stray `@` in the manuscript.
    const detected = detect('Hola @Mar');
    expect(detected).toMatchObject({ from: 6, to: 10 });
  });

  it('opens the tag menu on #', () => {
    expect(detect('#bat')).toMatchObject({ trigger: '#', query: 'bat' });
  });

  it('handles a multi-word place name', () => {
    expect(detect('@Castillo de Ery')).toMatchObject({ query: 'Castillo de Ery' });
  });
});

describe('trigger detection — when it must stay closed', () => {
  it('ignores an @ inside a word, so an email address is safe', () => {
    expect(detect('hola@ejemplo')).toBeNull();
  });

  it('ignores everything inside a code block', () => {
    expect(detect('@Mar', { code: true })).toBeNull();
  });

  it('closes once the query grows past any plausible name', () => {
    expect(detect(`@${'a'.repeat(60)}`)).toBeNull();
  });

  it('does not treat a mid-sentence slash as a command', () => {
    // `y/o` and dates like 12/03 are ordinary prose.
    expect(detect('y/o')).toBeNull();
    expect(detect('el 12/03')).toBeNull();
  });

  it('opens the command menu only at the start of a block', () => {
    expect(detect('/')).toMatchObject({ trigger: '/', query: '' });
    expect(detect('/ima')).toMatchObject({ trigger: '/', query: 'ima' });
  });

  it('stays closed while text is selected', () => {
    const state = stateFor('@Mar');
    state.selection.empty = false;
    expect(detectSuggestion(state)).toBeNull();
  });

  it('stays closed on an empty block', () => {
    expect(detect('')).toBeNull();
  });

  it('does not reopen for plain prose', () => {
    expect(detect('María llegó al castillo.')).toBeNull();
  });
});

describe('trigger detection — punctuation before the sigil', () => {
  it('opens after an opening quote or bracket', () => {
    expect(detect('«@Mar')).toMatchObject({ trigger: '@' });
    expect(detect('(@Mar')).toMatchObject({ trigger: '@' });
    expect(detect('¿@Mar')).toMatchObject({ trigger: '@' });
  });

  it('stays closed when the sigil follows a letter or digit', () => {
    expect(detect('abc@Mar')).toBeNull();
    expect(detect('123#tag')).toBeNull();
  });
});
