-- Keep invites simple: no revoking. Members create links and see their own invitations;
-- a link works once and expires after 14 days.
drop function public.revoke_invite(text);
