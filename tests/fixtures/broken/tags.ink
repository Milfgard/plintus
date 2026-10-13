// Намеренно сломанные теги и вызовы — каждая строка нарушает одно правило контракта.

INCLUDE ../externals.ink

VAR presented = ""

=== intro ===
Неизвестный ключ. # mood:happy
Неверное число аргументов. # xp:logic
Неизвестная улика. # give:sock
Тег реплики на строке. # req:logic:25
* [Тег строки в скобках # conviction:-10]
    -> DONE
* Тег реплики до скобок # req:logic:30 [и дальше]
    -> DONE
* [Сочетание present и req # present:slipper # req:logic:25]
    -> DONE
+ [Свободная реплика]
    -> DONE
* [Одноразовый запасной вариант # present:*]
    -> DONE
* [Реплика {has("slipper"):с тапком|без тапка}]
    -> DONE
* [Неизвестный навык в условии] {skill("magic") > 1: Магия.}
    -> DONE
* [Конец через END]
    -> END
