import { afterEach,beforeAll,describe,expect,it } from 'vitest';
import { configureUiLocale,loadUiCatalog } from '../../shared/i18n/ui-locale';
import { ProjectExportBundle,ProjectExportDocument,orderedManuscript,projectBundleToMarkdown,projectExportFileBase } from './project-export.models';

const document=(id:string,parent_id:string|null,position:number,title=id):ProjectExportDocument=>({id,parent_id,document_type:'CHAPTER',title,summary:null,content_json:{},plain_text:`Texto ${title}`,status:'DRAFT',writing_status:'NOT_STARTED',position,word_count:2,estimated_reading_minutes:1,metadata:{},version:1,created_at:'2026-01-01',updated_at:'2026-01-01'});
beforeAll(()=>loadUiCatalog());
afterEach(()=>configureUiLocale('es-CO','es-CO','America/Bogota'));

describe('project export helpers',()=>{
  it('orders a nested manuscript by hierarchy and position',()=>{const result=orderedManuscript([document('b',null,1),document('scene','a',0),document('a',null,0)]);expect(result.map(item=>[item.document.id,item.depth])).toEqual([['a',0],['scene',1],['b',0]]);});
  it('keeps cyclic or orphaned documents exactly once',()=>{const a=document('a','b',0);const b=document('b','a',0);expect(orderedManuscript([a,b]).map(item=>item.document.id).sort()).toEqual(['a','b']);});
  it('creates portable file names',()=>{expect(projectExportFileBase('Crónicas / Año 1')).toBe('Cronicas-Ano-1');});
  it('renders manuscript and core project collections to markdown',()=>{const bundle={
    format:'scriptoria-project',
    version:3,
    exportedAt:'2026-07-19',
    project:{id:'p',userId:'u',title:'Mi obra',description:null,projectType:'BOOK',primaryGenre:null,secondaryGenres:[],customGenre:null,templateMode:'EMPTY_PROJECT',templateId:null,coverConfig:null,coverMediaId:null,representativeMediaId:null,coverUrl:null,representativeImageUrl:null,primaryColor:'#7c5cff',icon:'book-open',tagline:null,status:'ACTIVE',progress:0,isFavorite:false,lastOpenedAt:null,createdAt:new Date(),updatedAt:new Date()},
    modules:[],
    definitions:{entityTypes:[],fields:[]},
    entities:[],
    documents:[document('c',null,0,'Capítulo uno')],
    documentVersions:[],
    writing:{sessions:[],revisionMarks:[]},
    media:{binaryFilesIncluded:false,restoreNote:'Los binarios no están incluidos.',assets:[]},
    ideas:[],
    timeline:{events:[],participations:[],continuityStates:[]},
    plot:{threads:[],beats:[],entityLinks:[]},
    relations:{entities:[],documents:[]},
  } satisfies ProjectExportBundle;const markdown=projectBundleToMarkdown(bundle);expect(markdown).toContain('# Mi obra');expect(markdown).toContain('### Capítulo uno');expect(markdown).toContain('Texto Capítulo uno');expect(markdown).toContain('## Trama');expect(bundle.media.binaryFilesIncluded).toBe(false);
    const original=JSON.stringify(bundle);configureUiLocale('en-US','en-US','UTC');const english=projectBundleToMarkdown(bundle);
    expect(english).toContain('## Plot');expect(english).toContain('# Mi obra');expect(english).toContain('### Capítulo uno');expect(english).toContain('Texto Capítulo uno');expect(JSON.stringify(bundle)).toBe(original);
  });
});
