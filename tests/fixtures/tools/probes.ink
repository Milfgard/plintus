// Ветки туннеля улик различаются по presented, поэтому обходчик пробует каждую улику инвентаря.
// У выписки и тапка в туннеле по своей ошибке — обе находятся даже за один проход,
// хотя случайный игрок почти всегда сразу побеждает. Прочие улики побеждают: победы проб
// не должны попадать в статистику проходов (в каждом проходе ровно одна победа).

INCLUDE ../externals.ink

VAR presented = ""

=== intro ===
Вступление.
-> DONE

=== seneca ===
Сенека под раковиной. # dispute:start:seneca
{ seneca == 1:
    У раковины стоит тапок. # give:slipper
}
- (top)
+ [Возразить]
    Сенека повержен. # conviction:-100
    -> seneca_win
+ [Возразить иначе]
    Сенека повержен. # conviction:-100
    -> seneca_win
+ [Возразить по-другому]
    Сенека повержен. # conviction:-100
    -> seneca_win
+ [Предъявить что-то # present:*]
    -> seneca_items ->
    -> top

=== seneca_items ===
{ presented:
- "house_register":
    Выписка снова у вас. # give:house_register
- "slipper":
    Тапок снова у вас. # give:slipper
- else:
    Сенеке нечего возразить. # conviction:-100
}
->->

=== seneca_win ===
Сенека уходит. # dispute:end
-> DONE

=== seneca_lose ===
Сенека остаётся. # dispute:end
{defeats() >= 3: -> ending_hero_leaves | -> DONE}

=== ending_hero_leaves ===
Вы собираете чемодан. # ending:hero_leaves
-> DONE
