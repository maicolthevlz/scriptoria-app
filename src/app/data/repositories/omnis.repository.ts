import type {OmnisCoverage,OmnisUniverse} from '../../domains/story-compiler/omnis/omnis.models';
export abstract class OmnisRepository {
 abstract status(projectId:string,universeId:string|null):Promise<{projectIds:readonly string[];coverage:OmnisCoverage}>;
 abstract process(projectId:string):Promise<OmnisCoverage>;
 abstract retry(projectId:string):Promise<void>;
 abstract universes(projectId:string):Promise<readonly OmnisUniverse[]>;
 abstract link(title:string,projectIds:readonly string[],authorized:boolean):Promise<string>;
 abstract revoke(universeId:string):Promise<void>;
}
