# NineSliceStretch · AE 九宫格拉伸

**After Effects ScriptUI 面板：把一张完整贴图切成「左条 / 中条 / 右条」，横向拉伸不再出现渐变，接缝实时完美贴合。**

![修复前后对比](docs/before-after-zoom.png)

> 修复前：中条带到了图标/透明边缘，横向拉伸把这一小段像素差放大成一大片渐变。
> 修复后：中条只取“每一行都完全相同”的纯色竖条，拉伸后内部完全均匀。

---

## 这是什么

在 AE 里做九宫格（横向三段）拉伸时，常见做法是把图切成左/中/右三段，再把中段拉宽。
如果中段不是纯色，或者用蒙版切出来的中段在缩放时把蒙版抗锯齿一起拉宽，画面就会出现“中间渐变 / 软边 / 亮线”。
如果左右条不跟着中条走，或者为了贴合去逐帧 K 关键帧，动画里接缝还是会开。

这个脚本会：

1. 对选中的完整图标图层，**逐行验证**找到一条每一行颜色都完全一致的纯色竖条（可自动找，也可手动填 X / 宽度）；
2. 生成三个**独立**图层：
   - `<图层名>_左条`
   - `<图层名>_中条`（中条预合成，无蒙版，铺满，Draft）
   - `<图层名>_右条`
3. **自动完美贴合**：只创建 **2 条位置表达式**（左条位置、右条位置），**不建空对象、不逐帧烘焙关键帧**；
   - 中条是位置主控：整体移动中条，左条/右条实时跟随；
   - 中条锚点在自身正中间（宽/2, 高/2），只缩放 X 时以中心为轴左右对称展开；
   - 左条位置实时跟随中条左缘，右条位置实时跟随中条右缘，中条怎么 K 缩放动画都逐帧完全贴合；
4. 左/右蒙版边界与中条**严格相接、不重叠**（Dock 半透明，1px 重叠会把 alpha 叠成亮线）；
5. 原图层自动隐藏；
6. 需要重新挂表达式时点 **完美贴合**（选中任意一片，不生成关键帧）。

## 功能

- **自动找中条**：扫描整张图，找“所有行完全相同”的竖向条带，自动填入 X 和宽度
- **手动指定**：也可以直接填 中条 X / 宽度
- **生成前验证**：验证不通过会报错提示，避免拉出渐变
- **命名清晰**：`_左条` / `_中条` / `_右条`
- **自动完美贴合**：2 条位置表达式实时跟随，无空对象、无逐帧关键帧
- **截 Dock 栏**：调用 AeroShot CRE 的“截取 Dock”，自动把 `Dock N_b1.png` + `Dock N_mask.png` 导入项目、把 Dock 图加到当前合成底部并选中
- **可撤销**：全部操作在一个撤销组里，`Cmd/Ctrl + Z` 可撤销
- **冷合成预热**：合成还没渲染过时自动预热并异步重试

## 安装

### 方法一：装成 AE 面板（推荐）

1. 把 `NineSliceStretch.jsx` 复制到：
   - macOS：`~/Library/Preferences/Adobe/After Effects/<版本>/Scripts/ScriptUI Panels/`
   - Windows：`%APPDATA%\Adobe\After Effects\<版本>\Scripts\ScriptUI Panels\`
2. 重启 After Effects。
3. 菜单：**窗口 → NineSliceStretch.jsx** 打开面板。

### 方法二：临时运行

在 AE 里：**文件 → 脚本 → 运行脚本文件**，选择 `NineSliceStretch.jsx`。

> 首次使用如提示脚本权限，请在首选项里允许脚本写入文件/访问网络（Preferences → Scripting & Expressions）。

## 使用

1. 在时间线里选中一个**完整图像图层**（不要选已经切好的左/中/右切片）。
2. 点 **自动找中条**，或手动填写 **中条 X / 宽度**。
3. 点 **生成九宫格**，生成后即自动完美贴合：
   - **整体移动**：移动 `_左条`（中条、右条实时跟随）；
   - **拉宽**：只改 `_中条` 的 **缩放 X**（可打关键帧），右条逐帧自动跟随；
   - **完美贴合** 按钮：重新把 2 条表达式挂到选中的 `_左条/_中条/_右条` 上；不会生成关键帧。
4. 要手动摆布：删掉 `_中条`、`_右条` 位置上的表达式即可。
5. 旧工程里的 `_左条/_中条/_右条`（v1.3/v1.4）与新锚点/蒙版不兼容，请删除旧切片、取消原图层隐藏，再选原完整图层重新生成。

> 注意：主控是左条。要给整体位移打关键帧，请 K `_左条` 的位置；要给拉伸打关键帧，请 K `_中条` 的缩放 X；不要直接给中条/右条的位置 K 帧。

### 截 Dock 栏（需要 AeroShot CRE for Mac）

1. 面板里点 **截 Dock 栏**。
2. 插件会调用 AeroShot 菜单里的“截取 Dock”，等它把 `Dock N_b1.png` 和 `Dock N_mask.png` 写进保存目录后，
   自动导入项目，并把 Dock 图加到当前合成底部、选中。
3. 选好这个 Dock 图层后，照常点 **自动找中条 → 生成九宫格**。
4. 首次使用 macOS 会弹“Adobe After Effects 2025 想要控制 System Events”，请点 **允许**；
   如果 AeroShot 里勾了“只复制到剪贴板”，请取消。AeroShot 的保存目录通过
   `defaults read local.turacyn.aeroshot saveDirectory` 读取，默认是桌面。
5. `_mask.png` 会一起导入项目面板备用；切片使用的是 Dock 图自带的透明通道。
   也要切 mask 时，选 mask 图层、手动填同样的 X/宽度生成即可。

## 为什么拉伸后会有渐变

- **中条不是纯色**：只要中条里混入图标边缘、阴影或透明渐变，横向拉伸时这一小段颜色变化就会被放大成一大片渐变。
- **中条带蒙版**：缩放带蒙版的中条时，蒙版边缘的抗锯齿会被一起拉宽，变成软边 / 亮线。
- **三片重叠 1px**：半透明 Dock 的 alpha 会叠加成一条亮线；v1.5 改为严格相接、不重叠。

> 本脚本的 `_中条` 是“铺满预合成的图层”，**没有蒙版**；加上 Draft 点采样，缩放时边界不会被插值成软边。

## 限制 / 注意

- 原图层需为 2D、无父级、无旋转、无关键帧 / 表达式、无蒙版 / 效果；不支持 3D。
- 中条宽度至少 2px，且 X > 0、右侧还要有右条空间。
- 自动找中条需要合成已经渲染过（合成窗口显示过画面）；冷合成会自动预热并异步重试。
- 如果图里没有真正纯色的竖条，就手动选一段“颜色最接近”的区域，或先把图处理成纯色中条再用。
- “完美贴合”不支持三片带父级、旋转或 3D；请先取消父级、把旋转归零。
- 与旧版（v1.2）不同：v1.3+ **不再**生成 `_拉伸控制` 空对象和 `横向拉伸(%)` 滑块；如果工程里存在旧切片，会提示先删除再生成。
- 用 System Events 控制 AeroShot 需要 macOS 的“自动化”权限（隐私与安全性 → 自动化 → After Effects → System Events）。
- 测试环境：After Effects 2025 (25.6) / macOS 26。

## 文件

- `NineSliceStretch.jsx` — 插件本体（ScriptUI 面板 + 可直接运行），版本 v1.5
- `docs/before-after-zoom.png` — 渐变问题修复前后对比
- `docs/before-after-full.png` — 完整对比
- `九宫格拉伸-使用说明.md` — 中文使用说明
- `LICENSE` — MIT

## English

**NineSliceStretch** is an After Effects ScriptUI panel that turns a full image layer into three independent slices — left, middle and right — for horizontal 9-slice stretching. It scans the image for a vertical strip whose columns are pixel-identical on every row (or lets you enter X / width manually), verifies it, and builds a clean center precomp.

After generation, only **two position expressions** are created: the center position tracks the left slice boundary, and the right slice position tracks the center's right edge live. No null objects, no per-frame keyframe baking. The left slice is the position master (move it to move the whole dock); scale only the center's X to stretch, and the right slice follows every frame. The slice masks abut the center exactly without overlapping, so translucent Dock layers don't double-blend into a bright 1px line.

It can also capture the macOS Dock through AeroShot CRE and import both the Dock image and its mask. No null controls; two position expressions per generated slice set.

Tested on After Effects 2025 (25.6) on macOS 26. MIT License.
