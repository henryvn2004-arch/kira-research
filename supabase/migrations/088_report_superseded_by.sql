-- A newer report on the same topic. The older one stays published and readable; pages and
-- library rows show "A newer report on this topic". Set by hand / reviewed SQL, never by the runner.
alter table public.living_reports
  add column if not exists superseded_by uuid references public.living_reports(id) on delete set null;
create index if not exists living_reports_superseded_by_idx on public.living_reports (superseded_by) where superseded_by is not null;
alter table public.living_reports drop constraint if exists living_reports_not_self_superseded;
alter table public.living_reports add constraint living_reports_not_self_superseded check (superseded_by is null or superseded_by <> id);
