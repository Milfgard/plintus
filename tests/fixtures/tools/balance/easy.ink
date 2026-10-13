// Кампания-заглушка для модели баланса (tools/ink/balance.ts): два диспута, улика по presented,
// параметры растут победами. Числа подобраны под проверки tests/tools/balance.test.ts.

INCLUDE ../../externals.ink

VAR presented = ""

=== intro ===
У хлебницы стоит тапок. # give:slipper
-> DONE

// Сенека: реплика с req закрыта (15 < 25). Тапок через туннель побеждает с одного хода —
// «средний игрок» находит его, только если пробует каждую улику инвентаря отдельно.
=== seneca ===
Сенека под раковиной. # dispute:start:seneca
- (top)
+ [Возразить]
    Сенека задумался. # speaker:seneca # conviction:-30
    -> top
+ [Указать на противоречие # req:logic:25]
    Сенека повержен. # conviction:-100 # xp:logic:5
    -> seneca_win
+ [Предъявить что-то # present:*]
    -> seneca_items ->
    -> top

=== seneca_items ===
{ presented:
- "slipper":
    Тапок решает спор. # speaker:seneca # conviction:-100
- else:
    Вещь как вещь. # speaker:seneca # composure:-1
}
->->

=== seneca_win ===
Сенека уходит. # xp:logic:10 # xp:rhetoric:10 # flag:seneca_gone # dispute:end
-> DONE

=== seneca_lose ===
Вы идёте пить чай. # xp:logic:-5 # dispute:end
{defeats() >= 3: -> ending_hero_leaves | -> DONE}

// Рыжий: реплика с req уже открыта (Логика 25 после Сенеки). Маркс растит Риторику,
// силлогизм — Логику: по ним виден упор игрока на один параметр.
=== ryzhiy ===
Рыжий у плиты. # dispute:start:ryzhiy
- (top)
+ [Сослаться на Маркса]
    Маркс со мной согласен. # speaker:ryzhiy # conviction:-50 # xp:rhetoric:5
    -> top
+ [Разобрать силлогизм]
    Силлогизм не сходится. # speaker:ryzhiy # conviction:-50 # xp:logic:5
    -> top
+ [Процитировать устав # req:logic:25]
    Устав на вашей стороне. # conviction:-100 # xp:logic:5
    -> ryzhiy_win
+ [Предъявить что-то # present:*]
    Это частная собственность. # speaker:ryzhiy # composure:-1
    -> top

=== ryzhiy_win ===
Рыжий уходит. # flag:ryzhiy_gone # dispute:end
-> DONE

=== ryzhiy_lose ===
Рыжий торжествует. # xp:rhetoric:-5 # dispute:end
{defeats() >= 3: -> ending_hero_leaves | -> DONE}

=== ending_hero_leaves ===
Вы собираете чемодан. # ending:hero_leaves
-> DONE
