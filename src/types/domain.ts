export type Role = 'gm' | 'player';
export type CharacterType = 'pc' | 'npc' | 'monster';
export type CharacterVisibility = 'gm_only' | 'owner' | 'campaign';
export type NoteScope = 'campaign' | 'gm' | 'personal';
export type AssetKind = 'avatar' | 'character' | 'map' | 'token';
export type SceneElementType = 'token' | 'fog_add' | 'fog_cut' | 'stroke' | 'text';
export type SceneLayer = 'shared' | 'gm';

export interface Profile {
  id: string;
  email: string | null;
  display_name: string;
  avatar_url: string | null;
  avatar_asset_id: string | null;
  created_at: string;
  updated_at: string;
}

export type FieldType =
  | 'number'
  | 'text'
  | 'bar'
  | 'list'
  | 'checkbox'
  | 'select'
  | 'computed';

export interface SystemField {
  id: string;
  label: string;
  type: FieldType;
  defaultValue?: unknown;
  options?: string[];
  formula?: string;
  maxFormula?: string;
  rollExpression?: string;
  unit?: string;
  helpText?: string;
  readonly?: boolean;
}

export interface SystemSection {
  id: string;
  title: string;
  fields: SystemField[];
}

export interface RollPreset {
  id: string;
  label: string;
  expression: string;
}

export interface SystemSchema {
  sections: SystemSection[];
  rollPresets: RollPreset[];
}

export interface RpgSystem {
  id: string;
  owner_id: string;
  name: string;
  description: string;
  visibility: 'private' | 'campaign' | 'public';
  schema_json: SystemSchema;
  version: number;
  created_at: string;
  updated_at: string;
}

export interface CampaignModules {
  dice_roller: boolean;
  initiative: boolean;
}

export interface Campaign {
  id: string;
  owner_id: string;
  system_id: string | null;
  name: string;
  description: string;
  invite_code: string;
  modules: CampaignModules;
  active_scene_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface CampaignWithRole extends Campaign {
  role: Role;
  member_count: number;
  system_name: string | null;
}

export interface CampaignMember {
  id: string;
  campaign_id: string;
  user_id: string;
  role: Role;
  joined_at: string;
  profile?: Profile;
}

export interface Character {
  id: string;
  campaign_id: string;
  owner_id: string;
  name: string;
  type: CharacterType;
  visibility: CharacterVisibility;
  avatar_asset_id: string | null;
  values_json: Record<string, unknown>;
  version: number;
  created_at: string;
  updated_at: string;
}

export interface Note {
  id: string;
  campaign_id: string;
  author_id: string;
  scope: NoteScope;
  title: string;
  content: string;
  version: number;
  created_at: string;
  updated_at: string;
}

export interface MediaAsset {
  id: string;
  campaign_id: string | null;
  owner_id: string;
  kind: AssetKind;
  visibility: CharacterVisibility;
  storage_bucket: string;
  storage_path: string;
  thumb_path: string | null;
  mime_type: string;
  size_bytes: number;
  width: number | null;
  height: number | null;
  created_at: string;
}

export interface Scene {
  id: string;
  campaign_id: string;
  name: string;
  map_asset_id: string | null;
  width: number;
  height: number;
  grid_enabled: boolean;
  grid_snap: boolean;
  grid_size: number;
  grid_unit_label: string;
  grid_unit_value: number;
  gm_only: boolean;
  version: number;
  created_at: string;
  updated_at: string;
}

export interface SceneElement {
  id: string;
  scene_id: string;
  campaign_id: string;
  type: SceneElementType;
  layer: SceneLayer;
  owner_id: string;
  character_id: string | null;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  z_index: number;
  data_json: Record<string, unknown>;
  version: number;
  created_at: string;
  updated_at: string;
}

export interface DiceRollRecord {
  id: string;
  campaign_id: string;
  user_id: string;
  character_id: string | null;
  character_name: string | null;
  expression: string;
  resolved_expression: string;
  rolls_json: {
    term: string;
    sides: number;
    kept: number[];
    dropped: number[];
    subtotal: number;
  }[];
  total: number;
  gm_only: boolean;
  created_at: string;
}

export interface InitiativeEntry {
  id: string;
  campaign_id: string;
  character_id: string | null;
  label: string;
  initiative_value: number;
  sort_order: number;
  is_active_turn: boolean;
  gm_only: boolean;
  round_number: number;
  created_at: string;
  updated_at: string;
}

export interface BarValue {
  current: number;
  max: number;
}
