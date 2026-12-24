// 语料库的英文：结构与 data/corpus.js 的 BANKS 一一对应（同一 group、同一顺序）。
// 为什么不按中文句子做键：这些句子是诗性短句，手抄键极易错一个字就永久失配；
// 按 group + 下标对齐，由 i18n.js 拿 BANKS 里的中文原句反查，长度不一致时多的英文自动忽略。
export const CORPUS_EN = {
  weekly: {
    empty: [
      'This page is still blank — plant one small focus first.',
      'Nothing recorded yet. No rush: the next focus session is the beginning.',
      'Blank has meaning too — it means you have not pushed yourself too hard.',
      'The ground for this week is still empty, waiting for your first stroke.',
      'Start with one short session; the stage review will fill in slowly.',
    ],
    low: [
      'A start does not need to be loud — just let the rhythm turn steadily.',
      'Not much focus these days, but every time you sat down counts.',
      'Slow is fine; the stage review remembers every earnest stretch.',
      'Do not try to finish it in one breath — fill tomorrow cell first.',
      'On low days do not write yourself off; at least you keep coming back.',
    ],
    steady: [
      'The rhythm is laid out; just keep your own pace now.',
      'Keep this breathing; do not pull the string too tight.',
      'Steadiness is harder than sprinting, and you are already doing it.',
      'Not a spectacular week, but a solid one — keep going like this.',
      'Focus at a level you can sustain; that beats the occasional burst.',
    ],
    high: [
      'A solid week — remember to rest your eyes and shoulders too.',
      'Beautiful focus; do not forget to take the results in.',
      'The intensity is up; next week can ease off half a beat.',
      'You filled this week right up; leave a little blank for yourself too.',
      'Earnestness echoes, and this page has heard it.',
    ],
    goal: [
      'Your daily goals are landing well — give yourself a small reward.',
      'Goals are not for chasing; you are already in your own rhythm.',
      'Hitting the goal is worth enjoying, but not every day needs to be an exam.',
      'Today goal is done; the rest of the day can be lighter.',
    ],
    closing: [
      'Next week need not be perfect — just keep coming back.',
      'Put this page away; tomorrow starts again with one small move.',
      'You went a little further than last week, and that is enough.',
      'Slower is fine, as long as the direction is right.',
      'May next week focus still be part of the life you want.',
    ],
  },
  focus: {
    ready: [
      'Slow your breathing a little, then start this round.',
      'Leave only this one thing on the desk; let the timer handle the rest.',
      'No need to wait for the perfect mood; sitting down is the start.',
      'Put the phone further away and give yourself a little quiet.',
    ],
    break: [
      'Get up and walk a few steps, and take a sip of water.',
      'Look into the distance and let your eyes rest.',
      'A break is not laziness; it saves strength for the next round.',
      'Stretch, let your shoulders drop, then come back.',
      'This little gap can stay empty; no need to fill it fast.',
    ],
    goal: [
      'Today goal is in the bag; the rest of the time can be lighter.',
      'Well done — keep a little undisturbed rest for yourself.',
      'Goal reached; remember to carry this earnestness home too.',
      'This is already good; you do not need more pomodoros to prove anything.',
    ],
    empty: [
      'Nothing recorded today. Start the first pomodoro and your day grows here.',
      'Today timeline is still empty — drop one pomodoro in.',
      'No rush to fill today; one short stretch is enough.',
      'Today has not started yet; the first thing on your desk is the starting point.',
    ],
  },
  forest: {
    empty: [
      'The garden is still empty — go plant the first one.',
      'Your focus will grow here; start with one plant.',
      'An empty garden looks fine too; wait until you grow it into yours.',
    ],
    harvest: [
      'Taken in — the garden carries a little more of you now.',
      'It has grown up; place it where you want it.',
      'No need to announce a harvest; just set it in the garden.',
    ],
  },
  gift: {
    none: [
      'Today gift box is empty, but you came by, and the day has a beginning.',
      'There is only a little breeze in the box. Take it and try your luck tomorrow.',
      'No plant this time, but the focus itself counts as a gift.',
      'The gift slacked off today and left you a little blank.',
      'An empty box still has weight; it remembers you opened it today.',
    ],
    flower: [
      'A little seasonal flower slipped into your warehouse; pick a plot and plant it.',
      'A small patch of green popped out of the box, just right for today garden.',
      'Flowers. Warehouse first, then move them into a hex plot once you have decided.',
      'This one arrived lightly, like a small bookmark added to today.',
      'Flowers taken in. The empty plot in the garden is waiting for them.',
    ],
    tree: [
      'A seasonal tree landed in the gift box; keep a roomy plot for it.',
      'Today gift is a bit heavy — a tree. Move it into the garden slowly.',
      'Sapling taken in. It grows bigger than flowers and takes longer.',
      'A tree grew out of the box, something to lean on for today.',
      'Trees. Warehouse first, then pick a spot in the garden that feels right.',
    ],
    empty: [
      'No seasonal flowers or trees unlocked yet; the gift is holding that hope for you.',
      'No plants unlocked for this season yet; go plant a seasonal seed first.',
      'The box is empty, not for lack of care: the seasonal pool has not grown yet.',
    ],
  },
};
