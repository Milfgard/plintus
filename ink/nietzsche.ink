// Ницше Сервантский. Комната, верхняя полка серванта, за сервизом. Слабый полемист: что его не убивает, делает сильнее,
// поэтому он уходит закаляться на лестницу сам. Побеждается своим же афоризмом или борной кислотой.
// Самообладание 3, ловушки по −1. Победа за один удачный ход (−100).

=== nietzsche ===
~ used_items = ()
{ nietzsche > 1:
    На верхней полке серванта по-прежнему холодно. Ницше кутается в плед и смотрит на вас с презрением, в котором заметна простуда. # dispute:start:nietzsche
    -> tea_rule ->
    -> thesis_1
}
На верхней полке серванта, за чайным сервизом, сидит таракан в потёртом сюртуке и шерстяном пледе. Усы закрывают ему пол-лица, брови сдвинуты. # dispute:start:nietzsche
* [Добрый вечер. Вы живёте в моём серванте.]
    Я живу на вершине. Выше в этой комнате только пыль, и она мне не ровня. # speaker:nietzsche # emotion:smug
* [Добрый вечер. Я не помешаю вам на вершине?]
    Спрашивать разрешения — рабское. Мешайте, если можете, а если спрашиваете, то не можете. # speaker:nietzsche # emotion:smug # conviction:+5
* [Простите, что беспокою. Я читал вас в юности.]
    В юности меня все читают. Потом женятся. Садитесь, но не рядом с сахарницей, она моя. # speaker:nietzsche # emotion:calm # xp:rhetoric:1
* [Добрый вечер. Вам там не холодно?]
    Холодно. Вершины холодны, это их достоинство. Вы первый, кто спросил, и мне это неприятно. # speaker:nietzsche # emotion:calm # conviction:-5
* [Слезайте. Сервиз не для тараканов.]
    Приказ. Наконец-то воля, а не просьба. Слезать не умею, но вас уважаю, это редкость. # speaker:nietzsche # emotion:calm # conviction:-5
{ flag("sartrakan_gone"):
    Сартракан ушёл? Он страдал за ковром, как в санатории. Настоящее страдание не курит. # speaker:nietzsche # emotion:smug
}
{ flag("seneca_gone"):
    Стоик убыл в вентиляцию. Стоики — рабская мораль с хорошей осанкой, но осанку я ему прощаю. # speaker:nietzsche # emotion:calm
}
- Он представляется: Ницше Сервантский. Из «Философского словаря» вы помните: Ницше провозгласил смерть Бога, сверхчеловека и волю к власти, писал афоризмами, любил горы и каждое лето уезжал в Сильс-Марию. # note:nietzsche_school
-> tea_rule ->
-> thesis_1

= thesis_1
Что меня не убивает, делает меня сильнее. Дихлофос меня не убил. Я сверхтаракан, а вы последний жилец, и мне вас не жаль. # speaker:nietzsche # emotion:smug
- (t1)
+ (r1) [Что вас не убивает, делает вас сильнее. На лестнице холодно.]
    { r1 > 1:
        {~Вечное возвращение той же фразы. Я предупреждал.|Вы повторяетесь. Слабые повторяются, сильные молчат. Молчите.|Слышал. Во второй раз это звучит как мораль, а мораль я презираю.} # speaker:nietzsche # emotion:smug
    - else:
        Холодно. # speaker:nietzsche # emotion:shaken
    }
    + + [И это вас не убьёт.]
        Он смотрит на окно, за которым дует, и в глазах у него появляется выражение человека, увидевшего вершину.
        Не убьёт. Сделает сильнее. Я пойду закаляться. # speaker:nietzsche # emotion:defeated # conviction:-100
        -> nietzsche_win
    * * [Возьмите плед потеплее.]
        Плед? Сострадание! Худший из пороков, вы предложили мне его прямо в лицо. Я остаюсь из презрения. # speaker:nietzsche # emotion:smug # composure:-1 # conviction:+10
        -> t1
+ (r2) [Сверхтаракан не нуждается в серванте. Сервиз нужен последнему таракану.]
    { r2 > 1:
        {~Вечное возвращение той же фразы. Я предупреждал.|Вы повторяетесь. Слабые повторяются, сильные молчат. Молчите.|Слышал. Во второй раз это звучит как мораль, а мораль я презираю.} # speaker:nietzsche # emotion:smug
    - else:
        Он смотрит на чашки. Чашки смотрят на него золотыми ободками.
        Последнему… # speaker:nietzsche # emotion:shaken
    }
    + + [Сверхтаракан живёт на вершине. Вершина — девятый этаж, лестница там.]
        Девятый. Выше серванта на восемь этажей. Там дует, и это пойдёт мне на пользу. # speaker:nietzsche # emotion:defeated # conviction:-100
        -> nietzsche_win
    * * [Так кто вы?]
        Кто я? Это вопрос для слабых. Сильный не спрашивает, сильный сидит выше всех. # speaker:nietzsche # emotion:smug # composure:-1
        -> t1
* [Бог умер, а вы живы. Как так?]
    Это к Беркли. Он всех воспринимает, пусть объяснит. Я занимаюсь волей, а не бухгалтерией. # speaker:nietzsche # emotion:smug # composure:-1
    -> t1
* [Вам, наверное, одиноко.]
    Одиноко! Вы меня жалеете. Запомните этот момент: вы жалели сверхтаракана, а он вас презирал. # speaker:nietzsche # emotion:smug # composure:-1 # conviction:+10
    -> t1
+ (r3) [Предъявить банку борной кислоты # present:boric_acid]
    { r3 > 1:
        {~Вечное возвращение той же фразы. Я предупреждал.|Вы повторяетесь. Слабые повторяются, сильные молчат. Молчите.|Слышал. Во второй раз это звучит как мораль, а мораль я презираю.} # speaker:nietzsche # emotion:smug # conviction:-100
    - else:
        Вы ставите на полку серванта банку борной кислоты.
        Ницше смотрит на неё с восторгом, какого вы в этой квартире ещё не видели.
        Испытание! Что меня не убивает… # speaker:nietzsche # emotion:shaken
        Он берёт банку обеими передними лапами и, не договорив, уходит с ней к двери. Становиться сильнее он предпочитает на лестнице, где никто не видит. # emotion:defeated # conviction:-100
    }
    -> nietzsche_win
+ [Предъявить что-то другое # present:*]
    -> nietzsche_items ->
    -> t1

=== nietzsche_items ===
{
- presented == "mirror" and not (used_items ? mirror):
    ~ used_items += mirror
    Вы подносите зеркальце. Ницше долго разглядывает усы.
    Так вот кого я вечно возвращаю. # speaker:nietzsche # emotion:calm # composure:-1
- presented == "seneca_letters" and not (used_items ? seneca_letters):
    ~ used_items += seneca_letters
    Вы показываете тетрадь Сенеки.
    Стоики. Рабская мораль с хорошей осанкой. # speaker:nietzsche # emotion:smug # composure:-1
- presented == "party_card" and not (used_items ? party_card):
    ~ used_items += party_card
    Вы показываете партбилет товарища Рыжего.
    Стадо с печатью. Уберите, у меня от этого мигрень. # speaker:nietzsche # emotion:smug # composure:-1
- presented == "hegel" and not (used_items ? hegel):
    ~ used_items += hegel
    Вы показываете том Гегеля.
    Он отодвигается от книги вглубь полки так далеко, как позволяет сервиз. # composure:-1
- presented == "house_register" and not (used_items ? house_register):
    ~ used_items += house_register
    Вы показываете выписку из домовой книги.
    Домовая книга. Стадо ведёт учёт стада. Я там значусь? Вычеркните, сверхтаракан не прописывается. # speaker:nietzsche # emotion:smug # composure:-1
- presented == "slipper" and not (used_items ? slipper):
    ~ used_items += slipper
    Вы показываете тапок.
    Тапок. Орудие последнего жильца. Что меня не убивает… Вы ведь не ударите? Жаль. Стал бы сильнее. # speaker:nietzsche # emotion:smug # composure:-1
- presented == "zhkh_receipt" and not (used_items ? zhkh_receipt):
    ~ used_items += zhkh_receipt
    Вы показываете квитанцию ЖКХ.
    Квитанция. Платят рабы. Я не плачу, и это моя воля к власти в её коммунальной форме. # speaker:nietzsche # emotion:smug # composure:-1
- presented == "crumbs" and not (used_items ? crumbs):
    ~ used_items += crumbs
    Вы высыпаете немного крошек.
    Крошки. Подаяние. Вы хотите, чтобы я был благодарен? Благодарность — мораль рабов. Хлеб уберите, я его съем позже, из презрения. # speaker:nietzsche # emotion:smug # composure:-1
- presented == "lightbulb" and not (used_items ? lightbulb):
    ~ used_items += lightbulb
    Вы показываете запасную лампочку.
    Свет. Вы принесли свет сверхтаракану? Я сам свет. Шестьдесят ватт против Заратустры — смешно, но вкрутите, тут темно. # speaker:nietzsche # emotion:smug # composure:-1
- presented == "alarm_clock" and not (used_items ? alarm_clock):
    ~ used_items += alarm_clock
    Вы ставите рядом будильник «Слава».
    Будильник. Вечное возвращение того же самого, каждое утро в шесть. Я о нём писал, и мне не понравилось. # speaker:nietzsche # emotion:calm # composure:-1
- presented == "soap_dish" and not (used_items ? soap_dish):
    ~ used_items += soap_dish
    Вы показываете мыльницу Диогена.
    Мыльница киника. Диоген искал человека с фонарём, я искал сверхчеловека без фонаря. Оба не нашли, но я выше: на второй полке. # speaker:nietzsche # emotion:smug # composure:-1
- (presented == "house_register" and used_items ? house_register) or (presented == "slipper" and used_items ? slipper) or (presented == "zhkh_receipt" and used_items ? zhkh_receipt) or (presented == "crumbs" and used_items ? crumbs) or (presented == "boric_acid" and used_items ? boric_acid) or (presented == "lightbulb" and used_items ? lightbulb) or (presented == "mirror" and used_items ? mirror) or (presented == "hegel" and used_items ? hegel) or (presented == "alarm_clock" and used_items ? alarm_clock) or (presented == "seneca_letters" and used_items ? seneca_letters) or (presented == "party_card" and used_items ? party_card) or (presented == "soap_dish" and used_items ? soap_dish):
    Вечное возвращение той же вещи. Я предупреждал, что это тяжело. # speaker:nietzsche # emotion:smug # composure:-1
- else:
    Вещь. Ценности переоцениваю я, а не вещи. # speaker:nietzsche # emotion:smug # composure:-1
}
->->

=== nietzsche_win ===
Ницше Сервантский встаёт, и плед остаётся на полке, между сахарницей и молочником. # emotion:defeated
Я ухожу туда, где холоднее. Не провожайте, провожают слабых. # speaker:nietzsche
Он уходит к двери, чихает один раз и не оборачивается. # xp:rhetoric:5 # flag:nietzsche_gone # note:nietzsche_won # dispute:end
-> DONE

=== nietzsche_lose ===
Вы обнаруживаете, что сидите на полу под сервантом. Ницше смотрит на вас сверху, из-под пледа, с высоты всей комнаты.
Вот. Теперь вы внизу, а я на вершине. Так и должно быть. # speaker:nietzsche # emotion:smug
Вы идёте пить чай. Чашку берёте из серванта, под его взглядом. # note:nietzsche_lost # dispute:end
{ defeats() >= 3:
    ~ left_via_sokrat = false
    -> ending_hero_leaves
}
-> DONE
