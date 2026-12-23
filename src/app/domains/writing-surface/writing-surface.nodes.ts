import { Mark, Node, mergeAttributes } from '@tiptap/core';

/** Explicit author-confirmed link over ordinary prose. Never inserts an @ or
 * substitutes an alias with a canonical name. Export still reads text nodes. */
export const NarrativeReferenceMark=Mark.create({
  name:'narrativeReference',inclusive:false,
  addAttributes(){return {
    entityId:{default:'',parseHTML:el=>el.getAttribute('data-narrative-entity-id'),renderHTML:attrs=>({'data-narrative-entity-id':attrs['entityId']})},
    typeKey:{default:'CHARACTER',parseHTML:el=>el.getAttribute('data-narrative-type'),renderHTML:attrs=>({'data-narrative-type':attrs['typeKey']})},
  };},
  parseHTML(){return [{tag:'span[data-narrative-entity-id]'}];},
  renderHTML({HTMLAttributes}){return ['span',mergeAttributes(HTMLAttributes,{class:'scr-narrative-reference'}),0];},
});

/**
 * Atomic inline nodes for `@` references and `#` tags.
 *
 * Both are `atom: true`: a reference is one indivisible thing. Without that a
 * backspace would eat "Mar" out of "María" and leave a node whose label no
 * longer matches the entity it points at.
 */

export interface EntityReferenceAttributes {
  entityId: string;
  typeKey: string;
  label: string;
}

export const EntityReferenceNode = Node.create({
  name: 'entityReference',
  group: 'inline',
  inline: true,
  atom: true,
  selectable: true,
  draggable: false,

  addAttributes() {
    return {
      entityId: {
        default: '',
        parseHTML: element => element.getAttribute('data-entity-id') ?? '',
        renderHTML: attributes => ({ 'data-entity-id': attributes['entityId'] }),
      },
      typeKey: {
        default: 'CHARACTER',
        parseHTML: element => element.getAttribute('data-type-key') ?? 'CHARACTER',
        renderHTML: attributes => ({ 'data-type-key': attributes['typeKey'] }),
      },
      label: {
        default: '',
        parseHTML: element => element.getAttribute('data-label') ?? element.textContent ?? '',
        renderHTML: attributes => ({ 'data-label': attributes['label'] }),
      },
    };
  },

  parseHTML() {
    return [{ tag: 'span[data-entity-id]' }];
  },

  renderHTML({ HTMLAttributes, node }) {
    return [
      'span',
      mergeAttributes(HTMLAttributes, { class: 'scr-reference' }),
      `@${node.attrs['label'] as string}`,
    ];
  },

  /**
   * Plain-text export keeps the `@` sigil. Word counts, search indexing and
   * TXT export all read this, and a chapter should read the way it was written.
   */
  renderText({ node }) {
    return `@${node.attrs['label'] as string}`;
  },
});

export interface ProjectTagAttributes {
  slug: string;
  label: string;
}

export const ProjectTagNode = Node.create({
  name: 'projectTag',
  group: 'inline',
  inline: true,
  atom: true,
  selectable: true,
  draggable: false,

  addAttributes() {
    return {
      slug: {
        default: '',
        parseHTML: element => element.getAttribute('data-tag-slug') ?? '',
        renderHTML: attributes => ({ 'data-tag-slug': attributes['slug'] }),
      },
      label: {
        default: '',
        parseHTML: element => element.getAttribute('data-tag-label') ?? element.textContent ?? '',
        renderHTML: attributes => ({ 'data-tag-label': attributes['label'] }),
      },
    };
  },

  parseHTML() {
    return [{ tag: 'span[data-tag-slug]' }];
  },

  renderHTML({ HTMLAttributes, node }) {
    return [
      'span',
      mergeAttributes(HTMLAttributes, { class: 'scr-tag' }),
      `#${node.attrs['label'] as string}`,
    ];
  },

  renderText({ node }) {
    return `#${node.attrs['label'] as string}`;
  },
});
