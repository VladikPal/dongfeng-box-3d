// Set ready only after a tested original GLB and poster exist in media.
export const model = Object.freeze({
  ready: true,
  quality: Object.freeze({
    full: Object.freeze({label:'Полная', bytes:12214124, url:new URL('../media/dongfeng-box.glb?v=0.9.59A', import.meta.url).href}),
    mobile: Object.freeze({label:'Облегчённая', bytes:8583552, url:new URL('../media/dongfeng-box-mobile.glb?v=0.9.59A', import.meta.url).href})
  }),
  poster: new URL('../media/dongfeng-box-studio.webp', import.meta.url).href,
  nose: '+Z',
  cabin: Object.freeze({
    eye:Object.freeze([.038,1.240,-.496]),aim:Object.freeze([0,.878,.747]),horizontalFov:72
  }),
  rearCabin: Object.freeze({
    eye:Object.freeze([.001,1.230,-.286]),aim:Object.freeze([0,.833,-.998]),horizontalFov:92.8
  }),
  // Display detail cameras are composed in the authored car's local metres.
  mediaDisplay: Object.freeze({eye:[.010,1.049,.235],aim:[-.033,.992,.590],horizontalFov:62}),
  driverDisplay: Object.freeze({eye:[.365,1.014,.435],aim:[.405,.960,.655],horizontalFov:60}),
  chargeCamera: Object.freeze({
    eye:Object.freeze([-2.25,1.12,.76]),aim:Object.freeze([-.85,.79,1.128]),horizontalFov:36
  }),
  drawerCamera: Object.freeze({
    eye:Object.freeze([-.072,1.073,-.069]),aim:Object.freeze([-.389,.767,.628]),horizontalFov:60.3
  }),
  loungeCamera: Object.freeze({
    eye:Object.freeze([-.62,1.18,.49]),aim:Object.freeze([.05,.72,-.54]),horizontalFov:76
  }),
  clips: Object.freeze({
    Nap_Room: ["Режим отдыха", "Nap_Room"],
    Drawer_Tray: ["Выдвижной ящик", "Drawer_Tray"],
    Door_FL: ['Левая дверь', 'Door_FL'],
    Door_FR: ['Правая дверь', 'Door_FR'],
    Door_RL: ['Задняя левая', 'Door_RL'],
    Door_RR: ['Задняя правая', 'Door_RR'],
    Liftgate: ['Багажник', 'Liftgate'],
    ChargePort: ['Зарядный лючок', 'ChargePort'],
    // Only the one-way clip is bound. Fold_Mirrors is an unused legacy cycle.
    Mirror_Fold: ['Зеркала', 'Mirror_Fold'],
    Window_FL: ['Переднее левое', 'Window_FL'],
    Window_FR: ['Переднее правое', 'Window_FR'],
    Window_RL: ['Заднее левое', 'Window_RL'],
    Window_RR: ['Заднее правое', 'Window_RR'],
    Handle_FL: ['Передняя левая ручка','Handle_FL'],
    Handle_FR: ['Передняя правая ручка','Handle_FR'],
    Handle_RL: ['Задняя левая ручка','Handle_RL'],
    Handle_RR: ['Задняя правая ручка','Handle_RR']
  }),
  colors: Object.freeze([
    ['silver', 'Холодный серебристый', '#8e949a', '#252a2d'],
    ['pine', 'Зелёный / светлая крыша', '#547762', '#e7e5db'],
    ['pearl', 'Молочный / графит', '#d9d9cf', '#303432'],
    ['iris', 'Ирис / графит', '#8b83a2', '#303432'],
  ])
});
