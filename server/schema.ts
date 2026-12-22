export const SCHEMA = `
create table if not exists skor (
  papan text not null,
  pemain text not null,
  nama text not null,
  waktu integer not null,
  rupa jsonb not null,
  jejak text not null,
  kapan timestamptz not null default now(),
  primary key (papan, pemain)
);
create index if not exists skor_urut on skor (papan, waktu, kapan);
create table if not exists ruang (
  kode text primary key,
  data jsonb not null,
  umum boolean not null default false,
  isi integer not null default 0,
  diubah timestamptz not null default now()
);
create index if not exists ruang_umum on ruang (diubah) where umum;
create table if not exists batas (
  kunci text primary key,
  jumlah integer not null,
  habis timestamptz not null
);
`;
