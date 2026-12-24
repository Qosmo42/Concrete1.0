import assert from 'node:assert/strict';
import { withLocalServer } from './lib/localFixture.mjs';
import { checkTradeCrowd } from './lib/checkTradeCrowd.mjs';
import { checkTrades } from './lib/checkTrades.mjs';
import { checkTradeNetwork } from './lib/checkTradeNetwork.mjs';
import { checkTradeJourney } from './lib/checkTradeJourney.mjs';

if (!process.argv.includes('--browser-only')) {
  checkTrades();
  checkTradeCrowd();
  await withLocalServer(checkTradeNetwork);
}
if (!process.argv.includes('--rules-only')) {
  const weatherId = process.argv.find(arg => arg.startsWith('--weather='))?.slice(10);
  if (weatherId) assert(['clear', 'heavy_rain', 'snowstorm'].includes(weatherId), '请选择 clear、heavy_rain 或 snowstorm');
  await withLocalServer(async fixture => {
    if (weatherId) {
      // 仅控制本次进程创建的隔离测试服。不同天气使用相同时间和路线。
      const { api, credential } = fixture;
      const ops = await api('/api/admin/auth/login', null, { username: 'qa_flags', password: credential });
      assert(ops.ok);
      const env = { weatherId, weatherLocked: true, timeHours: 17.75, timePaused: true };
      if (weatherId === 'snowstorm') Object.assign(env, { windDeg: 76, windSpeed: 4.8 });
      const res = await api('/api/admin/world/env', ops, env, {}, 'PUT');
      assert.equal(res.config?.weatherId, weatherId, res.error);
      console.log('本轮测试天气', weatherId);
    }
    await checkTradeJourney(fixture, {
      mobileOnly: process.argv.includes('--touch'),
      desktopOnly: process.argv.includes('--desktop'),
    });
  }, { withOps: !!weatherId });
}
