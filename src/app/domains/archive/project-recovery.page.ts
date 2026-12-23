import {uiText} from '../../shared/i18n/ui-locale';
import { ChangeDetectionStrategy,Component } from '@angular/core';
import { IonContent } from '@ionic/angular/standalone';
import { RouterLink } from '@angular/router';
import { ProjectRecoveryComponent } from './project-recovery.component';
@Component({standalone:true,imports:[IonContent,RouterLink,ProjectRecoveryComponent],template:`<ion-content><div class="scr-page"><h1>{{ tr('Recuperar una obra') }}</h1><a class="scr-button is-ghost" routerLink="/projects">{{ tr('Mis proyectos') }}</a><app-project-recovery projectId="" /></div></ion-content>`,changeDetection:ChangeDetectionStrategy.OnPush})
export class ProjectRecoveryPage {
  readonly tr = uiText;
}
