import type { SceneLayer } from '../types/domain';
import type { BoardCamera } from '../engine/boardHelpers';
import type { BoardTool } from '../components/board/TabletopCanvas';

export interface BoardViewState {
  activeSceneId: string | null;
  layer: SceneLayer;
  tool: BoardTool;
  toolbarOpen: boolean;
  cameraByScene: Record<string, BoardCamera>;
}

const stateByCampaign = new Map<string, BoardViewState>();

export function getBoardViewState(campaignId: string): BoardViewState | null {
  return stateByCampaign.get(campaignId) ?? null;
}

export function patchBoardViewState(
  campaignId: string,
  patch: Partial<Omit<BoardViewState, 'cameraByScene'>>
): void {
  const prev = stateByCampaign.get(campaignId) ?? {
    activeSceneId: null,
    layer: 'shared',
    tool: 'select',
    toolbarOpen: true,
    cameraByScene: {},
  };
  stateByCampaign.set(campaignId, {
    ...prev,
    ...patch,
    cameraByScene: prev.cameraByScene,
  });
}

export function saveBoardSceneCamera(
  campaignId: string,
  sceneId: string,
  camera: BoardCamera
): void {
  const prev = stateByCampaign.get(campaignId) ?? {
    activeSceneId: sceneId,
    layer: 'shared',
    tool: 'select',
    toolbarOpen: true,
    cameraByScene: {},
  };
  prev.cameraByScene[sceneId] = camera;
  stateByCampaign.set(campaignId, prev);
}
