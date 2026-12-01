-- Remove per-match appearance and assist tracking; goals remain the only player stat.
alter table public.match_stats drop column if exists played;
alter table public.match_stats drop column if exists assists;
