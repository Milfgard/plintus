// Эпикур Хлебницкий, эпикуреец. Кухня, хлебница, задвинутая за холодильник. Слабый полемист: один тезис, две правильные реплики или крошки.
// Самообладание 3, ловушки по −1. Победа за один удачный ход (−100).

=== epikur ===
~ used_items = ()
{ epikur > 1:
    В хлебнице по-прежнему уютно. Эпикур доедает сухарь и смотрит на вас без тревоги: тревога вредна для пищеварения. # dispute:start:epikur
    -> tea_rule ->
    -> thesis_1
}
В щели за холодильником стоит хлебница, которую вы искали с весны. В ней, на подстилке из крошек, сидит округлый таракан в венке из колосьев и с сухарём в лапке. Он приветливо кивает. # dispute:start:epikur
* [Добрый вечер. Вы живёте в моей хлебнице. И утащили её за холодильник.]
    Живу. Утащил: за холодильником тепло и никто не смотрит. И, заметьте, счастлив. Садитесь, сухарь на двоих делится. # speaker:epikur # emotion:calm
* [Добрый вечер. Не помешаю ужину?]
    Ужину помешать невозможно, он уже внутри. Садитесь, сухарь делится на троих, если третий не придёт. # speaker:epikur # emotion:calm # conviction:-5
* [Простите, что беспокою. Я слышал, у вас тут сад.]
    Сад. Да, хлебница — мой сад, крошки — его плоды. Вы первый, кто назвал это садом, а не беспорядком. # speaker:epikur # emotion:calm # xp:rhetoric:1
* [Так вот куда делась хлебница. Приятного аппетита.]
    Благодарю. Вы первый, кто пожелал. Остальные сразу про жилплощадь. # speaker:epikur # emotion:calm # conviction:-5
* [Это моя хлебница. Вылезайте.]
    Ваша. И сухарь ваш, и крошки. Я только счастлив, а счастье ничьё. # speaker:epikur # emotion:smug # conviction:+5
{ flag("seneca_gone"):
    Сенека ушёл? Он три года сидел под раковиной и ни разу не попросил сухаря. Теперь я понимаю: ему было безразлично, а мне его жалко. # speaker:epikur # emotion:calm
}
{ flag("ryzhiy_gone"):
    Рыжий увёл четыре тысячи на лестницу. Теперь никто не распределяет крошки. Крошки лежат и радуются. # speaker:epikur # emotion:calm
}
- Он представляется: Эпикур Хлебницкий. Из «Философского словаря» вы помните: эпикурейцы считали высшим благом удовольствие, понимая под ним отсутствие боли и страха, а сам Эпикур жил в саду, ел хлеб с водой и учил не бояться смерти. # note:epikur_school
-> tea_rule ->
-> thesis_1

= thesis_1
Удовольствие — высшее благо. Хлебница — высшее удовольствие. Следовательно, я живу в высшем благе и никуда отсюда не пойду. # speaker:epikur # emotion:smug
- (t1)
+ (r1) [Эпикур учил, что удовольствие — это отсутствие страдания. Чего вы здесь боитесь?]
    { r1 > 1:
        {~Вы это уже говорили. Удовольствие от повторения небольшое, но есть.|Повторяетесь. Ничего, сухарь тоже каждый день один и тот же.|Да, слышал. Садитесь, второй раз лучше слушать сидя.} # speaker:epikur # emotion:calm
    - else:
        Боюсь? # speaker:epikur
        Он задумывается, и сухарь в лапке опускается.
        Что хлеб кончится. # speaker:epikur # emotion:shaken
    }
    + + [На лестнице хлеб не кончается. Его там нет. Бояться нечего.]
        Нечего… # speaker:epikur
        Он повторяет это, пробуя на вкус, как сухарь.
        Как спокойно. Я три года жил рядом с хлебом и каждую ночь боялся. # speaker:epikur # emotion:defeated # conviction:-100
        -> epikur_win
    * * [Хлеб я вам обещаю.]
        Обещаете. Значит, он зависит от вас, а вы можете уехать. Стало ещё страшнее. # speaker:epikur # emotion:smug # composure:-1
        -> t1
+ (r2) [Высшее удовольствие — отсутствие тревоги. А вы третий год сторожите хлебницу.]
    { r2 > 1:
        {~Вы это уже говорили. Удовольствие от повторения небольшое, но есть.|Повторяетесь. Ничего, сухарь тоже каждый день один и тот же.|Да, слышал. Садитесь, второй раз лучше слушать сидя.} # speaker:epikur # emotion:calm
    - else:
        Сторожу. Иначе придут те, за плитой, и распределят. # speaker:epikur # emotion:shaken
    }
    + + [Там, где нет хлеба, нечего сторожить. Это и есть атараксия.]
        Атараксия… # speaker:epikur
        Он откладывает сухарь, и впервые за вечер обе передние лапки у него свободны. # emotion:defeated # conviction:-100
        -> epikur_win
    * * [Сторожите лучше. Поставьте замок.]
        Замок! Тогда я буду бояться ещё и за ключ. Вы жестокий человек, но сухарь всё равно ваш. # speaker:epikur # emotion:smug # composure:-1
        -> t1
* [Удовольствие — это обжорство. Стыдитесь.]
    Обжорство — к Диогену, он берёт всё. Я беру один сухарь и доволен. Вы, похоже, нет. # speaker:epikur # emotion:smug # composure:-1
    -> t1
* [Хлеб мой. Я его купил.]
    Хлеб ваш, крошки общие, а страх, что он кончится, у нас с вами один на двоих. Садитесь, вместе бояться приятнее. # speaker:epikur # emotion:smug # composure:-1
    -> t1
+ (r3) [Предъявить хлебные крошки # present:crumbs]
    { r3 > 1:
        {~Вы это уже говорили. Удовольствие от повторения небольшое, но есть.|Повторяетесь. Ничего, сухарь тоже каждый день один и тот же.|Да, слышал. Садитесь, второй раз лучше слушать сидя.} # speaker:epikur # emotion:calm # conviction:-100
    - else:
        Вы высыпаете из спичечного коробка дорожку крошек: от хлебницы по столу, по полу, к двери.
        Эпикур идёт по дорожке, рассуждая о том, что благо следует брать небольшими порциями.
        Дорожка кончается на лестничной клетке. Он доедает последнюю крошку и оглядывается. # emotion:defeated # conviction:-100
    }
    -> epikur_win
+ [Предъявить что-то другое # present:*]
    -> epikur_items ->
    -> t1

=== epikur_items ===
{
- presented == "boric_acid" and not (used_items ? boric_acid):
    ~ used_items += boric_acid
    Вы показываете банку борной кислоты.
    Смерть для нас ничто: пока мы есть, её нет, а когда она есть, нас уже нет. Уберите, она не вкусная. # speaker:epikur # emotion:calm # composure:-1
- presented == "zhkh_receipt" and not (used_items ? zhkh_receipt):
    ~ used_items += zhkh_receipt
    Вы показываете квитанцию ЖКХ.
    Деньги не нужны тому, кто доволен сухарём. Доплатите за газ, он греет хлебницу. # speaker:epikur # emotion:smug # composure:-1
- presented == "seneca_letters" and not (used_items ? seneca_letters):
    ~ used_items += seneca_letters
    Вы показываете тетрадь Сенеки.
    Сенека меня цитировал. Часто. Стоики всегда цитируют эпикурейцев, когда им хочется радости. # speaker:epikur # emotion:calm # composure:-1
- presented == "house_register" and not (used_items ? house_register):
    ~ used_items += house_register
    Вы показываете выписку из домовой книги.
    Выписка. Боюсь ли я бумаги? Нет. Приятна ли она? Тоже нет. Положите под сухарь, чтобы крошки не разлетались. # speaker:epikur # emotion:calm # composure:-1
- presented == "slipper" and not (used_items ? slipper):
    ~ used_items += slipper
    Вы показываете тапок.
    Тапок. Кратковременная боль переносима, учил Эпикур. Долгий страх перед тапком хуже тапка. Уберите его, пожалуйста, мне страшно, а это вредно. # speaker:epikur # emotion:shaken # composure:-1
- presented == "lightbulb" and not (used_items ? lightbulb):
    ~ used_items += lightbulb
    Вы показываете запасную лампочку.
    Свет. Эпикур учил жить незаметно. Лампочка противоречит учению, но греет хлебницу. Противоречие в пользу тепла. # speaker:epikur # emotion:calm # composure:-1
- presented == "mirror" and not (used_items ? mirror):
    ~ used_items += mirror
    Вы подносите зеркальце.
    Зеркало. В нём довольный таракан с сухарём. Лучшее подтверждение учения, которое я видел, спасибо. # speaker:epikur # emotion:smug # composure:-1
- presented == "hegel" and not (used_items ? hegel):
    ~ used_items += hegel
    Вы показываете том Гегеля.
    Гегель. Я пробовал. Удовольствия не доставляет ни одна страница, а их больше тысячи. Это боль, растянутая во времени, так Эпикур определял ад. # speaker:epikur # emotion:calm # composure:-1
- presented == "alarm_clock" and not (used_items ? alarm_clock):
    ~ used_items += alarm_clock
    Вы ставите рядом будильник «Слава».
    Будильник. Он прерывает сон, а сон — удовольствие без примеси. Выключите, прошу как друг. Друзей Эпикур ставил выше всего, кроме сна. # speaker:epikur # emotion:shaken # composure:-1
- presented == "party_card" and not (used_items ? party_card):
    ~ used_items += party_card
    Вы показываете партбилет товарища Рыжего.
    Партбилет. Товарищ Рыжий звал меня в партию. Я спросил, будет ли там хлеб. Он сказал: будет борьба. Я остался в хлебнице. # speaker:epikur # emotion:calm # composure:-1
- presented == "soap_dish" and not (used_items ? soap_dish):
    ~ used_items += soap_dish
    Вы показываете мыльницу Диогена.
    Мыльница. Диоген жил в ней и был счастлив, как я. Разница в том, что он этим гордился, а я этого не замечал. # speaker:epikur # emotion:calm # composure:-1
- (presented == "house_register" and used_items ? house_register) or (presented == "slipper" and used_items ? slipper) or (presented == "zhkh_receipt" and used_items ? zhkh_receipt) or (presented == "crumbs" and used_items ? crumbs) or (presented == "boric_acid" and used_items ? boric_acid) or (presented == "lightbulb" and used_items ? lightbulb) or (presented == "mirror" and used_items ? mirror) or (presented == "hegel" and used_items ? hegel) or (presented == "alarm_clock" and used_items ? alarm_clock) or (presented == "seneca_letters" and used_items ? seneca_letters) or (presented == "party_card" and used_items ? party_card) or (presented == "soap_dish" and used_items ? soap_dish):
    Вы это уже показывали. Повторное удовольствие слабее первого, Эпикур об этом предупреждал. # speaker:epikur # emotion:calm # composure:-1
- else:
    Приятная вещь? Нет? Тогда зачем вы её носите. # speaker:epikur # emotion:calm # composure:-1
}
->->

=== epikur_win ===
Эпикур Хлебницкий выходит из хлебницы и отряхивает венок от крошек. # emotion:defeated
Друзья и хлеб с водой. Друзья в вентиляции, вода в кране на кухне. Выходит, на лестнице у меня будет всё. # speaker:epikur
Сухарь он оставляет вам, разломив ровно пополам. # xp:rhetoric:5 # flag:epikur_gone # note:epikur_won # dispute:end
-> DONE

=== epikur_lose ===
Вы обнаруживаете, что сидите у хлебницы и делите с Эпикуром сухарь. Сухарь неплох.
Видите? Удовольствие. Приходите завтра, у меня есть ещё. # speaker:epikur # emotion:smug
Вы идёте пить чай. С сухарём. # note:epikur_lost # dispute:end
{ defeats() >= 3:
    ~ left_via_sokrat = false
    -> ending_hero_leaves
}
-> DONE
