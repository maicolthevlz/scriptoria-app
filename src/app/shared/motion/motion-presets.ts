import { SCRIPTORIA_MOTION } from './motion-tokens';

export type ScriptoriaMotionPage =
  | 'default'
  | 'home'
  | 'writer-entry'
  | 'writer'
  | 'project'
  | 'dossier'
  | 'world'
  | 'gamification'
  | 'rewards'
  | 'settings';

export type ScriptoriaMotionNode =
  | 'ambient'
  | 'heading'
  | 'primary'
  | 'rail'
  | 'panel'
  | 'collection'
  | 'card'
  | 'secondary'
  | 'manuscript'
  | 'portrait'
  | 'metadata'
  | 'progress';

export interface ScriptoriaMotionStep {
  readonly node: ScriptoriaMotionNode;
  readonly at: number;
  readonly duration: number;
  readonly distance: number;
  readonly scale: number;
  readonly ease: string;
  readonly stagger: number;
}

const { duration, distance, ease, scale, stagger } = SCRIPTORIA_MOTION;

const page = (steps: readonly ScriptoriaMotionStep[]) => steps;

/**
 * Page choreography is deliberately short. It supplies hierarchy, not a
 * loading screen: the primary action always settles before secondary lists.
 */
export const SCRIPTORIA_PAGE_PRESETS: Readonly<Record<ScriptoriaMotionPage, readonly ScriptoriaMotionStep[]>> = {
  default: page([
    { node: 'heading', at: 0, duration: duration.standard, distance: distance.enter, scale: scale.enter, ease: ease.enter, stagger: 0 },
    { node: 'panel', at: 46, duration: duration.moderate, distance: distance.subtle, scale: scale.enter, ease: ease.enter, stagger: stagger.dashboard },
    { node: 'card', at: 92, duration: duration.moderate, distance: distance.subtle, scale: scale.enter, ease: ease.enter, stagger: stagger.list },
  ]),
  home: page([
    { node: 'ambient', at: 0, duration: duration.slow, distance: 0, scale: 1.018, ease: ease.ambient, stagger: 0 },
    { node: 'heading', at: 28, duration: duration.standard, distance: distance.enter, scale: scale.enter, ease: ease.enter, stagger: 0 },
    { node: 'primary', at: 76, duration: duration.moderate, distance: distance.enter, scale: scale.enter, ease: ease.enter, stagger: 0 },
    { node: 'panel', at: 128, duration: duration.standard, distance: distance.subtle, scale: scale.enter, ease: ease.enter, stagger: stagger.dashboard },
    { node: 'card', at: 158, duration: duration.fast, distance: distance.subtle, scale: scale.enter, ease: ease.settle, stagger: stagger.list },
    { node: 'rail', at: 164, duration: duration.fast, distance: distance.subtle, scale: scale.enter, ease: ease.settle, stagger: stagger.dashboard },
    { node: 'secondary', at: 194, duration: duration.fast, distance: distance.whisper, scale: 1, ease: ease.settle, stagger: stagger.dashboard },
  ]),
  'writer-entry': page([
    { node: 'ambient', at: 0, duration: duration.slow, distance: 0, scale: 1.02, ease: ease.ambient, stagger: 0 },
    { node: 'heading', at: 42, duration: duration.standard, distance: distance.enter, scale: scale.enter, ease: ease.enter, stagger: 0 },
    { node: 'card', at: 106, duration: duration.moderate, distance: distance.enter, scale: scale.enter, ease: ease.enter, stagger: stagger.list },
  ]),
  writer: page([
    { node: 'ambient', at: 0, duration: duration.slow, distance: 0, scale: 1.012, ease: ease.ambient, stagger: 0 },
    { node: 'heading', at: 20, duration: duration.fast, distance: distance.subtle, scale: 1, ease: ease.settle, stagger: 0 },
    { node: 'manuscript', at: 72, duration: duration.moderate, distance: distance.subtle, scale: scale.enter, ease: ease.enter, stagger: 0 },
    { node: 'rail', at: 144, duration: duration.fast, distance: distance.subtle, scale: scale.enter, ease: ease.settle, stagger: stagger.dashboard },
  ]),
  project: page([
    { node: 'ambient', at: 0, duration: duration.slow, distance: 0, scale: 1.018, ease: ease.ambient, stagger: 0 },
    { node: 'heading', at: 24, duration: duration.standard, distance: distance.enter, scale: scale.enter, ease: ease.enter, stagger: 0 },
    { node: 'primary', at: 78, duration: duration.moderate, distance: distance.enter, scale: scale.enter, ease: ease.enter, stagger: 0 },
    { node: 'panel', at: 132, duration: duration.standard, distance: distance.subtle, scale: scale.enter, ease: ease.enter, stagger: stagger.dashboard },
    { node: 'card', at: 176, duration: duration.standard, distance: distance.subtle, scale: scale.enter, ease: ease.enter, stagger: stagger.list },
  ]),
  dossier: page([
    { node: 'portrait', at: 0, duration: duration.moderate, distance: distance.deep, scale: scale.deep, ease: ease.enter, stagger: 0 },
    { node: 'heading', at: 72, duration: duration.standard, distance: distance.enter, scale: scale.enter, ease: ease.enter, stagger: 0 },
    { node: 'metadata', at: 126, duration: duration.fast, distance: distance.subtle, scale: 1, ease: ease.settle, stagger: stagger.dashboard },
    { node: 'panel', at: 164, duration: duration.standard, distance: distance.subtle, scale: scale.enter, ease: ease.enter, stagger: stagger.list },
  ]),
  world: page([
    { node: 'ambient', at: 0, duration: duration.slow, distance: 0, scale: 1.025, ease: ease.ambient, stagger: 0 },
    { node: 'portrait', at: 38, duration: duration.moderate, distance: distance.deep, scale: scale.deep, ease: ease.enter, stagger: 0 },
    { node: 'heading', at: 98, duration: duration.standard, distance: distance.enter, scale: scale.enter, ease: ease.enter, stagger: 0 },
    { node: 'metadata', at: 154, duration: duration.fast, distance: distance.subtle, scale: 1, ease: ease.settle, stagger: stagger.dashboard },
    { node: 'panel', at: 190, duration: duration.standard, distance: distance.subtle, scale: scale.enter, ease: ease.enter, stagger: stagger.list },
    { node: 'card', at: 236, duration: duration.standard, distance: distance.subtle, scale: scale.enter, ease: ease.enter, stagger: stagger.list },
  ]),
  gamification: page([
    { node: 'ambient', at: 0, duration: duration.slow, distance: 0, scale: 1.018, ease: ease.ambient, stagger: 0 },
    { node: 'heading', at: 24, duration: duration.standard, distance: distance.enter, scale: scale.enter, ease: ease.enter, stagger: 0 },
    { node: 'panel', at: 92, duration: duration.standard, distance: distance.subtle, scale: scale.enter, ease: ease.enter, stagger: stagger.dashboard },
    { node: 'card', at: 144, duration: duration.standard, distance: distance.subtle, scale: scale.enter, ease: ease.enter, stagger: stagger.collection },
  ]),
  rewards: page([
    { node: 'ambient', at: 0, duration: duration.slow, distance: 0, scale: 1.022, ease: ease.ambient, stagger: 0 },
    { node: 'heading', at: 30, duration: duration.standard, distance: distance.enter, scale: scale.enter, ease: ease.enter, stagger: 0 },
    { node: 'panel', at: 96, duration: duration.standard, distance: distance.subtle, scale: scale.enter, ease: ease.enter, stagger: stagger.dashboard },
    { node: 'card', at: 146, duration: duration.moderate, distance: distance.enter, scale: scale.enter, ease: ease.enter, stagger: stagger.collection },
  ]),
  settings: page([
    { node: 'heading', at: 0, duration: duration.standard, distance: distance.enter, scale: scale.enter, ease: ease.enter, stagger: 0 },
    { node: 'panel', at: 72, duration: duration.standard, distance: distance.subtle, scale: scale.enter, ease: ease.enter, stagger: stagger.dashboard },
    { node: 'card', at: 126, duration: duration.standard, distance: distance.subtle, scale: scale.enter, ease: ease.enter, stagger: stagger.list },
  ]),
};
