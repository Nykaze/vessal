import type { Campaign } from '../types/domain';

export type CampaignPatch = Partial<Campaign> & { id: string };

type UpdateListener = (patch: CampaignPatch) => void;
type RemoveListener = (campaignId: string) => void;

const updateListeners = new Set<UpdateListener>();
const removeListeners = new Set<RemoveListener>();

export function emitCampaignUpdated(patch: CampaignPatch): void {
  for (const fn of updateListeners) {
    fn(patch);
  }
}

export function subscribeCampaignUpdated(listener: UpdateListener): () => void {
  updateListeners.add(listener);
  return () => {
    updateListeners.delete(listener);
  };
}

export function emitCampaignRemoved(campaignId: string): void {
  for (const fn of removeListeners) {
    fn(campaignId);
  }
}

export function subscribeCampaignRemoved(listener: RemoveListener): () => void {
  removeListeners.add(listener);
  return () => {
    removeListeners.delete(listener);
  };
}
