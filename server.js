const express = require('express');
const path = require('path');
const fs = require('fs');
try { require('dotenv').config(); } catch(e) {}
const envPath = path.join(__dirname, '.env');
if (fs.existsSync(envPath)) {
  const c = fs.readFileSync(envPath, 'utf8');
  const m = c.match(/^DEEPSEEK_API_KEY=(.+)$/m);
  if (m) process.env.DEEPSEEK_API_KEY = m[1].trim();
}
const app = express();
const PORT = process.env.PORT || 8932;
const KEY = process.env.DEEPSEEK_API_KEY || '';
const HISTORY_FILE = path.join(__dirname, 'search-history.json');
app.use(express.json({ limit: '10mb' }));
app.use(express.static(path.join(__dirname, 'public')));
// ── Store helpers ──
function loadHistory() { try { return JSON.parse(fs.readFileSync(HISTORY_FILE,'utf8')); } catch(e) { return []; } }
function saveHistory(d) { fs.writeFileSync(HISTORY_FILE, JSON.stringify(d,null,2), 'utf8'); }
// ── Recommend API ──
app.post('/api/recommend', async (req, res) => {
  const { budget, description, brands, types, sensors, scenarios } = req.body;
  if (!budget || budget < 500) return res.status(400).json({ error: '请输入有效的预算金额（≥500元）' });

  // 记录搜索历史
  try {
    const history = loadHistory();
    history.unshift({ budget, description: description||'', time: new Date().toISOString() });
    if (history.length > 100) history.length = 100;
    saveHistory(history);
  } catch(e) {}
  try {
    if (!KEY) throw new Error('no key');
    // 构建筛选条件（用于降级数据和 AI 补充参考）
  const filterInfo = (brands?.length || types?.length || sensors?.length || scenarios?.length)
    ? `\n用户筛选条件：品牌[${(brands||[]).join('/')}] 类型[${(types||[]).join('/')}] 画幅[${(sensors||[]).join('/')}] 场景[${(scenarios||[]).join('/')}]`
    : '';
    const result = await callDeepSeek(buildPrompt(budget, description||'') + filterInfo);
    const ai = parseResult(result, budget);
    res.json({ cameras: ai, ai: true });
  } catch (err) {
    if (err.message === 'no key') return res.json({ error: '服务暂未配置 AI 密钥，请联系管理员', fallback: true, cameras: getStatic(budget, brands, types, sensors, scenarios) });
    console.error('AI error:', err.message);
    res.json({ error: 'AI 服务暂时不可用', fallback: true, cameras: getStatic(budget, brands, types, sensors, scenarios) });
  }
});
// ── Search history ──
app.get('/api/history', (req,res) => { if (req.headers['x-manage-token'] !== MANAGE_TOKEN) return res.status(401).json({error:'unauthorized'}); res.json(loadHistory()); });
app.delete('/api/history', (req,res) => { if (req.headers['x-manage-token'] !== MANAGE_TOKEN) return res.status(401).json({error:'unauthorized'}); saveHistory([]); res.json({ok:true}); });
// ── AI helpers ──
function buildPrompt(b,d) {return `你是一位资深的二手相机行情分析师。根据用户的预算和需求，推荐最适合的二手相机。

用户预算：${b} 元
用户需求：${d||'未指定，推荐该预算下性价比最高的机型'}

请严格按照以下 JSON 格式返回一个数组，不要加 markdown 包装，不要加任何额外文字：
[
  {
    "brand": "索尼",
    "model": "A6400",
    "type": "微单",
    "sensor": "APS-C",
    "price": 4800,
    "mp": 24.2,
    "weight": 359,
    "desc": "轻便对焦快，旅行Vlog全能",
    "scenarios": ["旅行","Vlog","日常"],
    "pros": ["对焦快","轻便"],
    "cons": ["菜单复杂"]
  }
]

要求：
1. 只推荐${b}元以内的二手相机
2. price 必须是实际二手成交价（整数）
3. 推荐3-5款，覆盖不同品牌或风格
4. 品牌用中文（索尼/佳能/尼康/富士/松下/奥林巴斯/徕卡）
5. 字段名必须用英文（brand/model/type/sensor/price/mp/weight/desc/scenarios/pros/cons）
6. scenarios（适用场景）必填，从以下选：人像、风光、街拍、运动、Vlog、工作室、旅行、婚礼、日常、视频、生态、商业、建筑、新闻、收藏、学习
7. 如果预算过低（<1000元），推荐手机拍照方案并说明原因
`;}
async function callDeepSeek(p) {
  const c = new AbortController(); const t = setTimeout(()=>c.abort(),25000);
  try {
    const r = await fetch('https://api.deepseek.com/v1/chat/completions', {
      method:'POST', headers:{'Content-Type':'application/json','Authorization':'Bearer '+KEY},
      body:JSON.stringify({model:'deepseek-chat',messages:[{role:'system',content:'你是一个专业的二手相机行情分析师。只返回JSON，不要包含任何额外文字。'},{role:'user',content:p}],temperature:0.3,max_tokens:2000}),
      signal:c.signal});
    if (!r.ok) throw new Error('API '+r.status+': '+(await r.text()).slice(0,200));
    return (await r.json()).choices[0].message.content;
  } finally { clearTimeout(t); }
}

﻿
function parseResult(t,b){
  try{
    const c=JSON.parse(t.replace(/'''json\s*/g,'').replace(/'''\s*$/,'').trim());
    const arr=Array.isArray(c)?c.filter(x=>x.price<=b).slice(0,5):getStatic(b,null,null,null,null);
    return arr.map(x => {
      if(x.img) return x;
      const match = DB.find(d => d.brand===x.brand && d.model===x.model);
      return match ? {...x, img: match.img} : x;
    });
  }catch(e){return getStatic(b,null,null,null,null);}
}



const DB = [
  {
    "id": 1,
    "brand": "佳能",
    "model": "EOS 4000D",
    "type": "单反",
    "sensor": "APS-C",
    "mp": 18,
    "weight": 436,
    "price": 680,
    "desc": "入门级APS-C单反，适合学生党新手入门",
    "scenarios": [
      "入门",
      "日常"
    ],
    "pros": [
      "价格极低",
      "佳能镜头群丰富"
    ],
    "cons": [
      "画质落后"
    ],
    "img": "https://source.unsplash.com/400x300/?%E4%BD%B3%E8%83%BD%20EOS%204000D%20camera"
  },
  {
    "id": 2,
    "brand": "佳能",
    "model": "EOS M10",
    "type": "微单",
    "sensor": "APS-C",
    "mp": 18,
    "weight": 280,
    "price": 600,
    "desc": "1800万像素APS-C便携微单，性价比之选",
    "scenarios": [
      "入门",
      "旅行"
    ],
    "pros": [
      "轻便小巧",
      "触摸屏"
    ],
    "cons": [
      "对焦较慢"
    ],
    "img": "https://source.unsplash.com/400x300/?%E4%BD%B3%E8%83%BD%20EOS%20M10%20camera"
  },
  {
    "id": 3,
    "brand": "索尼",
    "model": "A5000",
    "type": "微单",
    "sensor": "APS-C",
    "mp": 20.1,
    "weight": 210,
    "price": 650,
    "desc": "2010万像素自拍微单，180度翻转屏",
    "scenarios": [
      "自拍",
      "旅行"
    ],
    "pros": [
      "翻转屏自拍",
      "轻便"
    ],
    "cons": [
      "无取景器"
    ],
    "img": "https://source.unsplash.com/400x300/?%E7%B4%A2%E5%B0%BC%20A5000%20camera"
  },
  {
    "id": 4,
    "brand": "尼康",
    "model": "D3200",
    "type": "单反",
    "sensor": "APS-C",
    "mp": 24.2,
    "weight": 455,
    "price": 700,
    "desc": "2420万像素入门单反，画质优秀",
    "scenarios": [
      "入门",
      "日常"
    ],
    "pros": [
      "高像素入门机",
      "尼克尔镜头群"
    ],
    "cons": [
      "无WiFi"
    ],
    "img": "https://source.unsplash.com/400x300/?%E5%B0%BC%E5%BA%B7%20D3200%20camera"
  },
  {
    "id": 5,
    "brand": "尼康",
    "model": "D5300",
    "type": "单反",
    "sensor": "APS-C",
    "mp": 24.2,
    "weight": 480,
    "price": 950,
    "desc": "2420万像素翻转屏单反，WiFi传图",
    "scenarios": [
      "入门",
      "旅行"
    ],
    "pros": [
      "翻转屏+WiFi",
      "画质优秀"
    ],
    "cons": [
      "对焦点少"
    ],
    "img": "https://source.unsplash.com/400x300/?%E5%B0%BC%E5%BA%B7%20D5300%20camera"
  },
  {
    "id": 6,
    "brand": "佳能",
    "model": "EOS 200D II",
    "type": "单反",
    "sensor": "APS-C",
    "mp": 24.1,
    "weight": 449,
    "price": 1800,
    "desc": "白色高颜值入门单反，触控翻转屏Vlog利器",
    "scenarios": [
      "Vlog",
      "入门",
      "日常"
    ],
    "pros": [
      "触控翻转屏",
      "颜值高"
    ],
    "cons": [
      "4K裁切"
    ],
    "img": "https://source.unsplash.com/400x300/?%E4%BD%B3%E8%83%BD%20EOS%20200D%20II%20camera"
  },
  {
    "id": 7,
    "brand": "佳能",
    "model": "EOS M50 Mark II",
    "type": "微单",
    "sensor": "APS-C",
    "mp": 24.1,
    "weight": 350,
    "price": 2000,
    "desc": "2410万像素APS-C微单，Vlog直播神机",
    "scenarios": [
      "Vlog",
      "日常",
      "直播"
    ],
    "pros": [
      "竖拍视频",
      "眼部对焦"
    ],
    "cons": [
      "4K裁切"
    ],
    "img": "https://source.unsplash.com/400x300/?%E4%BD%B3%E8%83%BD%20EOS%20M50%20Mark%20II%20camera"
  },
  {
    "id": 8,
    "brand": "索尼",
    "model": "A6000",
    "type": "微单",
    "sensor": "APS-C",
    "mp": 24.3,
    "weight": 285,
    "price": 1600,
    "desc": "2400万像素11fps连拍，APS-C性价比之王",
    "scenarios": [
      "日常",
      "街拍",
      "运动"
    ],
    "pros": [
      "11fps连拍",
      "对焦快"
    ],
    "cons": [
      "菜单陈旧"
    ],
    "img": "https://source.unsplash.com/400x300/?%E7%B4%A2%E5%B0%BC%20A6000%20camera"
  },
  {
    "id": 9,
    "brand": "索尼",
    "model": "A6100",
    "type": "微单",
    "sensor": "APS-C",
    "mp": 24.2,
    "weight": 352,
    "price": 3200,
    "desc": "2400万像素实时追踪对焦，Vlog入门首选",
    "scenarios": [
      "Vlog",
      "日常",
      "视频"
    ],
    "pros": [
      "实时追踪对焦",
      "4K视频"
    ],
    "cons": [
      "无防抖"
    ],
    "img": "https://source.unsplash.com/400x300/?%E7%B4%A2%E5%B0%BC%20A6100%20camera"
  },
  {
    "id": 10,
    "brand": "索尼",
    "model": "ZV-E10",
    "type": "微单",
    "sensor": "APS-C",
    "mp": 24.2,
    "weight": 343,
    "price": 3800,
    "desc": "Vlog专属微单，一键虚化产品展示",
    "scenarios": [
      "Vlog",
      "直播",
      "视频"
    ],
    "pros": [
      "一键虚化",
      "侧翻屏"
    ],
    "cons": [
      "无取景器"
    ],
    "img": "https://source.unsplash.com/400x300/?%E7%B4%A2%E5%B0%BC%20ZV-E10%20camera"
  },
  {
    "id": 11,
    "brand": "佳能",
    "model": "EOS R50",
    "type": "微单",
    "sensor": "APS-C",
    "mp": 24.2,
    "weight": 375,
    "price": 3800,
    "desc": "2420万像素RF卡口入门微单，轻便高画质",
    "scenarios": [
      "入门",
      "日常",
      "旅行"
    ],
    "pros": [
      "RF卡口",
      "轻便高画质"
    ],
    "cons": [
      "RF镜头贵"
    ],
    "img": "https://source.unsplash.com/400x300/?%E4%BD%B3%E8%83%BD%20EOS%20R50%20camera"
  },
  {
    "id": 12,
    "brand": "富士",
    "model": "X-T30 II",
    "type": "微单",
    "sensor": "APS-C",
    "mp": 26.1,
    "weight": 378,
    "price": 4800,
    "desc": "2610万像素复古微单，胶片模拟直出",
    "scenarios": [
      "街拍",
      "人像",
      "日常"
    ],
    "pros": [
      "胶片模拟",
      "颜值高"
    ],
    "cons": [
      "续航一般"
    ],
    "img": "https://source.unsplash.com/400x300/?%E5%AF%8C%E5%A3%AB%20X-T30%20II%20camera"
  },
  {
    "id": 13,
    "brand": "佳能",
    "model": "EOS RP",
    "type": "微单",
    "sensor": "全画幅",
    "mp": 26.2,
    "weight": 440,
    "price": 5800,
    "desc": "2620万像素全画幅入门，轻便全幅之选",
    "scenarios": [
      "人像",
      "旅行",
      "日常"
    ],
    "pros": [
      "全画幅入门",
      "轻便"
    ],
    "cons": [
      "电池小"
    ],
    "img": "https://source.unsplash.com/400x300/?%E4%BD%B3%E8%83%BD%20EOS%20RP%20camera"
  },
  {
    "id": 14,
    "brand": "尼康",
    "model": "Z5",
    "type": "微单",
    "sensor": "全画幅",
    "mp": 24.3,
    "weight": 590,
    "price": 6500,
    "desc": "2430万像素入门全画幅，双卡槽防抖",
    "scenarios": [
      "人像",
      "风光",
      "日常"
    ],
    "pros": [
      "双卡槽",
      "五轴防抖"
    ],
    "cons": [
      "连拍慢"
    ],
    "img": "https://source.unsplash.com/400x300/?%E5%B0%BC%E5%BA%B7%20Z5%20camera"
  },
  {
    "id": 15,
    "brand": "索尼",
    "model": "A7 III",
    "type": "微单",
    "sensor": "全画幅",
    "mp": 24.2,
    "weight": 565,
    "price": 8500,
    "desc": "2420万像素全画幅基准，全能水桶机",
    "scenarios": [
      "人像",
      "婚礼",
      "视频",
      "风光"
    ],
    "pros": [
      "全能",
      "续航出色"
    ],
    "cons": [
      "屏幕素质差"
    ],
    "img": "https://source.unsplash.com/400x300/?%E7%B4%A2%E5%B0%BC%20A7%20III%20camera"
  },
  {
    "id": 16,
    "brand": "索尼",
    "model": "A7C",
    "type": "微单",
    "sensor": "全画幅",
    "mp": 24.2,
    "weight": 424,
    "price": 8500,
    "desc": "2400万像素紧凑全画幅，轻便旅行",
    "scenarios": [
      "旅行",
      "日常",
      "Vlog"
    ],
    "pros": [
      "全幅最小机身",
      "侧翻屏"
    ],
    "cons": [
      "取景器小"
    ],
    "img": "https://source.unsplash.com/400x300/?%E7%B4%A2%E5%B0%BC%20A7C%20camera"
  },
  {
    "id": 17,
    "brand": "尼康",
    "model": "Z6",
    "type": "微单",
    "sensor": "全画幅",
    "mp": 24.5,
    "weight": 585,
    "price": 8000,
    "desc": "2450万像素Z卡口全画幅",
    "scenarios": [
      "风光",
      "人像",
      "视频"
    ],
    "pros": [
      "EXPEED6",
      "Z卡口锐度"
    ],
    "cons": [
      "XQD卡贵"
    ],
    "img": "https://source.unsplash.com/400x300/?%E5%B0%BC%E5%BA%B7%20Z6%20camera"
  },
  {
    "id": 18,
    "brand": "富士",
    "model": "X-S10",
    "type": "微单",
    "sensor": "APS-C",
    "mp": 26.1,
    "weight": 415,
    "price": 4000,
    "desc": "2610万像素五轴防抖复古微单",
    "scenarios": [
      "日常",
      "旅行",
      "Vlog"
    ],
    "pros": [
      "机身防抖",
      "胶片模拟"
    ],
    "cons": [
      "续航一般"
    ],
    "img": "https://source.unsplash.com/400x300/?%E5%AF%8C%E5%A3%AB%20X-S10%20camera"
  },
  {
    "id": 19,
    "brand": "松下",
    "model": "Lumix GH5",
    "type": "微单",
    "sensor": "M4/3",
    "mp": 20.3,
    "weight": 575,
    "price": 4500,
    "desc": "2030万像素M4/3视频旗舰",
    "scenarios": [
      "视频",
      "Vlog",
      "工作"
    ],
    "pros": [
      "4K60p 10bit",
      "防抖强悍"
    ],
    "cons": [
      "M4/3画幅小"
    ],
    "img": "https://source.unsplash.com/400x300/?%E6%9D%BE%E4%B8%8B%20Lumix%20GH5%20camera"
  },
  {
    "id": 20,
    "brand": "索尼",
    "model": "A7R II",
    "type": "微单",
    "sensor": "全画幅",
    "mp": 42.4,
    "weight": 556,
    "price": 6500,
    "desc": "4240万像素全画幅高像素机",
    "scenarios": [
      "风光",
      "商业",
      "建筑"
    ],
    "pros": [
      "4240万高像素",
      "五轴防抖"
    ],
    "cons": [
      "电池小"
    ],
    "img": "https://source.unsplash.com/400x300/?%E7%B4%A2%E5%B0%BC%20A7R%20II%20camera"
  },
  {
    "id": 21,
    "brand": "佳能",
    "model": "EOS R8",
    "type": "微单",
    "sensor": "全画幅",
    "mp": 24.2,
    "weight": 461,
    "price": 10000,
    "desc": "2420万像素RF全画幅轻量全能机",
    "scenarios": [
      "人像",
      "旅行",
      "视频",
      "日常"
    ],
    "pros": [
      "R6II同款传感器",
      "仅461g"
    ],
    "cons": [
      "无防抖"
    ],
    "img": "https://source.unsplash.com/400x300/?%E4%BD%B3%E8%83%BD%20EOS%20R8%20camera"
  },
  {
    "id": 22,
    "brand": "尼康",
    "model": "Z6 II",
    "type": "微单",
    "sensor": "全画幅",
    "mp": 24.5,
    "weight": 615,
    "price": 12000,
    "desc": "双EXPEED处理器·双卡槽",
    "scenarios": [
      "风光",
      "人像",
      "商业"
    ],
    "pros": [
      "双卡槽",
      "双处理器"
    ],
    "cons": [
      "机身较重"
    ],
    "img": "https://source.unsplash.com/400x300/?%E5%B0%BC%E5%BA%B7%20Z6%20II%20camera"
  },
  {
    "id": 23,
    "brand": "索尼",
    "model": "A7 IV",
    "type": "微单",
    "sensor": "全画幅",
    "mp": 33,
    "weight": 573,
    "price": 14000,
    "desc": "3300万像素全能均衡",
    "scenarios": [
      "人像",
      "婚礼",
      "视频",
      "商业"
    ],
    "pros": [
      "3300万全能像素",
      "4K60p超采"
    ],
    "cons": [
      "发热略明显"
    ],
    "img": "https://source.unsplash.com/400x300/?%E7%B4%A2%E5%B0%BC%20A7%20IV%20camera"
  },
  {
    "id": 24,
    "brand": "松下",
    "model": "Lumix S5 II",
    "type": "微单",
    "sensor": "全画幅",
    "mp": 24.2,
    "weight": 657,
    "price": 12000,
    "desc": "相位对焦+6K视频",
    "scenarios": [
      "视频",
      "工作室",
      "商业"
    ],
    "pros": [
      "相位对焦",
      "主动散热录制"
    ],
    "cons": [
      "机身偏重"
    ],
    "img": "https://source.unsplash.com/400x300/?%E6%9D%BE%E4%B8%8B%20Lumix%20S5%20II%20camera"
  },
  {
    "id": 25,
    "brand": "索尼",
    "model": "A7R IV",
    "type": "微单",
    "sensor": "全画幅",
    "mp": 61,
    "weight": 580,
    "price": 16000,
    "desc": "6100万像素高分辨率旗舰",
    "scenarios": [
      "商业",
      "风光",
      "工作室"
    ],
    "pros": [
      "6100万超高像素",
      "像素偏移"
    ],
    "cons": [
      "高ISO一般"
    ],
    "img": "https://source.unsplash.com/400x300/?%E7%B4%A2%E5%B0%BC%20A7R%20IV%20camera"
  },
  {
    "id": 26,
    "brand": "佳能",
    "model": "EOS R6 Mark II",
    "type": "微单",
    "sensor": "全画幅",
    "mp": 24.2,
    "weight": 588,
    "price": 16000,
    "desc": "40fps连拍+8档防抖",
    "scenarios": [
      "运动",
      "生态",
      "婚礼",
      "视频"
    ],
    "pros": [
      "40fps电子快门",
      "8档防抖"
    ],
    "cons": [
      "像素2420万偏低"
    ],
    "img": "https://source.unsplash.com/400x300/?%E4%BD%B3%E8%83%BD%20EOS%20R6%20Mark%20II%20camera"
  },
  {
    "id": 27,
    "brand": "尼康",
    "model": "Z7 II",
    "type": "微单",
    "sensor": "全画幅",
    "mp": 45.7,
    "weight": 615,
    "price": 15000,
    "desc": "4570万像素高解析力",
    "scenarios": [
      "风光",
      "商业",
      "建筑"
    ],
    "pros": [
      "4570万高解析力",
      "Z卡口锐度顶级"
    ],
    "cons": [
      "连拍速度一般"
    ],
    "img": "https://source.unsplash.com/400x300/?%E5%B0%BC%E5%BA%B7%20Z7%20II%20camera"
  },
  {
    "id": 28,
    "brand": "索尼",
    "model": "A9",
    "type": "微单",
    "sensor": "全画幅",
    "mp": 24.2,
    "weight": 588,
    "price": 18000,
    "desc": "20fps无黑屏连拍标杆",
    "scenarios": [
      "运动",
      "生态",
      "新闻"
    ],
    "pros": [
      "20fps无黑屏",
      "电子静音快门"
    ],
    "cons": [
      "像素偏低"
    ],
    "img": "https://source.unsplash.com/400x300/?%E7%B4%A2%E5%B0%BC%20A9%20camera"
  },
  {
    "id": 29,
    "brand": "索尼",
    "model": "A7R V",
    "type": "微单",
    "sensor": "全画幅",
    "mp": 61,
    "weight": 641,
    "price": 20000,
    "desc": "AI对焦+6100万像素全能旗舰",
    "scenarios": [
      "商业",
      "风光",
      "工作室"
    ],
    "pros": [
      "AI智能对焦",
      "8级防抖"
    ],
    "cons": [
      "价格昂贵"
    ],
    "img": "https://source.unsplash.com/400x300/?%E7%B4%A2%E5%B0%BC%20A7R%20V%20camera"
  },
  {
    "id": 30,
    "brand": "佳能",
    "model": "EOS R5",
    "type": "微单",
    "sensor": "全画幅",
    "mp": 45,
    "weight": 650,
    "price": 20000,
    "desc": "8K视频怪兽+4500万像素",
    "scenarios": [
      "视频",
      "商业",
      "风光",
      "生态"
    ],
    "pros": [
      "8K RAW视频",
      "8级防抖"
    ],
    "cons": [
      "发热需固件"
    ],
    "img": "https://source.unsplash.com/400x300/?%E4%BD%B3%E8%83%BD%20EOS%20R5%20camera"
  }
];

function getStatic(b, brands, types, sensors, scenarios) {
  let l = DB.filter(x => x.price <= b);
  if (brands && brands.length) l = l.filter(x => brands.includes(x.brand));
  if (types && types.length) l = l.filter(x => types.includes(x.type));
  if (sensors && sensors.length) l = l.filter(x => sensors.includes(x.sensor));
  if (scenarios && scenarios.length) l = l.filter(x => (x.scenarios||[]).some(s => scenarios.includes(s)));
  if (!l.length) return [{id:0,brand:"手机",model:"建议使用手机拍摄",img:"",type:"手机",sensor:"-",price:0,mp:0,weight:0,desc:b+"元预算在二手市场较难买到合适的相机，建议先用手机拍摄或提高预算",scenarios:["日常"],pros:["无需额外花费","手机随身携带"],cons:["画质不如相机"]}];
  return l.slice(0,10);
}

// ── 管理后台 ──
const MANAGE_TOKEN = process.env.MANAGE_TOKEN || 'camera@2024!'; // 简单鉴权，可改

app.get('/api/manage/stats', (req, res) => {
  const token = req.headers['x-manage-token'];
  if (token !== MANAGE_TOKEN) return res.status(401).json({ error: 'unauthorized' });
  try {
    const history = loadHistory();
    const stats = {
      ai: !!KEY,
      historyCount: history.length,
      recentSearches: history.slice(0, 20),
      uptime: process.uptime(),
      keyPreview: KEY ? KEY.substring(0, 8) + '...' : '未配置'
    };
    res.json(stats);
  } catch(e) {
    res.json({ error: e.message });
  }
});

app.get('/manage', (req, res) => {
  res.send(`
<!DOCTYPE html><html lang="zh-CN"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1.0"><title>管理后台</title>
<style>
*,*::before,*::after{box-sizing:border-box;margin:0;padding:0}
body{font-family:-apple-system,BlinkMacSystemFont,"PingFang SC","Microsoft YaHei",sans-serif;background:#f4f5f7;color:#1a1c22;padding:20px;max-width:800px;margin:0 auto}
h1{font-size:18px;margin-bottom:16px;display:flex;align-items:center;gap:8px}
.card{background:#fff;border:1px solid #e2e5ea;border-radius:8px;padding:16px;margin-bottom:12px}
.card h3{font-size:13px;color:#5e6573;margin-bottom:8px}
.row{display:flex;gap:12px;flex-wrap:wrap}
.stat{background:#f0f4ff;padding:10px 14px;border-radius:6px;flex:1;min-width:120px}
.stat .l{font-size:11px;color:#5e6573}
.stat .v{font-size:20px;font-weight:700;color:#2563eb;margin-top:2px}
.stat .v.ok{color:#16a34a}.stat .v.warn{color:#ea580c}
table{width:100%;border-collapse:collapse;font-size:13px}
th,td{text-align:left;padding:6px 4px;border-bottom:1px solid #e2e5ea}
th{color:#5e6573;font-weight:600;font-size:11px}
.lock{position:fixed;top:0;left:0;right:0;bottom:0;background:rgba(0,0,0,.5);display:flex;align-items:center;justify-content:center;z-index:999}
.lock-inner{background:#fff;padding:24px;border-radius:12px;width:320px;text-align:center}
.lock-inner input{width:100%;padding:8px 12px;border:1px solid #e2e5ea;border-radius:6px;font-size:14px;margin:12px 0;outline:none}
.lock-inner button{padding:8px 24px;background:#2563eb;color:#fff;border:none;border-radius:6px;cursor:pointer}
.lock-inner .err{color:#dc2626;font-size:12px;display:none}
</style></head><body>
<div id="lock"><div class="lock-inner"><h3>管理后台</h3><input id="tokenInput" type="password" placeholder="请输入管理密码" onkeydown="if(event.key==='Enter')unlock()"><button onclick="unlock()">进入</button><div class="err" id="err">密码错误</div></div></div>
<div id="main" style="display:none">
<h1>📊 管理后台</h1>
<div class="card"><h3>系统状态</h3><div class="row" id="stats"></div></div>
<div class="card"><h3>最近搜索历史</h3><table><thead><tr><th>时间</th><th>预算</th><th>需求</th></tr></thead><tbody id="historyList"></tbody></table></div>
</div>
<script>
const TOKEN = localStorage.getItem('manage_token');
if(TOKEN){document.getElementById('tokenInput').value=TOKEN;unlock()}
async function unlock(){
  const t=document.getElementById('tokenInput').value;
  try{
    const r=await fetch('/api/manage/stats',{headers:{'x-manage-token':t}});
    if(!r.ok)throw Error();
    const d=await r.json();
    localStorage.setItem('manage_token',t);
    document.getElementById('lock').style.display='none';
    document.getElementById('main').style.display='block';
    document.getElementById('stats').innerHTML=
      '<div class="stat"><div class="l">AI 状态</div><div class="v '+(d.ai?'ok':'warn')+'">'+(d.ai?'已启用':'未配置')+'</div></div>'+
      '<div class="stat"><div class="l">API 密钥</div><div class="v">'+d.keyPreview+'</div></div>'+
      '<div class="stat"><div class="l">搜索记录</div><div class="v">'+d.historyCount+'</div></div>'+
      '<div class="stat"><div class="l">运行时长</div><div class="v">'+Math.floor(d.uptime/60)+'分钟</div></div>';
    document.getElementById('historyList').innerHTML=d.recentSearches.map(h=>
      '<tr><td>'+new Date(h.time).toLocaleString()+'</td><td>¥'+h.budget+'</td><td>'+(h.description||'-')+'</td></tr>'
    ).join('');
  }catch(e){document.getElementById('err').style.display='block'}
}
</script></body></html>
  `);
});

// ── 本地行情数据库 ──


// ── 镜头行情数据库 ──
const LENSES = [
  // 佳能 EF/RF 卡口
  {id:101,brand:"佳能",model:"EF 50mm f/1.8 STM",mount:"EF",type:"定焦",price:500,desc:"小痰盂三代，人像入门必备",scenarios:["人像","日常"],aperture:"f/1.8",focal:"50mm"},
  {id:102,brand:"佳能",model:"EF 24-105mm f/4L IS II USM",mount:"EF",type:"变焦",price:3000,desc:"红圈天涯头，旅行风光通用",scenarios:["旅行","风光","日常"],aperture:"f/4",focal:"24-105mm"},
  {id:103,brand:"佳能",model:"RF 35mm f/1.8 Macro IS STM",mount:"RF",type:"定焦",price:2500,desc:"RF卡口轻便人文微距头",scenarios:["街拍","美食","日常"],aperture:"f/1.8",focal:"35mm"},
  {id:104,brand:"佳能",model:"RF 50mm f/1.8 STM",mount:"RF",type:"定焦",price:1000,desc:"RF小痰盂，轻便高性价比",scenarios:["人像","日常"],aperture:"f/1.8",focal:"50mm"},
  // 索尼 E/FE 卡口
  {id:105,brand:"索尼",model:"FE 50mm f/1.8",mount:"FE",type:"定焦",price:1200,desc:"全画幅标头，轻便人像",scenarios:["人像","日常"],aperture:"f/1.8",focal:"50mm"},
  {id:106,brand:"索尼",model:"E 35mm f/1.8 OSS",mount:"E",type:"定焦",price:1800,desc:"APS-C人文镜，带防抖",scenarios:["街拍","日常","Vlog"],aperture:"f/1.8",focal:"35mm"},
  {id:107,brand:"索尼",model:"FE 24-105mm f/4 G OSS",mount:"FE",type:"变焦",price:5500,desc:"全画幅万金油旅行头",scenarios:["旅行","风光","日常"],aperture:"f/4",focal:"24-105mm"},
  {id:108,brand:"索尼",model:"FE 85mm f/1.8",mount:"FE",type:"定焦",price:2500,desc:"高性价比人像镜皇",scenarios:["人像","婚礼"],aperture:"f/1.8",focal:"85mm"},
  // 尼康 F/Z 卡口
  {id:109,brand:"尼康",model:"AF-S 50mm f/1.8G",mount:"F",type:"定焦",price:700,desc:"尼康标头，画质锐利",scenarios:["人像","日常"],aperture:"f/1.8",focal:"50mm"},
  {id:110,brand:"尼康",model:"Z 50mm f/1.8 S",mount:"Z",type:"定焦",price:2800,desc:"Z卡口标头，光学素质顶级",scenarios:["人像","日常"],aperture:"f/1.8",focal:"50mm"},
  {id:111,brand:"尼康",model:"Z 24-70mm f/4 S",mount:"Z",type:"变焦",price:3500,desc:"Z卡口套头，轻便高画质",scenarios:["旅行","风光","日常"],aperture:"f/4",focal:"24-70mm"},
  // 富士 X 卡口
  {id:112,brand:"富士",model:"XC 35mm f/2",mount:"X",type:"定焦",price:800,desc:"富士入门定焦，轻便高画质",scenarios:["街拍","日常"],aperture:"f/2",focal:"35mm"},
  {id:113,brand:"富士",model:"XF 18-55mm f/2.8-4 R LM OIS",mount:"X",type:"变焦",price:1500,desc:"富士套头之王，防抖便携",scenarios:["旅行","日常","Vlog"],aperture:"f/2.8-4",focal:"18-55mm"},
  {id:114,brand:"富士",model:"XF 56mm f/1.2 R",mount:"X",type:"定焦",price:3500,desc:"富士人像镜皇，散景迷人",scenarios:["人像","婚礼"],aperture:"f/1.2",focal:"56mm"},
];

// ── 镜头推荐 API ──

// ── 机身型号映射表（用于智能镜头推荐） ──
const BODY_MODELS = {
  佳能:['6D','6D2','5D3','5D4','R5','R6','R6 II','R8','R50','R10','R100','M50','M50 II','M200','90D','80D','850D','200D II','G7X','G5X'],
  索尼:['A7M3','A7M4','A7C','A7C II','A7R3','A7R4','A7R5','A9','A9 II','A1','A6400','A6600','A6700','A6000','A6100','A7S3','ZV-E10','RX100'],
  尼康:['Z5','Z6','Z6 II','Z6 III','Z7','Z7 II','Z8','Z9','Z50','Z30','ZF','D750','D850','D780','D610','D5600','D3500'],
  富士:['XT30','XT30 II','XT5','XT4','XT3','X100V','X100VI','XS10','XS20','XE4','XE3','XPRO3','GFX100S','XH2','XH2S'],
  松下:['S5','S5 II','S9','S1','S1R','S1H','GH6','GH7','G9','G9 II','G100','LX100'],
  奥林巴斯:['OM-1','OM-5','EM1 III','EM5 III','EM10 IV','PEN-F'],
  徕卡:['M11','M10','Q3','Q2','SL3','SL2']
};

// 智能解析机身输入 → 品牌和展示名
function smartParseBody(input) {
  const s = input.toUpperCase().replace(/[\s-]/g,'').trim();
  for (const [brand, models] of Object.entries(BODY_MODELS)) {
    for (const m of models) {
      const key = m.toUpperCase().replace(/[\s-]/g,'');
      if (s === key || key.startsWith(s) || s.startsWith(key)) {
        return { brand, model: m, confidence: s === key ? 'exact' : 'fuzzy' };
      }
    }
  }
  return null;
}

app.post('/api/lenses', (req, res) => {
  const { brand, type, sensor, budget } = req.body;
  if (!brand) return res.json({ lenses: [], total: 0 });
  // 根据卡口匹配
  const mountMap = {佳能:'RF',索尼:'FE',尼康:'Z',富士:'X',松下:'L',徕卡:'L'};
  // APS-C 机身推荐对应卡口镜头（也兼容 EF/E/F 老卡口）
  let candidates = LENSES.filter(l => {
    // 先按品牌匹配
    if (l.brand !== brand) return false;
    // 如果指定了类型
    if (type && l.type !== type) return false;
    // 预算
    if (budget && l.price > budget) return false;
    return true;
  });
  // 如果不够，放宽品牌限制（同卡口）
  if (candidates.length < 3) {
    const altMount = {佳能:['RF','EF'],索尼:['FE','E'],尼康:['Z','F'],富士:['X'],松下:['L'],徕卡:['L'],奥林巴斯:['M4/3']};
    const mounts = altMount[brand] || [];
    candidates = LENSES.filter(l => {
      if (mounts.length && mounts.includes(l.mount) && l.brand !== brand) {
        if (type && l.type !== type) return false;
        if (budget && l.price > budget) return false;
        return true;
      }
      return false;
    }).slice(0, 2).concat(candidates);
  }
  res.json({ lenses: candidates.slice(0, 6), total: candidates.length });
});



// ── 智能镜头推荐（支持机身型号联想） ──
app.post('/api/lenses/smart', (req, res) => {
  const { body, budget, type } = req.body;
  if (!body) return res.json({ lenses: [], suggestions: [], total: 0 });
  
  // 尝试解析机身型号
  const parsed = smartParseBody(body);
  let brand = '';
  let displayName = body;
  
  if (parsed) {
    brand = parsed.brand;
    displayName = parsed.brand + ' ' + parsed.model;
  } else {
    // 尝试直接匹配品牌名
    const brands = ['佳能','索尼','尼康','富士','松下','奥林巴斯','徕卡'];
    const matched = brands.find(b => body.includes(b));
    if (matched) brand = matched;
  }
  
  if (!brand) {
    // 啥都没匹配到，返回建议列表
    const suggestions = Object.entries(BODY_MODELS).slice(0,3).flatMap(([b,ms]) => 
      ms.slice(0,3).map(m => ({ brand: b, model: m }))
    );
    return res.json({ lenses: [], suggestions, total: 0, note: '未识别到机身型号，试试以下型号' });
  }
  
  // 用匹配到的品牌查镜头
  const mountMap = {佳能:'RF',索尼:'FE',尼康:'Z',富士:'X',松下:'L',徕卡:'L'};
  let candidates = LENSES.filter(l => {
    if (l.brand !== brand) return false;
    if (type && l.type !== type) return false;
    if (budget && l.price > budget) return false;
    return true;
  });
  
  // 同卡口补充
  if (candidates.length < 3) {
    const altMount = {佳能:['RF','EF'],索尼:['FE','E'],尼康:['Z','F'],富士:['X'],松下:['L'],徕卡:['L'],奥林巴斯:['M4/3']};
    const mounts = altMount[brand] || [];
    const extra = LENSES.filter(l => {
      if (mounts.includes(l.mount) && l.brand !== brand) {
        if (type && l.type !== type) return false;
        if (budget && l.price > budget) return false;
        return true;
      }
      return false;
    }).slice(0, 2);
    candidates = extra.concat(candidates);
  }
  
  res.json({ 
    lenses: candidates.slice(0, 6), 
    total: candidates.length,
    brand,
    displayName,
    parsed: parsed ? { model: parsed.model, confidence: parsed.confidence } : null
  });
});

app.listen(PORT,()=>{console.log('🚀 服务运行: http://localhost:'+PORT);if(KEY)console.log('✅ DeepSeek AI 已启用');else console.log('⚠️  未配置 AI 密钥');console.log('📊 搜索历史: search-history.json')});
