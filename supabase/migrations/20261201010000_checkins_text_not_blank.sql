-- Todi M1: reject check-ins made only of whitespace (tabs, newlines, ...).
-- btrim() strips spaces only, so the original check let '\n\t' through.

alter table public.checkins
  drop constraint checkins_text_check,
  add constraint checkins_text_check
    check (text ~ '[^[:space:]]' and char_length(text) <= 20000);
