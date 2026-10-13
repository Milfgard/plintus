// Сравнения с presented: строковые литералы сверяются со справочником улик,
// присваивать presented сценарию нельзя — её заполняет движок.

INCLUDE ../externals.ink

VAR presented = ""

=== intro ===
Вступление.
~ presented = "slipper"
-> DONE

=== items ===
{
- presented == "slipper": Тапок.
- presented == "sock": Неизвестная улика в сравнении.
- "boot" != presented: Неизвестная улика слева.
- presented == "": Ничего не предъявлено.
}
{ presented:
- "house_register": Выписка.
- "lamp": Неизвестная улика в переключателе.
- else: Вещь.
}
->->
