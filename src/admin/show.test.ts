import { describe, expect, test } from 'vitest';
import { showBody } from './show';

const form = (over = {}) => ({ on: true, rooms: true, shop: false, tour: true, from: '11', to: '17', roomSec: '30', shopSec: '20', ...over });

describe('showBody: пульт часового показа', () => {
  test('верные поля — тело для setShow с числами', () => {
    expect(showBody(form())).toEqual({ body: { show: { on: true, rooms: true, shop: false, tour: true, from: 11, to: 17, roomSec: 30, shopSec: 20 } } });
  });
  test('часы: целые 0…24, «до» позже «с»', () => {
    expect(showBody(form({ from: '' }))).toEqual({ error: 'Часы — целые числа от 0 до 24' });
    expect(showBody(form({ to: '25' }))).toEqual({ error: 'Часы — целые числа от 0 до 24' });
    expect(showBody(form({ from: '17', to: '17' }))).toEqual({ error: 'Час «до» должен быть позже часа «с»' });
  });
  test('секунды: целые 10…120', () => {
    expect(showBody(form({ roomSec: '5' }))).toEqual({ error: 'Секунд на комнату — от 10 до 120' });
    expect(showBody(form({ shopSec: '10.5' }))).toEqual({ error: 'Секунд на лавку — от 10 до 120' });
  });
});
