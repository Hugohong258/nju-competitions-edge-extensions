/* ============================================================
 * 南大保研赛事提醒 - 数据与日程推算（popup 与 background 共用）
 * 所有"预计时间"均由往年官方通知推算，实际以主办方/学校通知为准。
 * 资料检索日期：2026-11-29
 * ============================================================ */

const MAJORS = [
  { id: 'ee',      name: '电子 / 信息 / 自动化' },
  { id: 'cs',      name: '计算机 / 软件' },
  { id: 'mathphy', name: '数学 / 物理' },
  { id: 'chembio', name: '化学 / 生物 / 医学' },
  { id: 'econ',    name: '经济 / 管理 / 商科' },
  { id: 'law',     name: '法学' },
  { id: 'lang',    name: '外语 / 中文 / 新闻' },
  { id: 'art',     name: '艺术 / 设计' },
];
const ALL_MAJORS = MAJORS.map(m => m.id);

const POLICY = {
  school: {
    name: '南京大学推免学分绩加分办法',
    url: 'https://software.nju.edu.cn/DFS/file/2026/09/06/202609061528188021u3ce1.pdf',
    summary: '校级认定重大赛事：国创赛（互联网+）、挑战杯、全国大学生数学建模竞赛、全国大学生电子设计竞赛、广告艺术大赛等。同一类别原则上只取一项计分，单人加分总额不超过 0.3。',
  },
  ese: {
    name: '电子科学与工程学院推免遴选细则',
    url: 'https://ese.nju.edu.cn/_upload/article/files/a5/54/2561ff554e818ebe9d567c6894bd/7a3aec38-c625-4bef-89cc-619fd7ae7c41.pdf',
    summary: '电子学院额外认定：嵌入式芯片与系统设计竞赛（嵌赛，含各赛道）、江苏省电赛、物联网设计竞赛、集成电路创新创业大赛（集创赛）、信息安全大赛、光电设计竞赛、美赛等。竞赛获奖加分总额 ≤0.2、项数 ≤3、单项 ≤0.1，同一内核作品不重复认定。',
  },
  law: {
    name: '法学院推免遴选细则',
    url: 'https://law.nju.edu.cn/info/1051/27081.htm',
    summary: '法学院认定：理律杯（冠军上场选手共加0.2÷人数）、贸仲杯、国际人道法模拟法庭、Jessup 等，最佳辩手另有加分。',
  },
  soft: {
    name: '软件学院推免遴选细则',
    url: 'https://software.nju.edu.cn/DFS/file/2026/09/06/202609061559526787g1jav.pdf',
    summary: '软件学院认定：ICPC、CCPC、CCSP、ACM SRC、全国大学生软件创新大赛、美赛等。',
  },
};

/* cycle: annual 每年 | odd 奇数年 | even 偶数年
 * confidence: high 往年官方明确 | medium 往年参考、可能调整 | low 粗略估计
 * history 按年份升序；approx=true 表示该条日期本身为估计 */
const COMPETITIONS = [
  {
    id: 'nuedc',
    name: '全国大学生电子设计竞赛（电赛）',
    short: '电赛',
    majors: ['ee'],
    cycle: 'odd',
    confidence: 'high',
    bonus: { tag: '校级重大赛事', detail: '国一 0.2÷人数、国二 0.12÷人数（校办法）；电子学院细则：单项≤0.1、总额≤0.2、≤3项' },
    website: 'https://www.nuedc-training.com.cn',
    sources: [
      'https://nuedc-sh.sjtu.edu.cn/storage/seiee/project/nuedc/article/2025/04/00d80fd1c067b95f5f7bf3968a58d3d5.pdf',
      'https://iec.ahu.edu.cn/2025/0616/c22938a368536/page.htm',
    ],
    history: [
      { year: 2025, regEnd: '2025-05-31', eventStart: '2025-07-30', eventEnd: '2025-08-02', eventText: '竞赛 7月30日8:00 – 8月2日20:00' },
    ],
    note: '国赛逢奇数年举办（下届 2027），3 人一队、学校统一向赛区报名，校内选拔通常更早启动。偶数年一般为 TI 杯省级电赛（江苏省电赛同样被电子学院细则认定），时间以江苏赛区通知为准。',
  },
  {
    id: 'soc-apply',
    name: '全国大学生嵌入式芯片与系统设计竞赛 · 芯片应用赛道（嵌赛）',
    short: '嵌赛·应用',
    majors: ['ee'],
    cycle: 'annual',
    confidence: 'high',
    bonus: { tag: '电子学院认定', detail: '按嵌赛国奖等级计分：国一 0.2÷人数、国二 0.12÷人数，受学院单项/总额上限约束' },
    website: 'https://www.socchina.net',
    sources: [
      'https://cst.wxc.edu.cn/_upload/article/files/40/ce/e1488a49456bba291d9d98f3b582/18dba047-9efe-41a8-9c45-172b8f494788.pdf',
      'https://seie.hit.edu.cn/2025/0320/c9262a364593/page.htm',
    ],
    history: [
      { year: 2025, regStart: '2025-03-07', regEnd: '2025-04-25', submission: '2025-07-10', eventText: '赛区初赛7月中旬、复赛7月下旬，全国总决赛8月中旬' },
    ],
    note: '每年 3 月启动，1–3 人一队。江苏属东部赛区。报名后需按选题指南准备开发平台，作品提交在 7 月上旬。',
  },
  {
    id: 'fpga',
    name: '嵌赛 · FPGA 创新设计赛道',
    short: 'FPGA赛道',
    majors: ['ee'],
    cycle: 'annual',
    confidence: 'high',
    bonus: { tag: '电子学院认定', detail: '属嵌赛体系，按国奖等级计分，受学院单项/总额上限约束' },
    website: 'http://www.fpgachina.cn',
    sources: [
      'http://www.fpgachina.cn/index.html?page=download',
      'https://jiaowu.buaa.edu.cn/info/1016/8219.htm',
      'https://xk.qust.edu.cn/info/1047/5547.htm',
    ],
    history: [
      { year: 2025, regStart: '2025-06-27', regEnd: '2025-09-22', submission: '2025-11-07', eventStart: '2025-11-28', eventEnd: '2025-11-30' },
      { year: 2026, regStart: '2026-07-06', regEnd: '2026-09-22', submission: '2026-11-04', eventStart: '2026-11-20', eventEnd: '2026-11-22' },
    ],
    note: '暑期启动、9 月 22 日 24 点报名截止（近两年一致），11 月上旬交作品、11 月下旬决赛。≤3 人一队，报名官网 socchina.net / fpgachina.cn。',
  },
  {
    id: 'soc-design',
    name: '嵌赛 · 芯片设计赛道',
    short: '嵌赛·设计',
    majors: ['ee'],
    cycle: 'annual',
    confidence: 'low',
    bonus: { tag: '电子学院认定', detail: '属嵌赛体系，按国奖等级计分' },
    website: 'http://devise.socchina.net',
    sources: [ 'http://devise.socchina.net/inform' ],
    history: [
      { year: 2025, regStart: '2025-07-21', regEnd: '2025-10-20', approx: true, eventText: '初赛作品10月下旬上传，决赛11月下旬–12月初' },
    ],
    note: '2025 年第一轮通知 7 月 21 日发布；报名截止日期为粗略估计，务必以官网通知为准。适合做数字/模拟 IC 方向的同学。',
  },
  {
    id: 'ciciec',
    name: '全国大学生集成电路创新创业大赛（集创赛）',
    short: '集创赛',
    majors: ['ee'],
    cycle: 'annual',
    confidence: 'high',
    bonus: { tag: '电子学院认定', detail: '按国奖等级计分，受学院单项/总额上限约束' },
    website: 'http://univ.ciciec.com',
    sources: [
      'https://www.miitec.cn/xwzx/tzgg/art/2026/art_46bea6996708495f98ac48da4e6632ad.html',
      'https://icse.uestc.edu.cn/info/1057/7463.htm',
    ],
    history: [
      { year: 2026, regStart: '2026-01-27', regEnd: '2026-03-31', submission: '2026-05-07', eventText: '校内赛3–5月，分赛区决赛6–7月，全国总决赛7月下旬' },
    ],
    note: '工信部人才交流中心主办，每年 1 月启动、3 月 31 日报名截止，1–3 人一队（可跨校），报名表需学院盖章。企业杯题软硬件平台按题目规定发放。',
  },
  {
    id: 'iot',
    name: '全国大学生物联网设计竞赛',
    short: '物联网竞赛',
    majors: ['ee', 'cs'],
    cycle: 'annual',
    confidence: 'high',
    bonus: { tag: '电子学院认定', detail: '按国奖等级计分，受学院单项/总额上限约束' },
    website: 'https://iot.sjtu.edu.cn',
    sources: [
      'http://due.xjtu.edu.cn/info/1172/8952.htm',
      'http://jw.cqupt.edu.cn/info/1012/42921.htm',
    ],
    history: [
      { year: 2025, regStart: '2025-04-06', regEnd: '2025-06-15', submission: '2025-07-27', eventText: '分赛区决赛8月20日前，全国总决赛8月' },
    ],
    note: '每年 4 月启动、6 月 15 日报名截止，≤4 人一队，不收报名费，推荐平台免费发放。',
  },
  {
    id: 'optoelectronic',
    name: '全国大学生光电设计竞赛',
    short: '光电竞赛',
    majors: ['ee', 'mathphy'],
    cycle: 'annual',
    confidence: 'medium',
    bonus: { tag: '电子学院认定', detail: '按国奖等级计分，受学院单项/总额上限约束' },
    website: 'http://gd.moocollege.com/home',
    sources: [
      'http://due.xjtu.edu.cn/info/1172/10001.htm',
      'https://gjdxy.zafu.edu.cn/info/1083/7579.htm',
    ],
    history: [
      { year: 2026, regStart: '2026-04-10', regEnd: '2026-05-15', approx: true, eventText: '区赛决赛5月底–6月，全国决赛6月下旬（长春理工大学）' },
    ],
    note: '各赛区报名截止不同（2026 年东部 4/19、中部 5/17、西北 5/15 左右），江苏属东部赛区，以东部赛区网站为准。第十五届（2027）第一轮通知已于 2026 年 10 月发布。',
  },
  {
    id: 'cumcm',
    name: '高教社杯全国大学生数学建模竞赛（国赛）',
    short: '数模国赛',
    majors: ALL_MAJORS,
    cycle: 'annual',
    confidence: 'high',
    bonus: { tag: '校级重大赛事', detail: '校办法明确认定；电子学院按国奖等级计分' },
    website: 'https://cumcm.cnki.net',
    sources: [
      'https://www.csiam.org.cn/upload/shuxue/67eca891e03f3.pdf',
      'https://cumcm.cnki.net/cumcm/Login/LoginIndex',
    ],
    history: [
      { year: 2025, regEnd: '2025-09-01', eventStart: '2025-09-04', eventEnd: '2025-09-07' },
      { year: 2026, regEnd: '2026-09-07', eventStart: '2026-09-10', eventEnd: '2026-09-13' },
    ],
    note: '每年 9 月上旬开赛（周四 18 时 – 周日 20 时），报名截止在开赛前 3 天左右，校内组队选拔通常暑期进行。3 人一队。',
  },
  {
    id: 'mcm',
    name: '美国大学生数学建模竞赛（MCM/ICM，美赛）',
    short: '美赛',
    majors: ALL_MAJORS,
    cycle: 'annual',
    confidence: 'low',
    bonus: { tag: '学院认定', detail: '电子学院/软件学院细则均认定：国际一等 0.12÷人数、国际二等 0.04÷人数（软件学院标准）' },
    website: 'https://www.comap.com/undergraduate/contests/mcm/',
    sources: [ 'https://software.nju.edu.cn/DFS/file/2026/09/06/202609061559526787g1jav.pdf' ],
    estimateMD: { regEnd: '02-01' },
    history: [],
    note: '竞赛一般在每年 1 月下旬–2 月上旬举行，报名截止为开赛前数日，此处按 2 月初粗略估计，务必以 COMAP 官网为准。',
  },
  {
    id: 'lanqiao',
    name: '蓝桥杯全国大学生软件和信息技术大赛（软件赛 / 电子赛）',
    short: '蓝桥杯',
    majors: ['ee', 'cs'],
    cycle: 'annual',
    confidence: 'high',
    bonus: { tag: '未列明', detail: '未见于校级办法及电子学院细则公开名单，是否加分以学院最新细则为准（可作为练手赛事）' },
    website: 'https://dasai.lanqiao.cn',
    sources: [
      'https://dasai.lanqiao.cn/notices/1831/',
      'https://jwc.ustb.edu.cn/docs/2026-03/93bc9052694b411ba47ba6d6fd460ccf.pdf',
      'https://design.lanqiao.cn/news-detail/3090',
    ],
    history: [
      { year: 2026, label: '第十七届', regStart: '2025-10-20', regEnd: '2026-03-11', eventText: '省赛2026年4月（电子赛4/12），全国总决赛6月' },
      { year: 2027, label: '第十八届', regStart: '2026-10-08', regEnd: '2026-12-18', eventText: '省赛2027年4月，全国总决赛2027年6月中上旬' },
    ],
    note: '电子赛科目：单片机、嵌入式、EDA、FPGA、物联网、5G；软件赛：C/C++、Java、Python、Web 等。个人赛，报名后注意学校缴费确认环节；上届曾延长报名至 3 月，以当届通知为准。',
  },
  {
    id: 'guochuang',
    name: '中国国际大学生创新大赛（原互联网+，国创赛）',
    short: '国创赛',
    majors: ALL_MAJORS,
    cycle: 'annual',
    confidence: 'medium',
    bonus: { tag: '校级重大赛事', detail: '国金团体第一 0.095、依次递减；国家级奖项按校办法计分' },
    website: 'https://cy.ncss.cn',
    sources: [ 'http://www.moe.gov.cn/srcsite/A08/s5672/202505/t20250509_1189810.html' ],
    history: [
      { year: 2025, regStart: '2025-05-09', regEnd: '2025-07-01', eventText: '省级复赛8月15日前完成，总决赛9月' },
    ],
    note: '2025 年报名 5/9 开放、截止不晚于 7/1；2026 年赛程有调整（官网显示报名约 8–10 月、总决赛 11 月），下一届时间务必以教育部通知为准。校内选拔一般早于省赛，大创项目可顺势转化参赛。',
  },
  {
    id: 'challenge',
    name: '挑战杯系列竞赛（大挑 / 创业计划竞赛）',
    short: '挑战杯',
    majors: ALL_MAJORS,
    cycle: 'annual',
    confidence: 'low',
    bonus: { tag: '校级重大赛事', detail: '国特独立完成 0.1、国一团体第一 0.095 等，按校办法计分' },
    website: 'https://www.tiaozhanbei.net',
    sources: [ 'https://software.nju.edu.cn/DFS/file/2026/09/06/202609061528188021u3ce1.pdf' ],
    estimateMD: { regStart: '03-01', regEnd: '04-15' },
    history: [],
    note: '“大挑”（课外学术科技作品竞赛）逢奇数年、“创业计划竞赛”逢偶数年，校赛选拔一般在春季 3–4 月，此处为粗略估计，以校团委通知为准。',
  },
  {
    id: 'nju-cxcy',
    school: 'nju',
    name: '南京大学大学生创新训练计划（大创·创新训练）',
    short: '南大创新训练',
    majors: ALL_MAJORS,
    cycle: 'annual',
    confidence: 'high',
    bonus: { tag: '校内项目', detail: '国家级大创优秀项目可按校规定加分（历史文件）；更是国创赛/挑战杯的项目来源' },
    website: 'https://jw.nju.edu.cn/15/c4/c26263a792004/page.htm',
    sources: [
      'https://jw.nju.edu.cn/15/c4/c26263a792004/page.htm',
      'https://sdem.nju.edu.cn/22/16/c56991a795158/page.htm',
    ],
    history: [
      { year: 2026, label: '2026年度', regStart: '2025-09-30', regEnd: '2025-11-18', submission: '2025-11-15', eventText: '预立项答辩11月中下旬–12月，次年4月中期考核、6月正式立项' },
    ],
    note: '秋季申报（9 月底–11 月中），11 月 15 日 17 点前交纸质材料，需 2000 字以上文献综述。团队 ≤4 人，负责人限二至四年级。申报系统与创新网站通知为准。',
  },
  {
    id: 'nju-cycy',
    school: 'nju',
    name: '南京大学大学生创业训练计划（大创·创业训练）',
    short: '南大创业训练',
    majors: ALL_MAJORS,
    cycle: 'annual',
    confidence: 'high',
    bonus: { tag: '校内项目', detail: '与创新训练分属不同体系；优秀项目可推荐国家级/省级，服务国创赛参赛' },
    website: 'http://scxt.nju.edu.cn',
    sources: [
      'https://scit.nju.edu.cn/60/7b/c10916a745595/pagem.htm',
      'https://innovation-entrepreneurship.nju.edu.cn/83/98/c21233a754584/pagem.htm',
    ],
    history: [
      { year: 2025, regStart: '2025-02-28', regEnd: '2025-03-23', eventText: '4月公布立项名单；经费2000–50000元/项' },
    ],
    note: '春季申报（2 月底通知、3 月下旬截止），团队 2–4 人，需至少 1 名校内指导教师，导师须在截止前于系统内审核。',
  },

  /* ---------------- 全专业通用 ---------------- */
  {
    id: 'neccs',
    name: '全国大学生英语竞赛（NECCS，大英赛）',
    short: '大英赛',
    majors: ALL_MAJORS,
    cycle: 'annual',
    confidence: 'high',
    bonus: { tag: '未列明', detail: '未见于校级/学院公开加分名单，可作为英语能力证明与练手赛事' },
    website: 'https://neccs.saikr.com',
    sources: [
      'https://neccs.saikr.com/',
      'https://www2.scut.edu.cn/sfl/2026/0302/c35467a618730/page.htm',
    ],
    history: [
      { year: 2026, regStart: '2025-12-17', regEnd: '2026-03-13', eventStart: '2026-04-12', eventText: '初赛 4月12日、决赛 5月10日（周日上午）' },
    ],
    note: 'A类研究生、B类英语专业、C类非英语专业本科、D类艺体/高职。每年 12 月中旬开放报名、次年 3 月中截止，4 月初赛。通过赛氪或本校入口报名，跨校报名无效。',
  },
  {
    id: 'cmc',
    name: '全国大学生数学竞赛（CMC）',
    short: '数学竞赛',
    majors: ALL_MAJORS,
    cycle: 'annual',
    confidence: 'high',
    bonus: { tag: '未列明', detail: '未见于校级/学院公开加分名单；数学类院系可咨询认定' },
    website: 'https://www.cmathc.org.cn',
    sources: [
      'https://www.cmathc.org.cn/tzgg/545.html',
      'https://jwc.neuq.edu.cn/info/1070/5111.htm',
    ],
    history: [
      { year: 2026, label: '第十八届', regStart: '2026-09-04', regEnd: '2026-10-19', eventStart: '2026-11-14', eventText: '初赛 11月14日上午；决赛次年4月（大连理工）' },
    ],
    note: '分数学专业类与非数学专业类（非数学又分理工 A 类、经管文史 B 类），全校各专业均可参加。以学校为单位报名，各校截止 9–10 月不等，报名费约 100 元（部分学校补贴）。',
  },

  /* ---------------- 计算机 / 软件 ---------------- */
  {
    id: 'icpc',
    name: 'ICPC / CCPC 大学生程序设计竞赛',
    short: 'ICPC/CCPC',
    majors: ['cs'],
    cycle: 'annual',
    confidence: 'high',
    bonus: { tag: '软件学院认定', detail: 'ICPC 进全球总决赛 0.1、总决赛奖牌/洲冠军 0.2，区域赛金 0.02/银 0.01；CCPC 总决赛金 0.05/银 0.02，区域赛金 0.02/银 0.01' },
    website: 'https://icpc.pku.edu.cn',
    sources: [
      'https://icpc.pku.edu.cn/tzgg/12450f30353743ccaa302be16a7a1d85.htm',
      'https://icpc.pku.edu.cn/tzgg/1fb98fa9d73a476b853c348bd8dabed3.htm',
      'https://software.nju.edu.cn/DFS/file/2026/09/06/202609061559526787g1jav.pdf',
    ],
    history: [
      { year: 2026, regStart: '2026-08-10', regEnd: '2026-09-01', eventStart: '2026-09-06', eventText: 'ICPC 网络预选赛 9/6、9/12；区域赛 10–12 月（含南京站）；CCPC 赛程类似（8–11月）' },
    ],
    note: '3 人一队，由教练统一组织，校内选拔通常更早（暑期集训）。网络预选赛成绩决定区域赛名额，区域赛报名 10–11 月。CCPC 另见官网 ccpc.io。',
  },
  {
    id: 'ciscn',
    name: '全国大学生信息安全竞赛（作品赛）',
    short: '信安作品赛',
    majors: ['cs', 'ee'],
    cycle: 'annual',
    confidence: 'high',
    bonus: { tag: '电子学院认定', detail: '按国奖等级计分，受学院单项/总额上限约束' },
    website: 'http://www.ciscn.cn',
    sources: [
      'https://ccb.itsec.gov.cn/article/259',
      'https://www.scse.uestc.edu.cn/info/1020/18444.htm',
    ],
    history: [
      { year: 2026, label: '第十九届', regStart: '2026-05-29', regEnd: '2026-07-05', submission: '2026-07-05', eventText: '线上初评 7月，线下决赛 8月中旬' },
    ],
    note: '≤4 人一队，专业不限，公益免费。分自由作品赛与命题挑战赛；报名与作品提交同步（5 月底–7 月初），需高校审核。另有创新实践技能赛（CTF）赛程不同。',
  },
  {
    id: 'jsjds',
    name: '中国大学生计算机设计大赛（4C）',
    short: '计算机设计',
    majors: ['cs', 'art'],
    cycle: 'annual',
    confidence: 'medium',
    bonus: { tag: '未列明', detail: '未见于校级/学院公开加分名单，以学院当年细则为准' },
    website: 'https://jsjds.blcu.edu.cn',
    sources: [
      'http://jwc.xjtu.edu.cn/info/1172/9755.htm',
      'https://ie.xidian.edu.cn/info/1006/5024.htm',
    ],
    history: [
      { year: 2026, label: '第十九届', regStart: '2026-01-01', regEnd: '2026-04-20', approx: true, eventText: '校赛 1–4 月（各校截止不同），省赛 5 月，国赛 7–8 月' },
    ],
    note: '含软件应用、物联网、人工智能、数媒动漫游戏、数媒静态设计等大类，艺术/设计方向可报数媒类。2–5 人一队，校赛截止各校 4 月中下旬不等。',
  },

  /* ---------------- 数学 / 物理 ---------------- */
  {
    id: 'cupt',
    name: '中国大学生物理学术竞赛（CUPT）',
    short: 'CUPT',
    majors: ['mathphy'],
    cycle: 'annual',
    confidence: 'medium',
    bonus: { tag: '未列明', detail: '未见于校级公开加分名单，物理学院可咨询认定' },
    website: 'https://jwb.bnuzh.edu.cn/sjjx/xkjs/f4ede7db3164463c99bce418abc21468.htm',
    sources: [
      'https://ss.imust.edu.cn/info/1053/4556.htm',
      'https://mphylab.tongji.edu.cn/page/home/info23622_INFO',
    ],
    history: [
      { year: 2026, regStart: '2026-03-01', regEnd: '2026-05-23', approx: true, eventText: '区域赛 5–6 月，全国赛 8 月；校内选拔多在上一年 10–12 月' },
    ],
    note: '5 人一队团体辩论赛，不限专业。校内选拔（如 TJPT/BNUPT）通常秋季启动，区域赛报名春季（华北 3/31 预报名、5/23 回执），各赛区时间不同，以本校物理院系通知为准。',
  },
  {
    id: 'cupet',
    name: '全国大学生物理实验竞赛（创新）',
    short: '物理实验竞赛',
    majors: ['mathphy', 'ee'],
    cycle: 'annual',
    confidence: 'high',
    bonus: { tag: '未列明', detail: '未见于校级公开加分名单，物理/电子院系可咨询认定' },
    website: 'http://wlsycx.moocollege.com',
    sources: [
      'http://wlsycx.moocollege.com/?ivk_sa=1024320u',
      'https://jwc.ustb.edu.cn/docs/2026-03/ce7f8929264847f5b89a67e54d9117c5.pdf',
    ],
    history: [
      { year: 2026, label: '第十二届', regStart: '2026-09-01', regEnd: '2026-09-24', submission: '2026-09-24', eventText: '预报名 5/15 前；校内选拔春季；国赛网评秋季、决赛 11 月底–12 月' },
    ],
    note: '命题/自选/讲课三类，≤5 人一队（讲课 ≤3 人）。校内选拔 2–4 月，正式报名与作品提交 9 月，报名费 1000 元/队（多由学校承担）。',
  },

  /* ---------------- 化学 / 生物 / 医学 ---------------- */
  {
    id: 'culsc',
    name: '全国大学生生命科学竞赛（科学探究类）',
    short: '生命科学竞赛',
    majors: ['chembio'],
    cycle: 'annual',
    confidence: 'high',
    bonus: { tag: '未列明', detail: '未见于校级公开加分名单，生科/医学院可咨询认定' },
    website: 'http://www.culsc.cn',
    sources: [
      'https://www.culsc.cn/website/media/upload/202608/2026R0801C113504.pdf',
      'http://jwc.xjtu.edu.cn/info/1172/10497.htm',
    ],
    history: [
      { year: 2027, label: '第十二届', regStart: '2026-08-01', regEnd: '2027-01-15', submission: '2027-01-31', eventText: '综述/实验设计 1/31，缴费 3/31，论文 5/31，省赛 6–7 月，全国决赛 7 月下旬' },
    ],
    note: '跨年赛季：8 月开放报名、次年 1 月中截止，需持续上传实验记录（≤30 次）。另有创新创业类赛道（春季 1–4 月申报）。报名费 400 元/队。',
  },
  {
    id: 'chemlab',
    name: '全国大学生化学实验创新设计大赛',
    short: '化学实验大赛',
    majors: ['chembio'],
    cycle: 'odd',
    confidence: 'medium',
    bonus: { tag: '未列明', detail: '未见于校级公开加分名单，化学化工学院可咨询认定' },
    website: 'https://cid.nju.edu.cn',
    sources: [
      'https://cid.nju.edu.cn/redirectActionxwgl/detail/317',
      'https://jwc.jxnu.edu.cn/portal/ArticlesView.aspx?id=13787',
    ],
    history: [
      { year: 2027, label: '第六届', regStart: '2027-01-01', regEnd: '2027-06-01', approx: true, eventText: '分赛区 7 月底前完成，全国总决赛 8 月（北京大学承办）' },
    ],
    note: '章程规定原则上每两年一届（近届 2027）。各赛区节奏差异大：华中赛区 1/31 预报名、3/10 交作品；江苏属华东赛区（南京师范大学承办），以赛区通知为准。每校最多 4 队。官网设在南大。',
  },
  {
    id: 'yichuang',
    name: '全国大学生医学创新大赛（原基础医学创新论坛，医创赛）',
    short: '医创赛',
    majors: ['chembio'],
    cycle: 'annual',
    confidence: 'high',
    bonus: { tag: '未列明', detail: '未见于校级公开加分名单，医学院可咨询认定' },
    website: 'http://www.jcyxds.com',
    sources: [
      'http://www.cmm.zju.edu.cn/2026/0204/c55214a3132746/page.htm',
      'https://jwc.hbmu.edu.cn/_upload/article/files/0f/08/8e5fd4ae4ea2b048a7ea91760e6a/bcf1d083-15bd-437e-8ffb-0ed104bad4f3.pdf',
    ],
    history: [
      { year: 2026, label: '第十二届', regStart: '2026-01-01', regEnd: '2026-04-15', eventText: '校赛 4/30 前完成，分区赛 5–7 月，全国总决赛 8 月' },
    ],
    note: '含临床、口腔、基础医学、药学、中医药等赛道，本科生均可。每位学生限 1 项、指导老师限 2 项，官网报名后需高校管理员审核。',
  },

  /* ---------------- 经济 / 管理 / 商科 ---------------- */
  {
    id: 'sanchuang',
    name: '全国大学生电子商务"创新、创意及创业"挑战赛（三创赛）',
    short: '三创赛',
    majors: ['econ'],
    cycle: 'annual',
    confidence: 'high',
    bonus: { tag: '未列明', detail: '未见于校级公开加分名单，商学院/工管院可咨询认定' },
    website: 'http://www.3chuang.net',
    sources: [
      'https://chuangxin.dlut.edu.cn/info/1020/15047.htm',
      'https://jwc.suibe.edu.cn/_upload/article/files/78/86/84cb45d34f80b0d16c04e2007f98/7057d079-0587-41d1-a8c0-57c526931503.pdf',
    ],
    history: [
      { year: 2026, label: '第十六届', regStart: '2025-10-20', regEnd: '2025-12-31', eventText: '校赛 3–4 月，省赛 4/20–6/22，全国总决赛 7/10–8/10' },
    ],
    note: '每年 10 月下旬开放报名、12 月 31 日截止，队长官网注册并答题测试，需本校管理员审核。专业不限，可跨专业组队；含常规赛与跨境电商、直播电商等实战赛。',
  },
  {
    id: 'cssc',
    name: '全国大学生市场调查与分析大赛（正大杯）',
    short: '市调大赛',
    majors: ['econ'],
    cycle: 'annual',
    confidence: 'high',
    bonus: { tag: '未列明', detail: '未见于校级公开加分名单，商学院/数学系可咨询认定' },
    website: 'http://www.china-cssc.org',
    sources: [
      'http://www.china-cssc.org/show-568-1912-1.html',
      'https://jjyglxy.bjut.edu.cn/info/1222/4901.htm',
    ],
    history: [
      { year: 2026, label: '第十六届', regStart: '2025-09-27', regEnd: '2025-10-31', eventText: '知识赛网考 11 月，校赛次年 3 月，省赛 4 月，全国总决赛 5 月下旬' },
      { year: 2027, label: '第十七届', regStart: '2026-09-30', regEnd: '2026-10-31', approx: true, eventText: '知识赛网考 11 月，校赛春季，国赛 5 月' },
    ],
    note: '9 月底启动、10 月底报名截止（各校 10/21–10/31 不等），先个人知识赛网考（70% 通过率），通过后校内组 3–5 人队做实践赛。报名费 30 元。',
  },

  /* ---------------- 法学 ---------------- */
  {
    id: 'lilv',
    name: '理律杯全国高校模拟法庭竞赛',
    short: '理律杯',
    majors: ['law'],
    cycle: 'annual',
    confidence: 'high',
    bonus: { tag: '法学院认定', detail: '冠军上场选手共加 0.2（按人数平均）、亚军 0.12、一等奖（八强）0.04；未上场减半' },
    website: 'http://lilvbei.law.tsinghua.edu.cn',
    sources: [
      'http://lilvbei.law.tsinghua.edu.cn/info/1031/1519.htm',
      'http://lilvbei.law.tsinghua.edu.cn/info/1031/1549.htm',
      'https://law.nju.edu.cn/info/1051/27081.htm',
    ],
    history: [
      { year: 2026, label: '第二十四届', regStart: '2026-05-18', regEnd: '2026-07-06', eventStart: '2026-11-28', eventEnd: '2026-12-01', eventText: '书状写作 9–10 月，口头辩论 11 月底–12 月初（清华法学院）' },
    ],
    note: '每校限 1 队，限法学本科生，共 40 队；上届小组前 4 直接入围，其余按书状成绩取 8 队。第 25 届报名拟 2027 年 5 月启动，院内选拔更早。',
  },
  {
    id: 'cietac',
    name: '贸仲杯国际商事仲裁模拟仲裁庭辩论赛',
    short: '贸仲杯',
    majors: ['law'],
    cycle: 'annual',
    confidence: 'high',
    bonus: { tag: '法学院认定', detail: '冠军上场选手共加 0.2（按人数平均）、亚军 0.12、八强 0.04；最佳辩手另加 0.02–0.03' },
    website: 'http://moot.cietac.org',
    sources: [
      'http://moot.cietac.org/',
      'https://law.nju.edu.cn/info/1051/27081.htm',
    ],
    history: [
      { year: 2026, label: '第二十四届', regStart: '2026-08-15', regEnd: '2026-10-12', approx: true, eventText: '申请人书状 11/6、被申请人书状 11/23，循环赛 11/27 起，决赛 12/4' },
    ],
    note: '英文赛事，Vis Moot 国内选拔赛。报名截止 10 月中旬（2026 年为 10/12 17:00），开始日期为估计。法学院细则同时认定 Jessup、国际人道法模拟法庭（秋季报名、春季比赛），以各自官网为准。',
  },

  /* ---------------- 外语 / 新闻 / 艺术 ---------------- */
  {
    id: 'fltrp',
    name: '外研社·国才杯"理解当代中国"全国大学生外语能力大赛',
    short: '外研社国才杯',
    majors: ['lang'],
    cycle: 'annual',
    confidence: 'medium',
    bonus: { tag: '未列明', detail: '未见于校级公开加分名单，外国语学院可咨询认定' },
    website: 'https://ucc.fltrp.com',
    sources: [
      'https://wgyxy.lyun.edu.cn/info/1173/22167.htm',
      'https://www.fl.uestc.edu.cn/info/1026/10108.htm',
    ],
    history: [
      { year: 2026, regStart: '2026-06-02', regEnd: '2026-09-21', approx: true, eventText: '校赛 6–9 月，省赛 10 月，国赛 11–12 月' },
    ],
    note: '含英语演讲、写作、阅读、笔译、综合能力及日法德俄等语种赛项，非外语专业也可参加（公共外语组）。官网 6 月初开放注册，各校校赛截止 9 月中下旬不等，以本校外语学院通知为准。',
  },
  {
    id: 'dgs',
    name: '全国大学生广告艺术大赛（大广赛）',
    short: '大广赛',
    majors: ['art', 'lang'],
    cycle: 'annual',
    confidence: 'high',
    bonus: { tag: '校级重大赛事', detail: '校办法明确认定：国一 0.2÷人数、国二 0.12÷人数' },
    website: 'https://www.sun-ada.net',
    sources: [
      'https://www.sun-ada.net/home/about_intrs2.html',
      'https://jwc.seu.edu.cn/_upload/article/files/39/58/c9ec1ddf445ba29972d4658e3580/fa9859fc-7cda-4568-b75d-7849a09d2797.pdf',
    ],
    history: [
      { year: 2026, label: '第十八届', regStart: '2026-05-10', regEnd: '2026-06-12', submission: '2026-06-12', eventText: '命题 1–4 月发布；江苏线下截稿 6/13；赛区报送 7/5，全国评审秋季' },
    ],
    note: '报名与作品提交同步（5/10–6/12 16:00），先注册填报名信息再交作品。平面/视频/动画/互动/文案等类别，营销创客单元另有 3–4 月海选。江苏赛区线下截稿比线上晚 1 天。',
  },
];

/* ---------------- 日程推算 ---------------- */

function parseDate(s, endOfDay = false, shift = 0) {
  if (!s) return null;
  const [year, month, day] = s.split('-').map(Number);
  const y = year + shift;
  // 2 月 29 日推算到平年时，以当月最后一天为准。
  const d = Math.min(day, new Date(y, month, 0).getDate());
  return endOfDay ? new Date(y, month - 1, d, 23, 59, 59, 999) : new Date(y, month - 1, d);
}

function dateKey(date) {
  const pad = n => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function daysUntil(date, now) {
  // 比较本地日历日，避免夏令时切换导致一天不满或超过 24 小时。
  const day = d => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
  return Math.max(0, (day(date) - day(now)) / 86400000);
}

function fmtDate(d) {
  if (!d) return '';
  return `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日`;
}

function milestones({ regStart, regEnd, submission }) {
  const points = [];
  if (regStart) points.push({ key: 'open', date: regStart, label: '报名开始' });
  if (submission && +submission === +regEnd) {
    points.push({ key: 'both', date: regEnd, label: '报名及提交截止' });
  } else {
    points.push({ key: 'deadline', date: regEnd, label: '报名截止' });
    if (submission) points.push({ key: 'submit', date: submission, label: '材料提交截止' });
  }
  return points.sort((a, b) => a.date - b.date);
}

function buildView(comp, h, now, shift = 0, projected = false) {
  // 整届一起平移，保留报名、交件和届次之间的年份差。
  const regStart = parseDate(h.regStart, false, shift);
  const regEnd = parseDate(h.regEnd, true, shift);
  const submission = parseDate(h.submission, true, shift);
  if (!regEnd || (regEnd < now && (!submission || submission < now))) return null;

  let status;
  if (regEnd < now) status = 'submission';
  else if (!regStart) status = 'pending';
  else status = now < regStart ? 'upcoming' : 'open';

  const points = milestones({ regStart, regEnd, submission });
  const next = points.find(p => p.key === 'open' ? p.date > now : p.date >= now);
  const year = h.year + shift;
  return {
    comp, year, label: projected ? `${year}年（预计）` : h.label || `${year}年`,
    regStart, regEnd, submission, status, points,
    // 往届具体比赛日期只在历史中展示，避免被误读为下一届的安排。
    eventText: projected ? '' : h.eventText || '',
    estimated: projected || !!h.approx,
    target: next.date, targetLabel: next.label, daysTo: daysUntil(next.date, now),
  };
}

function getSchedule(comp, now = new Date()) {
  const hist = comp.history || [];
  for (const h of hist) {
    const view = buildView(comp, h, now);
    if (view) return view;
  }

  let base = hist.at(-1);
  if (!base) {
    const md = comp.estimateMD;
    if (!md?.regEnd) return null;
    const year = now.getFullYear();
    const startYear = md.regStart > md.regEnd ? year - 1 : year;
    base = { year, regEnd: `${year}-${md.regEnd}`, regStart: md.regStart && `${startYear}-${md.regStart}` };
  }
  if (!base.regEnd) return null;
  const last = base.submission > base.regEnd ? base.submission : base.regEnd;
  let shift = now.getFullYear() - Number(last.slice(0, 4));
  const parity = { odd: 1, even: 0 }[comp.cycle];
  if (parity != null && (base.year + shift) % 2 !== parity) shift++;
  return buildView(comp, base, now, shift, true)
    || buildView(comp, base, now, shift + (parity == null ? 1 : 2), true);
}

function dueWithin(view, now, days = 30) {
  return view.points.some(p => p.key !== 'open' && p.date >= now && daysUntil(p.date, now) <= days);
}

function readSettings(raw) {
  const s = raw || {};
  const schools = Array.isArray(s.schools) ? s.schools : [];
  return {
    ...s,
    schools,
    school: s.school === 'other' || schools.some(item => item.id === s.school) ? s.school : 'nju',
    major: MAJORS.some(m => m.id === s.major) ? s.major : 'ee',
    leadDays: [7, 14, 30].includes(s.leadDays) ? s.leadDays : 14,
    widget: s.widget !== false,
    disabled: s.disabled || {},
  };
}

function competitionsFor(settings) {
  return COMPETITIONS.filter(c =>
    c.majors.includes(settings.major) && (!c.school || c.school === settings.school)
  );
}

// 弹窗、标签页、后台都可能修改设置。跨上下文串行完成整次读、改、写。
function updateSettings(change) {
  return navigator.locks.request('baoyan-settings', async () => {
    const { settings: raw } = await chrome.storage.local.get('settings');
    const settings = readSettings(raw);
    change(settings);
    await chrome.storage.local.set({ settings });
  });
}

function confidenceLabel(c) {
  return c === 'high' ? '往年官方时间' : c === 'medium' ? '往年参考·或调整' : '粗略估计·以官网为准';
}

/* 弹窗和悬浮窗按同一个时间节点排序。 */
function topUpcoming(comps, now = new Date(), n = 2) {
  return comps
    .map(c => ({ c, v: getSchedule(c, now) }))
    .filter(x => x.v)
    .sort((a, b) => a.v.target - b.v.target)
    .slice(0, n);
}

/* 各校政策 PDF 文本中用于识别"本校认定赛事"的别名 */
const ALIASES = {
  nuedc: ['电子设计竞赛', '电赛'],
  'soc-apply': ['嵌入式芯片与系统设计', '嵌入式系统竞赛', '智能互联大赛'],
  fpga: ['FPGA创新设计', 'FPGA 创新设计', 'FPGA竞赛'],
  'soc-design': ['芯片设计赛道', '嵌入式芯片与系统设计'],
  ciciec: ['集成电路创新创业', '集创赛'],
  iot: ['物联网设计竞赛', '物联网竞赛'],
  optoelectronic: ['光电设计竞赛', '光电设计大赛'],
  cumcm: ['数学建模竞赛', '数学建模'],
  mcm: ['美国大学生数学建模', '美赛', 'MCM', 'ICM'],
  lanqiao: ['蓝桥'],
  guochuang: ['中国国际大学生创新大赛', '互联网+', '国际大学生创新大赛'],
  challenge: ['挑战杯'],
  'nju-cxcy': ['创新创业训练计划', '创新训练计划', '大创'],
  'nju-cycy': ['创业训练计划', '创业训练'],
  neccs: ['英语竞赛', 'NECCS'],
  cmc: ['数学竞赛', 'CMC'],
  icpc: ['ICPC', 'CCPC', '程序设计竞赛', 'ACM'],
  ciscn: ['信息安全竞赛', '信息安全大赛'],
  jsjds: ['计算机设计大赛', '计算机设计竞赛'],
  cupt: ['物理学术竞赛', 'CUPT'],
  cupet: ['物理实验竞赛'],
  culsc: ['生命科学竞赛'],
  chemlab: ['化学实验创新设计', '化学实验竞赛', '化学实验邀请赛'],
  yichuang: ['医学创新大赛', '基础医学创新', '实验设计论坛'],
  sanchuang: ['电子商务', '三创赛', '创新、创意及创业'],
  cssc: ['市场调查与分析', '市场分析大赛', '正大杯'],
  lilv: ['理律'],
  cietac: ['贸仲', '仲裁模拟', 'Vis Moot'],
  fltrp: ['外研社', '理解当代中国', '国才杯'],
  dgs: ['广告艺术大赛', '大广赛'],
};

globalThis.BAOYAN = {
  MAJORS, POLICY, COMPETITIONS, ALIASES, readSettings, updateSettings, competitionsFor,
  getSchedule, topUpcoming, dueWithin, daysUntil, dateKey, fmtDate, confidenceLabel, parseDate,
};
