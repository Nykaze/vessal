export type Role = 'gm' | 'player';
export type CharacterType = 'pc' | 'npc' | 'monster';
export type CharacterVisibility = 'gm_only' | 'owner' | 'campaign';
export type NoteScope = 'campaign' | 'gm' | 'personal';
export type AssetKind = 'avatar' | 'character' | 'map' | 'token' | 'item';
export type SceneElementType = 'token' | 'light' | 'fog_add' | 'fog_cut' | 'stroke' | 'text';
export type SceneLayer = 'shared' | 'gm';
export type GridType = 'square' | 'hex_pointy' | 'hex_flat';
export type WallType = 'wall' | 'door' | 'window' | 'secret_door' | 'terrain';
export type DoorState = 'closed' | 'open' | 'locked' | 'secret';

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
  | 'computed'
  | 'skill_table'
  | 'record_list';

export interface SkillTrainingOption {
  label: string;
  value: number;
}

export interface SkillDefinition {
  id: string;
  label: string;
  attribute: string;
  trainedOnly?: boolean;
  loadPenalty?: boolean;
}

export interface SkillEntryValue {
  training: number;
  other: number;
}

export interface RecordColumn {
  id: string;
  label: string;
  type: 'text' | 'number' | 'select' | 'multiline' | 'roll';
  options?: string[];
  placeholder?: string;
}

export interface SystemInventoryConfig {
  weightLabel: string;
  capacityFieldId?: string;
  overloadLabel?: string;
  categories?: string[];
  categoryLimitFields?: { category: string; limitFieldId: string }[];
  extraFields?: SystemField[];
}

export interface SystemField {
  id: string;
  label: string;
  type: FieldType;
  defaultValue?: unknown;
  options?: string[];
  formula?: string;
  maxFormula?: string;
  rollExpression?: string;
  rollTemplate?: string;
  unit?: string;
  min?: number;
  max?: number;
  integer?: boolean;
  helpText?: string;
  readonly?: boolean;
  multiline?: boolean;
  skills?: SkillDefinition[];
  trainingOptions?: SkillTrainingOption[];
  columns?: RecordColumn[];
}

export interface SystemSection {
  id: string;
  title: string;
  appliesTo?: CharacterType[];
  layout?: 'default' | 'grid' | 'chips';
  fields: SystemField[];
}

export interface RollPreset {
  id: string;
  label: string;
  expression: string;
  appliesTo?: CharacterType[];
}

export interface SystemSchema {
  sections: SystemSection[];
  rollPresets: RollPreset[];
  inventoryConfig?: SystemInventoryConfig;
}

export interface ItemTransferEntry {
  from_character_id: string | null;
  to_character_id: string | null;
  transferred_by: string;
  transferred_by_name: string;
  at: string;
}

export interface CampaignItem {
  id: string;
  campaign_id: string;
  created_by: string;
  owner_character_id: string | null;
  name: string;
  category: string;
  quantity: number;
  weight: number;
  description: string;
  image_asset_id: string | null;
  visibility: CharacterVisibility;
  extra_json: Record<string, unknown>;
  last_transferred_by: string | null;
  last_transferred_by_name: string | null;
  last_transferred_at: string | null;
  transfer_log_json: ItemTransferEntry[];
  version: number;
  created_at: string;
  updated_at: string;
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
  display_code?: string;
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
  grid_type: GridType;
  grid_offset_x: number;
  grid_offset_y: number;
  grid_opacity: number;
  grid_unit_label: string;
  grid_unit_value: number;
  ambient_darkness: number;
  fog_enabled: boolean;
  restrict_movement_through_walls: boolean;
  gm_camera_json: { tx?: number; ty?: number; scale?: number };
  gm_only: boolean;
  version: number;
  created_at: string;
  updated_at: string;
}

export interface TokenVisionConfig {
  enabled: boolean;
  rangeCells: number;
  darkvisionCells: number;
}

export interface TokenLightConfig {
  enabled: boolean;
  brightCells: number;
  dimCells: number;
  color: string;
  intensity: number;
  flicker?: boolean;
}

export interface TokenData {
  label?: string;
  color?: string;
  sizeCells?: number;
  hpCurrent?: number;
  hpMax?: number;
  showHpBar?: boolean;
  isPlayerVision?: boolean;
  vision?: TokenVisionConfig;
  light?: TokenLightConfig;
}

export interface LightData {
  label?: string;
  brightCells: number;
  dimCells: number;
  color: string;
  intensity: number;
  enabled?: boolean;
  flicker?: boolean;
}

export interface SceneWall {
  id: string;
  scene_id: string;
  campaign_id: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  wall_type: WallType;
  door_state: DoorState;
  blocks_vision: boolean;
  blocks_light: boolean;
  blocks_movement: boolean;
  version: number;
  created_at?: string;
  updated_at?: string;
}

export interface SceneFogExplored {
  id: string;
  scene_id: string;
  campaign_id: string;
  op: 'reveal' | 'hide';
  source: 'auto' | 'manual';
  points_json: { x: number; y: number }[];
  created_by: string;
  created_at: string;
}

export interface TableDisplay {
  id: string;
  campaign_id: string;
  device_label: string;
  status: 'pending' | 'approved' | 'revoked';
  channel_secret: string;
  approved_by: string | null;
  approved_at: string | null;
  last_seen_at: string;
  created_at: string;
  updated_at: string;
}

export interface DisplaySnapshot {
  authorized: boolean;
  status: 'pending' | 'approved' | 'revoked' | 'not_found';
  channel_secret?: string;
  campaign?: Pick<Campaign, 'id' | 'name' | 'active_scene_id' | 'modules'>;
  scene?: Scene | null;
  elements?: SceneElement[];
  walls?: SceneWall[];
  explored_fog?: SceneFogExplored[];
  initiative?: InitiativeEntry[];
  recent_public_rolls?: DiceRollRecord[];
  signed_urls?: Record<string, string>;
}

export interface SceneElement {
  id: string;
  scene_id: string;
  campaign_id: string;
  type: SceneElementType;
  layer: SceneLayer;
  owner_id: string;
  character_id: string | null;
  asset_id: string | null;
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
