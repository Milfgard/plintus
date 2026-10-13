// Кампания-заглушка для «наивного игрока» (tools/ink/balance.ts): в каждом диспуте из семи
// действий выигрывает одно, остальные стоят Самообладания. Случайный игрок то проходит
// оба диспута, то трижды уходит пить чай — и тогда кампания кончается концовкой hero_leaves.

INCLUDE ../../externals.ink

VAR presented = ""

=== intro ===
Вступление.
-> DONE

=== seneca ===
Сенека под раковиной. # dispute:start:seneca
- (top)
+ [Возразить по существу]
    Сенека повержен. # conviction:-100
    -> seneca_win
+ [Нагрубить]
    Мимо. # composure:-1
    -> top
+ [Пригрозить]
    Мимо. # composure:-1
    -> top
+ [Вздохнуть]
    Мимо. # composure:-1
    -> top
+ [Перебить]
    Мимо. # composure:-1
    -> top
+ [Махнуть рукой]
    Мимо. # composure:-1
    -> top
+ [Предъявить что-то # present:*]
    Вещь как вещь. # composure:-1
    -> top

=== seneca_win ===
Сенека уходит. # flag:seneca_gone # dispute:end
-> DONE

=== seneca_lose ===
Вы идёте пить чай. # dispute:end
{defeats() >= 3: -> ending_hero_leaves | -> DONE}

=== ryzhiy ===
Рыжий у плиты. # dispute:start:ryzhiy
- (top)
+ [Возразить по существу]
    Рыжий повержен. # conviction:-100
    -> ryzhiy_win
+ [Нагрубить]
    Мимо. # composure:-1
    -> top
+ [Пригрозить]
    Мимо. # composure:-1
    -> top
+ [Вздохнуть]
    Мимо. # composure:-1
    -> top
+ [Перебить]
    Мимо. # composure:-1
    -> top
+ [Махнуть рукой]
    Мимо. # composure:-1
    -> top
+ [Предъявить что-то # present:*]
    Вещь как вещь. # composure:-1
    -> top

=== ryzhiy_win ===
Рыжий уходит. # flag:ryzhiy_gone # dispute:end
-> DONE

=== ryzhiy_lose ===
Вы идёте пить чай. # dispute:end
{defeats() >= 3: -> ending_hero_leaves | -> DONE}

=== ending_hero_leaves ===
Вы собираете чемодан. # ending:hero_leaves
-> DONE
