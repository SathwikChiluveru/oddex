// Off-chain group data uses the caller's Supabase access token. The database
// enforces access through RLS. A connected wallet is not a Supabase session.
export function createGroupClient({ url, anonKey, accessToken, fetchImpl = fetch }) {
  if (!url || !anonKey || !accessToken) throw new Error('Supabase URL, anonymous key and authenticated access token are required');
  const base = new URL('/rest/v1/', url);
  async function request(path, { method = 'GET', body, representation = false } = {}) {
    const response = await fetchImpl(new URL(path, base), {
      method,
      headers: {
        apikey: anonKey,
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
        ...(representation ? { Prefer: 'return=representation' } : {}),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      cache: 'no-store',
    });
    if (!response.ok) throw new Error(`Group request failed (${response.status})`);
    if (response.status === 204) return null;
    return response.json();
  }
  return {
    listGroups: () => request('friend_groups?select=id,name,owner_id,created_at&order=created_at.desc'),
    createGroup: (name, ownerId) => request('friend_groups', { method: 'POST', body: { name, owner_id: ownerId }, representation: true }),
    listInvitations: () => request('group_invitations?select=id,group_id,invited_user_id,invited_by,expires_at,accepted_at&order=created_at.desc'),
    invite: (groupId, invitedUserId, invitedBy, expiresAt) => request('group_invitations', { method: 'POST', body: { group_id: groupId, invited_user_id: invitedUserId, invited_by: invitedBy, expires_at: expiresAt }, representation: true }),
    acceptInvitation: invitationId => request('rpc/accept_group_invitation', { method: 'POST', body: { invitation_id: invitationId } }),
    revokeInvitation: invitationId => request('rpc/revoke_group_invitation', { method: 'POST', body: { invitation_id: invitationId } }),
    listMarkets: groupId => request(`market_metadata?select=id,group_id,creator_id,question,rules,program_market_address,created_at&group_id=eq.${encodeURIComponent(groupId)}&order=created_at.desc`),
    createMarketMetadata: (groupId, creatorId, question, rules) => request('market_metadata', { method: 'POST', body: { group_id: groupId, creator_id: creatorId, question, rules }, representation: true }),
  };
}

