// Фикстура контракта: корректный сюжет, покрывающий все теги и правила docs/ink-contract.md.
// Проходит npm run ink:check -- tests/fixtures/contract/main.ink --catalog tests/fixtures/catalog.ts

INCLUDE ../externals.ink
INCLUDE dispute.ink
INCLUDE rooms.ink

// Id предъявленной улики: движок пишет его перед выбором # present:* и стирает после.
VAR presented = ""

=== intro ===
Ночь. Квартира. # sfx:night_ambience
Под раковиной что-то шуршит. # speaker:hero
{flag("seneca_gone"): Под раковиной теперь тихо.}
-> DONE

=== ending_all_gone ===
Тараканы ушли. # ending:all_gone
-> DONE

=== ending_coexist ===
Вы живёте дальше вместе. # ending:coexist
-> DONE

=== ending_hero_leaves ===
Вы собираете чемодан. # ending:hero_leaves
-> DONE
