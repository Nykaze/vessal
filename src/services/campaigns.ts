import { supabase } from '../lib/supabase';
import {
  Campaign,
  CampaignMember,
  CampaignModules,
  CampaignWithRole,
  Profile,
  Role,
} from '../types/domain';

export async function listUserCampaigns(userId: string): Promise<{ data: CampaignWithRole[]; error: string | null }> {
  const { data: memberships, error: memErr } = await supabase
    .from('campaign_members')
    .select('campaign_id, role')
    .eq('user_id', userId);

  if (memErr) return { data: [], error: memErr.message };
  if (!memberships || memberships.length === 0) return { data: [], error: null };

  const roleMap = new Map<string, Role>();
  const ids = memberships.map((m) => {
    roleMap.set(m.campaign_id, m.role as Role);
    return m.campaign_id;
  });

  const { data: campaigns, error: campErr } = await supabase
    .from('campaigns')
    .select('*, systems(name)')
    .in('id', ids)
    .order('updated_at', { ascending: false });

  if (campErr) return { data: [], error: campErr.message };

  const { data: allMembers } = await supabase
    .from('campaign_members')
    .select('campaign_id')
    .in('campaign_id', ids);

  const countMap = new Map<string, number>();
  for (const row of allMembers ?? []) {
    countMap.set(row.campaign_id, (countMap.get(row.campaign_id) ?? 0) + 1);
  }

  const enriched: CampaignWithRole[] = (campaigns ?? []).map((c: Record<string, unknown>) => {
    const sysObj = c.systems as { name?: string } | null;
    return {
      ...(c as unknown as Campaign),
      role: roleMap.get(c.id as string) ?? 'player',
      member_count: countMap.get(c.id as string) ?? 1,
      system_name: sysObj?.name ?? null,
    };
  });

  return { data: enriched, error: null };
}

export async function createCampaign(
  name: string,
  description: string,
  systemId: string | null = null
): Promise<{ data: Campaign | null; error: string | null }> {
  const trimmed = name.trim();
  if (!trimmed) return { data: null, error: 'Informe um nome para a mesa.' };

  const { data, error } = await supabase.rpc('create_campaign', {
    p_name: trimmed,
    p_description: description.trim(),
    p_system_id: systemId,
  });

  if (error) return { data: null, error: error.message };
  return { data: data as Campaign, error: null };
}

export function sanitizeInviteCode(raw: string): string {
  const trimmed = raw.trim();
  const deepLinkMatch = trimmed.match(/vessal:\/\/join\/([a-zA-Z0-9]+)/i);
  const source = deepLinkMatch ? deepLinkMatch[1] : trimmed;
  return source.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
}

export async function joinCampaignByCode(code: string): Promise<{ data: Campaign | null; error: string | null }> {
  const raw = code.trim();
  if (!raw) {
    return { data: null, error: 'Digite o código de convite da mesa.' };
  }
  const clean = sanitizeInviteCode(raw);
  if (!/^[A-Z0-9]{8}$/.test(clean)) {
    return {
      data: null,
      error: 'Formato inválido. O código tem 8 letras e números (ex.: A7K9P2QX).',
    };
  }

  const { data, error } = await supabase.rpc('join_campaign_by_code', {
    p_code: clean,
  });

  if (error) {
    const msg = error.message ?? '';
    if (msg.includes('ALREADY_MEMBER')) {
      return { data: null, error: 'Você já é membro desta mesa.' };
    }
    if (msg.includes('INVALID_FORMAT')) {
      return {
        data: null,
        error: 'Formato inválido. O código tem 8 letras e números (ex.: A7K9P2QX).',
      };
    }
    if (msg.includes('INVALID_CODE') || msg.toLowerCase().includes('inválido')) {
      return {
        data: null,
        error: 'Código inválido ou expirado. Peça o código atualizado ao mestre.',
      };
    }
    return { data: null, error: msg };
  }
  return { data: data as Campaign, error: null };
}

export async function regenerateInviteCode(campaignId: string): Promise<{ code: string | null; error: string | null }> {
  const { data, error } = await supabase.rpc('regenerate_invite_code', {
    p_campaign_id: campaignId,
  });

  if (error) return { code: null, error: error.message };
  return { code: String(data), error: null };
}

export async function listCampaignMembers(campaignId: string): Promise<{ data: CampaignMember[]; error: string | null }> {
  const { data, error } = await supabase
    .from('campaign_members')
    .select('id, campaign_id, user_id, role, joined_at, profiles(id, email, display_name, avatar_url, avatar_asset_id, created_at, updated_at)')
    .eq('campaign_id', campaignId)
    .order('joined_at', { ascending: true });

  if (error) return { data: [], error: error.message };

  const mapped: CampaignMember[] = (data ?? []).map((row: Record<string, unknown>) => ({
    id: row.id as string,
    campaign_id: row.campaign_id as string,
    user_id: row.user_id as string,
    role: row.role as Role,
    joined_at: row.joined_at as string,
    profile: row.profiles as Profile | undefined,
  }));

  return { data: mapped, error: null };
}

export async function updateMemberRole(memberId: string, role: Role): Promise<{ error: string | null }> {
  const { error } = await supabase
    .from('campaign_members')
    .update({ role })
    .eq('id', memberId);

  return { error: error?.message ?? null };
}

export async function removeMember(memberId: string): Promise<{ error: string | null }> {
  const { error } = await supabase
    .from('campaign_members')
    .delete()
    .eq('id', memberId);

  return { error: error?.message ?? null };
}

export async function updateCampaignModules(
  campaignId: string,
  modules: CampaignModules
): Promise<{ data: Campaign | null; error: string | null }> {
  const { data, error } = await supabase
    .from('campaigns')
    .update({ modules })
    .eq('id', campaignId)
    .select('*')
    .single();

  if (error) return { data: null, error: error.message };
  return { data: data as Campaign, error: null };
}

export async function assignCampaignSystem(
  campaignId: string,
  systemId: string | null
): Promise<{ data: Campaign | null; error: string | null }> {
  const { data, error } = await supabase
    .from('campaigns')
    .update({ system_id: systemId })
    .eq('id', campaignId)
    .select('*')
    .single();

  if (error) return { data: null, error: error.message };
  return { data: data as Campaign, error: null };
}

export async function getCampaignById(campaignId: string): Promise<Campaign | null> {
  const { data, error } = await supabase
    .from('campaigns')
    .select('*')
    .eq('id', campaignId)
    .maybeSingle();

  if (error || !data) return null;
  return data as Campaign;
}

export async function updateCampaignDetails(
  campaignId: string,
  name: string,
  description: string
): Promise<{ data: Campaign | null; error: string | null }> {
  const trimmed = name.trim();
  if (!trimmed) return { data: null, error: 'Informe um nome para a mesa.' };
  if (trimmed.length > 80) return { data: null, error: 'O nome da mesa deve ter no máximo 80 caracteres.' };

  const { data, error } = await supabase.rpc('update_campaign_details', {
    p_campaign_id: campaignId,
    p_name: trimmed,
    p_description: description.trim(),
  });

  if (error) return { data: null, error: error.message };
  return { data: data as Campaign, error: null };
}

export async function leaveCampaign(campaignId: string): Promise<{ error: string | null }> {
  const { error } = await supabase.rpc('leave_campaign', {
    p_campaign_id: campaignId,
  });

  if (error) {
    if (error.message.includes('OWNER_MUST_DELETE_OR_PROMOTE')) {
      return {
        error:
          'Você é o único mestre e dono desta mesa. Promova outro membro a mestre ou exclua a mesa.',
      };
    }
    return { error: error.message };
  }
  return { error: null };
}

export async function deleteCampaign(campaignId: string): Promise<{ error: string | null }> {
  const { error } = await supabase.rpc('delete_campaign', {
    p_campaign_id: campaignId,
  });

  return { error: error?.message ?? null };
}
