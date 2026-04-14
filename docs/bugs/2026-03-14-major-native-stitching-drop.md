# 重大缺陷复盘: 原生拼接阶段丢失前序瓦片

- 事件级别: `Major`
- 状态: `已修复`
- 发现日期: `2026-03-14`
- 影响模块: `Electron 原生拼接器 / Sharp 大图合成链路`
- 相关文件: [electron/main.cjs](D:/work/my_code/emapdown/electron/main.cjs), [scripts/test-stitch-logic.mjs](D:/work/my_code/emapdown/scripts/test-stitch-logic.mjs)

## 现象

在 Google 等标准 `XYZ` 图源的大图拼接中，导出的整图出现以下异常：

- 上方出现大面积空白
- 实际影像被整体压到底部
- 左上角调试源瓦片与拼接结果左上角裁片不一致
- 瓦片数量越多，问题越明显

真实会话中已经观测到：

- `483` 张瓦片任务，顶部空白达到 `17` 行瓦片高度
- `306` 张瓦片任务，顶部空白达到 `11` 行瓦片高度

## 用户可见影响

- 大图导出结果错误，直接影响专业 GIS 使用
- 用户会误以为是坐标系、范围计算或下载缺瓦导致
- 由于导出文件仍能正常生成，问题具有较强迷惑性

## 排查过程

本次排查按“下载数据 -> 任务范围 -> 拼接输出”逐层验证：

1. 验证真实磁盘瓦片
   - 检查新旧 Google 任务目录
   - 确认 `x/y` 网格完整
   - 确认顶部行瓦片不是空白图

2. 验证坐标链路
   - 确认 `XYZ` 下左上角应为 `minX/minY`
   - 确认实际保存瓦片的 `x/y` 连续且无缺行

3. 增加调试产物
   - 输出 `__debug_top_left_source`
   - 输出 `__debug_top_left_merged`
   - 用于直接对比左上角源瓦片与拼接结果

4. 构造独立测试
   - 编写 [scripts/test-stitch-logic.mjs](D:/work/my_code/emapdown/scripts/test-stitch-logic.mjs)
   - 覆盖 `zxy`、`zyx`、`flat`
   - 覆盖“顶部缺失裁边”
   - 后续增加 `306` 张瓦片大网格回归用例

5. 对真实任务重拼验证
   - 用当前逻辑直接重拼真实 Google 会话
   - 发现修复后 `firstNonWhiteRow = 0`

## 根因

根因不在瓦片坐标，也不在下载范围。

问题出在 [electron/main.cjs](D:/work/my_code/emapdown/electron/main.cjs) 中 `Sharp` 的 `composite()` 调用方式：

- 代码把 `composites` 按 `200` 张一组分批处理
- 每次循环都重新调用一次 `pipeline.composite(...)`
- `Sharp` 并不会按预期累积前一次的合成列表
- 后一次调用会导致前序批次效果丢失

结果就是：

- 最终输出只保留最后一批瓦片
- 前面的大量瓦片未真正参与合成
- 画布高度仍按完整范围创建，于是顶部形成大片空白

这也解释了为什么：

- 小图或瓦片数较少时不易暴露
- 一旦超过分批阈值，顶部瓦片开始大面积“消失”

## 修复方案

修复方式很直接：

- 移除错误的分批 `composite()` 循环
- 改为一次性将完整 `composites` 列表传入 `Sharp`

修复前:

```js
const CHUNK_SIZE = 200;
let pipeline = base;

for (let i = 0; i < composites.length; i += CHUNK_SIZE) {
  pipeline = pipeline.composite(composites.slice(i, i + CHUNK_SIZE));
}
```

修复后:

```js
const pipeline = base.composite(composites);
```

## 验证结果

已完成以下验证：

- `node --check electron/main.cjs`
- `npm run test:stitch`
- 真实 Google 会话重拼验证

关键结果：

- 新增的大网格回归用例 `17 x 18 = 306` 张瓦片通过
- 真实任务重拼后 `firstNonWhiteRow = 0`
- 左上角源瓦片与新拼接结果左上角像素一致

## 经验总结

这次问题值得作为重大事项记录，主要经验如下：

1. 图像库的链式 API 不能靠直觉假设
   - `Sharp` 的 `composite()` 不是“天然可累积批处理”的安全接口
   - 热路径里凡是链式调用，都必须用真实样例验证行为

2. 仅看“文件成功生成”不足以证明拼接正确
   - 这类问题不会直接报错
   - 必须增加像素级验证，而不是只看返回成功

3. 大图逻辑必须有超过阈值的回归测试
   - 小规模样本很容易掩盖批次、缓存、分页等问题
   - 后续所有涉及分块、分批、分页的逻辑都应覆盖“超过阈值”的测试

4. 调试产物非常有价值
   - `top-left source` 与 `top-left merged` 的直接对比，比人工猜坐标更快锁根因
   - 以后复杂拼接问题优先保留最小可验证调试输出

5. 真实会话重放非常关键
   - 合成测试只能证明算法思路正确
   - 最终仍要用真实用户任务回放，才能排除实现细节偏差

## 预防措施

- 保留 [scripts/test-stitch-logic.mjs](D:/work/my_code/emapdown/scripts/test-stitch-logic.mjs) 作为回归测试
- 后续修改原生拼接逻辑时，必须至少覆盖：
  - 小图场景
  - 缺行裁边场景
  - `200+` 张瓦片的大图场景
- 对关键输出继续保留可选调试产物：
  - `__debug_top_left_source`
  - `__debug_top_left_merged`

## 后续建议

- 如果后面继续做超大图拼接，建议评估条带式输出或更明确的分块合成策略
- 如果再次引入“分批处理”以控制内存，必须先确认底层库对分批 API 的真实语义

