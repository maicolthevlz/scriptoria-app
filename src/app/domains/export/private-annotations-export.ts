import type {ProjectExportBundle} from './project-export.models';
/** Public exports omit private annotations; private archives stay lossless. */
export function withoutPrivateAnchoredNotes(bundle:ProjectExportBundle):ProjectExportBundle {
  const metadata=(value:Record<string,unknown>):Record<string,unknown>=>{
    const smart=value['smartWriter'];if(!smart||typeof smart!=='object'||Array.isArray(smart))return value;
    const {notes:_privateNotes,...remaining}=smart as Record<string,unknown>;
    return {...value,smartWriter:remaining};
  };
  return {...bundle,documents:bundle.documents.map(row=>({...row,metadata:metadata(row.metadata)})),documentVersions:bundle.documentVersions.map(row=>({...row,metadata:metadata(row.metadata)}))};
}
