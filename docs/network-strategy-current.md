# EMAPDOWN 当前网络策略

更新时间：2026-03-20

## 总原则

当前代码不再使用单一 `forceProxy` 同时控制浏览和下载，而是拆成两套独立策略：

- `browseMode`
- `downloadMode`

目前支持三种模式：

- `direct`
- `proxy`
- `smart`

对应实现主要在：

- [providers.js](/D:/work/my_code/emapdown/src/core/providers.js)
- [main.js](/D:/work/my_code/emapdown/src/main.js)
- [server.js](/D:/work/my_code/emapdown/server/server.js)

## 当前浏览策略

### 智能浏览

以下图源在浏览时使用 `smart`：

- Google 全部
- Bing 全部

智能浏览的执行规则：

1. 优先读取本地缓存结果。
2. 如果缓存命中且未过期：
   使用缓存结果直接决定本次浏览走 `direct` 还是 `proxy`。
3. 如果缓存不存在或已过期：
   先走 `proxy` 保底显示，避免白屏。
4. 后台对真实瓦片做一次直连探测。
5. 如果探测成功：
   自动切换到 `direct`。
6. 如果探测失败：
   保持 `proxy`。
7. 如果已经切到 `direct`，但首批瓦片连续失败：
   自动降级回 `proxy`。

当前缓存策略：

- `direct` 结果缓存 10 分钟
- `proxy` 结果缓存 45 秒

### 固定代理浏览

以下图源浏览时固定走代理：

- ESRI 历史影像（Wayback）

原因：

- Wayback 除了瓦片本身，还依赖配置和时间轴接口。
- 这一条链路当前保持固定代理更稳。

### 固定直连浏览

以下图源浏览时固定直连：

- ESRI 卫星
- ESRI 街道
- OpenStreetMap
- Carto Dark
- Carto Light
- 天地图全部
- 高德全部
- 腾讯全部
- 自定义图源

## 当前下载策略

### 下载走代理

以下图源下载时固定走代理：

- Google 全部
- Bing 全部
- ESRI 历史影像（Wayback）

### 下载直连

以下图源下载时固定直连：

- ESRI 卫星
- ESRI 街道
- OpenStreetMap
- Carto Dark
- Carto Light
- 天地图全部
- 高德全部
- 腾讯全部
- 自定义图源

## 扣点策略

### 代理下载

当下载请求走 `/api/proxy/tile?intent=download` 时：

- 服务端按成功返回的瓦片数扣点
- 每张瓦片 1 点

### 直连下载

当下载请求直连成功后：

- 前端统计成功瓦片数
- 调用 `/api/wallet/report-download`
- 服务端按上报数量扣点

这意味着：

- 扣点逻辑已经与“浏览是否代理”解耦
- 浏览策略变化不应该再影响下载扣点

## 为了避免再次出现代理相关回归，当前实现遵守的边界

1. `ESRI` 不再因为扣点逻辑被强行改成代理。
2. 浏览探测只影响浏览层，不影响下载层。
3. 下载是否代理只看 `downloadMode`。
4. 智能浏览失败时默认回退到代理，而不是直接白屏。
5. Google/Bing 的直连判断不依赖“是否国内网络”这种模糊条件，而是直接探测真实瓦片是否可访问。

## 当前仍会消耗服务器带宽的图源

- Google 全部下载
- Bing 全部下载
- ESRI 历史影像浏览与下载
- Google/Bing 在智能浏览判定为 `proxy` 时的浏览请求

## 后续还可以继续细化的方向

- 对 Google/Bing 做更细的浏览探测采样
- 对 Wayback 也引入智能浏览
- 给管理员后台增加图源网络策略的可视化配置
