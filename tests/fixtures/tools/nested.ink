// Вложенные точки выбора — реплики-продолжения `+ +` / `* *` внутри ветки: после ответа таракана
// игрок сам выбирает, как продолжить. Кнопки предъявления в них нет, present:* не нужен.
// У Сенеки всё по правилам. У Рыжего в точке выбора тезиса нет present:* — это ошибка present_missing,
// а его вложенная точка ошибок не даёт.

INCLUDE ../externals.ink

VAR presented = ""

=== intro ===
Вступление.
-> DONE

=== seneca ===
Сенека под раковиной. # dispute:start:seneca
- (t1)
+ [Везде — значит, и на лестничной клетке.]
    На лестничной клетке дует. # speaker:seneca
    + + [Вам безразлично.]
        Мне безразлично. # speaker:seneca # conviction:-100
        -> seneca_win
    * * [Там правда дует. Возьмите простыню.]
        Простыня — внешнее. # speaker:seneca # composure:-1
        -> t1
+ [Предъявить что-то # present:*]
    Вещь как вещь. # speaker:seneca # composure:-1
    -> t1

=== seneca_win ===
Сенека уходит. # flag:seneca_gone # dispute:end
-> DONE

=== seneca_lose ===
Сенека остаётся. # dispute:end
{defeats() >= 3: -> ending_hero_leaves | -> DONE}

=== ryzhiy ===
Рыжий у плиты. # dispute:start:ryzhiy
- (t1)
+ [Спросить про взносы]
    Взносы — дело добровольное. # speaker:ryzhiy
    + + [Тогда я не плачу.]
        Это саботаж. # speaker:ryzhiy # conviction:-100
        -> ryzhiy_win
    * * [Сколько?]
        Сколько не жалко. # speaker:ryzhiy # composure:-1
        -> t1

=== ryzhiy_win ===
Рыжий уходит. # flag:ryzhiy_gone # dispute:end
-> DONE

=== ryzhiy_lose ===
Рыжий торжествует. # dispute:end
{defeats() >= 3: -> ending_hero_leaves | -> DONE}

=== ending_all_gone ===
Тараканы ушли. # ending:all_gone
-> DONE

=== ending_coexist ===
Вы живёте дальше вместе. # ending:coexist
-> DONE

=== ending_hero_leaves ===
Вы собираете чемодан. # ending:hero_leaves
-> DONE
