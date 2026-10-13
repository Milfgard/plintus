// Осмотр комнат: выдача и изъятие улик, повторный осмотр через счётчик посещений.

=== look_kitchen_fridge ===
{look_kitchen_fridge > 1:Холодильник всё тот же.|Холодильник гудит.}
{ not has("crumbs"):
    На полке хлебные крошки. # give:crumbs # xp:logic:5
}
-> DONE

=== look_bathroom_sink ===
{ has("crumbs"):
    Вы смываете крошки. # take:crumbs
- else:
    Раковина чистая.
}
-> DONE

// Улика по счётчику посещений, как в ink/rooms.ink: первый осмотр выдаёт, повторный — только текст.
=== look_kitchen_table ===
{ look_kitchen_table == 1:
    У хлебницы стоит тапок. # give:slipper
- else:
    Клеёнка чистая.
}
-> DONE
