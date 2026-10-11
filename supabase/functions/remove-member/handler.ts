export function createRemoveMemberHandler(env: { SUPABASE_URL: string; SUPABASE_SERVICE_ROLE_KEY: string }, request: typeof fetch = fetch) {
 const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
 const reply = (status: number, message: string) => Response.json({ message }, { status, headers: cors });
 return async (req: Request): Promise<Response> => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
  if (req.method !== 'POST') return reply(405, 'POST requis');
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) return reply(503, 'Service non configuré');
  const authorization = req.headers.get('authorization') ?? '';
  if (!authorization.startsWith('Bearer ')) return reply(401, 'Connexion requise');
  const serverHeaders = { apikey: env.SUPABASE_SERVICE_ROLE_KEY, Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}` };
  try {
   const identity = await request(`${env.SUPABASE_URL}/auth/v1/user`, { headers: { ...serverHeaders, Authorization: authorization } });
   if (!identity.ok) return reply(401, 'Connexion requise');
   const user = await identity.json();
   const { memberId } = await req.json();
   if (typeof memberId !== 'string' || !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(memberId)) return reply(400, 'Membre invalide');
   if (memberId === user.id) return reply(400, 'Vous ne pouvez pas retirer votre propre compte');
   const roleResponse = await request(`${env.SUPABASE_URL}/rest/v1/profiles?id=eq.${user.id}&select=role,archived_at`, { headers: serverHeaders });
   if (!roleResponse.ok) return reply(503, 'Vérification indisponible');
   const [profile] = await roleResponse.json();
   if (profile?.role !== 'admin' || profile.archived_at !== null) return reply(403, 'Administration requise');
   const targetResponse = await request(`${env.SUPABASE_URL}/rest/v1/profiles?id=eq.${memberId}&select=role,archived_at`, { headers: serverHeaders });
   if (!targetResponse.ok) return reply(503, 'Vérification indisponible');
   const [target] = await targetResponse.json();
   if (!target || target.archived_at !== null) return reply(404, 'Membre introuvable');
   if (target.role !== 'client') return reply(400, 'Retirez d’abord le rôle administrateur de ce membre');
   const removed = await request(`${env.SUPABASE_URL}/auth/v1/admin/users/${memberId}`, { method: 'DELETE', headers: serverHeaders });
   return removed.ok ? reply(200, 'Membre retiré; billets conservés') : reply(502, 'Retrait impossible; réessayez');
  } catch { return reply(500, 'Retrait impossible'); }
 };
}
