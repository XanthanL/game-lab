// 多夜平衡表：4 人脚本玩家（bot.mjs）跑第 1–6 夜，看达标率 / 平均 haul / 伤亡；改数值后重跑
import { runBotShift } from './bot.mjs';

const seeds = [13579, 222, 333, 4444, 55555];
const upAll = { lamp: 1, pack: 1, boots: 1, hush: 1, bar: 1, decoy: 1, smoke: 1, ward: 1 };

for (const mode of ['无升级', '全1级']) {
  console.log('== ' + mode + ' ==');
  for (let n = 1; n <= 6; n++) {
    let okc = 0, haul = 0, quota = 0, deaths = 0, hits = 0, sec = 0;
    for (const s of seeds) {
      const r = runBotShift(s, n, mode === '全1级' ? upAll : {});
      if (r.haul >= r.quota) okc++;
      haul += r.haul; quota += r.quota; deaths += r.deaths.length; hits += r.hits.length; sec += r.sec;
    }
    const N = seeds.length;
    console.log(`night ${n}: 达标 ${okc}/${N}  haul均 ${(haul / N).toFixed(0)} / 指标 ${(quota / N).toFixed(0)}  死亡均 ${(deaths / N).toFixed(2)}  受击均 ${(hits / N).toFixed(1)}  时长均 ${(sec / N).toFixed(0)}s`);
  }
}
