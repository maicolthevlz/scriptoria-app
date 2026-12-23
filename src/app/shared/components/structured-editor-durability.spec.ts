import '@angular/compiler';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { StructuredEditorComponent } from './structured-editor.component';

interface CheckpointHarness {
  editor: object;
  scheduleSnapshot(editor: object): void;
  flushPendingChange(): void;
}

function fixture() {
  const editor = {}, emitSnapshot = vi.fn();
  const controller = Object.assign(Object.create(StructuredEditorComponent.prototype), {
    editor, emitSnapshot,
  }) as CheckpointHarness;
  return { controller, editor, emitSnapshot };
}

afterEach(() => vi.useRealTimers());

describe('bounded editor checkpoints', () => {
  it('disables the actual TipTap editor when switching to read-only', () => {
    const setEditable=vi.fn();
    const component=Object.assign(Object.create(StructuredEditorComponent.prototype),{editor:{setEditable},readOnly:true});
    component.ngOnChanges({readOnly:{firstChange:false,currentValue:true,previousValue:false,isFirstChange:()=>false}});
    expect(setEditable).toHaveBeenCalledWith(false,false);
  });
  it('readers cannot mutate via toolbar, dictation, links, replace or programmatic tools', () => {
    const chain=vi.fn(()=>{throw Error('Mutation attempted');});
    const component=Object.assign(Object.create(StructuredEditorComponent.prototype),{editor:{chain},readOnly:true});
    component.command('bold');component.setLink();component.insertText('x');component.insertDictated([{text:'x'}]);
    component.linkAllOccurrences(['x'],{entityId:'id',typeKey:'CHARACTER',label:'x'});
    component.insertTag({from:1,to:1},{slug:'x',label:'x'});component.insertReference({from:1,to:1},{entityId:'id',typeKey:'CHARACTER',label:'x'});
    component.clearRange({from:1,to:2});component.insertDivider({from:1,to:2});component.replaceRange(1,2,'x');
    expect(component.replaceLiteral('x','y',false)).toBeNull();
    expect(component.reorderNarrativeBlocks('{}',[0])).toBe(false);
    expect(component.linkNarrativeRange({from:1,to:2},{entityId:'id',typeKey:'CHARACTER'})).toBe(false);
    component.autocompleteNarrativeRange({from:1,to:2},{entityId:'id',typeKey:'CHARACTER',label:'x'});component.unlinkNarrativeRange({from:1,to:2});
    expect(chain).not.toHaveBeenCalled();
  });
  it('does not postpone a snapshot indefinitely while typing continuously', () => {
    vi.useFakeTimers();
    const { controller, editor, emitSnapshot } = fixture();
    for (let i = 0; i < 10; i++) {
      controller.scheduleSnapshot(editor);
      vi.advanceTimersByTime(40);
    }
    expect(emitSnapshot).toHaveBeenCalledTimes(3);
    controller.flushPendingChange();
    expect(emitSnapshot).toHaveBeenCalledTimes(4);
    vi.advanceTimersByTime(1000);
    expect(emitSnapshot).toHaveBeenCalledTimes(4);
  });

  it('coalesces a burst and flushes the latest snapshot once before leaving', () => {
    vi.useFakeTimers();
    const { controller, editor, emitSnapshot } = fixture();
    controller.scheduleSnapshot(editor);
    vi.advanceTimersByTime(60);
    controller.scheduleSnapshot(editor);
    controller.flushPendingChange();
    expect(emitSnapshot).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(300);
    expect(emitSnapshot).toHaveBeenCalledTimes(1);
  });

  it('does not emit a late snapshot for a replaced editor instance', () => {
    vi.useFakeTimers();
    const { controller, editor, emitSnapshot } = fixture();
    controller.scheduleSnapshot(editor);
    controller.editor = {};
    vi.advanceTimersByTime(120);
    expect(emitSnapshot).not.toHaveBeenCalled();
  });
});
