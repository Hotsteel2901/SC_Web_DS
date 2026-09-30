# tools/ — 开发验证脚本（不随游戏发布）

无依赖，只用 Node ≥22 内置的 `fetch` / `WebSocket` 直连 Chrome DevTools Protocol。

```bash
# 1) 静态服务器（必须用后台任务，否则沙箱会随命令结束回收进程）
python3 -m http.server 8099 --bind 127.0.0.1

# 2) 无头 Chrome（WebGL2 需要完整 chrome + SwiftShader，headless shell 不行）
/opt/google/chrome/chrome --headless=new --remote-debugging-port=9222 \
  --user-data-dir="$PWD/tools/.chrome-profile" --use-gl=angle --use-angle=swiftshader \
  --enable-unsafe-swiftshader --window-size=1280,800
```

| 脚本 | 作用 |
|---|---|
| `cdp.mjs` | 极简 CDP 客户端（导航 / 求值 / 鼠标键盘触摸 / 截图） |
| `smoke.mjs` | 启动冒烟：加载、WebGL2、建世界、收集控制台错误 |
| `t_drag.mjs` | 物品栏拖动 37 项断言（真实光标 / 内置鼠标 / 粘手 / 交换 / 右键半叠 / `` 脱离） |
| `t_split.mjs` | 长按分组 + 按住 Alt 释放鼠标 27 项断言 |
| `t_touch.mjs` | 移动端触屏 9 项断言 |
| `t_creative.mjs` | 创造模式全物品面板 6 项断言 |
| `t_audio.mjs` | 音频引擎：节点生成统计 + AnalyserNode 实测 RMS/峰值 + 压力不削顶 |
| `t_final.mjs` | 汇总校验：材质 LUT、DPR 分级、SSAO 采样映射、设置项、零异常 |
| `t_ao_cov.mjs` | SSAO 覆盖率不变式：写满 AO 缓冲后必须覆盖整屏且无空洞 |
| `t_modelcheck.mjs` | 全部方块「放置前后网格字节差」→ 找出零几何（隐形）方块 |
| `t_ab.mjs` | 单方块同帧逐像素 A/B：确认某个方块真的被画出来（用于排查隐形方块） |
| `t_blockmodels.mjs` | 固定种子把每种模型的方块摆一排出图 |
| `t_mobs.mjs` | 固定种子把一排生物摆到镜头前出图（模型构型对照） |
| `t_mesh.mjs` | 网格化对拍：固定种子下把全部区块顶点数据做 FNV 哈希（新旧实现字节级等价验证） |
| `t_perf.mjs` | 纯 `R.render` 帧耗时测量（分辨率/特效 A/B） |
| `t_shot.mjs` | 固定种子出图（世界 / 物品栏） |
| `t_live.mjs` | **线上发布版本**冒烟：自动发现 release 目录并跑断言 |

改了代码后建议至少跑：`smoke` → `t_drag` → `t_split` → `t_final` → `t_mesh`。
