// All player-facing text (Russian). Gameplay code only ever uses ids; text lives here.
export const STR = {
  verbs: { open: 'Открыть', close: 'Закрыть', unlock: 'Открыть ключом', locked: 'Заперто', stuck: 'Заперто', take: 'Взять', switch_on: 'Включить свет', switch_off: 'Выключить свет' },
  names: {
    'door.kitchen': 'Дверь на кухню', 'door.living': 'Дверь в гостиную', 'door.bath': 'Дверь в ванную',
    'door.bedroom': 'Дверь в спальню', 'door.storage': 'Дверь в кладовую', 'door.front': 'Входная дверь',
    'cont.kitchen_drawer': 'Кухонный ящик', 'cont.kitchen_drawer2': 'Кухонный ящик (второй)', 'cont.dresser': 'Ящик комода', 'cont.hall_cabinet': 'Ящик тумбы', 'cont.vanity': 'Ящик умывальника',
    'sw.floorlamp': 'Торшер', 'sw.bedlamp': 'Ночник', 'cont.nightstand': 'Ящик тумбочки', 'cont.storage_crate': 'Ящик в кладовой',
    'item.key.bedroom': 'Ключ от спальни', 'item.key.storage': 'Ключ от кладовой',
    'item.note.living': 'Записка из гостиной', 'item.note.bath': 'Записка из ванной',
    'item.note.bedroom': 'Записка из спальни', 'item.note.storage': 'Записка из кладовой',
  },
  switchName: 'Выключатель',
  notes: {
    'item.note.living': 'Дорогу в спальню ищи на кухне. Ключ лежит в ящике у северной стены — давно, под всякой мелочью.',
    'item.note.bath': 'Второй ключ я спрятал у кровати. Тумбочка, выдвижной ящик. Только не шуми: в доме не пусто.',
    'item.note.bedroom': 'Кладовая за дверью в северной стене спальни. Внутри, в ящике, лежит всё, что осталось.',
    'item.note.storage': 'Ты прошёл весь дом. Это только начало. Свет на кухне снова мигает.',
  },
  toast: {
    locked: 'Заперто. Нужен ключ: «{key}»', stuck: 'Заперто снаружи. Эта дверь не откроется.',
    unlock: 'Замок открыт: «{key}»', pickupKey: 'Подобрано: «{name}»', pickupNote: 'Записка добавлена в сумку',
  },
  ui: { bag: 'Сумка', keys: 'Ключи', notes: 'Записки', empty: 'Пусто', used: 'использован', close: 'Закрыть', tapClose: 'Нажмите, чтобы закрыть', noKeys: 'Ключей пока нет' },
};
export const nameOf = id => STR.names[id] || (id.startsWith('sw.') ? STR.switchName : id);
