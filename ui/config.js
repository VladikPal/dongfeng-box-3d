// Set ready only after a tested original GLB and poster exist in media.
export const model = Object.freeze({
  ready: true,
  quality: Object.freeze({
    full: Object.freeze({label:'Полная', bytes:8121256, url:new URL('../media/dongfeng-box.glb', import.meta.url).href}),
    mobile: Object.freeze({label:'Облегчённая', bytes:4610940, url:new URL('../media/dongfeng-box-mobile.glb', import.meta.url).href})
  }),
  poster: new URL('../media/dongfeng-box-studio.webp', import.meta.url).href,
  nose: '+Z',
  cabin: Object.freeze({
    eye:Object.freeze([.038,1.240,-.496]),aim:Object.freeze([0,.878,.747]),horizontalFov:72
  }),
  rearCabin: Object.freeze({
    eye:Object.freeze([.001,1.230,-.286]),aim:Object.freeze([0,.833,-.998]),horizontalFov:92.8
  }),
  clips: Object.freeze({
    Door_FL: ['Левая дверь', 'Door_FL'],
    Door_FR: ['Правая дверь', 'Door_FR'],
    Door_RL: ['Задняя левая', 'Door_RL'],
    Door_RR: ['Задняя правая', 'Door_RR'],
    Liftgate: ['Багажник', 'Liftgate'],
    Window_FL: ['Переднее левое', 'Window_FL'],
    Window_FR: ['Переднее правое', 'Window_FR'],
    Window_RL: ['Заднее левое', 'Window_RL'],
    Window_RR: ['Заднее правое', 'Window_RR']
  }),
  colors: Object.freeze([
    ['silver', 'Холодный серебристый', '#8e949a', '#252a2d'],
    ['pine', 'Зелёный / светлая крыша', '#547762', '#e7e5db'],
    ['pearl', 'Молочный / графит', '#d9d9cf', '#303432'],
    ['iris', 'Ирис / графит', '#8b83a2', '#303432'],
  ])
});
