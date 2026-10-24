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
| `vis.mjs` | 视觉回归夹具：固定种子建世界、按坐标/朝向/时间摆姿势、关闭 HUD、出图；自动关闭动态分辨率并等待重力稳定 |
| `smoke.mjs` | 启动冒烟：加载、WebGL2、建世界、收集控制台错误 |
| `t_drag.mjs` | 物品栏拖动 37 项断言（真实光标 / 内置鼠标 / 粘手 / 交换 / 右键半叠 / `` 脱离） |
| `t_split.mjs` | 长按分组 + 按住 Alt 释放鼠标 27 项断言 |
| `t_touch.mjs` | 移动端触屏 9 项断言 |
| `t_final.mjs` | 汇总校验：材质 LUT、DPR 分级、SSAO 采样映射、设置项、指针锁、零异常（会先清 `sc_settings` 保证默认值断言可复跑） |
| `t_audio.mjs` | 音频引擎 15 项断言：节点生成、五种情绪、材质表、混响/延迟/水面层、噪声 buffer 复用、AnalyserNode 实测 RMS 与峰值 |
| `t_creative.mjs` | 创造模式全物品面板 6 项断言 |
| `t_ao_cov.mjs` | SSAO 覆盖率不变式：写满 AO 缓冲后必须覆盖整屏且无空洞 |
| `t_modelcheck.mjs` | 全部方块「放置前后网格字节差」→ 找出零几何（隐形）方块 |
| `t_mesh.mjs` | 网格化对拍：固定种子下把全部区块顶点数据做 FNV 哈希（世界生成/网格实现改动后应更新基准） |
| `t_blockmodels.mjs` | 固定种子把每种模型的方块摆一排出图 |
| `t_mobs.mjs` | 固定种子把一排生物摆到镜头前出图（模型构型对照） |
| `t_perf.mjs` | 纯 `R.render` 帧耗时测量（分辨率/特效 A/B） |
| `t_shot.mjs` | 固定种子出图（世界 / 物品栏） |
| `t_scenes.mjs` | 最终场景出图：白天（带 HUD/手持工具/挥击）、水边 |
| `t_cam.mjs` | 第一/第三人称对照出图：验证手臂只在第一人称出现、角色背对镜头且手臂可见 |
| `t_ui_shots.mjs` | 界面出图：主菜单、游戏内 HUD、工作台合成、人物/食物 |
| `t_live.mjs` | **线上发布版本**冒烟：自动发现 release 目录并跑断言（需要已部署） |

改了代码后建议至少跑：`smoke` → `t_drag` → `t_split` → `t_final` → `t_audio`。
渲染改动用 `node tools/t_scenes.mjs` 出图对比 `media/verify/r6_*.png`。
