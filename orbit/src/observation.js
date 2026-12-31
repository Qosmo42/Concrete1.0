// Timings are in specimen time. Trigger a real release on the same
// controller as the space bar, so free bodies and sound can coast.
const moments={
  'can-52':[2.302,'罐身折叠'],'can-37':[1.879,'侧壁翻折'],'can-93':[3.744,'底拱屈服'],
  'copper-52':[1.857,'管壁弯折'],'copper-72':[1.456,'辊轮换向前'],
  'flask-52':[1.88,'壶身折起'],'flask-19':[1.225,'瓶肩塌陷'],
  'helmet-52':[1.024,'帽顶内翻'],'helmet-19':[1.14,'帽顶内翻'],
  'forge-52':[3.482,'第二次锻压后'],'forge-23':[1.576,'氧化皮剥落'],
  'coins-52':[2.603,'币缘外扩'],'coins-36':[2.32,'币缘外扩'],
  'studs-52':[1.823,'六栓咬合'],'studs-74':[1.986,'四栓咬合'],
  'marbles-52':[.776,'首颗爆裂'],'marbles-87':[1.347,'连锁崩裂'],
  'bowling-52':[1.568,'球壳分离'],'bowling-61':[1.752,'球壳分离'],
  'bricks-52':[4.515,'积木脱出'],'bricks-39':[3.134,'断块挤出'],
  'claybrick-52':[1.741,'砖肋断裂'],'claybrick-65':[2.106,'砖肋断裂'],
  'chips-52':[2.535,'薯片连断'],'chips-83':[2.624,'薯片连断'],
  'bearing-52':[2.101,'钢球崩裂'],'bearing-26':[1.991,'铜座鼓出'],
  'crayons-52':[1.323,'纸套撕开'],'crayons-81':[2.715,'软蜡铺开'],
  'cups-52':[3.119,'夹心摊开'],'cups-68':[1.591,'夹心涌出'],
  'gummy-52':[4.503,'糖条盘曲'],'gummy-83':[1.788,'糖条落下前'],
  'coil-52':[2.004,'密圈接触后'],'coil-48':[2.843,'外圈着地'],
  'dragee-52':[3.515,'糖衣破裂'],'dragee-73':[2.942,'夹层折断'],
  'timber-52':[2.177,'木块脱开'],'timber-69':[2.395,'四瓣分离'],
  'napkins-52':[2.531,'纸层内收'],'napkins-67':[2.756,'纸层折弯']
}
export function moment(key){return moments[key]}
