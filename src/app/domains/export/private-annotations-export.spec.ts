import {describe,expect,it} from 'vitest';
import {withoutPrivateAnchoredNotes,type ProjectExportBundle} from './project-export.models';
describe('private anchored note export boundary',()=>{
 it('omits annotations from JSON documents AND version history without mutating private backups',()=>{
  const metadata={writer:{notes:'existing'},smartWriter:{notes:[{quote:'secret quote',note:'private annotation'}],ignoredMentions:['Rosa'],future:1},specialized:{panels:[1]}};
  const bundle={documents:[{metadata,plain_text:'Kiba llegó.'}],documentVersions:[{metadata}]} as unknown as ProjectExportBundle;
  const exported=withoutPrivateAnchoredNotes(bundle);
  expect(JSON.stringify(exported)).not.toContain('private annotation');expect(JSON.stringify(exported)).not.toContain('secret quote');
  expect(exported.documents[0].metadata['specialized']).toEqual({panels:[1]});expect(exported.documents[0].plain_text).toBe('Kiba llegó.');
  expect((bundle.documents[0].metadata['smartWriter'] as {notes:unknown[]}).notes).toHaveLength(1);
 });
 it('leaves legacy and unknown metadata intact',()=>{const bundle={documents:[{metadata:{unknown:4}}],documentVersions:[]} as unknown as ProjectExportBundle;expect(withoutPrivateAnchoredNotes(bundle).documents[0].metadata).toEqual({unknown:4});});
});
