// Диспут по всем правилам: продвигающие реплики и present:* через «+», побочные — через «*»,
// в каждой точке выбора тезиса есть present:* (во вложенной точке, репликах-продолжениях, его нет),
// улики без своей реплики разбирает туннель seneca_items,
// последний тезис заканчивается явным -> seneca_win, третье поражение ведёт к концовке.

=== seneca ===
{seneca > 1:Опять вы.|Под раковиной сидит таракан в простыне.} # dispute:start:seneca
-> thesis_1

= thesis_1
Мне безразлично, где жить. # speaker:seneca # emotion:smug
- (t1)
+ [Если безразлично, почему не уйти?]
    Переезд тоже безразличен. # speaker:seneca # emotion:shaken # conviction:-30
    -> thesis_2
+ [Указать на противоречие # req:logic:25]
    Таракан долго молчит. # emotion:shaken # conviction:-45 # xp:logic:5
    -> thesis_2
* [Нагрубить]
    Грубость — тоже суждение. # speaker:seneca # composure:-2
    -> t1
+ [Предъявить тапок # present:slipper]
    Тапок — предпочитаемое безразличное. # speaker:seneca # conviction:-20
    -> thesis_2
+ [Предъявить что-то другое # present:*]
    -> seneca_items ->
    -> t1

= thesis_2
Мудрец везде дома. # speaker:seneca # emotion:calm
{conviction() < 60: Он заметно нервничает.}
- (t2)
+ [Везде — значит и на лестнице.]
    Мне безразлично. # speaker:seneca # emotion:defeated # conviction:-35
    -> seneca_win
+ [Сослаться на Шопенгауэра # req:rhetoric:30 # req:logic:25]
    Шопенгауэр был пессимистом. Это меняет дело. # speaker:seneca # conviction:-50 # xp:rhetoric:5
    -> seneca_win
// Реплики-продолжения: вложенная точка выбора, без present:* и без кнопки предъявления.
+ [Мудрец — это вы?]
    Мудрец — тот, кто не спорит. # speaker:seneca
    + + [Тогда не спорьте и уходите.]
        Довод принят. # speaker:seneca # emotion:defeated # conviction:-35
        -> seneca_win
    * * [Я тоже мудрец.]
        Мудрец не говорит о себе. # speaker:seneca # composure:-1
        -> t2
+ {has("house_register")} [Напомнить о прописке]
    Прописка — внешнее. # speaker:seneca # composure:-1
    -> t2
* [Это мой дом!]
    Собственность — мнение. # speaker:seneca # composure:-1
    -> t2
+ [Предъявить что-то другое # present:*]
    -> seneca_items ->
    -> t2

// Туннель разбора улик: какую улику предъявили, ветка узнаёт по переменной presented.
// Несколько условий — только в форме { - условие: … - else: … }: «{ условие: … - условие: … }» Ink не компилирует.
=== seneca_items ===
{
- presented == "slipper":
    У вас сорок третий. Я представлял сорок пятый. # speaker:seneca # emotion:smug # composure:-1
- presented == "house_register":
    Вещь как вещь. # speaker:seneca # composure:-1
- else:
    Ещё одна вещь. # speaker:seneca # composure:-1
}
->->

=== seneca_win ===
Сенека складывает простыню. # emotion:defeated
Возьмите мои письма. # speaker:seneca # give:seneca_letters
Он уходит в вентиляцию. # xp:logic:10 # xp:rhetoric:10 # flag:seneca_gone # dispute:end
-> DONE

=== seneca_lose ===
Вы теряете нить. # speaker:voice_logic
Запишем, на чём вы споткнулись. # note:fixture_note # xp:logic:-5 # dispute:end
{defeats() >= 3: -> ending_hero_leaves | -> DONE}
