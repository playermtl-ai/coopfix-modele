import { createRemoveMemberHandler } from './handler.ts';
Deno.serve(createRemoveMemberHandler({
 SUPABASE_URL: Deno.env.get('SUPABASE_URL') ?? '',
 SUPABASE_SERVICE_ROLE_KEY: Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
}));
