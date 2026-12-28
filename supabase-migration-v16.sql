-- Agenda do Google na conta das aulas: guarda qual evento corresponde a cada aula.
-- Rode ANTES de publicar a versão nova.
alter table classes add column if not exists google_event_id text;

create index if not exists classes_google_event_idx on classes(google_event_id text_pattern_ops)
  where google_event_id is not null;
