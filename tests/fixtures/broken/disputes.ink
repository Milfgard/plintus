// Намеренно сломанные диспуты — каждый философ нарушает своё правило контракта.
// Обязательный в диспуте present:* есть у всех, кроме тех, кто нарушает правила предъявления.

INCLUDE ../externals.ink

VAR presented = ""

=== intro ===
Вступление.
-> DONE

// diogen: нет diogen_lose, нет явного -> diogen_win, без навыка тезис ходит по кругу.
=== diogen ===
Диоген в мыльнице. # dispute:start:diogen
- (loop)
+ [Спросить про бочку]
    Бочка — это мыльница. # speaker:diogen
    -> loop
+ [Опровергнуть # req:logic:100]
    Опровергнут. # conviction:-100
    -> loop
+ [Предъявить улику # present:*]
    Бочка — это мыльница. # speaker:diogen
    -> loop

=== diogen_win ===
Диоген уходит. # dispute:end
-> DONE

// berkeley: нет свободной реплики, есть present:slipper без present:*.
=== berkeley ===
Беркли под шкафом. # dispute:start:berkeley
+ [Возразить по-научному # req:rhetoric:25]
    Возражение принято. # conviction:-100
    -> berkeley_win
+ [Предъявить тапок # present:slipper]
    Тапок существует, пока его воспринимают. # conviction:-100
    -> berkeley_win

=== berkeley_win ===
Беркли исчезает. # dispute:end
-> DONE

=== berkeley_lose ===
Беркли остаётся. # dispute:end
-> DONE

// sartrakan: сцена доходит до -> DONE внутри диспута.
=== sartrakan ===
Сартракан в пепельнице. # dispute:start:sartrakan
+ [Пожать плечами]
    Существование предшествует сущности. # speaker:sartrakan
    -> DONE
+ [Победить]
    Он уходит. # conviction:-100
    -> sartrakan_win
+ [Предъявить улику # present:*]
    Он уходит. # conviction:-100
    -> sartrakan_win

=== sartrakan_win ===
Сартракан уходит. # dispute:end
-> DONE

=== sartrakan_lose ===
Сартракан остаётся. # dispute:end
-> DONE

// sokrat: первая строка не начинает диспут.
=== sokrat ===
Сократ молчит.
Сократ задаёт вопрос. # dispute:start:sokrat
+ [Ответить]
    Ответ. # conviction:-100
    -> sokrat_win
+ [Предъявить улику # present:*]
    Ответ. # conviction:-100
    -> sokrat_win

=== sokrat_win ===
Сократ уходит. # dispute:end
-> DONE

=== sokrat_lose ===
Сократ остаётся. # dispute:end
-> DONE

// ryzhiy: продвигающая реплика и present:* через «*» — к повторной попытке их уже нет.
=== ryzhiy ===
Рыжий у плиты. # dispute:start:ryzhiy
- (top)
* [Сослаться на Маркса]
    Маркс со мной согласен. # conviction:-40
    -> top
+ [Поспорить о собственности]
    Собственность — кража. # composure:-3
    -> top
* [Предъявить что-то # present:*]
    Это частная собственность. # composure:-3
    -> top
+ [Предъявить тапок # present:slipper]
    Тапок пролетариата. # conviction:-100
    -> ryzhiy_win

=== ryzhiy_win ===
Рыжий уходит. # dispute:end
-> DONE

=== ryzhiy_lose ===
Рыжий торжествует. # dispute:end
-> DONE
