-- A study is a saved network with a question, an outline and a conclusion. The
-- text lives in one nullable column beside the network it belongs to, so it is
-- covered by the same row-level security and goes when the network goes.
--
-- Networks without a study keep null. The app never sends null for a study it
-- does not know about, so an older copy of the site cannot erase one.
-- Re-runnable, and safe while the site that is live now keeps running.

alter table public.networks add column if not exists study jsonb;

alter table public.networks drop constraint if exists networks_study_is_object;
alter table public.networks add constraint networks_study_is_object
  check (study is null or jsonb_typeof(study) = 'object');

-- Let the REST API see the new column at once.
notify pgrst, 'reload schema';
