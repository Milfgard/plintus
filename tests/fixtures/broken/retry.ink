// Единственная свободная реплика написана через «*»: в первой попытке всё в порядке,
// а при повторной попытке после поражения игроку нечего сказать.

INCLUDE ../externals.ink

VAR presented = ""

=== intro ===
Вступление.
-> DONE

=== seneca ===
Сенека под раковиной. # dispute:start:seneca
* [Единственная свободная реплика]
    Мимо. # composure:-100
    -> seneca_win
+ [Опровергнуть # req:logic:25]
    Опровергнут. # conviction:-100
    -> seneca_win
+ [Предъявить улику # present:*]
    Мимо. # composure:-100
    -> seneca_win

=== seneca_win ===
Сенека уходит. # dispute:end
-> DONE

=== seneca_lose ===
Сенека остаётся. # dispute:end
-> DONE
