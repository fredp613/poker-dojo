import type { Settings } from '../app/settings';
import type { DesignId, ViewId } from '../table/looks';
import type { Stage } from '../table/pose';

export interface Look {
  view: ViewId;
  design: DesignId;
}

/** Three.js is large, so it is downloaded only when a table is first shown. */
export const createStage = async (s: Settings, look: Look): Promise<Stage> => (await import('../table/stage3d')).createStage3D(s.deck, look.view, look.design);
