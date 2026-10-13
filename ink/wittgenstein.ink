// Витгенштейн Кафельный. Ванная, шов между плитками. Слабый полемист: говорит нумерованными тезисами,
// побеждается молчанием, языковой игрой или тапком (кочергу он уже проигрывал).
// Самообладание 3, ловушки по −1. Победа за один удачный ход (−100).

=== wittgenstein ===
~ used_items = ()
{ wittgenstein > 1:
    Из шва между плитками на вас смотрит тот же внимательный взгляд. Он ничего не говорит, и это, кажется, приветствие. # dispute:start:wittgenstein
    -> tea_rule ->
    -> thesis_1
}
В шве между плитками кафеля, над раковиной, стоит худой таракан в твидовом пиджаке с заплатами на локтях. В лапке у него крошечная кочерга. # dispute:start:wittgenstein
* [Добрый вечер. Вы живёте в моём кафеле.]
    1. Мир есть всё, что происходит. 1.1. Происходит здесь. # speaker:wittgenstein # emotion:calm
* [Добрый вечер. Я не помешаю вашему молчанию?]
    7. Не помешаете. Молчание не нарушается вопросом о молчании. # speaker:wittgenstein # emotion:calm # conviction:-5
* [Простите, что отвлекаю. Я читал ваш трактат. Не весь.]
    Не весь — честно. 6.54: кто понял, отбросит лестницу. Вы ещё на лестнице. # speaker:wittgenstein # emotion:calm # xp:rhetoric:1
* [Добрый вечер. Это кочерга?]
    2.1. Это кочерга. Вопрос осмыслен. # speaker:wittgenstein # emotion:calm # conviction:-5
* [Что вы тут делаете?]
    1. Мир есть всё, что происходит. Ваш вопрос не описывает факта. # speaker:wittgenstein # emotion:smug # conviction:+5
{ flag("diogen_gone"):
    Киник ушёл. Он говорил поступками, и это были осмысленные предложения. Единственный здесь. # speaker:wittgenstein # emotion:calm
}
{ flag("berkeley_gone"):
    Солипсист выбыл. Предложение «меня нет» он так и не смог построить, зато ушёл. # speaker:wittgenstein # emotion:calm
}
- Он представляется номерами. Витгенштейн Кафельный. Из «Философского словаря» вы помните: его «Логико-философский трактат» состоит из нумерованных тезисов, начинается словами «Мир есть всё, что происходит» и заканчивается тезисом о том, что о невыразимом следует молчать. # note:wittgenstein_school
-> tea_rule ->
-> thesis_1

= thesis_1
7. О чём невозможно говорить, о том следует молчать. # speaker:wittgenstein # emotion:smug
Он замолкает. Кочерга в лапке не шевелится.
- (t1)
+ (r1) [Промолчать.]
    { r1 > 1:
        {~Повторение предложения не прибавляет ему смысла. 4.0621.|Он уже слышал это. Выражение лица не меняется.|Сказанное дважды сказано один раз. Он ждёт.} # speaker:wittgenstein # emotion:calm
    - else:
        Вы молчите. Он молчит. Капает кран, и оба вы не комментируете.
    }
    + + [Молчать дальше.]
        Проходит минута. Витгенштейн опускает кочергу и очень тихо произносит: «6.54». Это тезис о лестнице, которую следует отбросить, поднявшись по ней.
        Он смотрит на дверь, за которой лестница. # emotion:defeated # conviction:-100
        -> wittgenstein_win
    * * [Ну что, помолчали?]
        Бессмысленно. # speaker:wittgenstein # emotion:smug # composure:-1
        -> t1
+ (r2) [Это не спор, это языковая игра. Правило игры: кто проиграл, тот съезжает.]
    { r2 > 1:
        {~Повторение предложения не прибавляет ему смысла. 4.0621.|Он уже слышал это. Выражение лица не меняется.|Сказанное дважды сказано один раз. Он ждёт.} # speaker:wittgenstein # emotion:calm
    - else:
        Языковые игры — мой поздний период. Я тогда уже сомневался в себе. # speaker:wittgenstein # emotion:shaken
    }
    + + [Значит, вы проиграли ещё в позднем периоде.]
        Он долго смотрит на кочергу, потом на вас, потом на кафель. # emotion:defeated # conviction:-100
        -> wittgenstein_win
    * * [Правила я придумал только что.]
        Правила, придуманные одним игроком, не правила. 202. Следовать правилу в одиночку невозможно. # speaker:wittgenstein # emotion:smug # composure:-1
        -> t1
* [Я требую, чтобы вы съехали.]
    Требование не является предложением о фактах. Бессмысленно. # speaker:wittgenstein # emotion:smug # composure:-1
    -> t1
* [Что значит «происходит здесь»?]
    4.121. Предложение показывает свою форму, но не может её высказать. Я здесь показываю. # speaker:wittgenstein # emotion:calm
    -> t1
+ (r3) [Предъявить тапок # present:slipper]
    { r3 > 1:
        {~Повторение предложения не прибавляет ему смысла. 4.0621.|Он уже слышал это. Выражение лица не меняется.|Сказанное дважды сказано один раз. Он ждёт.} # speaker:wittgenstein # emotion:calm # conviction:-100
    - else:
        Вы показываете тапок. Витгенштейн смотрит на него так, как смотрят на кочергу.
        В сорок шестом году, в Кембридже, он уже спорил с одним философом, держа в руке кочергу. Спор он не выиграл, и с тех пор при виде орудия уходит сам.
        Он аккуратно кладёт кочергу на край раковины и выбирается из шва. # emotion:defeated # conviction:-100
    }
    -> wittgenstein_win
+ [Предъявить что-то другое # present:*]
    -> wittgenstein_items ->
    -> t1

=== wittgenstein_items ===
{
- presented == "hegel" and not (used_items ? hegel):
    ~ used_items += hegel
    Вы показываете том Гегеля.
    Он не берёт. Гегеля он не читал принципиально и не видит причин начинать в ванной. # composure:-1
- presented == "mirror" and not (used_items ? mirror):
    ~ used_items += mirror
    Вы подносите зеркальце.
    Зеркало показывает Витгенштейна. Высказать это оно не может. 4.121. # speaker:wittgenstein # emotion:calm # composure:-1
- presented == "house_register" and not (used_items ? house_register):
    ~ used_items += house_register
    Вы показываете выписку из домовой книги.
    Предложение о факте. Истинное. Не относится к делу. # speaker:wittgenstein # emotion:calm # composure:-1
- presented == "zhkh_receipt" and not (used_items ? zhkh_receipt):
    ~ used_items += zhkh_receipt
    Вы показываете квитанцию ЖКХ.
    4.1. Предложение изображает факт. Квитанция изображает факт: вы платите. Факт отмечен, вопроса нет. # speaker:wittgenstein # emotion:calm # composure:-1
- presented == "crumbs" and not (used_items ? crumbs):
    ~ used_items += crumbs
    Вы высыпаете немного крошек.
    Крошки не являются предложениями. Он сметает их кочергой в шов и молчит. # composure:-1
- presented == "boric_acid" and not (used_items ? boric_acid):
    ~ used_items += boric_acid
    Вы показываете банку борной кислоты.
    6.4. Все предложения равноценны. Все яды тоже. Уберите. # speaker:wittgenstein # emotion:calm # composure:-1
- presented == "lightbulb" and not (used_items ? lightbulb):
    ~ used_items += lightbulb
    Вы показываете запасную лампочку.
    Свет показывает, но не высказывает. Он кивает лампочке, как коллеге. # composure:-1
- presented == "alarm_clock" and not (used_items ? alarm_clock):
    ~ used_items += alarm_clock
    Вы ставите рядом будильник «Слава».
    Будильник звонит. 6.3611. Время нельзя измерить само по себе. Он выключает его кочергой. # composure:-1
- presented == "seneca_letters" and not (used_items ? seneca_letters):
    ~ used_items += seneca_letters
    Вы показываете тетрадь Сенеки.
    Письма. Сенека писал о том, о чём следует молчать, и писал много. Он закрывает тетрадь на первой странице. # composure:-1
- presented == "party_card" and not (used_items ? party_card):
    ~ used_items += party_card
    Вы показываете партбилет товарища Рыжего.
    Партбилет. Предложение «я член партии» не изображает ни одного факта мира. Он возвращает книжицу через шов. # speaker:wittgenstein # emotion:calm # composure:-1
- presented == "soap_dish" and not (used_items ? soap_dish):
    ~ used_items += soap_dish
    Вы показываете мыльницу Диогена.
    1.13. Факты в логическом пространстве образуют мир. Пустая мыльница — тоже факт. Он ставит её ровно и больше на неё не смотрит. # composure:-1
- (presented == "house_register" and used_items ? house_register) or (presented == "slipper" and used_items ? slipper) or (presented == "zhkh_receipt" and used_items ? zhkh_receipt) or (presented == "crumbs" and used_items ? crumbs) or (presented == "boric_acid" and used_items ? boric_acid) or (presented == "lightbulb" and used_items ? lightbulb) or (presented == "mirror" and used_items ? mirror) or (presented == "hegel" and used_items ? hegel) or (presented == "alarm_clock" and used_items ? alarm_clock) or (presented == "seneca_letters" and used_items ? seneca_letters) or (presented == "party_card" and used_items ? party_card) or (presented == "soap_dish" and used_items ? soap_dish):
    Он смотрит на вещь. Он уже смотрел. # composure:-1
- else:
    Он смотрит на предмет и ничего не говорит. О предмете, видимо, невозможно говорить. # composure:-1
}
->->

=== wittgenstein_win ===
Витгенштейн Кафельный выбирается из шва и застёгивает пиджак. # emotion:defeated
6.54. Лестницу следует отбросить, поднявшись по ней. # speaker:wittgenstein
Он выходит на лестницу, и отбрасывать её, судя по звуку, не торопится. # xp:logic:5 # flag:wittgenstein_gone # note:wittgenstein_won # dispute:end
-> DONE

=== wittgenstein_lose ===
Вы обнаруживаете, что уже некоторое время объясняете шву между плитками, что такое квартира. Шов молчит.
Бессмысленно. # speaker:wittgenstein # emotion:smug
Вы идёте пить чай. Молча. # note:wittgenstein_lost # dispute:end
{ defeats() >= 3:
    ~ left_via_sokrat = false
    -> ending_hero_leaves
}
-> DONE
