-- Aulas pelo Google Meet + controle das gravações
-- Rode ANTES de publicar a versão nova: as telas já leem estas colunas.
-- As colunas do Zoom continuam existindo, para os links antigos funcionarem.

alter table classes
  add column if not exists meet_space_name   text,
  add column if not exists meet_join_url     text,
  add column if not exists meet_cohost_email text;

create index if not exists classes_meet_space_idx on classes(meet_space_name)
  where meet_space_name is not null;

create table if not exists class_recordings (
  id              uuid primary key default gen_random_uuid(),
  class_id        uuid references classes(id) on delete set null,
  meet_space_name text not null,
  recording_name  text not null unique,       -- identificador da gravação no Meet
  drive_file_id   text not null,
  view_url        text not null,
  started_at      timestamptz not null,
  ended_at        timestamptz,
  size_bytes      bigint,
  shared_at       timestamptz,                -- link liberado para quem recebe o e-mail
  claimed_at      timestamptz,                -- evita dois envios ao mesmo tempo
  emailed_at      timestamptz,
  emailed_to      text,                       -- vazio = a família não recebeu; não apaga
  expires_at      timestamptz,                -- 15 dias depois do envio
  keep            boolean not null default false, -- "guardar": nunca apagar sozinho
  deleted_at      timestamptz,
  last_error      text,
  created_at      timestamptz not null default now()
);

create index if not exists class_recordings_class_idx   on class_recordings(class_id);
create index if not exists class_recordings_expires_idx on class_recordings(expires_at) where deleted_at is null;

-- Avisos à gestão, para não repetir o mesmo aviso a cada verificação
create table if not exists system_alerts (
  key          text primary key,
  last_sent_at timestamptz not null default now()
);

alter table class_recordings enable row level security;
alter table system_alerts    enable row level security;

create policy "admin_all_class_recordings" on class_recordings for all using (auth.role() = 'authenticated');
create policy "admin_all_system_alerts"    on system_alerts    for all using (auth.role() = 'authenticated');
