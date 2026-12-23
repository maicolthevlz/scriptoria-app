import '@angular/compiler';
import {afterEach,describe,it,expect,vi} from 'vitest';
const env=vi.hoisted(()=>({distributionChannel:undefined as string|undefined}));
vi.mock('../../../environments/environment',()=>({environment:env}));
import {uiLocale} from '../../shared/i18n/ui-locale';
import {AuthEnvironmentNoticeComponent} from './auth-environment-notice.component';
afterEach(()=>{env.distributionChannel=undefined;uiLocale.set('es-CO');});
describe('explicit QA account boundary',()=>{
 it('does not display a test notice on the normal production app',()=>{expect(new AuthEnvironmentNoticeComponent().channel).toBeUndefined();});
 it('explains that staging accounts are separate',()=>{env.distributionChannel='STAGING';const notice=new AuthEnvironmentNoticeComponent();expect(notice.message).toContain('cuentas de prueba independientes');});
 it('allows the usual account only on the production preview, with honest ad labeling',()=>{env.distributionChannel='PRODUCTION_PREVIEW';const notice=new AuthEnvironmentNoticeComponent();expect(notice.message).toContain('tu cuenta habitual');expect(notice.message).toContain('modo de prueba');});
 it('localizes the environment explanation in English',()=>{env.distributionChannel='STAGING';uiLocale.set('en-US');expect(new AuthEnvironmentNoticeComponent().message).toContain('separate test accounts');});
});
