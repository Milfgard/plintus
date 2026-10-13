// Поражения за игру («чашки чая»). У Сенеки третье поражение уводит в концовку hero_leaves —
// это не ошибка и не тупик. У Рыжего перехода нет: третье поражение игру не заканчивает.

INCLUDE ../externals.ink

VAR presented = ""

=== intro ===
Вступление.
-> DONE

=== seneca ===
Сенека под раковиной. # dispute:start:seneca
- (top)
+ [Возразить]
    Сенека задумался. # speaker:seneca # conviction:-50
    -> top
+ [Нагрубить]
    Грубость — тоже суждение. # speaker:seneca # composure:-2
    -> top
+ [Довести мысль до конца # req:logic:50]
    Сенека повержен. # conviction:-100
    -> seneca_win
+ [Предъявить что-то # present:*]
    Вещь как вещь. # speaker:seneca # composure:-1
    -> top

=== seneca_win ===
Сенека уходит. # xp:logic:10 # flag:seneca_gone # dispute:end
-> DONE

=== seneca_lose ===
Вы идёте пить чай. # xp:logic:-5 # dispute:end
{defeats() >= 3: -> ending_hero_leaves | -> DONE}

=== ryzhiy ===
Рыжий у плиты. # dispute:start:ryzhiy
- (top)
+ [Поспорить о собственности]
    Собственность — кража. # speaker:ryzhiy # composure:-3
    -> top
+ [Сослаться на Маркса # req:rhetoric:50]
    Маркс со мной согласен. # conviction:-100
    -> ryzhiy_win
+ [Предъявить что-то # present:*]
    Это частная собственность. # speaker:ryzhiy # composure:-3
    -> top

=== ryzhiy_win ===
Рыжий уходит. # flag:ryzhiy_gone # dispute:end
-> DONE

=== ryzhiy_lose ===
Рыжий торжествует. # dispute:end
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
