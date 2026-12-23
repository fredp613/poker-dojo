import type { Settings } from '../app/settings';
import type { DesignId, ViewId } from '../table/looks';
import type { Stage } from '../table/pose';

export interface Look {
  view: ViewId;
  design: DesignId;
}

/** Three.js is large, so it is downloaded only when a table is first shown. `progress` runs from 0 to 1. */
export async function createStage(s: Settings, look: Look, progress: (share: number, what: string) => void = () => {}): Promise<Stage> {
  // The browser does not report progress for code, so this part creeps towards its mark.
  let share = 0.04;
  progress(share, 'Setting up the table');
  const creep = setInterval(() => progress((share += (0.5 - share) * 0.09), 'Setting up the table'), 90);
  try {
    const { createStage3D } = await import('../table/stage3d');
    clearInterval(creep);
    return await createStage3D(s.deck, look.view, look.design, s.cardSize, (x) => progress(0.5 + x * 0.42, 'Shuffling the cards'));
  } finally {
    clearInterval(creep);
  }
}
