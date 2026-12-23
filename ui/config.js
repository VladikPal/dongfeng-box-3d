// Set ready only after a tested original GLB and poster exist in media.
export const model = Object.freeze({
  ready: true,
  glb: new URL('../media/dongfeng-box.glb', import.meta.url).href,
  poster: null,
  nose: '+Z',
  clips: Object.freeze({
    Door_FL: ['Левая дверь', 'Door_FL'],
    Door_FR: ['Правая дверь', 'Door_FR'],
    Door_RL: ['Задняя левая', 'Door_RL'],
    Door_RR: ['Задняя правая', 'Door_RR'],
    Liftgate: ['Багажник', 'Liftgate']
  }),
  colors: Object.freeze([
    ['silver', 'Холодный серебристый', '#8e949a', '#252a2d'],
    ['pine', 'Зелёный / светлая крыша', '#547762', '#e7e5db'],
    ['pearl', 'Молочный / графит', '#d9d9cf', '#303432'],
    ['iris', 'Ирис / графит', '#8b83a2', '#303432'],
  ])
});
